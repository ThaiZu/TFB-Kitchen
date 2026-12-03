<?php

namespace App\Kitchen\app\Services\Checklist;

/**
 * Le viseur des photos de contrôle qualité (03/12/2026).
 *
 * Sam : « que la photo se fasse toujours de face, dans le même angle », « visible directement à l'écran, avec un
 * voyant rouge ou vert et des signalétiques pour guider », puis « un générateur de modèle de blueprint à base de la
 * photo, je mettrai les lignes et frontières avec l'éditeur ». Non bloquant (une photo hors conditions part quand
 * même, marquée dans la note), photo automatique quand tout est vert.
 *
 * Ce service ne décide que deux choses, et sans réseau :
 *   1. quelles tâches ont un viseur — les tâches à photo des checklists de contrôle qualité, reconnues à leur code
 *      (la nomenclature commune du 08/11/2026 : « 1.1.02 · Photos des comptoirs ») ;
 *   2. la forme du modèle (photo, angle de la tablette, plan tracé dans l'éditeur), telle que TF Buddy la sert ou
 *      que la tablette l'envoie — bornée ici, parce qu'elle revient du navigateur.
 *
 * Le viseur lui-même (caméra, capteurs, voyant, générateur et éditeur du plan) est public/assets/js/photo-viseur.js.
 * Le contrat demandé à TF Buddy : docs/photo-viseur.md.
 */
final class PhotoGuideService
{
    /** Code de checklist → viseur. Les anciens codes restent tant que des magasins n'ont pas la nomenclature. */
    public const TYPES = [
        '1.1.02' => 'comptoir',   // Photos des comptoirs
        '1.3.02' => 'comptoir',   // Photos des comptoirs (après-midi)
        'CQ-02'  => 'comptoir',   // ancien nom de 1.1.02
        '2.2.02' => 'produit',    // Contrôle qualité pâtisserie (un produit par jour)
        'CQ-01'  => 'produit',
        '3.2.01' => 'produit',    // Contrôle qualité des plats traiteur (un plat par jour)
        'CQ-F1'  => 'produit',
    ];

    /** Écart d'angle admis, en degrés : un comptoir se cadre au plus près, un produit posé à plat tolère plus. */
    public const TOLERANCE = ['comptoir' => 3, 'produit' => 5];

    /** Bornes du plan : assez pour un comptoir détaillé, pas assez pour qu'un envoi déraisonnable passe. */
    public const MAX_TRAITS = 80;
    public const MAX_POINTS_ZONE = 12;

    /** Le code en tête d'un nom de checklist (« 1.1.02 · … », « CQ-02 — … »), sinon null. */
    public static function code(string $name): ?string
    {
        if (preg_match('/^\s*([0-9]\.[1-9]\.\d{2})(?![\d.])/u', $name, $m) === 1) {
            return $m[1];
        }

        return preg_match('/^\s*([A-Z]{2,5}(?:-[A-Z0-9]{1,6}){1,3})(?![\w-])/u', $name, $m) === 1 ? $m[1] : null;
    }

    /** Le viseur d'une checklist : « comptoir », « produit », ou null hors contrôle qualité. */
    public static function type(string $checklistName): ?string
    {
        $code = self::code($checklistName);

        return $code !== null ? (self::TYPES[$code] ?? null) : null;
    }

    /**
     * Les viseurs des tâches d'une checklist, par identifiant de tâche.
     *
     * Seules les tâches à photo en ont un : le viseur guide une prise de vue, il n'a rien à dire d'une tâche sans
     * photo. Le modèle vient de TF Buddy (`photo_guide` sur la tâche) quand il le sert ; sinon null, et la tablette
     * se sert du modèle qu'elle garde elle-même (voir docs/photo-viseur.md).
     *
     * @return array<int, array{type:string, tolerance:int, checklist:string, model:?array}>
     */
    public function guides(?array $progress): array
    {
        $name = (string) ($progress['checklist']['name'] ?? '');
        $type = self::type($name);
        if ($type === null || !is_array($progress['tasks'] ?? null)) {
            return [];
        }

        $guides = [];
        foreach ($progress['tasks'] as $task) {
            $id = (int) ($task['task_id'] ?? 0);
            if ($id <= 0 || empty($task['requires_photo'])) {
                continue;
            }
            $guides[$id] = [
                'type'      => $type,
                'tolerance' => self::TOLERANCE[$type],
                'checklist' => (string) self::code($name),
                'model'     => self::model($task['photo_guide'] ?? null),
            ];
        }

        return $guides;
    }

    /**
     * Le modèle tel que TF Buddy le sert : la photo (URL signée), l'angle de la tablette à la prise, le plan.
     * Rien d'utilisable sans photo : null.
     *
     * @return array{photo_url:string, tilt:?float, roll:?float, plan:array, updated_at:?string}|null
     */
    public static function model(mixed $raw): ?array
    {
        if (!is_array($raw)) {
            return null;
        }
        $url = (string) ($raw['photo_url'] ?? '');
        if ($url === '' || !preg_match('#^(https?://|/)#', $url)) {
            return null;
        }

        return [
            'photo_url'  => $url,
            'tilt'       => self::angle($raw['tilt'] ?? null),
            'roll'       => self::angle($raw['roll'] ?? null),
            'plan'       => self::plan($raw['plan'] ?? null) ?? ['v' => 1, 'traits' => []],
            'updated_at' => isset($raw['updated_at']) ? (string) $raw['updated_at'] : null,
        ];
    }

    /** Un angle en degrés, borné à [-180, 180] ; null s'il n'y en a pas (tablette sans capteurs). */
    public static function angle(mixed $v): ?float
    {
        if ($v === null || $v === '' || !is_numeric($v)) {
            return null;
        }
        $f = (float) $v;

        return is_finite($f) && $f >= -180 && $f <= 180 ? round($f, 1) : null;
    }

    /**
     * Le plan tracé dans l'éditeur : des lignes (deux points) et des zones (3 à 12 points), en coordonnées
     * relatives à la photo (0 à 1). Tout le reste est écarté ; null si l'entrée n'est pas un plan du tout.
     *
     * @return array{v:int, traits:array<int, array{t:string, p:array<int, array{0:float, 1:float}>}>}|null
     */
    public static function plan(mixed $raw): ?array
    {
        if (is_string($raw)) {
            $raw = json_decode($raw, true);
        }
        if (!is_array($raw) || !is_array($raw['traits'] ?? null)) {
            return null;
        }

        $traits = [];
        foreach ($raw['traits'] as $trait) {
            if (count($traits) >= self::MAX_TRAITS) {
                break;
            }
            $t = is_array($trait) ? ($trait['t'] ?? null) : null;
            $pts = is_array($trait['p'] ?? null) ? $trait['p'] : [];
            if ($t === 'ligne' && count($pts) !== 2) {
                continue;
            }
            if ($t === 'zone' && (count($pts) < 3 || count($pts) > self::MAX_POINTS_ZONE)) {
                continue;
            }
            if ($t !== 'ligne' && $t !== 'zone') {
                continue;
            }
            $propres = [];
            foreach ($pts as $p) {
                if (!is_array($p) || !is_numeric($p[0] ?? null) || !is_numeric($p[1] ?? null)) {
                    continue 2;
                }
                $propres[] = [round(min(1, max(0, (float) $p[0])), 4), round(min(1, max(0, (float) $p[1])), 4)];
            }
            $traits[] = ['t' => $t, 'p' => $propres];
        }

        return ['v' => 1, 'traits' => $traits];
    }
}
