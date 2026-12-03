<?php
// Routes de bouchon du groupe b (incluses par extmock.php avant tools/mock-api). Utiliser $method, $path, $today et out().
// Données fictives : magasin Bruxelles Centre, fournisseurs inventés.
$bDay = fn(int $d) => date('Y-m-d', strtotime("$today $d day"));

// ── Livraisons fournisseurs : liste (deliveries/index.twig) ── delivery_date en jour seul : l'app n'en lit pas l'heure.
if ($method === 'GET' && preg_match('#^/shops/\d+/kitchen-deliveries$#', $path)) {
    out([
        ['id' => 5012, 'supplier_name' => 'Laiterie des Fagnes', 'status' => 'IN_TRANSIT', 'delivery_date' => $today, 'product_count' => 5, 'pack_count' => 33],
        ['id' => 5013, 'supplier_name' => 'Moulins de la Dyle', 'status' => 'NEW', 'delivery_date' => $today, 'product_count' => 4, 'pack_count' => 22],
        ['id' => 5010, 'supplier_name' => 'Emballages Meuse', 'status' => 'DELIVERED', 'delivery_date' => $bDay(-1), 'product_count' => 3, 'pack_count' => 6],
        ['id' => 5008, 'supplier_name' => 'Primeurs du Sablon', 'status' => 'DELIVERED', 'delivery_date' => $bDay(-2), 'product_count' => 4, 'pack_count' => 15],
        ['id' => 5007, 'supplier_name' => 'Laiterie des Fagnes', 'status' => 'DELIVERED', 'delivery_date' => $bDay(-3), 'product_count' => 5, 'pack_count' => 31],
    ]);
}
// ── Livraison fournisseur : réception (deliveries/receive.twig) ──
if ($method === 'GET' && preg_match('#^/shops/\d+/kitchen-deliveries/(\d+)$#', $path, $mm)) {
    $L = fn($k, $n, $sku, $o, $q = null, $mapped = true) => ['key' => $k, 'name' => $n, 'sku' => $sku, 'ordered' => $o, 'quantity' => $q ?? $o, 'mapped' => $mapped];
    out(['id' => (int)$mm[1], 'supplier_name' => 'Laiterie des Fagnes', 'status' => 'IN_TRANSIT', 'delivery_date' => $today,
        'can_receive' => true, 'now' => "$today 07:42:00", 'delivered_on' => null, 'shipment_revision' => 3,
        'lines' => [
            $L('l1', 'Beurre doux 82 %, plaque 2 kg', 'LF-2204', 6),
            $L('l2', 'Crème fraîche 35 %, 1 L', 'LF-1310', 8),
            $L('l3', 'Lait entier, 1 L', 'LF-1001', 12),
            $L('l4', 'Œufs frais calibre M, plateau de 30', 'LF-3030', 4),
            $L('l5', 'Mascarpone, 500 g', 'LF-1550', 3, null, false),
        ]]);
}

// ── Détail d'une commande client (orders/detail.twig) : mêmes clients et montants que /shops/{id}/client-orders ── sans fulfilment_mode ni channel, que l'API ne renvoie pas (OrderModel.php:111).
if ($method === 'GET' && preg_match('#^/client-orders/(104[2-5])$#', $path, $mm)) {
    $P = fn($id, $name, $q, $price, $label = 1) => ['id' => $id, 'id_order' => (int)$mm[1], 'id_product' => $id, 'name' => $name, 'quantity' => $q, 'weight' => null,
        'unit_gross_price' => $price, 'item_tax_perc' => 6, 'item_discount_value' => 0, 'total_gross_value_after_discount' => round($q * $price, 2),
        'total_tax_value_after_discount' => round($q * $price * 6 / 106, 2), 'quantity_per_label' => $label, 'is_piece_based' => 1];
    $O = [
        1042 => ['09:30', 'Nouvelle', 'new', 38.4, ['is_b2b' => false, 'name' => 'Claire', 'surname' => 'Dubois', 'phone' => '+32 470 00 00 01', 'email' => 'claire.dubois@example.com', 'city' => 'Bruxelles'],
            [$P(1, 'Croissant au beurre', 6, 1.30), $P(2, 'Pain au chocolat', 6, 1.40), $P(7, 'Tarte aux fraises, 6 parts', 1, 18.90), $P(5, 'Baguette tradition', 2, 1.65)],
            'Écrire « Joyeux anniversaire » sur la tarte, merci.'],
        1043 => ['11:00', 'En préparation', 'in_production', 212.0, ['is_b2b' => true, 'company_name' => 'Cabinet Lemaire', 'phone' => '+32 2 000 00 09', 'city' => 'Bruxelles', 'tax_number' => 'BE 0000.000.097', 'payment_terms' => '30 jours'],
            [$P(20, 'Plateau de mini-viennoiseries, 40 pièces', 2, 48.00), $P(21, 'Sandwich club poulet', 12, 6.50), $P(11, 'Salade burrata', 4, 9.50)], 'Livrer à l’accueil, 2e étage.'],
        1044 => ['12:15', 'Nouvelle', 'new', 17.9, ['is_b2b' => false, 'name' => 'Youssef', 'surname' => 'Amrani', 'phone' => '+32 470 00 00 02'],
            [$P(9, 'Cheesecake spéculoos', 1, 17.90)], null],
        1045 => ['16:45', 'Prête', 'completed', 54.0, ['is_b2b' => false, 'name' => 'Sofia', 'surname' => 'Marchetti', 'phone' => '+32 470 00 00 03'],
            [$P(8, 'Tarte aux fruits, 8 parts', 2, 27.00)], null],
    ];
    [$time, $label, $code, $total, $client, $products, $comment] = $O[(int)$mm[1]];
    out(['id' => (int)$mm[1], 'id_shop' => 1, 'id_client' => 300 + (int)$mm[1] - 1040, 'pick_up_datetime' => "$today $time:00", 'order_status' => $code,
        'id_order_status' => 1, 'comment' => $comment, 'id_accepting_employee' => 41, 'accepting_employee_display_name' => 'Nathan Colin',
        'accepting_employee_initials' => 'NC', 'accepting_timestamp' => $bDay(-1) . ' 17:42:00', 'po_hash' => substr(md5('b' . $mm[1]), 0, 10),
        'total_value' => $total, 'client' => $client, 'products' => $products]);
}

// ── Clients du magasin (client/order/new.twig) ──
if ($method === 'GET' && preg_match('#^/shops/\d+/clients$#', $path)) {
    $C = fn($id, $b2b, $name, $sur, $company, $phone) => ['id' => $id, 'is_b2b' => $b2b ? 1 : 0, 'name' => $name, 'surname' => $sur, 'company_name' => $company, 'phone' => $phone, 'tax_number' => null];
    out(($_GET['type'] ?? '') === 'b2b'
        ? [$C(303, true, null, null, 'Cabinet Lemaire', '+32 2 000 00 09')]
        : [$C(302, false, 'Claire', 'Dubois', null, '+32 470 00 00 01'), $C(304, false, 'Youssef', 'Amrani', null, '+32 470 00 00 02'), $C(305, false, 'Sofia', 'Marchetti', null, '+32 470 00 00 03')]);
}

// ── Réclamations fournisseurs (complaints/overview.twig) ──
if ($method === 'GET' && preg_match('#^/shops/\d+/material-complaints$#', $path)) {
    $R = fn($id, $key, $created, $updated, $sup, $mat, $sku, $order, $rc, $rn, $qty, $unit, $status, $desc, $resp = null, $req = null, $acc = null, $comp = null, $att = 0) => [
        'id' => $id, 'id_shop' => 1, 'id_material' => 900 + $id, 'material_name' => $mat, 'supplier_name' => $sup, 'supplier_sku' => $sku, 'reason_code' => $rc,
        'reason_name' => $rn, 'description' => $desc, 'order_key' => $order, 'status' => $status, 'created_at' => $created, 'updated_at' => $updated,
        'complaint_key' => $key, 'qty' => $qty, 'unit_name' => $unit, 'production_response' => $resp, 'requested_action' => $req, 'accepted_qty' => $acc,
        'compensation_method' => $comp, 'attachments' => array_map(fn($i) => ['uuid' => "att-$id-$i", 'original_name' => "photo-$i.jpg", 'mime_type' => 'image/jpeg', 'size_bytes' => 412000], range(1, $att))];
    out([
        $R(42, 'R-0042', $bDay(-2) . 'T08:25:00', $bDay(-1) . 'T10:05:00', 'Primeurs du Sablon', 'Fraises gariguette, barquette 500 g', 'PS-0412', 'CMD-2026-5008', 'DAMAGED', 'Produit abîmé', 2, 'pcs', 'IN_REVIEW',
            'Deux barquettes écrasées au fond du colis, fruits coulants.', 'Nous vérifions avec le transporteur.', 'REPLACEMENT', null, null, 2),
        $R(41, 'R-0041', $bDay(-2) . 'T08:20:00', $bDay(-2) . 'T08:20:00', 'Primeurs du Sablon', 'Citrons jaunes, filet 1 kg', 'PS-0230', 'CMD-2026-5008', 'MISSING', 'Produit manquant', 1, 'pcs', 'NEW',
            'Un filet manquant sur quatre.', null, 'CREDIT'),
        $R(39, 'R-0039', $bDay(-9) . 'T09:10:00', $bDay(-7) . 'T15:40:00', 'Moulins de la Dyle', 'Farine de froment T45, sac 25 kg', 'MD-4525', 'CMD-2026-4987', 'DAMAGED', 'Produit abîmé', 1, 'pcs', 'ACCEPTED',
            'Sac percé à la livraison, farine répandue dans le colis.', 'Sac remplacé à la prochaine livraison.', 'REPLACEMENT', 1, 'REPLACEMENT', 1),
        $R(36, 'R-0036', $bDay(-16) . 'T14:30:00', $bDay(-14) . 'T11:00:00', 'Emballages Meuse', 'Sachet cougnou 20x35', 'EM-2035', 'CMD-2026-4950', 'WRONG_PRODUCT', 'Mauvais produit', 200, 'pcs', 'REJECTED',
            'Sachets 15x30 livrés à la place des 20x35.', 'La référence 15x30 figurait sur la commande.', 'REPLACEMENT', 0, null),
    ]);
}
if ($method === 'GET' && $path === '/material-complaint-reasons') {
    out([['code' => 'DAMAGED', 'name' => 'Produit abîmé'], ['code' => 'MISSING', 'name' => 'Produit manquant'], ['code' => 'TEMPERATURE', 'name' => 'Température trop haute'],
        ['code' => 'EXPIRY', 'name' => 'Date trop courte'], ['code' => 'WRONG_PRODUCT', 'name' => 'Mauvais produit'], ['code' => 'OTHER', 'name' => 'Autre']]);
}
// Commandes fournisseurs livrées, pour le formulaire de réclamation (complaints/create.twig). Le carnet de production garde la route commune.
// Seuls les champs lus par create.twig : id, order_key, delivered_on et, par produit, id_material, material_name, supplier_sku, id_unit, unit_name, pack_quantity, pack_size_in_base_unit.
if ($method === 'GET' && preg_match('#^/shops/\d+/orders$#', $path) && ($_GET['status'] ?? '') === 'DELIVERED') {
    $M = fn($id, $name, $sku, $packs, $size, $unit) => ['id_material' => $id, 'material_name' => $name, 'supplier_sku' => $sku, 'id_unit' => 5, 'unit_name' => $unit, 'pack_quantity' => $packs, 'pack_size_in_base_unit' => $size];
    out([
        ['id' => 5010, 'order_key' => 'CMD-2026-5010', 'delivered_on' => $bDay(-1) . ' 14:20:00', 'products' => [
            $M(311, 'Sachet cougnou 20x35', 'EM-2035', 2, 500, 'pcs'), $M(312, 'Étiquette 58x40', 'EM-5840', 2, 1000, 'pcs'), $M(313, 'Boîte à tarte 24 cm', 'EM-2424', 2, 50, 'pcs')]],
        ['id' => 5008, 'order_key' => 'CMD-2026-5008', 'delivered_on' => $bDay(-2) . ' 08:10:00', 'products' => [
            $M(401, 'Fraises gariguette, barquette 500 g', 'PS-0412', 6, 1, 'pcs'), $M(402, 'Citrons jaunes, filet 1 kg', 'PS-0230', 4, 1, 'pcs')]],
        ['id' => 5007, 'order_key' => 'CMD-2026-5007', 'delivered_on' => $bDay(-3) . ' 07:35:00', 'products' => [
            $M(201, 'Beurre doux 82 %, plaque 2 kg', 'LF-2204', 6, 1, 'pcs'), $M(202, 'Crème fraîche 35 %, 1 L', 'LF-1310', 8, 1, 'pcs'), $M(203, 'Lait entier, 1 L', 'LF-1001', 12, 1, 'pcs')]],
    ]);
}
