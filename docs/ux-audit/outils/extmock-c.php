<?php
// Routes de bouchon du groupe c (incluses par extmock.php avant tools/mock-api). Utiliser $method, $path, $today et out().

// Profil (/me) : compte du magasin lié à la tablette, lu par DeviceRepository::getMe() puis DeviceModel.
// Mêmes valeurs fictives que mock_shops() (magasin 1, Bruxelles Centre) pour rester cohérent avec l'écran de connexion.
// Seulement les champs que DeviceModel lit (id, name, tax_number, street, street_number, city, zip, phone, email, country_code) : aucun champ inventé.
if ($method === 'GET' && $path === '/devices/me') {
    out(['id' => 1, 'name' => "L'Atelier — Bruxelles Centre", 'tax_number' => 'BE0700.000.001', 'street' => 'Rue du Marché aux Herbes',
        'street_number' => '42', 'city' => 'Bruxelles', 'zip' => '1000', 'phone' => '+32 2 000 00 01', 'email' => 'atelier1@example.test', 'country_code' => 'BE']);
}
