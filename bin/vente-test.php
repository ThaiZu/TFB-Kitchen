<?php
/** Le verrou du module Vente, les textes des cinq langues et les règles qui protègent les données. */
require __DIR__ . '/../vendor/autoload.php';

use App\Kitchen\app\Models\Order\OrderModel;
use App\Kitchen\app\Services\Vente\VenteService as V;
use App\Kitchen\core\Support\{AppModule, Language, VenteGate as G};

$n = 0;
$ok = static function (bool $c, string $m) use (&$n): void { ++$n; if (!$c) throw new RuntimeException($m); };
$T = 'test.tfbuddy.com';

// Ouvert sur le serveur de test relié à l'API de test, et sur la machine de développement. Rien d'autre.
$ok(G::allows($T, "https://$T", 'fpm-fcgi') && G::allows($T, "https://$T/api", 'apache2handler'), 'test');
$ok(G::allows('127.0.0.1', 'http://127.0.0.1:8081', 'cli-server') && G::allows('localhost', 'http://localhost:8081', 'cli'), 'local');
foreach ([['tfbuddy.com', "https://tfbuddy.com"], ['tfbuddy.com', "https://$T"], ['www.tfbuddy.com', "https://$T"], [$T, 'https://tfbuddy.com'], [$T, ''], [$T, 'http://127.0.0.1'],
    ['', "https://$T"], ["x$T", "https://$T"], ["$T.example.com", "https://$T"], [$T, "https://$T.example.com"], ['_', "https://$T"], ['127.0.0.1', 'http://127.0.0.1'], ['localhost', 'https://tfbuddy.com']] as [$host, $api]) {
    $ok(!G::allows($host, $api, 'fpm-fcgi'), "fermé : $host -> $api");
}
$ok(!G::allows('localhost', 'https://tfbuddy.com', 'cli-server'), 'une machine de développement reliée à la production reste fermée');

// Fermé : les cookies ne changent rien et aucune route n'existe.
define('ROOT', '/kitchen'); define('API_BASE_URL', 'https://tfbuddy.com');
$_SERVER['SERVER_NAME'] = 'tfbuddy.com'; $_COOKIE = [AppModule::COOKIE => 'vente', Language::COOKIE => 'nl'];
$ok(AppModule::current() === 'production' && AppModule::forPath('/vente/waste') === 'production' && Language::chosen() === null, 'cookies ignorés en production');
$routes = new FastRoute\RouteCollector(new FastRoute\RouteParser\Std(), new FastRoute\DataGenerator\GroupCountBased());
(require __DIR__ . '/../src/core/Bootstrap/Routes/VenteRoutes.php')($routes);
$ok($routes->getData() === [[], []], 'aucune route en production');

// Textes : mêmes clés, rien de vide, et chaque clé demandée existe.
$page = static fn(string $l, string $f): array => json_decode(file_get_contents(__DIR__ . "/../src/core/I18n/translations/page/$l/$f.json"), true, 9, JSON_THROW_ON_ERROR);
$fr = $page('fr', 'vente'); $nl = $page('nl', 'vente');
$ok(array_keys($fr) === array_keys($nl), 'mêmes clés FR et NL');
foreach ($fr as $k => $text) $ok(trim($text) !== '' && trim($nl[$k]) !== '' && substr_count($text, '{') === substr_count($nl[$k], '{'), $k);
$shell = $page('fr', 'vente_shell');
$ok(!array_filter(array_keys($page('fr', 'page_components')), static fn($k) => str_starts_with($k, 'vt_')), 'rien du module dans les textes de production');
foreach (['nl', 'en', 'pl', 'it'] as $l) foreach ($shell as $k => $_) $ok(($page($l, 'vente_shell')[$k] ?? '') !== '', "$l $k");
preg_match_all("/\\bt\\('([a-z_]+)'/", file_get_contents(__DIR__ . '/../public/assets/js/vente.js'), $m);
foreach (array_unique($m[1]) as $k) if (!str_ends_with($k, '_')) $ok(isset($fr['v_' . $k]), "texte manquant : v_$k");
foreach (V::STATUSES as $s) $ok(isset($fr['v_status_' . $s]), $s);
foreach (V::REASONS as $r) $ok(isset($fr['v_r_' . $r]), $r);

// Produits : pas de coût, pas de prix à zéro, « pas rempli » ne devient jamais « aucun allergène ».
$p = V::productRow(['id' => 1, 'name' => 'A', 'portion_price_gross' => '0.00', 'calculated_cost' => 3, 'webshop' => ['allergen_codes' => []]]);
$ok($p['price'] === null && $p['al'] === null && !str_contains(json_encode($p), 'cost'), 'produit incomplet');
$c = V::productRow(['id' => 2, 'name' => 'B', 'portion_price_gross' => '2.10', 'webshop' => ['allergen_codes' => ['milk']]]);
$ok($c['price'] === 2.1 && $c['al'] === ['milk'], 'produit rempli');

// Commande : prix du catalogue, jamais du navigateur.
$in = ['client' => 7, 'date' => '2026-05-02', 'time' => '10:00', 'comment' => ' x ', 'lines' => [['id' => 2, 'q' => 3, 'price' => 0.01]]];
$o = V::orderPayload($in, [$p, $c], '2026-05-01');
$ok($o['total'] === 6.3 && $o['data']['products'][0]['unit_gross_price'] === 2.1 && $o['data']['comment'] === 'x', 'prix du catalogue');
foreach (['when' => ['date' => '2026-04-30'], 'client' => ['client' => 0], 'lines' => ['lines' => []], 'price' => ['lines' => [['id' => 1, 'q' => 1]]]] as $why => $bad) $ok((V::orderPayload($bad + $in, [$p, $c], '2026-05-01')['reason'] ?? '') === $why, $why);

// Clients : un seul numéro, plusieurs façons de l'écrire.
$ok(count(array_unique(array_map(V::phoneKey(...), ['+32 470 00 00 01', '0032470000001', '0470/00.00.01', '32470000001', '+32 (0)470 00 00 01']))) === 1, 'téléphone');
$z = ['name' => 'Zoë Voorbeeld', 'phone' => '0470 00 00 02'];
$ok(V::matches($z, 'zoe') && V::matches($z, '0470 00') && V::matches($z, '+32 470 00') && V::matches($z, '0470') && V::matches($z, '+32 470') && !V::matches($z, 'emma') && !V::matches($z, ' '), 'recherche');

// Poubelle : exactement une photo par article.
$w = ['date' => '2026-05-01', 'expected_revision' => 1, 'request_id' => '00000000-0000-4000-a000-000000000000', 'line' => ['id_product' => 1, 'quantity' => '2', 'reason' => 'damage', 'photo' => str_repeat('a', 32), 'expected_stock' => '4.0000', 'expected_movement_id' => '9']];
$ok(count(V::wastePayload($w)['lines'][0]['photo_ids']) === 1, 'une photo');
foreach ([['photo' => null], ['photo' => ['a', 'b']], ['reason' => 'other_waste'], ['reason' => 'x'], ['quantity' => '0'], ['quantity' => '1.5']] as $bad) $ok(V::wastePayload(['line' => $bad + $w['line']] + $w) === null, json_encode($bad));

// Remise : tout autre changement de la commande se voit.
$order = ['id' => 1, 'id_shop' => 2, 'id_client' => 3, 'comment' => 'x', 'pick_up_datetime' => '2026-05-01 10:00:00', 'products' => [['id_product' => 1, 'quantity' => 2]]];
$print = static fn(array $x) => V::fingerprint(new OrderModel($x + $order));
$ok($print(['order_status' => 'picked_up']) === $print([]) && $print(['products' => []]) !== $print([]) && $print(['comment' => null]) !== $print([]), 'empreinte');
$half = V::orderRow(new OrderModel(['products' => [['id_product' => 1, 'quantity' => 1, 'product_portion_type' => 'ONE_HALF', 'id_product_portion' => 4]]] + $order));
$ok($half['lines'][0]['part'] === '1/2' && $half['give'] === false, 'demi, et remise fermée');
$ok(V::canHandOver(new OrderModel(['comment' => 'TEST tablette'] + $order)) && !V::canHandOver(new OrderModel(['comment' => 'attester'] + $order)), 'commande TEST');
$names = static fn(array $rows) => array_column($rows, 'name');
$ok(V::composition('') === [] && V::composition('Ingrédients: .') === [], 'composition vide');
$c = V::composition('Ingrediënten: Framboises, Crème Chibouste (Crème fraiche 40%, Sucre (Blanc), Crème pâtissière (Poche)), Crème sucrée (15%) (Crème, Sucre (Blanc)), Cookie (cru).');
$ok($names($c) === ['Framboises', 'Crème Chibouste', 'Crème sucrée (15%)', 'Cookie (cru)'], 'composition en lignes');
$ok($c[1]['sub'] === 'Crème fraiche 40%, Sucre (Blanc), Crème pâtissière (Poche)' && $c[2]['sub'] === 'Crème, Sucre (Blanc)', 'détail des préparations');
$ok($names(V::composition('Ingrédients: Quiche roquette, chèvre & miel.', ['Quiche roquette, chèvre & miel'])) === ['Quiche roquette, chèvre & miel'], 'nom avec virgule');
$ok($names(V::composition('Ingrédients: ETOILE 2,5CM, Sucre (Blanc.')) === ['ETOILE 2,5CM, Sucre (Blanc'], 'parenthèse oubliée : texte entier');
echo "Vente : $n vérifications OK\n";
