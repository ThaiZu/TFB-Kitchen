<?php
namespace App\Kitchen\app\Services\Vente;

/**
 * Période de vente, promotions et bundles d'un produit.
 *
 * Les promotions viennent du calcul de panier du webshop, le même qui fait le prix
 * du client. Ce qu'on ne comprend pas compte comme « à vérifier », jamais comme
 * « pas de promotion ».
 */
final class VenteOffers
{
    /**
     * @param array $periods availability_periods du produit
     * @return array<array{name:string,on:bool,from:?string,to:?string,next:?string}> from/to en MM-JJ, null = pas de dates à montrer ; next = AAAA-MM-JJ, le prochain début
     */
    public static function periods(array $periods, string $today): array
    {
        $rows = [];
        foreach ($periods as $p) {
            if (!is_array($p) || empty($p['is_active'])) continue;
            $start = substr((string)($p['start_date'] ?? ''), 0, 10);
            $end = substr((string)($p['end_date'] ?? ''), 0, 10);
            if (!preg_match('/^\d{4}-\d\d-\d\d$/', $start) || !preg_match('/^\d{4}-\d\d-\d\d$/', $end)) continue;
            [$from, $to, $now] = [substr($start, 5), substr($end, 5), substr($today, 5)];
            if (empty($p['is_recurring'])) {
                $on = $today >= $start && $today <= $end;
                // Sur plus d'un an, « du 17 mars au 17 mars » ne veut rien dire.
                $dates = (strtotime($end) - strtotime($start)) < 360 * 86400;
                $next = $start > $today ? $start : null;
            } else {
                $on = $from <= $to ? $now >= $from && $now <= $to : $now >= $from || $now <= $to;
                $length = ((int)strtotime("2001-$to 12:00") - (int)strtotime("2001-$from 12:00")) / 86400;
                $dates = $from !== $to && round($length < 0 ? $length + 365 : $length) < 360;
                $next = ((int)substr($today, 0, 4) + ($from > $now ? 0 : 1)) . '-' . $from;
            }
            // Les noms commencent souvent par un dessin.
            $name = trim(preg_replace('/^[^\p{L}\p{N}]+/u', '', (string)($p['name'] ?? '')));
            $rows[] = ['name' => $name, 'on' => $on, 'from' => $dates ? $from : null, 'to' => $dates ? $to : null, 'next' => $on ? null : $next];
        }
        usort($rows, static fn($a, $b) => $b['on'] <=> $a['on']);
        return $rows;
    }

    /** @return array[]|null les promotions d'une réponse, null si elle n'a pas la forme attendue ou n'est pas entière */
    public static function items(mixed $data): ?array
    {
        $total = 0;
        for ($depth = 0; is_array($data) && !array_is_list($data) && $depth < 3; $depth++) {
            $page = is_array($data['pagination'] ?? null) ? $data['pagination'] : (is_array($data['meta'] ?? null) ? $data['meta'] : $data);
            foreach (['pages', 'total_pages', 'last_page'] as $key) if ((int)($page[$key] ?? 1) > 1) return null;
            $total = max($total, (int)($page['total'] ?? 0));
            $data = $data['items'] ?? $data['data'] ?? null;
        }
        if (!is_array($data) || !array_is_list($data) || $total > count($data) || count($data) >= 200) return null;
        foreach ($data as $row) if (!is_array($row)) return null;
        return $data;
    }

    /** Les produits et catégories visés, où qu'ils soient dans la promotion. « unclear » : une partie n'est pas lisible. */
    public static function targets(array $promotion): array
    {
        $found = ['products' => [], 'categories' => [], 'not_products' => [], 'not_categories' => [], 'unclear' => false];
        $number = static fn($v) => is_numeric($v) && (int)$v > 0 ? (int)$v : null;
        $walk = static function (array $node, bool $not) use (&$walk, &$found, $number) {
            // Une ligne qui nomme son produit ne parle que de lui, pas de toute sa catégorie.
            foreach (['products' => ['id_product', 'product_id'], 'categories' => ['id_category', 'category_id']] as $kind => $keys) {
                foreach ($keys as $key) if (($id = $number($node[$key] ?? null)) !== null) { $found[($not ? 'not_' : '') . $kind][] = $id; return; }
            }
            foreach ($node as $key => $value) {
                if (!is_array($value) || !$value) continue;
                $name = strtolower((string)$key);
                $out = $not || str_contains($name, 'exclu');
                if (!preg_match('/(^|_)(product|categor)(s|y|ies)?(_ids)?$/', $name, $m)) { $walk($value, $out); continue; }
                $kind = $m[2] === 'product' ? 'products' : 'categories';
                foreach (isset($value['id']) || isset($value['id_product']) || isset($value['id_category']) ? [$value] : $value as $one) {
                    $id = $number(is_array($one) ? ($kind === 'products' ? $one['id_product'] ?? $one['product_id'] ?? $one['id'] ?? null : $one['id_category'] ?? $one['category_id'] ?? $one['id'] ?? null) : $one);
                    if ($id === null) $found['unclear'] = true; else $found[($out ? 'not_' : '') . $kind][] = $id;
                }
            }
        };
        $walk($promotion, false);
        return $found;
    }

    /**
     * @return array|false|null la ligne à montrer, false = ne concerne pas ce produit aujourd'hui, null = pas compris
     */
    public static function row(array $promotion, int $product, int $category, int $shop, \DateTimeImmutable $now): array|false|null
    {
        $status = strtoupper((string)($promotion['status'] ?? 'ACTIVE'));
        if (in_array($status, ['DRAFT', 'INACTIVE', 'PAUSED', 'EXPIRED', 'ENDED', 'ARCHIVED', 'DELETED'], true)) return false;
        if ($status !== 'ACTIVE') return null;
        // Avec un bon seulement : la vendeuse ne peut pas la promettre à tout le monde.
        if (strtoupper((string)($promotion['activation_mode'] ?? '')) === 'VOUCHER_ONLY') return false;
        $stamp = $now->format('Y-m-d H:i:s');
        $from = (string)($promotion['valid_from'] ?? '');
        $to = (string)($promotion['valid_to'] ?? '');
        if ($from !== '' && str_replace('T', ' ', $from) > $stamp) return false;
        if ($to !== '' && (strlen($to) === 10 ? "$to 23:59:59" : str_replace('T', ' ', $to)) < $stamp) return false;
        $shops = $promotion['shop_ids'] ?? null;
        if (is_array($shops) && $shops && strtoupper((string)($promotion['shop_scope_type'] ?? '')) === 'SELECTED_SHOPS'
            && array_filter($shops, 'is_numeric') === $shops && !in_array($shop, array_map('intval', $shops), true)) return false;

        $target = self::targets($promotion);
        if ($target['unclear'] || (!$target['products'] && !$target['categories'])) return null;
        if (in_array($product, $target['not_products'], true) || in_array($category, $target['not_categories'], true)) return false;
        if (!in_array($product, $target['products'], true) && !in_array($category, $target['categories'], true)) return false;

        $hours = [];
        $schedule = is_array($promotion['schedule'] ?? null) ? $promotion['schedule'] : [];
        foreach ($schedule as $slot) {
            // De 1 (lundi) à 7. Un 0 peut vouloir dire dimanche ou autre chose : à vérifier.
            if (!is_array($slot) || !in_array((string)($slot['day_of_week'] ?? ''), ['1', '2', '3', '4', '5', '6', '7'], true)) return null;
            if ((int)$slot['day_of_week'] === (int)$now->format('N')) $hours[] = [substr((string)($slot['time_from'] ?? ''), 0, 5), substr((string)($slot['time_to'] ?? ''), 0, 5)];
        }
        if ($schedule && !$hours) return false;

        $type = strtoupper((string)($promotion['discount_type'] ?? ''));
        $value = $promotion['discount_value'] ?? null;
        return [
            'id' => (int)($promotion['id'] ?? $promotion['id_promotion'] ?? 0), 'name' => trim((string)($promotion['name'] ?? '')),
            'off' => is_numeric($value) && in_array($type, ['PERCENTAGE_DISCOUNT', 'FIXED_AMOUNT_DISCOUNT', 'FIXED_PRICE'], true) ? [$type, (float)$value] : null,
            'hours' => $hours,
        ];
    }

    /**
     * Les promotions du magasin, lues dans la réponse du calcul de panier.
     *
     * @return array[]|null null = réponse illisible
     */
    public static function suggestions(mixed $quote): ?array
    {
        if (!is_array($quote) || !is_array($quote['promotion_suggestions'] ?? null)) return null;
        $number = static fn($v) => is_numeric($v) ? round((float)$v, 2) : null;
        $rows = [];
        foreach ([...$quote['promotion_suggestions'], ...(is_array($quote['bundle_suggestions'] ?? null) ? $quote['bundle_suggestions'] : [])] as $s) {
            if (!is_array($s) || !is_array($s['items'] ?? null) || !$s['items']) return null;
            $id = (int)($s['id_promotion'] ?? 0);
            $items = [];
            foreach ($s['items'] as $item) {
                $q = (float)($item['quantity'] ?? 1);
                // Combien de ces pièces sont la récompense : 1 sur 5 pour « 4+1 ».
                $extra = ($item['role'] ?? '') === 'reward' ? $q : (float)($item['reward_quantity'] ?? 0);
                $items[] = ['id' => (int)($item['id_product'] ?? 0), 'name' => trim((string)($item['product_name'] ?? '')), 'q' => $q, 'extra' => $extra <= $q ? $extra : 0.0, 'part' => (string)($item['product_portion_type'] ?? '')];
            }
            $options = array_map(static fn($o) => (int)($o['id_product'] ?? 0), is_array($s['reward_options'] ?? null) ? $s['reward_options'] : []);
            $pay = $number($s['promotion_total_gross_after_discount'] ?? $s['total_gross_after_discount'] ?? null);
            $less = $number($s['discount_total'] ?? null);
            $rows[$id ?: 'x' . count($rows)] = [
                'id' => $id, 'name' => trim((string)($s['name'] ?? '')), 'items' => $items,
                'products' => array_values(array_unique(array_filter([...array_column($items, 'id'), ...$options]))),
                'bundle' => str_contains(strtoupper((string)($s['promotion_type'] ?? '')), 'BUNDLE') || is_numeric($s['bundle_price'] ?? null),
                'pay' => $pay, 'full' => $pay !== null && $less > 0 ? round($pay + $less, 2) : null, 'min' => (float)($s['minimum_receipt_gross'] ?? 0),
                'gift' => is_string($s['reward']['type'] ?? null) ? [$s['reward']['type'], $number($s['reward']['value'] ?? null)] : null,
            ];
        }
        return array_values($rows);
    }

    /** Une promotion du webshop, pour la fiche. Le prix n'est montré que si l'exemple calculé porte sur ce produit. */
    public static function deal(array $s, int $product): array
    {
        $own = in_array($product, array_column($s['items'], 'id'), true) && $s['full'] !== null;
        return ['id' => $s['id'], 'name' => $s['name'], 'lot' => self::lot($s), 'off' => null, 'hours' => [], 'min' => $s['min'] ?: null,
            'deal' => $own ? ['items' => $s['items'], 'pay' => $s['pay'], 'full' => $s['full'], 'gift' => $s['gift']] : null];
    }

    /**
     * « 5 pour le prix de 4 » : seulement si le prix demandé est bien celui de 4.
     *
     * @return array{0:float,1:float,2:string}|null combien on en prend, combien on en paie, la portion
     */
    private static function lot(array $s): ?array
    {
        [$i, $gift] = [$s['items'][0], $s['gift'] ?? ['', null]];
        $paid = $i['q'] - $i['extra'];
        $free = $gift[0] === 'FREE' || ($gift[0] === 'PERCENTAGE_DISCOUNT' && $gift[1] === 100.0);
        if (count($s['items']) > 1 || $i['extra'] <= 0 || $paid <= 0 || !$free || $s['full'] === null || abs($s['full'] * $paid / $i['q'] - $s['pay']) >= .005) return null;
        return [$i['q'], $paid, $i['part']];
    }

    /** La même promotion, pour la liste : son nom et ce que le client gagne. null = on ne sait pas combien. */
    public static function brief(array $row): array
    {
        $deal = $row['deal'] ?? null;
        return ['name' => $row['name'], 'lot' => $row['lot'] ?? null, 'off' => $deal ? ['FIXED_AMOUNT_DISCOUNT', round($deal['full'] - $deal['pay'], 2)] : $row['off']];
    }

    /** @return array{rows:array[],sure:bool} */
    public static function forProduct(array $box, int $product, int $category, int $shop, \DateTimeImmutable $now): array
    {
        $rows = array_map(static fn($item) => self::row($item, $product, $category, $shop, $now), $box['items']);
        return ['rows' => array_values(array_filter($rows)), 'sure' => $box['sure'] && !in_array(null, $rows, true)];
    }
}
