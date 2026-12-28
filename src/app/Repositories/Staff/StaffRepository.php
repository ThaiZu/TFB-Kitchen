<?php

namespace App\Kitchen\app\Repositories\Staff;

use App\Kitchen\core\Http\ApiClient;

/**
 * L'équipe d'un magasin, et qui y travaille aujourd'hui.
 *
 * ── Une seule source ── (révision du 13/08/2026)
 * `GET /shops/{id}/schedule?date=…` — le planning du jour. Il répond, et il
 * porte les personnes : c'est donc lui, et lui seul, qui dit qui peut signer
 * une tâche ce jour-là.
 *
 * The shop employee endpoint only supplies optional position labels.
 * It never supplies additional selectable people: eligibility remains schedule-only.
 *
 * Le même endpoint sert les checklists et la cuisson : savoir qui est en
 * atelier n'appartient à aucun des deux modules.
 *
 * ── Aucun repli ──
 * S'il ne répond pas, on rend null. L'écran nomme alors la route au lieu de
 * proposer une liste tirée d'ailleurs : une liste plausible venue d'une autre
 * source masque précisément le trou qu'on cherche.
 */
class StaffRepository
{
    public function __construct(
        private ApiClient $apiClient
    ) {}

    /**
     * Le planning d'un jour.
     *
     * @return array<int, array<string, mixed>>|null
     *         null = planning non servi — à ne pas confondre avec [], qui veut
     *         dire « personne n'est de service ce jour-là ».
     */
    public function getSchedule(int $shopId, string $date): ?array
    {
        return $this->rows($this->apiClient->where("/shops/{$shopId}/schedule", ['date' => $date]));
    }

    /** Optional display metadata; never changes schedule eligibility. */
    public function getEmployeesWithPositions(int $shopId): ?array
    {
        return $this->rows($this->apiClient->where("/shops/{$shopId}/employees", ['include' => 'positions']));
    }

    /**
     * Les services de plusieurs jours et la fiche de l'équipe, lus en même temps.
     *
     * @param string[] $dates
     * @return array{0: array<string, ?array>, 1: ?array} null = pas de réponse
     */
    public function getPlanning(int $shopId, array $dates): array
    {
        $paths = ['team' => "/shops/{$shopId}/employees?include=positions"];
        foreach ($dates as $date) $paths[$date] = "/shops/{$shopId}/schedule?date={$date}";
        $answers = $this->apiClient->getMany($paths);
        $read = array_map(fn (array $answer): ?array => $this->rows($answer), $answers);
        // Le code seulement : la réponse peut porter des fiches de personnes.
        if ($read['team'] === null) error_log('Kitchen planning: GET /shops/' . $shopId . '/employees not usable, code ' . json_encode($answers['team']['error'] ?? null));

        return [array_intersect_key($read, array_flip($dates)), $read['team']];
    }

    /**
     * Les services de ces jours, tous ensemble. Un jour sans réponse est sauté.
     *
     * @param string[] $dates
     * @return array<string, array> vide = aucun jour n'a répondu
     */
    public function getShifts(int $shopId, array $dates): array
    {
        $paths = [];
        foreach ($dates as $date) $paths[$date] = "/shops/{$shopId}/schedule?date={$date}";

        return array_filter(array_map(fn (array $answer): ?array => $this->rows($answer), $this->apiClient->getMany($paths)), 'is_array');
    }

    public function addShift(array $shift): array
    {
        return $this->apiClient->post('/schedule', $shift);
    }

    public function changeShift(int $id, array $hours): array
    {
        return $this->apiClient->patch("/schedule/{$id}", $hours);
    }

    public function removeShift(int $id): array
    {
        return $this->apiClient->delete("/schedule/{$id}");
    }

    /**
     * Extrait la liste d'une réponse, quelle que soit la façon dont elle est
     * emballée : `data` peut être la liste, ou la porter sous `items`,
     * `employees`, `schedule`… On ne devine pas au-delà de ces noms — un
     * emballage inconnu rend null, et l'écran le dit.
     *
     * @return array<int, array<string, mixed>>|null
     */
    private function rows(array $res): ?array
    {
        if (!($res['success'] ?? false)) {
            return null;
        }

        $data = $res['data'] ?? null;
        if (!is_array($data)) {
            return null;
        }

        foreach (['items', 'employees', 'schedule', 'rows', 'data'] as $key) {
            if (isset($data[$key]) && is_array($data[$key])) {
                $data = $data[$key];
                break;
            }
        }

        // Une liste, pas un objet : des clés 0,1,2… et des entrées tableau.
        $list = array_values(array_filter($data, 'is_array'));

        return $list === [] && $data !== [] ? null : $list;
    }
}
