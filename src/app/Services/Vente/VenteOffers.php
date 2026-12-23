<?php
namespace App\Kitchen\app\Services\Vente;

/**
 * Période de vente, promotions et bundles d'un produit.
 *
 * L'API ne décrit pas la réponse des promotions : on lit les noms de champs de
 * ses formulaires, et tout ce qu'on ne comprend pas compte comme « à vérifier »,
 * jamais comme « pas de promotion ».
 */
final class VenteOffers
{
    /**
     * @param array $periods availability_periods du produit
     * @return array<array{name:string,on:bool,from:?string,to:?string}> from/to en MM-JJ, null = pas de dates à montrer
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
            } else {
                $on = $from <= $to ? $now >= $from && $now <= $to : $now >= $from || $now <= $to;
                $length = ((int)strtotime("2001-$to 12:00") - (int)strtotime("2001-$from 12:00")) / 86400;
                $dates = $from !== $to && round($length < 0 ? $length + 365 : $length) < 360;
            }
            // Les noms commencent souvent par un dessin.
            $name = trim(preg_replace('/^[^\p{L}\p{N}]+/u', '', (string)($p['name'] ?? '')));
            $rows[] = ['name' => $name, 'on' => $on, 'from' => $dates ? $from : null, 'to' => $dates ? $to : null];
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

        $price = $promotion['bundle_promotion']['bundle_price'] ?? $promotion['bundle_price'] ?? null;
        $with = [];
        foreach (is_array($promotion['items'] ?? null) ? $promotion['items'] : [] as $item) {
            $id = (int)($item['id_product'] ?? 0);
            if ($id > 0) $with[] = ['id' => $id, 'q' => (float)($item['quantity'] ?? 1)];
        }
        $type = strtoupper((string)($promotion['discount_type'] ?? ''));
        $value = $promotion['discount_value'] ?? null;
        return [
            'name' => trim((string)($promotion['name'] ?? '')),
            'price' => is_numeric($price) ? round((float)$price, 2) : null,
            'off' => is_numeric($value) && in_array($type, ['PERCENTAGE_DISCOUNT', 'FIXED_AMOUNT_DISCOUNT', 'FIXED_PRICE'], true) ? [$type, (float)$value] : null,
            'hours' => $hours, 'with' => $with,
        ];
    }

    /** @return array{0:array[],1:int[],2:bool} promotions lisibles, promotions à relire une par une, tout compris ? */
    public static function read(mixed $data, int $shop, \DateTimeImmutable $now): array
    {
        $items = self::items($data);
        if ($items === null) return [[], [], false];
        [$good, $again, $sure] = [[], [], true];
        foreach ($items as $item) {
            // Aucun produit ne porte le numéro 0 : null veut donc dire « cible inconnue ».
            if (self::row($item, 0, 0, $shop, $now) !== null) { $good[] = $item; continue; }
            $id = (int)($item['id'] ?? $item['id_promotion'] ?? 0);
            if ($id > 0) $again[] = $id; else $sure = false;
        }
        return [$good, $again, $sure];
    }

    /** @return array{rows:array[],sure:bool} */
    public static function forProduct(array $box, int $product, int $category, int $shop, \DateTimeImmutable $now): array
    {
        $rows = array_map(static fn($item) => self::row($item, $product, $category, $shop, $now), $box['items']);
        return ['rows' => array_values(array_filter($rows)), 'sure' => $box['sure'] && !in_array(null, $rows, true)];
    }
}
