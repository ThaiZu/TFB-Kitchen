<?php
namespace App\Kitchen\app\Services\Vente;

/**
 * Les promotions « X achetés, Y offerts » d'une commande : ce qu'il manque, et ce que le client paie.
 *
 * Les règles et les prix viennent du calcul de panier de TF Buddy. `less` refait le même calcul,
 * seulement quand TF Buddy refuse de chiffrer un produit qui n'est pas sur le webshop.
 * Une clé de ligne est « produit » ou « produit:portion ».
 */
class VenteCart
{
    public static function key(int $id, ?int $part): string { return $part ? "$id:$part" : (string)$id; }

    /** Les produits à chiffrer pour que chaque promotion montre sa règle complète et le prix de ses portions. */
    public static function probe(array $quote, bool $options = true): array
    {
        $lines = [];
        foreach (is_array($quote['promotion_suggestions'] ?? null) ? $quote['promotion_suggestions'] : [] as $s) {
            foreach ([...(array)($s['items'] ?? []), ...($options ? (array)($s['reward_options'] ?? []) : [])] as $i) {
                if (!is_array($i) || (int)($i['id_product'] ?? 0) < 1) continue;
                $part = (int)($i['id_product_portion'] ?? 0) ?: null;
                $key = self::key((int)$i['id_product'], $part);
                $lines[$key] = ['id' => (int)$i['id_product'], 'part' => $part, 'q' => max($lines[$key]['q'] ?? 1, (int)ceil((float)($i['quantity'] ?? 1)))];
            }
        }
        return array_values($lines);
    }

    /**
     * @param array $first la réponse avec les suggestions, $full celle de `probe`
     * `blind` : les promotions sans règle lisible, chacune en groupes de produits à avoir tous dans la commande.
     * `min` : une promotion au moins demande un achat minimum, il faut donc chiffrer toute la commande.
     *
     * @return array{rules:array[],parts:array,touch:int[],blind:array[],min:bool}
     */
    public static function rules(array $first, array $full, array $catalog): array
    {
        $parts = $snaps = $rules = $touch = $blind = [];
        $min = false;
        foreach ((array)($full['items'] ?? []) as $i) {
            $part = (int)($i['id_product_portion'] ?? 0);
            if ($part && (float)($i['unit_gross_price'] ?? 0) > 0) $parts[self::key((int)$i['id_product'], $part)] = ['id' => (int)$i['id_product'], 'part' => $part, 'type' => (string)($i['product_portion_type'] ?? ''), 'price' => round((float)$i['unit_gross_price'], 2)];
        }
        foreach ((array)($full['applied_promotions'] ?? []) as $a) if (is_array($a['promotion_snapshot'] ?? null)) $snaps[(int)$a['id_promotion']] = $a['promotion_snapshot'];
        foreach ((array)($first['promotion_suggestions'] ?? []) as $s) {
            $ids = array_values(array_unique(array_map(static fn($i) => (int)($i['id_product'] ?? 0), [...(array)($s['items'] ?? []), ...(array)($s['reward_options'] ?? [])])));
            $snap = $snaps[(int)($s['id_promotion'] ?? 0)] ?? null;
            $rule = $snap ? self::rule($snap, $parts, $catalog) : null;
            $min = $min || (float)($s['minimum_receipt_gross'] ?? $snap['minimum_receipt_gross'] ?? 0) > 0;
            if ($rule === null) {
                foreach (['trigger', 'reward'] as $side) if (is_array($snap[$side] ?? null)) array_push($ids, ...array_map('intval', self::members($snap[$side], $parts, $catalog)));
                foreach ($ids as $id) $touch[$id] = true;
                if ($ids && (!$snap || self::holds($snap, null))) $blind[] = ($s['promotion_type'] ?? '') === 'BUNDLE' ? array_map(static fn($id) => [$id], $ids) : [array_values(array_unique($ids))];
                continue;
            }
            foreach ($ids as $id) $touch[$id] = true;
            $rules[] = $rule;
            foreach ([...$rule['buy'], ...$rule['get']] as $key) $touch[(int)$key] = true;
        }
        unset($touch[0]);
        return ['rules' => $rules, 'parts' => $parts, 'touch' => array_keys($touch), 'blind' => $blind, 'min' => $min];
    }

    /** @return array|null null = une forme de promotion que la jauge ne sait pas montrer sans se tromper */
    public static function rule(array $p, array $parts, array $catalog): ?array
    {
        $t = $p['trigger'] ?? null;
        $r = $p['reward'] ?? null;
        if (!is_array($t) || !is_array($r) || ($p['promotion_type'] ?? '') !== 'BUY_X_GET_Y' || ($t['quantity_unit'] ?? '') !== 'ITEM' || !self::holds($p, null)
            || ($r['delivery_mode'] ?? 'IMMEDIATE') !== 'IMMEDIATE' || ($r['selection_strategy'] ?? '') !== 'CHEAPEST' || !in_array($r['type'] ?? '', ['FREE', 'FIXED_PRICE'], true)) return null;
        $x = (float)($t['quantity'] ?? 0);
        $y = (float)($r['quantity'] ?? 0);
        if ($x < 1 || $y < 1 || $x !== floor($x) || $y !== floor($y) || $x + $y > 60 || $r['type'] === 'FIXED_PRICE' && ($y > 1 || !is_numeric($r['value'] ?? null))) return null;
        $buy = self::members($t, $parts, $catalog);
        $get = self::members($r, $parts, $catalog);
        $same = $buy === $get;
        if (!$buy || !$get || !$same && array_intersect($buy, $get)) return null;
        $max = is_numeric($p['max_applications_per_transaction'] ?? null) ? (int)$p['max_applications_per_transaction'] : null;
        return ['id' => (int)$p['id'], 'name' => trim((string)($p['name'] ?? '')), 'x' => (int)$x, 'y' => (int)$y, 'type' => $r['type'], 'value' => $r['type'] === 'FREE' ? 0.0 : round((float)$r['value'], 2),
            'max' => empty($p['is_repeatable']) ? 1 : $max, 'min' => (float)($p['minimum_receipt_gross'] ?? 0),
            'from' => substr((string)($p['valid_from'] ?? ''), 0, 10), 'to' => substr((string)($p['valid_to'] ?? ''), 0, 10), 'same' => $same, 'buy' => $buy, 'get' => $get];
    }

    /** Vaut pour ce jour de retrait. Une promotion à heures fixes ou réservée au webshop ne vaut pas pour une commande au comptoir. */
    public static function holds(array $p, ?string $date): bool
    {
        if (!empty($p['schedule']) || !in_array($p['activation_mode'] ?? 'AUTOMATIC', ['AUTOMATIC', null], true) || ($p['sales_channel_scope'] ?? null) === 'WEB_SHOP') return false;
        $from = substr((string)($p['valid_from'] ?? ''), 0, 10);
        $to = substr((string)($p['valid_to'] ?? ''), 0, 10);
        return $date === null || ($from === '' || $date >= $from) && ($to === '' || $date <= $to);
    }

    /** @return string[] les clés des produits visés, triées */
    private static function members(array $target, array $parts, array $catalog): array
    {
        $id = static fn($v): int => (int)(is_array($v) ? $v['id_product'] ?? $v['id'] ?? 0 : $v);
        $out = array_map($id, [...(array)($target['excluded_product_ids'] ?? []), ...(array)($target['excluded_products'] ?? []), ...(array)($target['excluded_product_targets'] ?? [])]);
        $keys = [];
        foreach ((array)($target['products'] ?? []) as $p) if (is_array($p)) $keys[] = self::key($id($p), (int)($p['id_product_portion'] ?? 0) ?: null);
        if (!$keys) foreach ((array)($target['product_ids'] ?? []) as $p) $keys[] = self::key($id($p), null);
        $scopes = array_column((array)($target['category_targets'] ?? []), 'portion_scope', 'id_category');
        foreach ($catalog as $p) {
            $scope = $scopes[$p['id_cat']] ?? null;
            if ($scope === null) continue;
            if (!isset(VenteService::PORTIONS[$scope])) $keys[] = (string)$p['id'];
            foreach ($parts as $key => $part) if ($part['id'] === $p['id'] && in_array($scope, ['ANY', $part['type']], true)) $keys[] = (string)$key;
        }
        $keys = array_values(array_unique(array_filter($keys, static fn($k) => (int)$k > 0 && !in_array((int)$k, $out, true))));
        sort($keys, SORT_STRING);
        return $keys;
    }

    /**
     * La remise de chaque ligne selon un calcul de TF Buddy. Une ligne porte `key`, `q`, `price`.
     *
     * @return array<string,float>|null null = réponse illisible ou pas pour ces lignes
     */
    public static function read(mixed $quote, array $lines, string $date, array $rules = []): ?array
    {
        if (!is_array($quote) || !is_array($quote['items'] ?? null) || !is_array($quote['applied_promotions'] ?? null)) return null;
        $items = array_column($quote['items'], null, 'line_key');
        $less = $lost = [];
        foreach ($lines as $n => $line) {
            if (abs((float)($items["l$n"]['quantity'] ?? 0) - $line['q']) > 0.0001) return null;
            $less[$line['key']] = 0.0;
        }
        foreach ($quote['applied_promotions'] as $a) {
            if (!is_array($a['promotion_snapshot'] ?? null) || !is_array($a['items'] ?? null)) return null;
            $holds = self::holds($a['promotion_snapshot'], $date);
            foreach ($a['items'] as $i) {
                $line = $lines[(int)substr((string)($i['line_key'] ?? ''), 1)] ?? null;
                if ($line === null || !is_numeric($i['discount_value'] ?? null)) return null;
                if ($holds) $less[$line['key']] = round($less[$line['key']] + (float)$i['discount_value'], 2);
                else $lost[] = $line['key'];
            }
        }
        // Une promotion qui ne vaut pas ce jour-là a pris ces articles : celle qui vaut est recalculée.
        if ($lost) {
            $mine = self::less($rules, $lines, $date);
            foreach ($rules as $r) if (array_intersect($lost, $keys = [...$r['buy'], ...$r['get']])) foreach (array_intersect(array_keys($less), $keys) as $key) $less[$key] = $mine[$key];
        }
        foreach ($lines as $line) if ($less[$line['key']] < 0 || $less[$line['key']] > $line['price'] * $line['q'] + 0.004) return null;
        return $less;
    }

    /** Le même calcul, à partir des règles : les moins chers du lot sont offerts. Un article ne sert qu'une fois. */
    public static function less(array $rules, array $lines, string $date): array
    {
        $less = array_fill_keys(array_column($lines, 'key'), 0.0);
        $used = [];
        $sum = array_sum(array_map(static fn($l) => $l['price'] * $l['q'], $lines));
        foreach ($rules as $r) {
            if (($r['from'] !== '' && $date < $r['from']) || ($r['to'] !== '' && $date > $r['to']) || $sum < $r['min']) continue;
            $in = static fn(array $keys) => array_values(array_filter($lines, static fn($l) => in_array($l['key'], $keys, true) && !isset($used[$l['key']])));
            $get = $in($r['get']);
            $n = array_sum(array_column($in($r['buy']), 'q'));
            $times = $r['same'] ? intdiv($n, $r['x'] + $r['y']) : min(intdiv($n, $r['x']), intdiv(array_sum(array_column($get, 'q')), $r['y']));
            if ($r['max'] !== null) $times = min($times, $r['max']);
            if ($times < 1) continue;
            foreach ([...$r['buy'], ...$r['get']] as $key) $used[$key] = true;
            usort($get, static fn($a, $b) => $a['price'] <=> $b['price']);
            $left = $times * $r['y'];
            foreach ($get as $l) {
                $take = min($left, $l['q']);
                $less[$l['key']] = round($take * max(0, $l['price'] - $r['value']), 2);
                if (($left -= $take) < 1) break;
            }
        }
        return $less;
    }
}
