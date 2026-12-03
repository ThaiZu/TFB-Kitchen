<?php
// Wrapper local (scratchpad) autour de tools/mock-api : ajoute les routes que le
// bouchon ne sert pas encore, pour capturer les écrans dans un état réaliste.
$path = '/' . trim(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?? '', '/');
$method = $_SERVER['REQUEST_METHOD'];
$today = date('Y-m-d');
function out($d, $c = 200) { http_response_code($c); header('Content-Type: application/json; charset=utf-8'); echo json_encode($d, JSON_UNESCAPED_UNICODE); exit; }

$make = static function (int $id, string $name, float $stock, string $life, string $cat, int $catId, int $sector, bool $mandatory = false, string $unit = 'piece') {
    return ['id_product' => $id, 'name' => $name, 'stock_quantity' => number_format($stock, 4, '.', ''), 'in_stock' => number_format($stock, 4, '.', ''),
        'inventory_initialized_at' => '2026-10-01 06:00:00', 'last_movement_id' => (string)(20 + $id), 'is_piece_based' => $unit === 'piece' ? 1 : 0,
        'is_divisible' => $unit === 'piece' ? 0 : 1, 'unit' => $unit, 'sector_id' => $sector, 'sector_name' => $sector === 1 ? 'Viennoiserie' : 'Pâtisserie',
        'supported' => true, 'is_active' => 1, 'sale_enabled' => 1, 'shelf_life_category' => $life, 'is_mandatory_assortment' => $mandatory,
        'default_opening' => $stock > 0 || $mandatory, 'previous_carryover' => null, 'category_id' => $catId, 'category_name' => $cat,
        'category_groups' => [['id' => 100, 'name' => $sector === 1 ? 'Boulangerie' : 'Pâtisserie']], 'planned_production_quantity' => 0];
};

// États détaillés de la journée de production (groupe p) : actifs seulement si SP/pd-state existe
if (file_exists(__DIR__ . '/extmock-p.php')) require __DIR__ . '/extmock-p.php';

if ($method === 'GET' && preg_match('#^/shops/(\d+)/business-clock$#', $path, $mm)) {
    out(['shop_id' => (int)$mm[1], 'today' => $today, 'timezone' => 'Europe/Brussels']);
}
if ($method === 'POST' && $path === '/kitchen/employees/verify-pin') {
    out(['success' => true, 'name' => 'Nathan Colin']);
}
if ($method === 'GET' && preg_match('#^/shops/\d+/production-day/sectors$#', $path)) {
    out(['items' => [['id' => 1, 'name' => 'Viennoiserie'], ['id' => 2, 'name' => 'Pâtisserie']]]);
}
if ($method === 'GET' && preg_match('#^/shops/(\d+)/production-day$#', $path, $mm)) {
    $products = [
        $make(1, 'Croissant au beurre', 14, 'SSL', 'Viennoiseries', 10, 1, true),
        $make(2, 'Pain au chocolat', 9, 'SSL', 'Viennoiseries', 10, 1, true),
        $make(3, 'Pain aux raisins', 0, 'SSL', 'Viennoiseries', 10, 1),
        $make(4, 'Chausson aux pommes', 3, 'SSL', 'Viennoiseries', 10, 1),
        $make(5, 'Pâte feuilletée', 2.4, 'MSL', 'Pâtes', 30, 1, false, 'kg'),
        $make(6, 'Éclair chocolat', 0, 'MSL', 'Choux', 20, 2, true),
        $make(7, 'Tarte citron meringuée', 2, 'MSL', 'Tartes', 21, 2),
        $make(8, 'Macaron pistache', 24, 'LSL', 'Biscuits', 22, 2),
        $make(9, 'Cookie noisette', 18, 'LSL', 'Biscuits', 22, 2),
    ];
    $sheet = ['sector_id' => null, 'sectors' => [['id' => 1, 'name' => 'Viennoiserie'], ['id' => 2, 'name' => 'Pâtisserie']], 'shop_id' => (int)$mm[1],
        'date' => $today, 'today' => $today, 'timezone' => 'Europe/Brussels', 'status' => 'NOT_OPEN', 'revision' => 0, 'read_only' => false,
        'opening' => null, 'closing' => null, 'previous_date' => null, 'products' => $products, 'wizard_version' => 2, 'opening_blocker' => null,
        'stock_check' => null, 'production_issue' => null, 'late_closing' => false, 'overview_only' => false,
        'waste_reasons' => [['key' => 'expiration', 'label' => 'Date dépassée'], ['key' => 'damage', 'label' => 'Abîmé'], ['key' => 'tasting', 'label' => 'Dégustation'], ['key' => 'quality', 'label' => 'Qualité'], ['key' => 'other_waste', 'label' => 'Autre']]];
    out($sheet);
}
if ($method === 'GET' && preg_match('#^/shops/(\d+)/production-plan#', $path, $mm)) {
    out(['shop_id' => (int)$mm[1], 'date' => $today, 'products' => [
        ['id_product' => 1, 'quantity' => 36], ['id_product' => 2, 'quantity' => 24], ['id_product' => 3, 'quantity' => 12], ['id_product' => 6, 'quantity' => 18]]]);
}
if ($method === 'GET' && preg_match('#^/shops/(\d+)/client-orders#', $path, $mm)) {
    $mk = fn($id, $time, $status, $name, $sur, $phone, $total, $mode, $b2b = false, $company = null) => [
        'id' => $id, 'id_shop' => (int)$mm[1], 'pick_up_datetime' => "$today $time:00", 'order_status' => $status, 'id_order_status' => 1,
        'accepting_employee_display_name' => 'Nathan Colin', 'accepting_employee_initials' => 'NC', 'total_value' => $total,
        'fulfilment_mode' => $mode, 'channel' => 'web',
        'client' => ['is_b2b' => $b2b, 'company_name' => $company, 'name' => $name, 'surname' => $sur, 'phone' => $phone]];
    out([
        $mk(1042, '09:30', 'Nouvelle', 'Claire', 'Dubois', '+32 470 00 00 01', 38.4, 'collect'),
        $mk(1043, '11:00', 'En préparation', null, null, '+32 2 000 00 09', 212.0, 'delivery', true, 'Cabinet Lemaire'),
        $mk(1044, '12:15', 'Nouvelle', 'Youssef', 'Amrani', '+32 470 00 00 02', 17.9, 'collect'),
        $mk(1045, '16:45', 'Prête', 'Sofia', 'Marchetti', '+32 470 00 00 03', 54.0, 'collect'),
    ]);
}
if ($method === 'GET' && preg_match('#^/employees/\d+/tasks$#', $path)) {
    $ids = [101,102,103,104,105,201,202,203,301,302,303,304];
    out(array_map(fn($i) => ['id' => $i, 'is_done' => $i === 101], $ids));
}
if ($method === 'GET' && preg_match('#^/shops/\d+/products/available#', $path)) {
    $img = fn($f) => 'http://127.0.0.1:8000/kitchen/assets/webshop-product-images/' . $f;
    $all = glob('/home/user/TFB-Kitchen/public/assets/webshop-product-images/*');
    $find = function ($code) use ($all, $img) { foreach ($all as $f) if (str_starts_with(basename($f), $code)) return $img(basename($f)); return null; };
    $P = fn($id, $name, $code, $cat, $catId, $sector, $life) => ['id' => $id, 'name' => $name, 'id_category' => $catId, 'category_name' => $cat,
        'sector_id' => $sector, 'sector_name' => $sector === 1 ? 'Viennoiserie' : ($sector === 2 ? 'Pâtisserie' : 'Traiteur'), 'shelf_life_category' => $life,
        'is_active' => 1, 'is_piece_based' => 1, 'is_divisible' => 0, 'main_photo_path' => $code ? $find($code) : null,
        'category_groups' => [['id' => 100 + $sector, 'name' => $sector === 1 ? 'Boulangerie' : ($sector === 2 ? 'Pâtisserie' : 'Traiteur')]]];
    out([
        $P(1, 'Croissant au beurre', '1610006', 'Viennoiseries', 10, 1, 'SSL'),
        $P(2, 'Pain au chocolat', '1610004', 'Viennoiseries', 10, 1, 'SSL'),
        $P(3, 'Chausson aux pommes', '1610007', 'Viennoiseries', 10, 1, 'SSL'),
        $P(4, 'Pain suisse', '1610008', 'Viennoiseries', 10, 1, 'SSL'),
        $P(5, 'Baguette tradition', '1300003', 'Pains', 11, 1, 'SSL'),
        $P(6, 'Pain de campagne', '1200005', 'Pains', 11, 1, 'MSL'),
        $P(7, 'Tarte aux fraises', '1121001', 'Tartes', 21, 2, 'MSL'),
        $P(8, 'Tarte aux fruits', '1121003', 'Tartes', 21, 2, 'MSL'),
        $P(9, 'Cheesecake spéculoos', '1110203', 'Entremets', 23, 2, 'MSL'),
        $P(10, 'Éclair chocolat', null, 'Choux', 20, 2, 'MSL'),
        $P(11, 'Salade burrata', '2130019', 'Salades', 40, 3, 'SSL'),
        $P(12, 'Boulettes sauce tomate', '2110002', 'Plats', 41, 3, 'MSL'),
    ]);
}
// Fiche produit de démonstration : Cougnou au sucre (id 13), données fictives.
if ($method === 'GET' && $path === '/products/13/technical-sheet/raw') {
    $ing = fn($id, $n, $q, $a = []) => ['type' => 'ingredient', 'ingredient_id' => $id, 'name' => $n, 'is_part_of_package' => 0, 'recipe_quantity' => $q,
        'required_quantity' => $q, 'calculated_req_price_net' => 0, 'calculated_req_price_gross' => 0, 'id_unit' => 2, 'unit_name' => 'g', 'allergens' => $a];
    out([
        'object' => ['id' => 13, 'name' => 'Cougnou au sucre', 'id_category' => 12, 'category_name' => 'Brioches', 'category' => ['groups' => []],
            'sector_id' => 1, 'sector_name' => 'Viennoiserie', 'tax_val_perc' => 6, 'is_divisible' => 0, 'is_active' => 1, 'single_weight' => 350,
            'is_vegetarian' => 1, 'id_recipe' => 913, 'id_positioning' => 3, 'positioning_name' => 'Vitrine brioches', 'positioning_description' => 'Étagère du milieu',
            'id_storage' => 2, 'storage_name' => 'Ambiant', 'storage_description' => 'En sachet fermé', 'is_prepared_before_sales' => 1, 'nutriscore' => null,
            'allergene' => 'gluten, lait, oeufs', 'suggested_sale_price' => 6.90, 'portion_price' => 0, 'quantity_per_label' => 1, 'is_piece_based' => 1,
            'id_package' => 9, 'shelf_life_minutes' => 1440, 'shelf_life_category' => 'SSL', 'label_size' => '58x40', 'storage_temperature' => 20,
            'reheating_time_minutes' => 0, 'reheating_temperature_celsius' => 0, 'main_photo_path' => null],
        'photos' => ['main_photo_path' => null, 'photo_1_path' => null, 'photo_2_path' => null, 'photo_3_path' => null],
        'recipe' => ['id' => 913, 'name' => 'Cougnou au sucre', 'is_subrecipe' => 0, 'yield_quantity' => 10, 'id_unit' => 1, 'elements' => [
            $ing(1, 'Farine de froment T45', 2000, ['Gluten']), $ing(2, 'Lait entier', 800, ['Lait']), $ing(3, 'Œufs entiers', 400, ['Œufs']),
            $ing(4, 'Beurre doux', 400, ['Lait']), $ing(5, 'Sucre semoule', 200), $ing(6, 'Levure fraîche', 80), $ing(7, 'Sel fin', 30), $ing(8, 'Sucre perlé', 300),
            ['type' => 'sub-recipe', 'recipe_id' => 914, 'name' => 'Dorure', 'is_part_of_package' => 0, 'recipe_quantity' => 120, 'yield_quantity' => 120,
             'id_unit' => 2, 'unit_name' => 'g', 'elements' => [$ing(3, 'Œufs entiers', 100, ['Œufs']), $ing(2, 'Lait entier', 20, ['Lait'])]],
        ]],
        'package' => ['id_brand' => 1, 'id' => 9, 'name' => 'Sachet cougnou', 'description' => '1 pièce par sachet', 'materials' => [
            ['id_brand' => 1, 'id' => 311, 'name' => 'Sachet cougnou 20x35', 'id_category' => 9, 'id_unit' => 5, 'is_part_of_package' => 1, 'waste_amount_perc' => 2,
             'source_type' => 'material', 'kind' => 'bag', 'quantity' => 1, 'base_unit_price_net' => 0.075, 'base_unit_price_gross' => 0.09, 'unit_name' => 'pcs'],
            ['id_brand' => 1, 'id' => 312, 'name' => 'Étiquette 58x40', 'id_category' => 9, 'id_unit' => 5, 'is_part_of_package' => 1, 'waste_amount_perc' => 0,
             'source_type' => 'material', 'kind' => 'label', 'quantity' => 1, 'base_unit_price_net' => 0.012, 'base_unit_price_gross' => 0.015, 'unit_name' => 'pcs']]],
        'competences' => [['id' => 3, 'name' => 'Façonnage des pâtes levées', 'description' => 'Diviser, bouler et façonner les brioches']],
        'preparation' => ['types' => [['id' => 1, 'name' => 'Pétrissage', 'duration_second' => 1140], ['id' => 2, 'name' => 'Pousse', 'duration_second' => 8100],
            ['id' => 3, 'name' => 'Cuisson', 'duration_second' => 1320]],
            'steps' => [
                ['step_number' => 1, 'step_description' => 'Pétrir farine, lait, œufs, sucre, levure et sel : 5 min en 1re vitesse, puis 8 min en 2e.'],
                ['step_number' => 2, 'step_description' => 'Incorporer le beurre mou en 2e vitesse jusqu’au décollement, puis le sucre perlé en 1re vitesse.'],
                ['step_number' => 3, 'step_description' => 'Laisser pointer 45 min, pâte couverte, à température ambiante.'],
                ['step_number' => 4, 'step_description' => 'Diviser en pâtons de 400 g et façonner : un corps allongé et deux petites boules pour la tête.'],
                ['step_number' => 5, 'step_description' => 'Laisser pousser 1 h 30 en étuve à 28 °C.'],
                ['step_number' => 6, 'step_description' => 'Dorer à l’œuf et parsemer de sucre perlé juste avant d’enfourner.']]],
    ]);
}
if ($method === 'GET' && $path === '/products/13/webshop-image') { out(['image' => null]); }
if ($method === 'GET' && preg_match('#^/shops/(\d+)/products/13/baking-parameters$#', $path, $mm)) {
    out(['shop_id' => (int)$mm[1], 'product_id' => 13,
        'stages' => [['id' => 21, 'sort_order' => 1, 'uses_oven' => true, 'description' => 'Cuire jusqu’à ce que la croûte soit bien dorée.',
            'duration_seconds' => 1320, 'products_per_tray' => 6, 'trays_per_oven' => 5, 'batch_capacity' => 30,
            'baking_program' => ['id' => 4, 'oven_name' => 'Four ventilé', 'number' => 4, 'description' => 'Ouvrir le clapet les 5 dernières minutes', 'active' => true],
            'baking_settings' => ['temperature_c' => 170, 'preheat_temperature_c' => 180, 'humidity_pct' => 0, 'steam_seconds' => 0, 'cooling_minutes' => 30,
                'mode' => 'Convection', 'fan_setting' => 'Normal', 'before_baking' => 'Dorer à l’œuf et parsemer de sucre perlé',
                'loading_instructions' => 'Plaques au centre du four', 'readiness_instructions' => 'Croûte dorée, le dessous sonne creux',
                'after_baking' => 'Refroidir sur grille avant ensachage'],
            'photo_1_url' => null, 'photo_2_url' => null, 'photo_3_url' => null]],
        'instructions' => ['notes_1' => 'Laisser 4 cm entre les pièces', 'galleries' => ['correct' => [], 'incorrect' => []]],
        'local' => ['products' => ['temperature_c' => 170, 'bake_minutes' => 22, 'pieces_per_tray' => 6,
            'ovens' => [['name' => 'Four ventilé', 'capacity_trays' => 5, 'heat_minutes' => 20, 'change_minutes' => 2, 'available_from' => '05:00', 'available_until' => '14:00']],
            'steps' => null]],
    ]);
}
foreach (['a', 'b', 'c'] as $g) require __DIR__ . "/extmock-$g.php";
require '/home/user/TFB-Kitchen/tools/mock-api/index.php';
