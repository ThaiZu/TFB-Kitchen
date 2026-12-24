<?php
/**
 * Le bouchon de tools/mock-api, plus ce que le module Vente demande.
 * Données inventées. L'état (stock, commandes) vit dans VENTE_MOCK_STATE.
 *   php -S 127.0.0.1:8081 tools/mock-api/vente.php
 */
$path = '/' . trim(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?? '', '/');
$verb = $_SERVER['REQUEST_METHOD'];
$today = date('Y-m-d');
$nl = str_starts_with(strtolower($_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? ''), 'nl');
$file = getenv('VENTE_MOCK_STATE') ?: sys_get_temp_dir() . '/vente-mock.json';
$db = is_file($file) ? json_decode(file_get_contents($file), true) : ['rev' => 3, 'stock' => [], 'orders' => [], 'clients' => [], 'photos' => [], 'posts' => [], 'fail' => ''];
$in = json_decode(file_get_contents('php://input') ?: '', true) ?? [];
$was = $db['shop'] ?? null;
if (preg_match('#^/shops/(\d+)/#', $path, $m)) $db['shop'] = (int)$m[1];
$shop = $db['shop'] ?? 1;
$save = static function () use (&$db, $file) { file_put_contents($file, json_encode($db), LOCK_EX); };
$out = static function ($data, int $code = 200): never { http_response_code($code); header('Content-Type: application/json; charset=utf-8'); echo json_encode($data, JSON_UNESCAPED_UNICODE); exit; };
$is = static fn(string $method, string $re) => $verb === $method && preg_match("#^$re$#", $path);

if ($verb !== 'GET' && !str_contains($path, 'verify-pin') && !str_contains($path, 'photos') && !str_contains($path, 'quote') && !str_contains($path, 'preview')) { $db['posts'][] = [$verb, $path, $in]; $save(); }
if ($is('GET', '/shops/\d+/business-clock')) $out(['shop_id' => $shop, 'today' => $today, 'timezone' => 'Europe/Brussels']);
if ($is('POST', '/kitchen/employees/verify-pin')) ($in['pin'] ?? '') === '1234' ? $out(['success' => true, 'name' => 'Nora Test']) : $out(['description' => 'invalid_pin'], 422);
if ($is('GET', '/shops/\d+/production-day/sectors')) $out(['items' => [['id' => 1, 'name' => $nl ? 'Broodatelier' : 'Atelier pain'], ['id' => 2, 'name' => $nl ? 'Gebaksatelier' : 'Atelier pâtisserie']]]);

$catalog = [
    [1, 'Croissant', 'Croissant', 'Viennoiserie', '2.10', ['cereals_gluten', 'milk', 'eggs'], 'Ingrédients: Farine de blé, Beurre, Crème pâtissière (Lait, Œufs, Sucre (Blanc)), Décor 2,5CM.', 14],
    [2, 'Pain au chocolat', 'Chocoladebroodje', 'Viennoiserie', '2.40', ['cereals_gluten', 'milk'], 'Farine de BLÉ, BEURRE, chocolat', 9],
    [3, 'Granola noisette', 'Granola hazelnoot', 'Épicerie', '6.90', ['cereals_gluten'], 'Flocons d’avoine, NOISETTES, miel', 6],
    [4, 'Tarte aux fraises', 'Aardbeientaart', 'Pâtisserie', '18.50', null, '', 2],
    [5, 'Menu du midi', 'Lunchmenu', 'Menus', '9.50', ['cereals_gluten'], '', 0],
    [6, 'Buffet de démonstration', 'Demobuffet', 'Traiteur', '0.00', null, '', 0],
];
if ($is('GET', '/shops/\d+/products/available')) {
    $web = str_contains($_GET['include'] ?? '', 'webshop');
    if ($db['fail'] === 'catalog' || $db['fail'] === 'webshop' && $web) $out(['description' => 'down'], 503);
    $names = ['cereals_gluten' => 'Céréales contenant du gluten', 'milk' => 'Lait', 'eggs' => 'Œufs'];
    $out(array_map(fn($p) => array_diff_key(['id' => $p[0], 'name' => $nl ? $p[2] : $p[1], 'base_name' => $p[1], 'category_name' => $p[3], 'id_category' => 1, 'sector_id' => 1, 'sector_name' => 'Atelier', 'is_active' => 1,
        'is_piece_based' => 1, 'is_divisible' => 0, 'single_weight' => 80, 'tax_val_perc' => 6, 'portion_price_gross' => $p[4], 'calculated_cost' => 'SECRET-COST', 'has_menu_options' => in_array($p[0], [1, 3, 5], true), 'webshop_active' => $p[0] === 4 || $p[0] === 6 ? 0 : 1, 'webshop_image' => $p[0] === 2 ? ['url' => 'http://' . $_SERVER['HTTP_HOST'] . '/photo.svg'] : null, 'base_category_name' => $p[0] === 5 ? 'Bundle' : $p[3],
        'availability_periods' => $p[0] === 6 ? [] : [['id' => 8, 'name' => $nl ? '🎄 Kerst' : '🎄 Noël', 'start_date' => '2025-10-18', 'end_date' => '2026-01-15', 'is_recurring' => 1, 'is_active' => 1], ['id' => 14, 'name' => '🥖 Gamme Standard', 'start_date' => '2000-01-01', 'end_date' => '2000-12-31', 'is_recurring' => $p[0] === 4 ? 0 : 1, 'is_active' => 1]],
        'shelf_life_category' => 'SSL', 'information_1' => $p[0] === 1 ? 'Croissant pur beurre, cuit chaque matin.' : null, 'information_2' => $p[0] === 1 ? 'Croissant met roomboter, elke ochtend gebakken.' : null,
        'main_photo_path' => $p[0] === 1 ? 'http://' . $_SERVER['HTTP_HOST'] . '/photo.svg' : null, 'webshop' => ['allergen_codes' => $p[5], 'ingredients' => $p[6]],
        'grouped_allergens' => implode(', ', array_map(static fn($c) => $names[$c], $p[5] ?? [])), 'label_ingredients' => $p[6]], $web ? [] : array_flip(['webshop', 'webshop_image', 'has_menu_options', 'information_1', 'information_2'])), $catalog));
}
// Ce que la caisse vend : 1 épuisé, 4 hors période, 5 pas ouvert dans ce magasin, 6 sans prix.
if ($is('GET', '/shops/\d+/products/sale-diagnostics')) {
    if ($db['fail'] === 'till') $out(['description' => 'TOKEN_MISSING'], 401);
    $why = [1 => ['STOCK_POSITIVE'], 4 => ['ACTIVE_PERIOD'], 5 => ['SHOP_SALE_ENABLED'], 6 => ['ACTIVE_PERIOD', 'PRICE_CONFIGURED']];
    $out(['status' => 'success', 'data' => ['products' => array_map(static fn($p) => ['id' => $p[0], 'name' => $p[1], 'category_name' => $p[3], 'available' => !isset($why[$p[0]]), 'reasons' => $why[$p[0]] ?? []], $catalog)]]);
}
if ($is('GET', '/shops/\d+/production-day')) {
    $reasons = [['key' => 'expiration', 'label' => 'Date dépassée'], ['key' => 'damage', 'label' => 'Abîmé'], ['key' => 'quality', 'label' => 'Qualité'], ['key' => 'tasting', 'label' => 'Dégustation'], ['key' => 'other_waste', 'label' => 'Autre']];
    $out(['sector_id' => null, 'sectors' => [], 'shop_id' => $shop, 'date' => $today, 'today' => $today, 'timezone' => 'Europe/Brussels', 'status' => $db['fail'] === 'closed' ? 'CLOSED' : 'OPEN', 'revision' => $db['rev'],
        'read_only' => false, 'opening' => [], 'closing' => null, 'previous_date' => null, 'wizard_version' => 2, 'opening_blocker' => null, 'stock_check' => null, 'production_issue' => null, 'late_closing' => false,
        'waste_reasons' => $reasons, 'products' => array_map(function ($p) use ($db, $nl) {
            $s = number_format($db['stock'][$p[0]] ?? $p[7], 4, '.', '');
            return ['id_product' => $p[0], 'name' => $nl ? $p[2] : $p[1], 'stock_quantity' => $s, 'in_stock' => $s, 'inventory_initialized_at' => '2026-01-01 06:00:00', 'last_movement_id' => (string)(20 + $db['rev']),
                'is_piece_based' => 1, 'is_divisible' => 0, 'unit' => 'piece', 'sector_id' => 1, 'sector_name' => 'Atelier', 'supported' => true, 'is_active' => 1, 'sale_enabled' => 1, 'shelf_life_category' => 'SSL',
                'is_mandatory_assortment' => false, 'category_id' => 1, 'category_name' => $p[3], 'category_groups' => [], 'webshop_image' => null];
        }, $catalog)]);
}
// Les promotions appliquées, comme les deux calculs de TF Buddy : 4+1 sur les pains (2 et 4), et sur les quarts (portion 31 du produit 3).
$quote = static function (array $lines) use ($catalog, $db): array {
    $least = $db['fail'] === 'min' ? 15 : null;
    $items = $applied = [];
    foreach ($lines as $l) { $part = $l['id_product_portion'] ?? null; $items[] = ['line_key' => $l['line_key'], 'id_product' => $l['id_product'], 'id_product_portion' => $part, 'product_portion_type' => $part ? 'ONE_QUARTER' : null, 'quantity' => $l['quantity'], 'unit_gross_price' => $part ? '1.90' : $catalog[$l['id_product'] - 1][4]]; }
    foreach ([[24, 'Pains au chocolat 4+1', [2, 4], null], [2, '4 Quarts + 1', [3], 31]] as [$id, $name, $ids, $part]) {
        $mine = array_values(array_filter($items, static fn($i) => in_array($i['id_product'], $ids, true) && $i['id_product_portion'] === $part));
        usort($mine, static fn($a, $b) => $a['unit_gross_price'] <=> $b['unit_gross_price']);
        if ($id === 24 && $least && array_sum(array_map(static fn($i) => $i['quantity'] * $i['unit_gross_price'], $items)) < $least) continue;
        if (($free = intdiv((int)array_sum(array_column($mine, 'quantity')), 5)) < 1) continue;
        $rows = [];
        foreach ($mine as $i) { $n = min($free, (int)$i['quantity']); $free -= $n; if ($n) $rows[] = ['line_key' => $i['line_key'], 'discount_value' => number_format($n * $i['unit_gross_price'], 2, '.', '')]; }
        $target = ['product_ids' => $ids, 'products' => array_map(static fn($p) => ['id' => $p, 'id_product' => $p, 'id_product_portion' => $part], $ids), 'category_targets' => []];
        $applied[] = ['id_promotion' => $id, 'items' => $rows, 'promotion_snapshot' => ['id' => $id, 'name' => $name, 'promotion_type' => 'BUY_X_GET_Y', 'schedule' => [], 'activation_mode' => 'AUTOMATIC', 'valid_from' => '2026-01-01 06:00:00', 'valid_to' => null, 'is_repeatable' => true, 'max_applications_per_transaction' => null, 'minimum_receipt_gross' => $id === 24 ? $least : null,
            'trigger' => ['quantity' => 4, 'quantity_unit' => 'ITEM'] + $target, 'reward' => ['quantity' => 1, 'type' => 'FREE', 'value' => null, 'delivery_mode' => 'IMMEDIATE', 'selection_strategy' => 'CHEAPEST'] + $target]];
    }
    return ['items' => $items, 'applied_promotions' => $applied];
};
// La caisse refuse, sauf quand le test le demande : on ne sait pas encore si une tablette y a droit.
if ($is('POST', '/pos/promotions/preview')) $db['fail'] === 'pos' ? $out($quote($in['products'])) : $out(['description' => 'forbidden'], 403);
// Comme le vrai calcul du webshop : toutes les promotions du magasin, avec un exemple pour le produit demandé.
if ($is('POST', '/webshop/cart/quote')) {
    $id = $in['products'][0]['id_product'] ?? 0;
    if ($db['fail'] === 'promo') $out(['description' => 'down'], 503);
    if (array_intersect(array_column($in['products'] ?? [], 'id_product'), [4, 6])) $out(['status' => 'error', 'description' => 'PRODUCT_NOT_AVAILABLE_IN_WEBSHOP'], 422);
    $item = static fn($n, $q, $free = 0) => ['id_product' => $n, 'product_name' => $catalog[$n - 1][1], 'quantity' => "$q.00000000", 'product_portion_type' => null, 'trigger_quantity' => (string)($q - $free), 'reward_quantity' => (string)$free];
    $part = ['id_product_portion' => 31, 'product_portion_type' => 'ONE_QUARTER'];
    $out(['success' => true] + $quote($in['products']) + ['bundle_suggestions' => [], 'promotion_suggestions' => [
        ...($db['fail'] === 'parts' ? [['id_promotion' => 2, 'name' => '4 Quarts + 1', 'promotion_type' => 'BUY_X_GET_Y', 'items' => [$part + $item(3, 5, 1)], 'reward_options' => [$part + $item(3, 1)]]] : []),
        ['id_promotion' => 24, 'name' => 'Pains au chocolat 4+1', 'promotion_type' => 'BUY_X_GET_Y', 'bundle_price' => null, 'minimum_receipt_gross' => $db['fail'] === 'min' ? '15.00' : null, 'promotion_total_gross_after_discount' => '9.60', 'discount_total' => '2.40', 'reward' => ['type' => 'FREE', 'quantity' => 1, 'value' => null], 'items' => [$item(2, $db['fail'] === 'min' ? 10 : 5, 1)], 'reward_options' => [$item(2, 1), $item(4, 1)]],
        ['id_promotion' => 3, 'name' => 'Petit-déjeuner', 'promotion_type' => 'BUNDLE', 'bundle_price' => '3.90', 'minimum_receipt_gross' => '10.00', 'promotion_total_gross_after_discount' => '3.90', 'discount_total' => '0.60', 'items' => [$item(1, 1), $item(2, 1)], 'reward_options' => []]]]);
}
if ($is('GET', '/shops/\d+/scheduled-product-discounts/active')) $db['fail'] === 'hours' ? $out(['description' => 'down'], 503) : $out(['status' => 'success', 'data' => [['id' => 9, 'name' => 'Fin de journée', 'discount_type' => 'PERCENTAGE_DISCOUNT', 'discount_value' => '20.00', 'reward_product_ids' => [1, 3], 'schedule' => array_map(fn($d) => ['day_of_week' => $d, 'time_from' => '17:00:00', 'time_to' => '19:00:00'], range(1, 7))]]]);
if ($is('POST', '/shops/\d+/production-day/photos')) { $db['photos'][$in['upload_id']] = $in['id_product']; $save(); $out(['id' => $in['upload_id']], 201); }
if ($verb === 'GET' && preg_match('#^/shops/\d+/production-day/photos/([a-f0-9]{32})$#', $path, $m)) isset($db['photos'][$m[1]]) ? $out(['url' => 'http://' . $_SERVER['HTTP_HOST'] . '/photo.svg']) : $out([], 404);
if ($path === '/photo.svg') { header('Content-Type: image/svg+xml'); exit('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"><path fill="#c58b45" d="M0 0h4v3H0z"/></svg>'); }
if ($is('POST', '/shops/\d+/production-day/adjust')) {
    $line = $in['lines'][0];
    if (isset($db['done'][$in['request_id']])) $out(['revision' => $db['rev']]);
    if ($db['fail'] === 'gone') { $db['stock'][$line['id_product']] = 0; $db['fail'] = ''; $db['rev']++; $save(); $out(['description' => 'KITCHEN_DAY_STATE_CHANGED'], 409); }
    if ($in['expected_revision'] !== $db['rev']) $out(['description' => 'KITCHEN_DAY_STATE_CHANGED'], 409);
    if (($db['photos'][$line['photo_ids'][0] ?? ''] ?? null) !== $line['id_product']) $out(['description' => 'KITCHEN_WASTE_PHOTO_INVALID'], 422);
    $db['stock'][$line['id_product']] = (float)$line['expected_stock'] - (float)$line['quantity'];
    $db['rev']++; $db['done'][$in['request_id']] = true;
    $lost = $db['fail'] === 'lost'; if ($lost) $db['fail'] = '';
    $save();
    $lost ? $out(['description' => 'timeout'], 504) : $out(['revision' => $db['rev']]);
}
$clients = [['id' => 71, 'is_b2b' => 0, 'name' => 'Emma', 'surname' => 'Exemple', 'phone' => '+32 470 00 00 01'], ['id' => 72, 'is_b2b' => 0, 'name' => 'Zoë', 'surname' => 'Voorbeeld', 'phone' => '0470 00 00 02'], ...$db['clients']];
if ($is('GET', '/shops/\d+/clients')) $out(($_GET['type'] ?? '') === 'b2b' ? [['id' => 90, 'is_b2b' => 1, 'company_name' => 'Bureau Fictif', 'phone' => '02 000 00 00']] : $clients);
if ($is('POST', '/shops/\d+/clients')) { $row = ['id' => 100 + count($db['clients']), 'is_b2b' => 0] + $in; $db['clients'][] = $row; $save(); $out(['success' => true, 'type' => 'b2c', 'client_created' => true, 'shop_assignment_created' => true, 'data' => $row], 201); }
$line = fn($p, $q, $name, $price) => ['id' => $p, 'id_product' => $p, 'name' => $name, 'quantity' => $q, 'unit_gross_price' => $price, 'total_gross_value_after_discount' => $q * $price, 'note' => ''];
$base = fn($id, $day, $time, $status, $client, $tx, $lines, $comment = '') => ['id' => $id, 'id_shop' => $shop, 'id_client' => $client['id'], 'id_transaction' => $tx, 'pick_up_datetime' => date('Y-m-d', strtotime("+$day day")) . " $time:00",
    'comment' => $comment, 'id_order_status' => 1, 'order_status' => $db['orders'][$id] ?? $status, 'client' => $client, 'products' => $lines];
$orders = [
    $base(501, 0, '09:30', 'completed', $clients[0], 88, [$line(1, 4, 'Croissant', 2.1), $line(2, 2, 'Pain au chocolat', 2.4)], 'Sans sac'),
    $base(502, 0, '11:00', 'new', $clients[1], null, [$line(4, 1, 'Tarte aux fraises', 18.5), ['id_product_portion' => 9, 'product_portion_type' => 'ONE_HALF'] + $line(7, 1, 'Quiche', 11.9)], 'TEST'),
    $base(503, 0, '08:15', 'picked_up', $clients[0], 87, [$line(1, 2, 'Croissant', 2.1)]),
    $base(504, 1, '10:00', 'new', $clients[1], null, [$line(2, 6, 'Pain au chocolat', 2.4)]),
    ['id_shop' => 999] + $base(505, 0, '10:00', 'new', $clients[0], null, [$line(1, 1, 'Croissant', 2.1)]),
];
if ($is('GET', '/shops/\d+/client-orders')) {
    if ($was !== $shop) $save();
    if ($db['fail'] === 'orders') $out(['description' => 'down'], 503);
    if ($db['fail'] === 'none') $out(['description' => 'not found'], 404);
    $orders = [...$orders, ...($db['sent'] ?? [])];
    $out(array_values(array_filter($orders, fn($o) => $o['id_shop'] === $shop && substr($o['pick_up_datetime'], 0, 10) >= $_GET['date_from'] && substr($o['pick_up_datetime'], 0, 10) <= $_GET['date_to'])));
}
if (preg_match('#^/client-orders/(\d+)$#', $path, $m)) {
    $found = array_values(array_filter($orders, fn($o) => $o['id'] === (int)$m[1]))[0] ?? null;
    if (!$found) $out(['description' => 'not found'], 404);
    if ($verb === 'GET') { if ($db['fail'] === 'wiped' && isset($db['orders'][$found['id']])) $found['products'] = []; $out($found); }
    if ($verb === 'PATCH') { if (($in['id_order_status'] ?? 0) === 3) $db['orders'][$found['id']] = 'picked_up'; $save(); http_response_code(204); exit; }
}
if ($is('POST', '/client-orders')) { if ($db['fail'] === 'order-lost') { $db['sent'][] = ['id' => 778, 'id_shop' => $shop] + $in; $save(); } str_starts_with($db['fail'], 'order') ? $out(['description' => 'timeout'], 504) : $out(['inserted_id' => 777], 201); }
require __DIR__ . '/index.php';
