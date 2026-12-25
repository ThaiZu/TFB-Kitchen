<?php

namespace App\Kitchen\app\Models\Knowledge\Product;

/**
 * La cuisson d'un produit, prête à lire : quatre chiffres par passage au four, puis une ligne par consigne.
 *
 * Deux sources. Les étapes du siège : température, durée, plaques, programme, consignes. Les réglages du magasin (local) : ceux du
 * produit priment sur ceux de la catégorie, valeur par valeur ; une liste d'opérations absente (null) reprend celle de la catégorie.
 * Quand le magasin fait autrement que le siège, sa valeur s'écrit sous le chiffre. Avec plusieurs passages au four, rien ne dit
 * lequel elle vise : elles ont alors leur propre bloc, après les étapes.
 *
 * Une valeur à zéro (humidité, vapeur, attente) ne demande aucun geste : elle ne s'écrit pas.
 */
final class BakingPlan
{
    private array $shop;
    /** @var list<array> */
    private array $ovens;
    /** @var list<array> */
    private array $shopSteps;

    private function __construct(private array $baking, private array $t, private string $decimal)
    {
        $local = is_array($baking['local'] ?? null) ? $baking['local'] : [];
        $sources = array_filter([$local['products'] ?? null, $local['categories'] ?? null], 'is_array');
        $first = function (string $key) use ($sources) {
            foreach ($sources as $source) if (($source[$key] ?? null) !== null && $source[$key] !== '' && $source[$key] !== []) return $source[$key];
            return null;
        };
        $this->shop = ['temperature' => $first('temperature_c'), 'minutes' => $first('bake_minutes'), 'per_tray' => $first('pieces_per_tray')];
        $this->ovens = array_values(array_filter((array)$first('ovens'), 'is_array'));
        $steps = null;
        foreach ($sources as $source) $steps ??= is_array($source['steps'] ?? null) ? $source['steps'] : null; // [] : le magasin n'en veut aucune
        $this->shopSteps = array_values(array_filter($steps ?? [], 'is_array'));
    }

    /**
     * @param array<string,string> $translations
     * @return array{stages:list<array>,shop:list<array>,rows:list<array>,galleries:array<string,list<array>>,titled:bool}
     *         titled : plusieurs étapes, chacune porte alors son titre ; sinon tout tient dans une seule liste
     */
    public static function build(array $baking, array $translations, string $decimal = ','): array
    {
        return (new self($baking, $translations, $decimal))->plan();
    }

    private function plan(): array
    {
        $raw = array_values(array_filter((array)($this->baking['preparation_steps'] ?? $this->baking['stages'] ?? []), 'is_array'));
        $inOven = fn(array $stage) => (bool)($stage['uses_oven'] ?? true);
        $hasShop = $this->ovens || $this->shopSteps || array_filter($this->shop, fn($value) => $value !== null);
        $once = count(array_filter($raw, $inOven)) === 1;
        // Rien au siège, mais le magasin a ses réglages : ce sont eux, les quatre chiffres.
        if (!$raw && $hasShop) { $raw = [[]]; $once = true; }
        $titled = count($raw) > 1;
        $own = $once ? [] : [$this->figuresRow(), $this->ovenRow([]), $this->row('before', $this->shopLines('before')), $this->row('after', $this->shopLines('after'))];
        $stages = [];
        foreach ($raw as $index => $stage) {
            $oven = $inOven($stage);
            $stages[] = [
                'id' => $stage['id'] ?? null, 'number' => $index + 1, 'oven' => $oven,
                'description' => $oven ? '' : $this->text($stage['description'] ?? ''),
                'facts' => $oven ? '' : implode(', ', array_filter([
                    ($stage['duration_seconds'] ?? null) ? self::duration((int)$stage['duration_seconds']) : '',
                    ($stage['products_per_tray'] ?? null) ? $this->say('bk_per_tray', $stage['products_per_tray']) : '',
                ])),
                'tiles' => $oven ? $this->tiles($stage, $once) : [],
                'rows' => $oven ? $this->rows($stage, $once, $titled) : [],
                'photos' => array_values(array_filter([$stage['photo_1_url'] ?? null, $stage['photo_2_url'] ?? null, $stage['photo_3_url'] ?? null])),
            ];
        }
        $galleries = $this->baking['instructions']['galleries'] ?? [];
        $photos = fn(string $kind) => array_values(array_filter((array)($galleries[$kind] ?? []), fn($photo) => is_array($photo) && !empty($photo['url'])));
        return [
            'stages' => $stages, 'titled' => $titled,
            'shop' => array_values(array_filter($own)),
            // Une seule étape au four : ses lignes portent déjà les remarques du produit.
            'rows' => $titled || !array_filter($raw, $inOven) ? array_values(array_filter([$this->careRow($this->notes())])) : [],
            'galleries' => array_filter(['correct' => $photos('correct'), 'incorrect' => $photos('incorrect')]),
        ];
    }

    /** Les quatre chiffres. « here » : ce que ce magasin fait à la place. */
    private function tiles(array $stage, bool $once): array
    {
        $settings = (array)($stage['baking_settings'] ?? []);
        $degrees = fn($value) => $value === null || $value === '' ? null : $this->number($value) . "\u{00A0}°C";
        $plain = fn($value) => $value === null || $value === '' ? null : $this->number($value);
        $seconds = fn($value) => $value === null || $value === '' ? null : self::duration((int)round((float)$value));
        $shop = $once ? $this->shop : ['temperature' => null, 'minutes' => null, 'per_tray' => null];
        $trays = $once && count($this->ovens) === 1 ? ($this->ovens[0]['capacity_trays'] ?? null) : null;
        $tiles = [
            ['temperature', 'thermometer-half', $degrees($settings['temperature_c'] ?? null), $degrees($shop['temperature'])],
            ['duration', 'clock', $seconds($stage['duration_seconds'] ?? null), $seconds($shop['minutes'] === null ? null : (float)$shop['minutes'] * 60)],
            ['per_tray', 'grid', $plain($stage['products_per_tray'] ?? null), $plain($shop['per_tray'])],
            ['trays', 'layers', $plain($stage['trays_per_oven'] ?? null), $plain($trays)],
        ];
        $tiles = array_map(fn($tile) => ['key' => $tile[0], 'icon' => $tile[1], 'label' => $this->t['bk_tile_' . $tile[0]] ?? '', 'value' => $tile[2] ?? $tile[3] ?? '–',
            'long' => mb_strlen($tile[2] ?? $tile[3] ?? '') > 7, 'here' => $tile[2] !== null && $tile[3] !== null && $tile[2] !== $tile[3] ? $this->say('bk_here', $tile[3]) : ''], $tiles);
        // La fournée ne se dit que si elle n'est pas « par plaque × plaques ».
        $batch = $stage['batch_capacity'] ?? null;
        if ($batch && (float)$batch !== (float)($stage['products_per_tray'] ?? 0) * (float)($stage['trays_per_oven'] ?? 0)) $tiles[3]['note'] = $this->say('bk_batch', $this->number($batch));
        return $tiles;
    }

    private function rows(array $stage, bool $once, bool $titled): array
    {
        $settings = (array)($stage['baking_settings'] ?? []);
        $program = (array)($stage['baking_program'] ?? []);
        $value = fn(string $key) => is_scalar($settings[$key] ?? null) ? trim((string)$settings[$key]) : '';
        $heat = $once && count($this->ovens) === 1 ? (int)($this->ovens[0]['heat_minutes'] ?? 0) : 0;
        $minutes = fn($count) => self::duration((int)round((float)$count * 60));
        $number = trim((string)($program['number'] ?? '')) ?: ($program ? '' : $value('program'));
        $oven = [
            trim((string)($program['oven_name'] ?? '')),
            $number === '' ? '' : $this->say('bk_program_n', $number),
            self::lower($value('mode')),
            $value('fan_setting') === '' ? '' : $this->say('bk_fan', self::lower($value('fan_setting'))),
        ];
        $care = [];
        if (trim((string)($program['description'] ?? '')) !== '') $care[] = ['text' => $this->text($program['description']), 'program' => true];
        return array_values(array_filter([
            $this->ovenRow($oven, $program, $once),
            $this->row('preheat', array_filter([implode(', ', array_filter([$value('preheat_temperature_c') === '' ? '' : $this->number($value('preheat_temperature_c')) . "\u{00A0}°C", $heat ? $minutes($heat) : '']))])),
            $this->row('steam', (float)$value('steam_seconds') > 0 ? [self::duration((int)$value('steam_seconds'))] : []),
            $this->row('humidity', (float)$value('humidity_pct') > 0 ? [$this->number($value('humidity_pct')) . "\u{00A0}%"] : []),
            $this->row('before', [$value('before_baking'), ...($once ? $this->shopLines('before') : [])]),
            $this->row('load', [$value('loading_instructions'), $this->text($stage['description'] ?? '')], true),
            $this->row('check', [$value('readiness_instructions')]),
            $this->row('after', [$value('after_baking'), ...($once ? $this->shopLines('after') : [])]),
            $this->row('cool', (float)$value('cooling_minutes') > 0 ? [$minutes($value('cooling_minutes'))] : []),
            $this->careRow([...($titled ? [] : $this->notes()), ...$care]),
        ]));
    }

    /** Le four du programme, puis en petit ce que le magasin en dit (heures, attente entre deux fournées). */
    private function ovenRow(array $oven, array $program = [], bool $shop = true): ?array
    {
        $main = implode(', ', array_filter($oven));
        $lines = $main === '' ? [] : [['text' => $main, 'program' => true]];
        if ($program && !($program['active'] ?? true)) $lines[] = ['text' => $this->t['bk_program_inactive'] ?? '', 'late' => true];
        $many = count($this->ovens) > 1;
        foreach ($shop ? $this->ovens : [] as $own) {
            $name = trim((string)($own['name'] ?? ''));
            $free = !empty($own['available_from']) && !empty($own['available_until'])
                ? strtr($this->t['bk_free'] ?? '', ['%1' => $own['available_from'], '%2' => $own['available_until']]) : '';
            $facts = implode(', ', array_filter([
                $many && !empty($own['capacity_trays']) ? $this->say('bk_trays', $this->number($own['capacity_trays'])) : '',
                $many && !empty($own['heat_minutes']) ? $this->say('bk_heat', $this->number($own['heat_minutes'])) : '',
                $free,
                !empty($own['change_minutes']) ? $this->say('bk_between', $this->number($own['change_minutes'])) : '',
            ]));
            if (!$many && $main === '' && $name !== '') $lines[] = ['text' => $name];
            elseif ($name !== '' && ($many || $name !== ($oven[0] ?? ''))) $facts = implode(', ', array_filter([$name, $facts]));
            if ($facts !== '') $lines[] = ['text' => mb_strtoupper(mb_substr($facts, 0, 1)) . mb_substr($facts, 1), 'small' => true];
        }
        return $this->row('oven', $lines);
    }

    private function figuresRow(): ?array
    {
        return $this->row('bake', [implode(', ', array_filter([
            $this->shop['temperature'] === null ? '' : $this->number($this->shop['temperature']) . "\u{00A0}°C",
            $this->shop['minutes'] === null ? '' : self::duration((int)round((float)$this->shop['minutes'] * 60)),
            $this->shop['per_tray'] === null ? '' : $this->say('bk_per_tray', $this->number($this->shop['per_tray'])),
        ]))]);
    }

    /** Les opérations du magasin : « Poser sur plaque, 5 min par plaque (Léa, Tom) ». */
    private function shopLines(string $phase): array
    {
        $lines = [];
        foreach ($this->shopSteps as $step) {
            if (($step['phase'] ?? '') !== $phase) continue;
            $time = ($step['duration_seconds'] ?? 0) > 0 ? self::duration((int)$step['duration_seconds']) . ' ' . ($this->t['bk_basis_' . ($step['duration_basis'] ?? '')] ?? '') : '';
            $who = implode(', ', array_filter(array_map(fn($person) => trim((string)($person['name'] ?? '')), (array)($step['operators'] ?? []))));
            $lines[] = implode(', ', array_filter([trim((string)($step['name'] ?? '')), trim($time)])) . ($who === '' ? '' : ' (' . $who . ')');
        }
        return $lines;
    }

    private function notes(): array
    {
        $lines = [];
        foreach (['notes_1', 'notes_2'] as $key) {
            $text = $this->text($this->baking['instructions'][$key] ?? '');
            if ($text !== '') $lines[] = ['text' => $text, 'note' => $key];
        }
        return $lines;
    }

    private function careRow(array $lines): ?array { return $this->row('care', $lines, true); }

    /** Une ligne de consigne. $sentences : ses morceaux se suivent comme des phrases, sauf si l'un d'eux a ses propres lignes. */
    private function row(string $key, array $lines, bool $sentences = false): ?array
    {
        // « 4 cm », « 150 °C » : le nombre garde son unité.
        $lines = array_map(function ($line) {
            $line = is_array($line) ? $line : ['text' => $line];
            $line['text'] = preg_replace('/(?<=\d) (?=(?:min|cm|mm|kg|g|h|s|°C|%)(?!\p{L}))/u', "\u{00A0}", $line['text']);
            return $line;
        }, $lines);
        $lines = array_values(array_filter($lines, fn($line) => $line['text'] !== ''));
        if (!$lines) return null;
        $inline = $sentences && !array_filter($lines, fn($line) => str_contains($line['text'], "\n"));
        if ($inline && count($lines) > 1) foreach ($lines as $i => $line) $lines[$i]['dot'] = !preg_match('/[.!?…:]$/u', $line['text']);
        return ['key' => $key, 'label' => $this->t['bk_row_' . $key] ?? '', 'lines' => $lines, 'inline' => $inline];
    }

    /** Le nombre reste sur la même ligne que ses voisins : « programme 4 », « 2 min entre deux fournées ». */
    private function say(string $key, string|int|float $value): string
    {
        return str_replace('%s', (string)$value, preg_replace('/ (?=%s|:)|(?<=%s) /', "\u{00A0}", $this->t[$key] ?? ''));
    }

    private function text(mixed $value): string { return is_string($value) ? trim(str_replace("\r\n", "\n", $value)) : ''; }

    /** « Convection » dans une phrase devient « convection » ; « CO2 » ou « P2 » restent tels quels. */
    private static function lower(string $text): string
    {
        return preg_match('/^\p{Lu}\p{Ll}/u', $text) ? mb_strtolower(mb_substr($text, 0, 1)) . mb_substr($text, 1) : $text;
    }

    private function number(mixed $value): string
    {
        return is_numeric($value) ? str_replace('.', $this->decimal, (string)round((float)$value, 1)) : (string)$value;
    }

    /** Une durée au four se lit à la seconde près : « 22 min », « 1 min 30 », « 45 s », « 3 h 30 ». */
    public static function duration(int $seconds): string
    {
        $nb = "\u{00A0}";
        if ($seconds > 0 && $seconds < 60) return $seconds . $nb . 's';
        [$hours, $minutes, $rest] = [intdiv($seconds, 3600), intdiv($seconds % 3600, 60), $seconds % 60];
        if ($hours) return $hours . $nb . 'h' . ($minutes ? $nb . sprintf('%02d', $minutes) : '');
        return $minutes . $nb . 'min' . ($rest ? $nb . sprintf('%02d', $rest) : '');
    }
}
