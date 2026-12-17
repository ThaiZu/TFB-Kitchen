<?php

namespace App\Kitchen\app\Models\Knowledge\Product;

use App\Kitchen\app\Models\Knowledge\Recipe\RecipeSubrecipeModel;

/**
 * The product's recipe as preparations in work order (option A of the recipe mockups): one card per sub-recipe, with what this
 * product needs of it, its own elements brought to that amount, then its times, steps, photos and competences from its technical
 * sheet (GET /subrecipes/{id}/technical-sheet/raw); the product's own recipe comes last. Quantities are for the recipe's yield:
 * « Nombre de pièces » scales them in the browser (kitchen-ux.js).
 *
 * A sub-recipe's elements make one batch of its yield, so each is shown for what the product needs: the API's required_quantity
 * (1000 g × 130 g needed ÷ 1365 g batch = 95,238 g) or, without it, the same ratio worked out here. Without a yield, the elements in
 * the sub-recipe's unit make the batch; when even that is unknown they stay as entered (quantity null, not scaled).
 *
 * Work order: a preparation comes after the ones it uses; among those ready, the longest first (a ganache resting 12 h is started
 * before a 30 min praliné), then the order of the recipe.
 */
final class RecipeWorkPlan
{
    /** @var array<string,array> */
    private array $cards = [];
    private int $seen = 0;

    /**
     * @param array<int,array> $sheets technical sheets of the sub-recipes, by recipe id (raw API data)
     * @return array{cards:list<array>,steps:int,allergens:list<string>}
     */
    public static function build(ProductDetailModel $product, array $sheets): array
    {
        $plan = new self();
        $recipe = $product->getRecipe();
        $rows = $recipe ? $plan->visit($recipe->getElements(), 1.0, 0) : [];
        $preparation = $product->getPreparation();
        $photos = $product->getPhotos();
        $final = [
            'key' => 'product', 'final' => true, 'name' => (string)$product->getName(), 'rows' => $rows,
            'deps' => array_values(array_filter(array_column($rows, 'ref'))), 'batch' => null, 'quantity' => null, 'unit' => '',
            'times' => $preparation ? array_map(fn($type) => [(string)$type->getName(), (int)$type->getDurationSecond()], $preparation->getTypes()) : [],
            'steps' => $preparation ? self::steps(array_map(fn($step) => ['step_number' => $step->getStepNumber(), 'step_description' => $step->getStepDescription()], $preparation->getSteps())) : [],
            'photos' => $photos ? array_values(array_filter([$photos->getPhoto1Url(), $photos->getPhoto2Url(), $photos->getPhoto3Url()])) : [],
            'competences' => array_values(array_filter(array_map(fn($competence) => (string)$competence->getName(), $product->getCompetences()))),
        ];
        foreach ($plan->cards as $key => $card) {
            $sheet = is_array($sheets[$card['recipe_id']] ?? null) ? $sheets[$card['recipe_id']] : [];
            $plan->cards[$key] += [
                'times' => array_values(array_map(fn($type) => [(string)($type['name'] ?? ''), (int)($type['duration_second'] ?? 0)], array_filter((array)($sheet['preparation']['types'] ?? []), 'is_array'))),
                'steps' => self::steps((array)($sheet['preparation']['steps'] ?? [])),
                'photos' => self::photos((array)($sheet['photos'] ?? [])),
                'competences' => self::competences($sheet),
            ];
        }
        $ordered = $plan->order();
        $ordered[] = $final;
        $numbers = [];
        foreach ($ordered as $index => $card) $numbers[$card['key']] = $index + 1;
        $steps = 0;
        $allergens = [];
        foreach ($ordered as $index => $card) {
            $ordered[$index]['number'] = $index + 1;
            // A sub-recipe's steps are written for one batch: their amounts follow the ingredients, the share of the batch the product
            // needs, then « Nombre de pièces » in the browser. Without a known batch they stay as written. The product's own steps
            // stay as written too: they assemble one piece, bowl or tray (« (40g/pc) », « 250g par bol », « au centre du bol 60g »), so
            // their amounts do not grow with the number of pieces.
            $ratio = !$card['final'] && $card['quantity'] !== null && $card['batch'] ? $card['quantity'] / $card['batch'] : null;
            $ordered[$index]['steps'] = array_map(fn($step) => self::amounts($step, $ratio), $card['steps']);
            $ordered[$index]['seconds'] = array_sum(array_column($card['times'], 1));
            $ordered[$index]['times'] = array_map(fn($time) => [$time[0], $time[1], self::duration($time[1])], $card['times']);
            foreach ($card['rows'] as $row => $line) {
                $ordered[$index]['rows'][$row]['ref'] = $line['ref'] === null ? null : ($numbers[$line['ref']] ?? null);
                foreach ($line['allergens'] as $allergen) $allergens[$allergen] = true;
            }
            foreach ($card['rows'] as $line) if ($line['ref'] !== null) $ordered[$numbers[$line['ref']] - 1]['used_by'] ??= $index + 1;
            $steps += count($card['steps']);
        }
        return ['cards' => $ordered, 'steps' => $steps, 'allergens' => array_keys($allergens)];
    }

    /** Rows of one recipe level; sub-recipes become cards (after their own sub-recipes). */
    private function visit(array $elements, ?float $ratio, int $depth): array
    {
        $rows = [];
        foreach ($elements as $element) {
            $sub = $element instanceof RecipeSubrecipeModel;
            $raw = $element->getRecipeQuantity();
            $required = !$sub && $depth > 0 && $element->getRequiredQuantity() !== null && $element->getRequiredQuantity() !== '' && is_numeric($element->getRequiredQuantity()) ? (float)$element->getRequiredQuantity() : null;
            $quantity = $required ?? ($ratio === null ? null : (is_numeric($raw) ? (float)$raw : 0.0) * $ratio);
            $row = ['name' => (string)$element->getName(), 'quantity' => $quantity, 'raw' => $raw, 'unit' => (string)$element->getUnitName(),
                'allergens' => $sub ? [] : array_values(array_filter(array_map('strval', (array)$element->getAllergens()))), 'ref' => null];
            if ($sub) {
                $batch = is_numeric($element->getYieldQuantity()) ? (float)$element->getYieldQuantity() : 0.0;
                if ($batch <= 0) foreach ($element->getElements() as $child) if ($child->getUnitName() === $element->getUnitName() && is_numeric($child->getRecipeQuantity())) $batch += (float)$child->getRecipeQuantity();
                $children = $this->visit($element->getElements(), $quantity !== null && $batch > 0 ? $quantity / $batch : null, $depth + 1);
                $key = $element->getRecipeId() ? 'r' . (int)$element->getRecipeId() : 'n' . mb_strtolower((string)$element->getName());
                if (isset($this->cards[$key])) {
                    // The same sub-recipe used twice: one card, both amounts added up.
                    $card = &$this->cards[$key];
                    $card['quantity'] = $card['quantity'] === null || $quantity === null ? null : $card['quantity'] + $quantity;
                    foreach ($children as $index => $child) if (isset($card['rows'][$index])) $card['rows'][$index]['quantity'] = $card['rows'][$index]['quantity'] === null || $child['quantity'] === null ? null : $card['rows'][$index]['quantity'] + $child['quantity'];
                    unset($card);
                } else {
                    $this->cards[$key] = ['key' => $key, 'final' => false, 'recipe_id' => (int)$element->getRecipeId(), 'name' => (string)$element->getName(),
                        'quantity' => $quantity, 'raw' => $raw, 'unit' => (string)$element->getUnitName(), 'batch' => $batch > 0 ? $batch : null,
                        'rows' => $children, 'deps' => array_values(array_filter(array_column($children, 'ref'))), 'seen' => $this->seen++];
                }
                $row['ref'] = $key;
            }
            $rows[] = $row;
        }
        return $rows;
    }

    /** Ready preparations first; among them the longest, then the recipe's order. */
    private function order(): array
    {
        $left = $this->cards;
        $done = [];
        $ordered = [];
        while ($left) {
            $ready = array_filter($left, fn($card) => !array_diff($card['deps'], array_keys($done)));
            if (!$ready) $ready = $left; // a loop in the data: keep going rather than drop a preparation
            uasort($ready, fn($a, $b) => [array_sum(array_column($b['times'], 1)), $a['seen']] <=> [array_sum(array_column($a['times'], 1)), $b['seen']]);
            $card = reset($ready);
            $ordered[] = $card;
            $done[$card['key']] = true;
            unset($left[$card['key']]);
        }
        return $ordered;
    }

    private static function steps(array $steps): array
    {
        $steps = array_values(array_filter($steps, fn($step) => is_array($step) && trim((string)($step['step_description'] ?? '')) !== ''));
        usort($steps, fn($a, $b) => (int)($a['step_number'] ?? 0) <=> (int)($b['step_number'] ?? 0));
        return array_map(fn($step) => trim((string)$step['step_description']), $steps);
    }

    /**
     * A step as parts: text (['t' => …]) and amounts of weight or volume (['q' => …], already multiplied by $ratio). « 500 g »,
     * « 1,5 kg », « 1 000 ml », « 200 à 250 g » (both ends) are amounts; « 150 °C », « 35 % », « 3 œufs », « 12 min » stay text. The space
     * before the unit becomes a no-break space so the number keeps its unit on the same line.
     *
     * An amount for one unit stays as written: « 25g/pc », « 50 g de ganache par bûche », « chaque bol de 250g » (see perUnit()).
     *
     * @return list<array{t:string}|array{q:float}>
     */
    public static function amounts(string $step, ?float $ratio): array
    {
        if ($ratio === null) return [['t' => $step]];
        $number = '\d{1,3}(?:[ \x{00A0}\x{202F}]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?';
        $unit = 'mg|g|gr|grammes?|grams?|gramów|gramy|dag|kg|kilos?|ml|cl|dl|l|litres?|liters?|litry|litrów';
        $pattern = "/(?<![\\p{L}\\d.,])($number)(?:(\\s*(?:-|–|à|do|to)\\s*)($number))?(\\s*)($unit)(?![\\p{L}\\d])/iu";
        if (!preg_match_all($pattern, $step, $matches, PREG_SET_ORDER | PREG_OFFSET_CAPTURE)) return [['t' => $step]];
        $value = fn(string $text) => (float)str_replace(',', '.', preg_replace('/[ \x{00A0}\x{202F}]/u', '', $text));
        $parts = [];
        $at = 0;
        foreach ($matches as $match) {
            if (self::perUnit($step, $match[0][1], $match[0][1] + strlen($match[0][0]))) continue;
            if ($match[0][1] > $at) $parts[] = ['t' => substr($step, $at, $match[0][1] - $at)];
            $parts[] = ['q' => $value($match[1][0]) * $ratio];
            if (isset($match[3]) && $match[3][1] >= 0 && $match[3][0] !== '') {
                $parts[] = ['t' => $match[2][0]];
                $parts[] = ['q' => $value($match[3][0]) * $ratio];
            }
            $parts[] = ['t' => ($match[4][0] === '' ? '' : "\u{00A0}") . $match[5][0]];
            $at = $match[0][1] + strlen($match[0][0]);
        }
        if ($at < strlen($step)) $parts[] = ['t' => substr($step, $at)];
        return $parts;
    }

    /**
     * Whether the amount at bytes [$start, $end) is for one unit rather than the batch: « /pc » or « /szt » right after it, or, in
     * the same sentence or parentheses, « par … » / « per … » / « na … » after it, or « chaque » / « each » / « każd… » around it.
     */
    private static function perUnit(string $step, int $start, int $end): bool
    {
        $before = substr($step, 0, $start);
        $before = substr($before, max((int)strrpos($before, '.'), (int)strrpos($before, ';'), (int)strrpos($before, '('), (int)strrpos($before, ')'), (int)strrpos($before, "\n")));
        $after = substr($step, $end);
        $after = preg_split('/[.;()\n]/u', $after, 2)[0] ?? '';
        return preg_match('~^\s*/~u', $after)
            || preg_match('/\b(?:par|per|na)\s+\p{L}/iu', $after)
            || preg_match('/\b(?:chaque|each|ka[żz]d\p{L}*)\b/iu', $before . $after);
    }

    private static function photos(array $photos): array
    {
        $urls = [];
        foreach (['main_photo', 'photo_1', 'photo_2', 'photo_3'] as $slot) {
            $path = $photos[$slot] ?? $photos[$slot . '_path'] ?? null;
            if (is_string($path) && $path !== '') $urls[] = str_starts_with($path, 'r2://') && defined('SHARED_FILES_URL') ? rtrim(SHARED_FILES_URL, '/') . '/' . ltrim(substr($path, 5), '/') : $path;
        }
        return array_values(array_unique($urls));
    }

    private static function competences(array $sheet): array
    {
        $list = is_array($sheet['competences'] ?? null) && $sheet['competences'] ? $sheet['competences'] : (array)($sheet['object']['required_competences'] ?? []);
        return array_values(array_unique(array_filter(array_map(fn($competence) => is_array($competence) ? trim((string)($competence['name'] ?? '')) : '', $list))));
    }

    /** « 5 min », « 12 h », « 1 h 30 », « 22 s ». */
    public static function duration(int $seconds): string
    {
        if ($seconds <= 0) return '';
        if ($seconds < 60) return $seconds . ' s';
        $minutes = (int)round($seconds / 60);
        if ($minutes < 60) return $minutes . ' min';
        $hours = intdiv($minutes, 60);
        $rest = $minutes % 60;
        return $hours . ' h' . ($rest ? ' ' . str_pad((string)$rest, 2, '0', STR_PAD_LEFT) : '');
    }
}
