<?php
// Groupe p : états détaillés de la journée de production (inclus EN PREMIER par extmock.php).
// Inactif tant que SP/pd-state n'existe pas : sans ce fichier, aucune route n'est servie ici et les captures existantes ne changent pas.
// Contenu de pd-state : opening | count | open | open-error | open-conflict | walk | walk-ssl | walk-done | closed | late
//   mode pilote (reconciliation_pilot: true, commit 601e138) : pilot-opening | pilot-closing | pilot-walk | pilot-done | pilot-closed
//   avec le formulaire commun (pilot_closing_waste_supported: true, commit e578f7c) : suffixe -waste (pilot-closing-waste, pilot-walk-waste, pilot-done-waste, pilot-closed-waste)
// Champs servis : uniquement ceux que public/assets/js/production-day.js lit (voir SP/audit/api-p.md).
if (is_file(__DIR__ . '/pd-state')) (static function () use ($method, $path, $today, $make) {
    $state = trim((string)file_get_contents(__DIR__ . '/pd-state'));
    if ($state === '') return;
    $yesterday = date('Y-m-d', strtotime($today . ' -1 day'));
    $tomorrow = date('Y-m-d', strtotime($today . ' +1 day'));
    $flags = explode('-', $state);
    $base = $flags[0];

    // Écritures : commandes et photos (les assistants avancent). Variantes d'erreur : -error (503, non confirmé), -conflict (409).
    if ($method === 'POST' && preg_match('#^/shops/\d+/production-day/photos$#', $path)) {
        $in = json_decode((string)file_get_contents('php://input'), true) ?: [];
        out(['id' => (string)($in['upload_id'] ?? '')]);
    }
    if ($method === 'POST' && preg_match('#^/shops/\d+/production-day/(open|adjust|close|prepare|prepare_add|close_draft|count|stock_count)$#', $path)) {
        if (in_array('error', $flags, true)) out(['description' => 'KITCHEN_DAY_UNAVAILABLE'], 503);
        if (in_array('conflict', $flags, true)) out(['description' => 'INVENTORY_STATE_CHANGED'], 409);
        out(['ok' => true]);
    }

    // Produits : fabrique commune d'extmock.php + champs lus par production-day.js (is_pdm, is_prepared_before_sales).
    $p = static function (int $id, string $name, float $stock, string $life, string $cat, int $catId, int $sector, bool $mandatory = false, string $unit = 'piece', array $extra = []) use ($make) {
        return array_merge($make($id, $name, $stock, $life, $cat, $catId, $sector, $mandatory, $unit), ['is_pdm' => 0, 'is_prepared_before_sales' => 0], $extra);
    };
    $pdm = ['is_pdm' => 1];
    $reasons = [['key' => 'expiration', 'label' => 'Date dépassée'], ['key' => 'damage', 'label' => 'Abîmé'], ['key' => 'tasting', 'label' => 'Dégustation'], ['key' => 'quality', 'label' => 'Qualité'], ['key' => 'other_waste', 'label' => 'Autre']];
    $sheet = static fn(array $over) => array_merge([
        'sector_id' => null, 'sectors' => [['id' => 1, 'name' => 'Viennoiserie'], ['id' => 2, 'name' => 'Pâtisserie']], 'shop_id' => 1,
        'date' => $today, 'today' => $today, 'timezone' => 'Europe/Brussels', 'status' => 'NOT_OPEN', 'revision' => 0, 'read_only' => false,
        'opening' => null, 'closing' => null, 'previous_date' => $yesterday, 'products' => [], 'wizard_version' => 2, 'opening_blocker' => null,
        'stock_check' => null, 'production_issue' => null, 'late_closing' => false, 'overview_only' => false, 'waste_reasons' => $reasons,
        'absence_reasons' => ['missing_ingredients', 'equipment_failure', 'not_ready', 'other'],
    ], $over);

    // Matin : stock reporté de la veille (courte conservation jetée hier soir), production de nuit, plan du jour.
    $morning = [
        $p(1, 'Croissant au beurre', 0, 'SSL', 'Viennoiseries', 10, 1, true, 'piece', $pdm),
        $p(2, 'Pain au chocolat', 0, 'SSL', 'Viennoiseries', 10, 1, true, 'piece', $pdm),
        $p(3, 'Pain aux raisins', 0, 'SSL', 'Viennoiseries', 10, 1, false, 'piece', $pdm),
        $p(4, 'Chausson aux pommes', 0, 'SSL', 'Viennoiseries', 10, 1, true),
        $p(5, 'Pâte feuilletée', 2.4, 'MSL', 'Pâtes', 30, 1, false, 'kg', ['is_prepared_before_sales' => 1]),
        $p(6, 'Éclair chocolat', 4, 'MSL', 'Choux', 20, 2, true),
        $p(7, 'Tarte citron meringuée', 2, 'MSL', 'Tartes', 21, 2),
        $p(8, 'Macaron pistache', 24, 'LSL', 'Biscuits', 22, 2),
        $p(9, 'Cookie noisette', 18, 'LSL', 'Biscuits', 22, 2),
    ];
    // Journée ouverte, fin de matinée : stock actuel.
    $day = [
        $p(1, 'Croissant au beurre', 22, 'SSL', 'Viennoiseries', 10, 1, true, 'piece', $pdm),
        $p(2, 'Pain au chocolat', 15, 'SSL', 'Viennoiseries', 10, 1, true, 'piece', $pdm),
        $p(3, 'Pain aux raisins', 0, 'SSL', 'Viennoiseries', 10, 1, false, 'piece', $pdm),
        $p(4, 'Chausson aux pommes', 3, 'SSL', 'Viennoiseries', 10, 1, true),
        $p(5, 'Pâte feuilletée', 1.8, 'MSL', 'Pâtes', 30, 1, false, 'kg', ['is_prepared_before_sales' => 1]),
        $p(6, 'Éclair chocolat', 12, 'MSL', 'Choux', 20, 2, true),
        $p(7, 'Tarte citron meringuée', 2, 'MSL', 'Tartes', 21, 2),
        $p(8, 'Macaron pistache', 20, 'LSL', 'Biscuits', 22, 2),
        $p(9, 'Cookie noisette', 14, 'LSL', 'Biscuits', 22, 2),
    ];
    $openingLine = static function (array $prod, $carry, $night, $made) {
        $open = $carry + $night + $made;
        return ['id_product' => $prod['id_product'], 'name' => $prod['name'], 'shelf_life_category' => $prod['shelf_life_category'],
            'is_mandatory_assortment' => $prod['is_mandatory_assortment'], 'supported' => true, 'unit' => $prod['unit'], 'is_piece_based' => $prod['is_piece_based'],
            'is_divisible' => $prod['is_divisible'], 'previous_quantity' => (string)$carry, 'produced_quantity' => (string)($night + $made), 'opening_quantity' => (string)$open,
            'opening_details' => ['carried_quantity' => (string)$carry, 'overnight_quantity' => (string)$night, 'production_quantity' => (string)$made, 'stock_checked' => true,
                'absence_reason' => $prod['id_product'] === 4 && $open == 0 ? 'not_ready' : null, 'absence_comment' => null]];
    };
    $opening = ['lines' => [
        $openingLine($day[0], 0, 24, 12), $openingLine($day[1], 0, 18, 6), $openingLine($day[2], 0, 0, 12), $openingLine($day[3], 0, 0, 6),
        $openingLine($day[4], 2.4, 0, 0), $openingLine($day[5], 4, 0, 18), $openingLine($day[6], 2, 0, 0), $openingLine($day[7], 20, 0, 0), $openingLine($day[8], 18, 0, 0)]];
    $preparation = ['target_date' => $tomorrow, 'lines' => [['id_product' => 1, 'quantity' => '24'], ['id_product' => 2, 'quantity' => '18']]];
    $prepLog = [
        ['created_at_utc' => $today . ' 09:12:00', 'name' => 'Croissant au beurre', 'quantity' => '24', 'unit' => 'piece', 'employee_name' => 'Nathan Colin', 'id_employee' => 41, 'operation' => 'prepare_add'],
        ['created_at_utc' => $today . ' 09:14:00', 'name' => 'Pain au chocolat', 'quantity' => '18', 'unit' => 'piece', 'employee_name' => 'Nathan Colin', 'id_employee' => 41, 'operation' => 'prepare_add'],
    ];
    // Produits hors production quotidienne : comptage facultatif (stock_count).
    $other = static fn(int $id, string $name, float $stock, string $cat, int $catId) => ['id_product' => $id, 'name' => $name, 'category_name' => $cat, 'category_id' => $catId,
        'in_stock' => number_format($stock, 4, '.', ''), 'stock_quantity' => number_format($stock, 4, '.', ''), 'inventory_initialized_at' => '2026-10-01 06:00:00',
        'last_movement_id' => (string)(60 + $id), 'unit' => 'piece', 'is_piece_based' => 1, 'is_divisible' => 0, 'sector_id' => 2, 'sector_name' => 'Pâtisserie', 'supported' => true];
    $stockProducts = [$other(21, 'Sablés au beurre, boîte', 9, 'Épicerie fine', 40), $other(22, 'Confiture d’abricot', 6, 'Épicerie fine', 40), $other(23, 'Granola noisette', 4, 'Épicerie fine', 40)];
    $openSheet = static fn(array $over = []) => $sheet(array_merge(['status' => 'OPEN', 'revision' => 4, 'products' => $day, 'opening' => $opening, 'can_prepare' => true,
        'preparation' => $preparation, 'preparation_log' => $prepLog, 'stock_products' => $stockProducts], $over));
    // Brouillons de clôture (assistant produit par produit) : mêmes champs attendus que la ligne envoyée par close_draft.
    $draft = static fn(array $prod, string $qty, ?string $reason, array $photos = []) => ['id_product' => $prod['id_product'], 'draft_revision' => 1, 'line' => [
        'count_only' => false, 'expected_stock' => $prod['in_stock'], 'expected_movement_id' => $prod['last_movement_id'], 'expected_initialized_at' => $prod['inventory_initialized_at'],
        'quantity' => $qty, 'reason' => $reason, 'discard_confirmed' => true, 'photo_ids' => $photos]];

    if ($method === 'GET' && preg_match('#^/shops/\d+/production-day/windows$#', $path)) {
        $ids = array_column($day, 'id_product');
        $avg = static fn(array $v) => array_combine($ids, $v);
        out(['status' => 'available', 'windows' => [
            ['key' => 'morning', 'label' => '07:00–11:00', 'current' => false, 'average' => $avg([16, 11, 5, 3, null, 4, 1, 6, 5])],
            ['key' => 'noon', 'label' => '11:00–14:00', 'current' => true, 'average' => $avg([14, 9, 4, 2, null, 7, 1, 5, 6]),
                'remaining_average' => $avg([9.5, 6, 2.5, 4.2, null, 5, 0.6, 3, 4]), 'projected_stock' => $avg([12, 9, -3, -1, null, 7, 1, 17, 10])],
            ['key' => 'afternoon', 'label' => '14:00–19:00', 'current' => false, 'average' => $avg([12, 8, 3, 2, null, 9, 2, 7, 8])],
        ]]);
    }
    if ($method === 'GET' && preg_match('#^/shops/\d+/production-day$#', $path)) {
        $date = $_GET['date'] ?? null;
        switch ($base) {
            case 'opening':
                out($sheet(['products' => $morning, 'prepared_for_today' => ['lines' => [['id_product' => 1, 'quantity' => '24'], ['id_product' => 2, 'quantity' => '18']]]]));
            case 'count':
                $check = [$morning[4], $morning[5], $morning[7], $morning[8]];
                out($sheet(['products' => $morning, 'stock_check' => ['required' => true, 'can_count' => true, 'token' => 'chk-' . $today . '-1', 'products' => $check]]));
            case 'open':
                out($openSheet());
            case 'walk':
                $ssl = in_array('ssl', $flags, true);
                $done = in_array('done', $flags, true);
                $drafts = [];
                // Ordre de l'assistant : Pâtisserie (Biscuits, Choux, Tartes) puis Viennoiserie.
                if ($ssl || $done) $drafts = [$draft($day[8], '0', null), $draft($day[7], '0', null), $draft($day[5], '0', null), $draft($day[6], '1', 'damage', ['p1a'])];
                if ($done) $drafts = array_merge($drafts, [$draft($day[0], '22', 'expiration', ['p1b']), $draft($day[1], '15', 'expiration', ['p1c']),
                    $draft($day[3], '3', 'expiration', ['p1e']), $draft($day[4], '0', null)]);
                out($openSheet(['closing_wizard_version' => 1, 'closing_drafts' => $drafts]));
            case 'closed':
                $line = static fn(array $prod, $waste, $keep) => ['id_product' => $prod['id_product'], 'name' => $prod['name'], 'shelf_life_category' => $prod['shelf_life_category'],
                    'is_mandatory_assortment' => $prod['is_mandatory_assortment'], 'supported' => true, 'waste_quantity' => (string)$waste, 'carryover_quantity' => (string)$keep];
                $closed = array_map(static fn($x) => array_merge($x, ['stock_quantity' => '0.0000']), $day);
                out($openSheet(['status' => 'CLOSED', 'revision' => 9, 'read_only' => true, 'can_prepare' => false, 'products' => $closed, 'closing' => ['count_only' => false, 'lines' => [
                    $line($day[0], 4, 0), $line($day[1], 3, 0), $line($day[3], 1, 0), $line($day[4], 0, 1.2),
                    $line($day[5], 1, 3), $line($day[6], 1, 0), $line($day[7], 0, 14), $line($day[8], 0, 9)]]]));
            case 'pilot':
                // Mode pilote : comptage final seul (closing_count_only), sans rebut, motif ni photo ; le stock est corrigé à la validation dans Panel.
                $pilot = ['reconciliation_pilot' => true];
                $step = $flags[1] ?? 'closing';
                $wasteMode = in_array('waste', $flags, true);
                if ($wasteMode) $pilot['pilot_closing_waste_supported'] = true;
                if ($step === 'opening') out($sheet($pilot + ['products' => $morning, 'prepared_for_today' => ['lines' => [['id_product' => 1, 'quantity' => '24'], ['id_product' => 2, 'quantity' => '18']]]]));
                $count = static fn(array $prod, string $qty) => ['id_product' => $prod['id_product'], 'draft_revision' => 1, 'line' => [
                    'count_only' => true, 'expected_stock' => $prod['in_stock'], 'expected_movement_id' => $prod['last_movement_id'], 'expected_initialized_at' => $prod['inventory_initialized_at'],
                    'quantity' => $qty, 'reason' => null, 'discard_confirmed' => true, 'photo_ids' => []]];
                // Comptés : Pâtisserie d'abord (ordre de l'assistant), puis Viennoiserie.
                $counts = [[$day[5], '11'], [$day[6], '2'], [$day[7], '20'], [$day[8], '13'], [$day[0], '20'], [$day[1], '15'], [$day[2], '0'], [$day[3], '3'], [$day[4], '1.6']];
                if ($wasteMode) {
                    // Formulaire commun : quantité restante comptée, déchet déclaré (reported_waste_quantity = stock − compté), motif et photo dès qu'il y a un déchet.
                    $counts = [[$day[5], '11', '1', 'damage', ['w6']], [$day[6], '1', '1', 'damage', ['w7']], [$day[7], '20'], [$day[8], '13', '1', 'tasting', ['w9']],
                        [$day[0], '0', '22', 'expiration', ['w1']], [$day[1], '0', '15', 'expiration', ['w2']], [$day[2], '0'], [$day[3], '0', '3', 'expiration', ['w4']], [$day[4], '1.6', '0.2', 'quality', ['w5']]];
                    $count = static fn(array $prod, string $qty, ?string $waste = null, ?string $reason = null, array $photos = []) => ['id_product' => $prod['id_product'], 'draft_revision' => 1, 'line' => [
                        'count_only' => true, 'expected_stock' => $prod['in_stock'], 'expected_movement_id' => $prod['last_movement_id'], 'expected_initialized_at' => $prod['inventory_initialized_at'],
                        'quantity' => $qty, 'reason' => $reason, 'discard_confirmed' => true, 'photo_ids' => $photos] + ($waste === null ? [] : ['reported_waste_quantity' => $waste])];
                }
                if ($step === 'closed') {
                    $line = static fn(array $prod, string $qty) => ['id_product' => $prod['id_product'], 'name' => $prod['name'], 'shelf_life_category' => $prod['shelf_life_category'],
                        'is_mandatory_assortment' => $prod['is_mandatory_assortment'], 'supported' => true, 'counted_quantity' => $qty];
                    out($openSheet($pilot + ['status' => 'CLOSED', 'revision' => 9, 'read_only' => true, 'can_prepare' => false,
                        'closing' => ['count_only' => true, 'lines' => array_map(static fn($c) => $line($c[0], $c[1]), $counts)]]));
                }
                $n = $step === 'done' ? 9 : ($step === 'walk' ? 4 : 0);
                out($openSheet($pilot + ['closing_wizard_version' => 1, 'closing_drafts' => array_map(static fn($c) => $count(...$c), array_slice($counts, 0, $n))]));
            case 'late':
                // Aujourd'hui : ouverture bloquée par la veille ; ProductionDayService recharge alors la journée du blocage (?date=).
                if ($date === $yesterday) out($openSheet(['date' => $yesterday, 'late_closing' => true, 'previous_date' => date('Y-m-d', strtotime($yesterday . ' -1 day'))]));
                out($sheet(['products' => $morning, 'opening_blocker' => ['reason' => 'previous_open', 'date' => $yesterday]]));
        }
    }
})();
