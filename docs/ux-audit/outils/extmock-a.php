<?php
// Routes de bouchon du groupe a (incluses par extmock.php avant tools/mock-api). Utiliser $method, $path, $today et out().
// Données de démonstration fictives : magasin Bruxelles Centre, jeudi 3 décembre 2026.

// Plan de production (/production-plan) : la forme attendue par production_plan/index.twig
// (noms, conservation, catégorie, atelier, répartition par cycle).
// Attention : extmock.php sert déjà /production-plan (sans noms) AVANT d'inclure ce fichier ;
// cette route ne répond que si la sienne est retirée ou si l'inclusion des extmock-{a,b,c} remonte.
if ($method === 'GET' && preg_match('#^/shops/(\d+)/production-plan$#', $path, $mm)) {
    $offset = max(0, min(2, (int)($_GET['offset'] ?? 0)));
    $date = date('Y-m-d', strtotime($today . " +$offset day"));
    // Seuls les champs lus par production_plan/index.twig et ProductionDayService::plan() (pas de sector_id dans la réponse).
    $p = fn($id, $name, $life, $cat, $sector, $q, $cq) => ['id_product' => $id, 'name' => $name, 'shelf_life_category' => $life, 'category_name' => $cat,
        'sector_name' => $sector === 1 ? 'Viennoiserie' : 'Pâtisserie', 'quantity' => $q, 'cycle_quantities' => $cq];
    out(['shop_id' => (int)$mm[1], 'date' => $date, 'cycle_distribution_available' => true,
        'cycles' => [['key' => 'c1', 'name' => 'Matin', 'start' => '05:00', 'end' => '07:30'], ['key' => 'c2', 'name' => 'Midi', 'start' => '10:30', 'end' => '12:00'],
            ['key' => 'c3', 'name' => 'Après-midi', 'start' => '14:30', 'end' => '16:00']],
        'products' => [
            $p(1, 'Croissant au beurre', 'SSL', 'Viennoiseries', 1, 48, ['c1' => 30, 'c2' => 12, 'c3' => 6]),
            $p(2, 'Pain au chocolat', 'SSL', 'Viennoiseries', 1, 36, ['c1' => 24, 'c2' => 12, 'c3' => 0]),
            $p(3, 'Pain aux raisins', 'SSL', 'Viennoiseries', 1, 12, ['c1' => 12, 'c2' => 0, 'c3' => 0]),
            $p(4, 'Chausson aux pommes', 'SSL', 'Viennoiseries', 1, 16, ['c1' => 8, 'c2' => 8, 'c3' => 0]),
            $p(6, 'Éclair chocolat', 'MSL', 'Choux', 2, 18, ['c1' => 0, 'c2' => 12, 'c3' => 6]),
            $p(7, 'Tarte citron meringuée', 'MSL', 'Tartes', 2, 6, ['c1' => 0, 'c2' => 6, 'c3' => 0]),
            $p(8, 'Macaron pistache', 'LSL', 'Biscuits', 2, 30, ['c1' => 0, 'c2' => 30, 'c3' => 0]),
            $p(9, 'Cookie noisette', 'LSL', 'Biscuits', 2, 24, null),
        ]]);
}

// Étiquettes produits (/product-labels) : catalogue et historique lus par product-labels.js.
if ($method === 'GET' && preg_match('#^/shops/\d+/product-label-printing/catalog$#', $path)) {
    out(['printer_configured' => true, 'products' => [
        ['id' => 9, 'name' => 'Cookie noisette', 'portions' => []],
        ['id' => 13, 'name' => 'Cougnou au sucre', 'portions' => []],
        ['id' => 8, 'name' => 'Macaron pistache', 'portions' => [['id' => 81, 'name' => 'Boîte de 6'], ['id' => 82, 'name' => 'Boîte de 12']]],
        ['id' => 14, 'name' => 'Pain de campagne', 'portions' => [['id' => 141, 'name' => 'Demi-pain']]],
        ['id' => 15, 'name' => 'Quiche lorraine', 'portions' => [['id' => 151, 'name' => 'Part (1/6)']]],
        ['id' => 7, 'name' => 'Tarte citron meringuée', 'portions' => [['id' => 71, 'name' => 'Part (1/8)']]],
    ]]);
}
if ($method === 'GET' && preg_match('#^/shops/\d+/product-label-printing/jobs$#', $path)) {
    $job = fn($id, $status, $at, $names) => ['id' => $id, 'status' => $status, 'created_at' => $at,
        'payload_json' => json_encode(['products' => array_map(fn($n) => ['ProductName' => $n], $names)], JSON_UNESCAPED_UNICODE)];
    $y = date('Y-m-d', strtotime($today . ' -1 day'));
    out(['jobs' => [
        $job(5013, 'pending', "$today 07:12:40", ['Cookie noisette']),
        $job(5012, 'submitted', "$today 06:48:05", ['Macaron pistache', 'Tarte citron meringuée']),
        $job(5011, 'failed', "$today 06:41:52", ['Quiche lorraine']),
        $job(5010, 'uncertain', "$y 16:05:31", ['Cougnou au sucre']),
        $job(5009, 'submitted', "$y 15:58:02", ['Pain de campagne', 'Cookie noisette']),
    ]]);
}

// Inventaire des matières (/material-stocktaking) : liste lue par MaterialStocktakingService::lines().
if ($method === 'GET' && preg_match('#^/shops/\d+/material-inventory$#', $path)) {
    $m = fn($id, $name, $cat, $unit, $q) => ['id_material' => $id, 'material_name' => $name, 'category_name' => $cat, 'unit_name' => $unit, 'current_quantity' => $q];
    out([
        $m(311, 'Sachet cougnou 20x35', 'Emballages', 'pcs', '340'),
        $m(320, 'Boîte à macarons, 6 pièces', 'Emballages', 'pcs', '120'),
        $m(321, 'Boîte à macarons, 12 pièces', 'Emballages', 'pcs', '45'),
        $m(322, 'Boîte pâtissière 18 cm', 'Emballages', 'pcs', '85'),
        $m(323, 'Sac kraft moyen', 'Emballages', 'pcs', '400'),
        $m(324, 'Barquette à quiche', 'Emballages', 'pcs', '60'),
        $m(312, 'Étiquette 58x40', 'Étiquettes', 'pcs', '2000'),
        $m(313, 'Étiquette 40x30', 'Étiquettes', 'pcs', '850'),
        $m(330, 'Farine de froment T45', 'Ingrédients', 'kg', '125'),
        $m(331, 'Beurre doux', 'Ingrédients', 'kg', '18.5'),
        $m(332, 'Sucre semoule', 'Ingrédients', 'kg', '40'),
        $m(333, 'Lait entier', 'Ingrédients', 'l', '24'),
        $m(334, 'Chocolat noir 64 %', 'Ingrédients', 'kg', '6.2'),
    ]);
}
if ($method === 'POST' && preg_match('#^/shops/\d+/materials/stocktakings/verify-codes$#', $path)) {
    $codes = json_decode(file_get_contents('php://input'), true) ?: [];
    $known = ['5410000000311' => [311, 'Sachet cougnou 20x35', 50], '5410000000320' => [320, 'Boîte à macarons, 6 pièces', 25], '5410000000312' => [312, 'Étiquette 58x40', 500]];
    $items = [];
    foreach ($codes as $c) if (isset($known[$c])) $items[] = ['code' => $c, 'id_package' => $known[$c][0] * 10, 'id_material' => $known[$c][0], 'name' => $known[$c][1],
        'unit_name' => 'pcs', 'package_size_in_base_unit' => $known[$c][2], 'id_unit' => 5];
    out(['data' => $items]);
}
