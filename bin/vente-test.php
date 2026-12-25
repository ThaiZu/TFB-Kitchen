<?php
/** Le verrou du module Vente, les textes des cinq langues et les règles qui protègent les données. */
require __DIR__ . '/../vendor/autoload.php';

use App\Kitchen\app\Models\Order\OrderModel;
use App\Kitchen\app\Services\Vente\VenteService as V;
use App\Kitchen\app\Services\Vente\VenteOffers as O;
use App\Kitchen\app\Repositories\Order\OrderRepository;
use App\Kitchen\core\Support\{AppModule, GlobalRegistry, Language, ShiftSession, VenteGate as G};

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
// Les états viennent du kit : les mêmes mots dans les deux modules.
$words = static fn(string $l): array => ((new App\Kitchen\core\Twig\KitExtension($l))->getFunctions()[2]->getCallable())()['text']['order_states'];
foreach (['fr', 'nl', 'en', 'pl', 'it'] as $l) foreach (OrderModel::STATES as $s) $ok(($words($l)[$s] ?? '') !== '', "$l $s");
$ok($words('fr')['cancelled'] === 'Annulée' && V::orderRow(new OrderModel(['id' => 1, 'pick_up_datetime' => '2026-05-02 10:00:00', 'order_status' => 'cancelled']))['status'] === 'cancelled', 'une commande annulée se dit « Annulée » dans « À retirer » aussi');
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
// Une commande finie ne se remet pas : retirée, non retirée ou annulée, rien ne part vers TF Buddy.
defined('JWT_SECRET_KEY') || define('JWT_SECRET_KEY', 'secret-de-test');
GlobalRegistry::set('user', ['shop_id' => 2]);
$_COOKIE[ShiftSession::COOKIE] = ShiftSession::rules()->sign(41, 'Nora', time(), time(), JWT_SECRET_KEY, 2, '2026-05-01');
$repo = new class extends OrderRepository {
    public string $state = ''; public array $sent = []; public array $order = [];
    public function __construct() {}
    public function getById(int $id): ?OrderModel { return new OrderModel(['order_status' => $this->state, 'comment' => 'TEST'] + $this->order); }
    public function update(int $id, array $data): array { $this->sent[] = $data; return ['success' => false]; }
};
$repo->order = $order;
$desk = (new ReflectionClass(V::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(V::class, 'orders'))->setValue($desk, $repo);
foreach (['picked_up', 'unpicked', 'cancelled', 'CANCELED'] as $repo->state) {
    $r = $desk->handover(1, '2026-05-01');
    $ok($r['code'] === 409 && $r['reason'] === 'done' && $repo->sent === [], "remise refusée : {$repo->state}");
}
$repo->state = 'completed';
$ok($desk->handover(1, '2026-05-01')['code'] === 502 && count($repo->sent) === 1, 'une commande prête part bien');
$names = static fn(array $rows) => array_column($rows, 'name');
$ok(V::composition('') === [] && V::composition('Ingrédients: .') === [], 'composition vide');
$c = V::composition('Ingrediënten: Framboises, Crème Chibouste (Crème fraiche 40%, Sucre (Blanc), Crème pâtissière (Poche)), Crème sucrée (15%) (Crème, Sucre (Blanc)), Cookie (cru).');
$ok($names($c) === ['Framboises', 'Crème Chibouste', 'Crème sucrée (15%)', 'Cookie (cru)'], 'composition en lignes');
$ok($c[1]['sub'] === 'Crème fraiche 40%, Sucre (Blanc), Crème pâtissière (Poche)' && $c[2]['sub'] === 'Crème, Sucre (Blanc)', 'détail des préparations');
$ok($names(V::composition('Ingrédients: Quiche roquette, chèvre & miel.', ['Quiche roquette, chèvre & miel'])) === ['Quiche roquette, chèvre & miel'], 'nom avec virgule');
$ok($names(V::composition('Ingrédients: ETOILE 2,5CM, Sucre (Blanc.')) === ['ETOILE 2,5CM, Sucre (Blanc'], 'parenthèse oubliée : texte entier');
// Période : récurrente, à cheval sur l'année, sans dates utiles.
$per = static fn(string $a, string $b, string $today, int $again = 1, int $active = 1) => O::periods([['name' => '🎄 Noël', 'start_date' => $a, 'end_date' => $b, 'is_recurring' => $again, 'is_active' => $active]], $today)[0] ?? null;
$ok($per('2025-10-18', '2026-01-15', '2030-12-23') === ['name' => 'Noël', 'on' => true, 'from' => '10-18', 'to' => '01-15', 'next' => null], 'à cheval sur l’année');
$ok($per('2025-10-18', '2026-01-15', '2030-01-15')['on'] && !$per('2025-10-18', '2026-01-15', '2030-01-16')['on'] && !$per('2025-10-18', '2026-01-15', '2030-10-17')['on'], 'bords de la période');
$ok(!$per('2025-06-01', '2025-09-01', '2026-07-01', 0)['on'] && $per('2025-06-01', '2025-09-01', '2026-07-01')['on'], 'une seule fois ou chaque année');
$ok($per('2000-01-01', '2000-12-31', '2026-05-01')['from'] === null && $per('2026-03-17', '2036-03-17', '2026-05-01', 0)['from'] === null, 'toute l’année : pas de dates');
$ok($per('2025-01-01', '2025-12-31', '2026-05-01', 1, 0) === null && O::periods([['is_active' => 1]], '2026-05-01') === [], 'période coupée ou illisible');

// Promotions : seulement ce qui vaut pour ce produit, ici, aujourd'hui.
$now = new DateTimeImmutable('2026-12-23 10:00'); // un mercredi
$promo = static fn(array $x = []) => O::row($x + ['status' => 'ACTIVE', 'name' => 'P', 'reward_product_ids' => [1], 'discount_type' => 'PERCENTAGE_DISCOUNT', 'discount_value' => '20.00'], 1, 7, 4, $now);
$ok($promo()['off'] === ['PERCENTAGE_DISCOUNT', 20.0], 'promotion du produit');
$ok(is_array($promo(['reward_product_ids' => [], 'reward_category_ids' => [7]])) && is_array($promo(['reward_product_ids' => [['id_product' => 1]]])) && is_array($promo(['reward_product_ids' => null, 'reward' => ['product_ids' => [1]]])) && is_array($promo(['reward_product_ids' => null, 'products' => [['id' => 1]]])), 'formes de la cible');
foreach ([['status' => 'DRAFT'], ['activation_mode' => 'VOUCHER_ONLY'], ['valid_from' => '2026-12-24'], ['valid_to' => '2026-12-22'], ['reward_product_ids' => [2]], ['reward_category_ids' => [7], 'excluded_product_ids' => [1]], ['reward_product_ids' => [], 'reward_category_ids' => [7], 'excluded_product_ids' => [['id_product' => 1]]],
    ['shop_scope_type' => 'SELECTED_SHOPS', 'shop_ids' => [2]], ['schedule' => [['day_of_week' => 4, 'time_from' => '08:00', 'time_to' => '09:00']]]] as $x) $ok($promo($x) === false, json_encode($x));
$ok(is_array($promo(['valid_to' => '2026-12-23'])) && $promo(['schedule' => [['day_of_week' => 3, 'time_from' => '17:00:00', 'time_to' => '19:00:00']]])['hours'] === [['17:00', '19:00']], 'dernier jour, heures du jour');
$ok($promo(['reward_product_ids' => null]) === null, 'cible inconnue : à vérifier');
$ok(O::items(['foo' => 1]) === null && O::items(null) === null && O::items(['items' => []]) === [] && O::items(['status' => 'success', 'data' => []]) === [], 'réponse inconnue : pas « aucune »');
$one = [['status' => 'ACTIVE', 'reward_product_ids' => [1]]];
$ok(count(O::forProduct(['items' => $one, 'sure' => true], 1, 7, 4, $now)['rows']) === 1 && O::forProduct(['items' => $one, 'sure' => true], 2, 7, 4, $now) === ['rows' => [], 'sure' => true], 'par produit');
$ok(O::forProduct(['items' => [['reward_product_ids' => [1], 'schedule' => [['x' => 1]]]], 'sure' => true], 1, 7, 4, $now) === ['rows' => [], 'sure' => false], 'horaire illisible : à vérifier');
foreach ([['status' => 'RUNNING'], ['status' => 1], ['schedule' => [['day_of_week' => 0]]], ['schedule' => [['day_of_week' => 'SUNDAY']]], ['products' => ['x']]] as $x) $ok($promo($x) === null, 'pas clair : à vérifier ' . json_encode($x));
$ok(O::items(['data' => [], 'pagination' => ['pages' => 2]]) === null && O::items(['items' => [], 'pagination' => ['total_pages' => 2]]) === null && O::items(['items' => [], 'pagination' => ['total' => 3]]) === null && O::items(array_fill(0, 200, [])) === null, 'liste coupée');
$ok(O::row(['items' => [['id_product' => 1, 'id_category' => 7]]], 99, 7, 4, $now) === false && O::row(['bundle_products' => [['id' => 55, 'id_product' => 1]]], 55, 9, 4, $now) === false && is_array(O::row(['trigger_products' => [5], 'reward_product_ids' => [1]], 5, 9, 4, $now)), 'seulement les bons produits');
// La forme vraie du calcul de panier du webshop.
$cougnou = ['id_promotion' => 24, 'name' => 'Cougnou 4+1', 'promotion_type' => 'BUY_X_GET_Y', 'bundle_price' => null, 'minimum_receipt_gross' => null, 'promotion_total_gross_after_discount' => '11.60', 'discount_total' => '2.90',
    'items' => [['id_product' => 10, 'product_name' => 'Cougnou', 'product_portion_type' => null, 'quantity' => '5.00000000', 'role' => 'trigger_and_reward', 'trigger_quantity' => '4', 'reward_quantity' => '1']], 'reward' => ['type' => 'FREE', 'quantity' => 1, 'value' => null], 'reward_options' => [['id_product' => 10], ['id_product' => 11]]];
$s = O::suggestions(['promotion_suggestions' => [$cougnou], 'bundle_suggestions' => []]);
$ok($s[0]['products'] === [10, 11] && !$s[0]['bundle'] && O::deal($s[0], 10)['deal'] === ['items' => [['id' => 10, 'name' => 'Cougnou', 'q' => 5.0, 'extra' => 1.0, 'part' => '']], 'pay' => 11.6, 'full' => 14.5, 'gift' => ['FREE', null]], 'cougnou 4+1');
// Un seul nom partout, et le gain seulement quand la réponse le donne pour ce produit.
$ok(O::deal($s[0], 10)['lot'] === [5.0, 4.0, ''] && O::deal($s[0], 11)['lot'] === [5.0, 4.0, ''] && O::brief(O::deal($s[0], 10)) === ['name' => 'Cougnou 4+1', 'lot' => [5.0, 4.0, ''], 'off' => ['FIXED_AMOUNT_DISCOUNT', 2.9]] && O::brief(O::deal($s[0], 11))['off'] === null, 'cinq pour le prix de quatre, avec le gain');
$lot = static fn(array $x) => O::deal(O::suggestions(['promotion_suggestions' => [$x + $cougnou]])[0], 10)['lot'];
$ok($lot(['promotion_total_gross_after_discount' => '12.60', 'discount_total' => '1.90']) === null && $lot(['reward' => ['type' => 'FIXED_PRICE', 'value' => '1.00']]) === null && $lot(['reward' => ['type' => 'PERCENTAGE_DISCOUNT', 'value' => '100']]) === [5.0, 4.0, ''] && $lot(['reward' => ['type' => 'PERCENTAGE_DISCOUNT', 'value' => '50']]) === null && $lot(['reward' => null]) === null && $lot(['items' => [...$cougnou['items'], ['id_product' => 11]]]) === null, 'le prix d’un autre compte ne se dit pas « 5 pour le prix de 4 »');
$ok(O::brief(['name' => 'Fin de journée', 'off' => ['PERCENTAGE_DISCOUNT', 20.0]]) === ['name' => 'Fin de journée', 'lot' => null, 'off' => ['PERCENTAGE_DISCOUNT', 20.0]] && O::brief(['name' => 'x', 'off' => null])['off'] === null, 'la remise de la caisse, telle quelle');
$ok(O::deal($s[0], 11)['deal'] === null && O::deal($s[0], 11)['name'] === 'Cougnou 4+1', 'le prix d’un autre produit n’est pas montré');
$ok(count(O::suggestions(['promotion_suggestions' => [$cougnou], 'bundle_suggestions' => [$cougnou]])) === 1 && O::suggestions(['promotion_suggestions' => [['promotion_type' => 'BUNDLE'] + $cougnou]])[0]['bundle'], 'pas en double, bundle reconnu');
$ok(O::suggestions(null) === null && O::suggestions(['success' => true]) === null && O::suggestions(['promotion_suggestions' => [['name' => 'x']]]) === null && O::suggestions(['promotion_suggestions' => []]) === [], 'illisible n’est pas « aucune »');
// Ce qu'on propose avec : en vente, avec un prix et une photo, jamais le produit lui-même.
$sell = 'App\\Kitchen\\app\\Services\\Vente\\VenteSell'; $all = [['id' => 1, 'is_active' => 1, 'start_date' => '2000-01-01', 'end_date' => '2000-12-31', 'is_recurring' => 1]];
foreach (['Viennoiserie Ind.' => 'morning', 'Cougnou' => 'morning', 'Pain Tradition' => 'bread', 'Petite Boulangerie' => 'bread', 'Sandwiches garnis' => 'lunch', 'Plateau Sandwich' => 'platter', 'Tartes – Ø 28 cm' => 'dessert', 'Boissons froides' => 'drink', 'Chocolaterie' => 'grocery', 'Extra' => 'other', 'Bundle' => 'bundle', 'Cookies' => 'snack', 'Entremets - Individuel' => 'snack', 'Tartissières - 19Ø' => 'dessert'] as $shelf => $family) $ok($sell::family(['shelf' => $shelf, 'base' => 'x', 'name' => 'x']) === $family, "famille $shelf");
$row = static fn(int $id, string $name, string $shelf, array $x = []) => $x + ['id' => $id, 'name' => $name, 'base' => $name, 'shelf' => $shelf, 'price' => 2.0, 'image' => 'i', 'bundle' => false, 'web' => true, 'periods' => $all];
$list = [$row(1, 'Croissant', 'Viennoiserie Ind.'), $row(2, 'Cécémel', 'Boissons froides'), $row(3, 'Cookie Lait', 'Cookies', ['image' => null]), $row(4, 'Cookie Noir', 'Cookies', ['periods' => []]), $row(5, 'Brioche', 'Petite Boulangerie', ['price' => null])];
$ok(array_column($sell::companions($list, $list[0], '2026-12-23'), 'id') === [2], 'ni sans photo, ni sans prix, ni hors période');
$coffee = $row(6, 'Café', 'Boissons chaudes', ['image' => null, 'web' => false]);
$ok(array_column($sell::companions([...$list, $coffee], $list[0], '2026-12-23'), 'id') === [6, 2], 'le café se propose sans photo');
$ok(array_column($sell::companions([$coffee, $row(10, 'Chocolat Chaud', 'Boissons chaudes', ['image' => null]), ...$list], $list[0], '2026-12-23'), 'id') === [6, 2], 'une seule case sans photo');
$ok($sell::companions($list, $row(9, 'Lunch', 'Bundle'), '2026-12-23') === [] && $sell::family($row(9, 'Cramique', 'Petite Boulangerie')) === 'morning', 'rien avec un bundle, cramique au petit-déjeuner');
$ok($sell::companions([$row(7, 'Soupe Courgette', 'Soupes')], $row(8, 'Soupe Carotte', 'Soupes'), '2026-12-23') === [], 'pas une soupe avec une soupe');
$ok($per('2025-03-01', '2025-05-01', '2026-07-01')['next'] === '2027-03-01' && $per('2025-09-01', '2025-11-01', '2026-07-01')['next'] === '2026-09-01' && $per('2026-03-01', '2026-04-01', '2026-07-01', 0)['next'] === null, 'date de retour');
$svc = V::class;
$till = static fn(...$why) => $svc::sold(['data' => ['products' => [['id' => 1, 'reasons' => []], ['id' => 2, 'reasons' => $why]]]])[2];
$ok($till('STOCK_POSITIVE', 'INVENTORY_INITIALIZED') === 'now' && $till(['code' => 'STOCK_POSITIVE']) === 'now', 'épuisé reste vendu ici');
$ok($till('ACTIVE_PERIOD', 'STOCK_POSITIVE') === 'later' && $till('SHOP_SALE_ENABLED', 'ACTIVE_PERIOD') === 'no' && $till('PRICE_CONFIGURED') === 'no' && $till('AUTRE') === 'no', 'hors période, pas ce magasin');
$ok($svc::sold(null) === null && $svc::sold([]) === null && $svc::sold(['products' => [['id' => 1, 'reasons' => ['PRODUCT_ACTIVE']]]]) === null, 'réponse illisible ou vide : on ne vide pas la liste');
$ok($svc::onSale(['sold' => 'now'] + $list[0], '2026-12-23') && !$svc::onSale(['sold' => 'no'] + $list[0], '2026-12-23') && $svc::onSale(['sold' => null] + $list[0], '2026-12-23')
    && !$svc::onSale(['sold' => null] + $row(20, 'Carton', 'B.2.B - Cartons'), '2026-12-23') && !$svc::onSale(['sold' => null, 'price' => null] + $list[0], '2026-12-23') && !$svc::onSale(['sold' => null, 'periods' => []] + $list[0], '2026-12-23'), 'sans la caisse : période, prix, rayon');
$ok($svc::allergenCodes("Céréales contenant du gluten, Œufs, Lait, Fruits à coque, Arachides, Graines de sésame, Poisson, Moutarde, Soja") === ['cereals_gluten', 'eggs', 'milk', 'nuts', 'peanuts', 'sesame_seeds', 'fish', 'mustard', 'soybeans']
    && $svc::allergenCodes("Glutenhoudende granen, Eieren, Melk, Noten, Pinda's, Sesamzaad, Vis, Mosterd, Soja") === ['cereals_gluten', 'eggs', 'milk', 'nuts', 'peanuts', 'sesame_seeds', 'fish', 'mustard', 'soybeans'], 'allergènes par leur nom');
$ok($svc::allergenCodes('Lait, Truc inconnu') === ['milk', 'Truc inconnu'] && $svc::allergenCodes('') === [], 'un nom inconnu reste écrit');
foreach (['Tartes – Ø 28 cm' => 'tartes.png', 'Tarte Fruits Frais' => 'tartes.png', 'Croutes Fruits Frais' => 'tartes.png', 'Boissons chaudes' => 'bc.png', 'Boissons froides' => 'bf.png', 'Plateau Sandwich' => 'ps.png', 'Plat Prepare - Chaud' => 'traiteur.svg', 'Petite Boulangerie' => 'pb.png', 'Pâtisserie individuelle' => 'p1.png', 'Épicerie' => 'epicerie.svg', 'B.2.B - Cartons' => 'b-2-b.svg'] as $shelf => $file) $ok($sell::drawing($shelf) === $file, "dessin de $shelf");
$ok($sell::drawing('Autre') === null, 'rayon sans dessin');
preg_match_all("/=> '([a-z0-9-]+\\.(?:png|svg))'/", file_get_contents(__DIR__ . '/../src/app/Services/Vente/VenteSell.php'), $files);
foreach ($files[1] as $file) $ok(is_file(__DIR__ . "/../public/assets/images/vente/$file"), "fichier $file");

// La jauge des promotions : les règles, puis le prix, comme TF Buddy les calcule.
$cart = 'App\\Kitchen\\app\\Services\\Vente\\VenteCart';
$here = [['id' => 10, 'id_cat' => 7], ['id' => 11, 'id_cat' => 7], ['id' => 12, 'id_cat' => 8]];
$snap = static fn(array $t = [], array $r = [], array $x = []) => $x + ['id' => 24, 'name' => 'Cougnou 4+1', 'promotion_type' => 'BUY_X_GET_Y', 'is_repeatable' => true, 'schedule' => [], 'activation_mode' => 'AUTOMATIC', 'valid_from' => '2026-11-01 06:00:00', 'valid_to' => '2027-01-31 18:00:00',
    'trigger' => $t + ['quantity' => 4, 'quantity_unit' => 'ITEM', 'category_targets' => [['id_category' => 7, 'portion_scope' => 'ANY']]], 'reward' => $r + ['quantity' => 1, 'type' => 'FREE', 'value' => null, 'delivery_mode' => 'IMMEDIATE', 'selection_strategy' => 'CHEAPEST', 'category_targets' => [['id_category' => 7, 'portion_scope' => 'ANY']]]];
$rule = $cart::rule($snap(), [], $here);
$ok($rule['buy'] === ['10', '11'] && $rule['same'] && $rule['max'] === null && $rule['x'] === 4, 'tout le rayon, même hors webshop');
$ok($cart::rule($snap(['excluded_product_ids' => [11]], ['excluded_products' => [['id' => 11]]]), [], $here)['get'] === ['10'], 'produit exclu');
$quarter = [['id_category' => 7, 'portion_scope' => 'ONE_QUARTER']]; $cuts = ['10:2' => ['id' => 10, 'part' => 2, 'type' => 'ONE_QUARTER', 'price' => 6.9], '11:5' => ['id' => 11, 'part' => 5, 'type' => 'ONE_HALF', 'price' => 9.0]];
$ok($cart::rule($snap(['category_targets' => $quarter], ['category_targets' => $quarter]), $cuts, $here)['get'] === ['10:2'], 'les quarts seulement : ni entière, ni demi');
$ok($cart::rule($snap([], [], ['is_repeatable' => false]), [], $here)['max'] === 1, 'une seule fois');
foreach ([$snap(['quantity_unit' => 'GRAM']), $snap([], ['type' => 'PERCENTAGE_DISCOUNT']), $snap([], ['delivery_mode' => 'VOUCHER']), $snap([], ['selection_strategy' => 'MOST_EXPENSIVE']), $snap([], [], ['schedule' => [['day_of_week' => 1]]]), $snap([], [], ['activation_mode' => 'VOUCHER_ONLY']), $snap([], [], ['promotion_type' => 'BUNDLE']), $snap(['category_targets' => [], 'product_ids' => [10]]), $snap(['quantity' => 0])] as $x) $ok($cart::rule($x, [], $here) === null, 'pas de jauge plutôt qu’une jauge fausse');
$line = static fn(string $key, int $q, float $price = 2.9) => ['key' => $key, 'q' => $q, 'price' => $price];
$less = static fn(array $r, array $l, string $d = '2026-12-24') => array_filter($cart::less([$r], $l, $d));
$ok($less($rule, [$line('10', 4)]) === [] && $less($rule, [$line('10', 5)]) == ['10' => 2.9] && $less($rule, [$line('10', 9)]) == ['10' => 2.9] && $less($rule, [$line('10', 10)]) == ['10' => 5.8], '4, 5, 9, 10 cougnous');
$ok($less($rule, [$line('10', 4), $line('11', 1, 4.0)]) == ['10' => 2.9] && $less($rule, [$line('10', 4), $line('12', 1)]) === [], 'le moins cher est offert, un autre rayon ne compte pas');
$ok($less(['x' => 1, 'type' => 'FIXED_PRICE', 'value' => 2.1] + $rule, [$line('10', 3)]) == ['10' => 0.8] && $less(['x' => 10, 'y' => 5, 'max' => 1] + $rule, [$line('10', 30, 0.9)]) == ['10' => 4.5], 'deuxième à 2,10 €, 10+5 une seule fois');
$ok($less($rule, [$line('10', 5)], '2027-02-01') === [] && $less(['min' => 20.0] + $rule, [$line('10', 5)]) === [], 'retrait après la fin de la promotion, achat minimum');
$ok($less(['same' => false, 'x' => 2, 'buy' => ['10'], 'get' => ['11']] + $rule, [$line('10', 4), $line('11', 1)]) == ['11' => 2.9], 'offert avec un autre produit');
$tf = static fn(array $a, string $q = '5') => ['items' => [['line_key' => 'l0', 'quantity' => $q]], 'applied_promotions' => [$a + ['items' => [['line_key' => 'l0', 'discount_value' => '2.90']], 'promotion_snapshot' => $snap()]]];
$ok($cart::read($tf([]), [$line('10', 5)], '2026-12-24') == ['10' => 2.9] && $cart::read($tf([]), [$line('10', 5)], '2027-02-01') == ['10' => 0.0], 'la remise de TF Buddy, au jour du retrait');
$ok($cart::read($tf(['promotion_snapshot' => $snap([], [], ['schedule' => [['time_from' => '17:00']]])]), [$line('10', 5)], '2026-12-24') == ['10' => 0.0], 'une remise de fin de journée ne vaut pas pour une commande');
$ok($cart::read(null, [$line('10', 5)], '2026-12-24') === null && $cart::read($tf([], '4'), [$line('10', 5)], '2026-12-24') === null && $cart::read($tf(['items' => [['line_key' => 'l0', 'discount_value' => '99']]]), [$line('10', 5)], '2026-12-24') === null, 'réponse illisible, autre panier, remise impossible');
$ok($cart::rule($snap([], [], ['sales_channel_scope' => 'WEB_SHOP']), [], $here) === null && $cart::rule($snap([], [], ['sales_channel_scope' => 'BOTH']), [], $here) !== null, 'une promotion du webshop ne vaut pas au comptoir');
$evening = ['promotion_snapshot' => $snap([], [], ['schedule' => [['time_from' => '17:00']]]), 'items' => [['line_key' => 'l0', 'discount_value' => '7.00']]];
$ok($cart::read($tf($evening), [$line('10', 5)], '2026-12-24', [$rule]) == ['10' => 2.9], 'la promotion du soir a pris les articles : le 4+1 reste dû');
$first = ['promotion_suggestions' => [['id_promotion' => 24, 'promotion_type' => 'BUY_X_GET_Y', 'items' => [['id_product' => 10]]], ['id_promotion' => 17, 'promotion_type' => 'BUY_X_GET_Y', 'items' => [['id_product' => 12]]], ['id_promotion' => 3, 'promotion_type' => 'BUNDLE', 'minimum_receipt_gross' => '10.00', 'items' => [['id_product' => 10], ['id_product' => 12]]]]];
$all = $cart::rules($first, ['items' => [], 'applied_promotions' => [['id_promotion' => 24, 'promotion_snapshot' => $snap()], ['id_promotion' => 17, 'promotion_snapshot' => $snap(['category_targets' => [['id_category' => 8, 'portion_scope' => 'ANY']]], ['type' => 'FIXED_AMOUNT_DISCOUNT', 'category_targets' => []], ['id' => 17])]]], $here);
$ok(count($all['rules']) === 1 && $all['blind'] === [[[12]], [[10], [12]]] && $all['min'] === true && !array_diff([10, 11, 12], $all['touch']), 'les promotions sans jauge sont connues, pour ne pas annoncer un prix faux');
$ok(V::lines([['id' => 10, 'q' => 1], ['id' => 10, 'part' => 2, 'q' => 4]], [10 => 22.5], $cuts)[1]['price'] === 6.9 && V::lines([['id' => 10, 'part' => 3, 'q' => 1]], [10 => 22.5], $cuts) === 'price' && V::lines([['id' => 10, 'q' => 1], ['id' => 10, 'q' => 1]], [10 => 22.5], []) === 'lines', 'un quart et une entière : deux lignes');
echo "Vente : $n vérifications OK\n";
