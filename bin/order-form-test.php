<?php
/**
 * Une commande, et son formulaire (créer, modifier) : ce que le serveur met dans la page.
 * Écrit aussi les pages lues par bin/order-form-browser-test.cjs.
 *
 *     php bin/order-form-test.php
 */
require __DIR__ . '/../vendor/autoload.php';
$_SERVER['SERVER_NAME'] = 'localhost'; $_SERVER['REQUEST_METHOD'] = 'GET'; $_SERVER['REQUEST_URI'] = '/kitchen/orders';
foreach (['JWT_SECRET', 'JWT_ISSUER', 'JWT_ACCESS_TOKEN_EXPIRY', 'JWT_REFRESH_TOKEN_EXPIRY', 'DEFAULT_COUNTRY', 'CURRENCY', 'CURRENCY_SYMBOL', 'APP_NAME', 'APP_DESC'] as $key) $_ENV[$key] = getenv($key) ?: ($key === 'JWT_SECRET' ? 'test-only-orders-secret' : '');
$_ENV['CURRENCY_SYMBOL'] = '€';
require __DIR__ . '/../config/app.php'; require __DIR__ . '/../src/core/Support/functions.php';

use App\Kitchen\app\Http\Controllers\Order\OrderController;
use App\Kitchen\app\Models\Knowledge\Product\ProductModel;
use App\Kitchen\app\Models\Order\OrderModel;
use App\Kitchen\app\Repositories\Order\OrderRepository;
use App\Kitchen\app\Services\Client\ClientService;
use App\Kitchen\app\Services\Knowledge\Product\ProductService;
use App\Kitchen\app\Services\Order\OrderRangeBook;
use App\Kitchen\app\Services\Order\OrderService;
use App\Kitchen\core\Support\GlobalRegistry;

$pass = 0; $fail = 0;
$expect = function (bool $ok, string $what) use (&$pass, &$fail) { $ok ? $pass++ : $fail++; echo ($ok ? 'PASS ' : 'FAIL ') . $what . PHP_EOL; };

$repository = new class extends OrderRepository {
    public array $orders = [];
    public function __construct() {}
    public function read(int $id): array { return ['order' => isset($this->orders[$id]) ? new OrderModel($this->orders[$id] + ['id' => $id]) : null, 'missing' => !isset($this->orders[$id])]; }
};
$products = new class extends ProductService {
    public array $list = [];
    public function __construct() {}
    public function getAvailableToSale(array $options = []) { return array_map(fn($p) => new ProductModel($p), $this->list); }
};
$clients = new class extends ClientService {
    public function __construct() {}
    public function getB2BClients(): array { return [['id' => 303, 'is_b2b' => 1, 'company_name' => 'Cabinet <b>Lemaire</b></script>', 'phone' => '+32 2 000 00 09']]; }
    public function getB2CClients(): array { return [['id' => 302, 'is_b2b' => 0, 'name' => 'Claire', 'surname' => 'Dubois', 'phone' => '+32 470 00 00 01'], ['id' => 304, 'is_b2b' => 0, 'name' => 'Youssef', 'surname' => 'Amrani', 'phone' => '+32 470 00 00 02']]; }
};
$products->list = [
    ['id' => 1, 'name' => 'Croissant au beurre', 'category_name' => 'Viennoiseries', 'portion_price' => '1.30', 'suggested_sale_price' => '9', 'tax_val_perc' => 6, 'single_weight' => 60, 'main_photo_path' => 'https://photos.test/croissant.jpg'],
    ['id' => 2, 'name' => 'Pain au chocolat', 'category_name' => 'Viennoiseries', 'suggested_sale_price' => 1.4, 'tax_val_perc' => 6],
    ['id' => 4, 'name' => 'Pain suisse', 'category_name' => 'Viennoiseries', 'portion_price' => 0],
    ['id' => 7, 'name' => 'Tarte aux fraises', 'category_name' => 'Tartes', 'portion_price' => 18.9, 'tax_val_perc' => 6],
    ['id' => 9, 'name' => 'Sac <i>papier</i>', 'category_name' => null, 'portion_price' => .2, 'tax_val_perc' => 21],
];
$line = fn(int $id, string $name, float $q, float $price, array $more = []) => $more + ['id' => $id, 'id_product' => $id, 'name' => $name, 'quantity' => $q, 'unit_gross_price' => $price, 'total_gross_value_after_discount' => round($q * $price, 2), 'item_tax_perc' => 6, 'is_piece_based' => 1];
$who = ['id_client' => 302, 'client' => ['id' => 302, 'name' => 'Claire', 'surname' => 'Dubois', 'phone' => '+32 470 00 00 01', 'email' => 'claire@example.com', 'city' => 'Bruxelles'], 'client_name' => 'Claire Dubois'];
$repository->orders = [
    1042 => $who + ['pick_up_datetime' => '2026-12-24 09:35:20', 'order_status' => 'new', 'total_value' => 41.4, 'comment' => "Bougies,\nmerci.", 'accepting_employee_display_name' => 'Nathan Colin', 'accepting_timestamp' => '2026-12-23 17:42:00',
        'products' => [$line(1, 'Croissant au beurre', 6, 1.2), $line(7, 'Tarte aux fraises, 6 parts', 1, 18.9, ['configuration_text' => '12 × Thon, 8 × <Club>', 'note' => 'Joyeux <b>anniversaire</b>', 'id_product_portion' => 12]), $line(55, 'Pâté maison', .5, 24, ['is_piece_based' => 0]),
            $line(66, 'Quiche retirée du catalogue', 2, 2, ['item_discount_value' => .7, 'total_gross_value_after_discount' => 3.3])]],
    1041 => $who + ['pick_up_datetime' => '2026-12-24 08:45:00', 'order_status' => 'picked_up', 'total_value' => 1.3, 'products' => [$line(1, 'Croissant au beurre', 1, 1.3)]],
    1043 => $who + ['pick_up_datetime' => '2026-12-24 08:45:00', 'order_status' => 'cancelled', 'total_value' => 1.3, 'products' => [$line(1, 'Croissant au beurre', 1, 1.3)]],
    1044 => $who + ['pick_up_datetime' => null, 'order_status' => 'new', 'total_value' => 20, 'products' => [$line(1, 'Croissant au beurre', 1, 1.3), $line(9, 'Sac', 1, .2, ['item_tax_perc' => 21]), $line(4, 'Pain suisse', 2, 0)]],
    1045 => $who + ['pick_up_datetime' => '2026-12-24 08:45:00', 'order_status' => 'new', 'total_value' => 28.35, 'products' => [
        $line(7, 'Tarte aux fraises', 1, 9.45, ['id_product_portion' => 12, 'product_portion_type' => 'ONE_HALF']), $line(1, 'Croissant au beurre', 2, 1.3), $line(7, 'Tarte aux fraises', 1, 18.9), $line(66, 'Quiche', 3, 2, ['id_product_portion' => 13, 'product_portion_type' => 'ONE_QUARTER'])]],
];
$service = new OrderService($repository, $products, new OrderRangeBook());
GlobalRegistry::set('user', ['shop_id' => 7, 'device_id' => 16]);
$dir = getenv('KITCHEN_ORDERS_FIXTURE_DIR') ?: sys_get_temp_dir() . '/kitchen-orders'; if (!is_dir($dir)) mkdir($dir, 0777, true);
$container = require __DIR__ . '/../src/core/Container/Container.php';
$container->set(OrderService::class, $service); $container->set(ProductService::class, $products); $container->set(ClientService::class, $clients);
$page = function (string $action, mixed ...$args) use ($container) {
    ob_start(); $container->get(OrderController::class)->$action(...$args); $html = ob_get_clean();
    $dom = new DOMDocument(); @$dom->loadHTML('<?xml encoding="utf-8"?>' . $html);
    return [$html, new DOMXPath($dom)];
};
$text = fn(DOMXPath $x, string $q) => trim(preg_replace('/[\s\x{00A0}]+/u', ' ', $x->query($q)->item(0)?->textContent ?? ''));
$dataOf = fn(DOMXPath $x) => json_decode($x->query('//script[@id="ofData"]')->item(0)->textContent, true);

$texts = null;
foreach (['fr', 'nl', 'en', 'it', 'pl'] as $lang) {
    GlobalRegistry::set('lang_code', $lang);
    [$html, $x] = $page('newOrder');
    $d = $dataOf($x);
    $flat = $d['text']; $forms = $flat['pieces']; unset($flat['pieces']);
    $expect(!array_filter($flat, fn($v) => trim((string)$v) === '') && $forms['one'] !== '' && $forms['other'] !== '', "Every text of the form is written ($lang)");
    $expect(array_keys($flat) === ($texts ??= array_keys($flat)) && str_contains($forms['other'], '{n}'), "Same texts in every language ($lang)");
    $expect($x->query('//button[normalize-space()=""][not(@aria-label)]')->length === 0, "Every button says what it does ($lang)");
    [$one, $o] = $page('show', 1042);
    $expect(!str_contains($one, '{name}') && !str_contains($one, '{date}') && $text($o, '//*[@id="odCancel"]') !== '' && $o->query('//*[@id="odCancel"][@data-failed!="" and @data-ask!=""]')->length === 1 && $o->query('//*[@data-order-saved="1042"][@data-text!=""]')->length === 1, "Order page fully written ($lang)");
    // Le même employé lit les mêmes prix dans les deux modules : « € 41,40 » en néerlandais, « 41,40 € » ailleurs.
    $expect(str_contains($text($o, '//*[contains(@class,"od-tiles")]'), $lang === 'nl' ? "€ 41,40" : "41,40 €"), "Price written the way of the language ($lang)");
    [$again, $e] = $page('edit', 1042);
    if (in_array($lang, ['fr', 'nl', 'pl'], true)) foreach (['new' => $html, 'order' => $one, 'edit' => $again] as $name => $h) file_put_contents("$dir/form-$name" . ($lang === 'fr' ? '' : "-$lang") . '.html', $h);
}
GlobalRegistry::set('lang_code', 'fr');

// ── Créer ──
[$html, $x] = $page('newOrder'); $d = $dataOf($x);
$expect(!str_contains($html, '<b>Lemaire</b>') && !str_contains($html, '<i>papier</i>') && $d['clients'][0]['company_name'] === 'Cabinet <b>Lemaire</b></script>', 'Names from the API never become markup');
$expect(array_column($d['products'], 'price', 'id') === [1 => 1.3, 2 => 1.4, 4 => null, 7 => 18.9, 9 => .2], 'The portion price wins, a price of zero is no price');
$expect($d['products'][0]['image'] === 'https://photos.test/croissant.jpg' && $d['products'][0]['shelf'] === 'Viennoiseries' && $d['products'][4]['shelf'] === '', 'Photo and shelf of each product');
$expect($d['order'] === null && $x->query('//a[@data-orders-back="new"]')->length === 1 && $text($x, '//h1') === 'Nouvelle commande', 'A new order starts empty and goes back to the list');
$expect($x->query('//*[contains(@class,"k-btn-p")]')->length === 3 && $x->query('//*[@id="toPickup"][@disabled]')->length === 1 && $x->query('//section[@id="kux-section-order-pickup"]//*[@id="submitOrderBtn"]')->length === 1, 'One red button per step');
$expect(!str_contains($html, 'choices.js') && !str_contains($html, 'sweetalert'), 'No picker library left');

// ── Modifier ──
[$html, $x] = $page('edit', 1042); $d = $dataOf($x);
$expect($text($x, '//h1') === 'Claire Dubois' && $text($x, '//*[@class="k-sub"]') === 'n° 1042' && $x->query('//a[contains(@class,"k-back")]')->item(0)->getAttribute('href') === ROOT . '/orders/1042', 'Edit names the client and goes back to the order');
$lines = $d['order']['lines'];
$expect($lines[0]['price'] === 1.2 && $lines[1]['note'] === 'Joyeux <b>anniversaire</b>' && $lines[1]['portion'] === 12 && $lines[2]['kg'] === true && $lines[2]['q'] === .5 && $lines[3]['discount'] === .7 && $lines[3]['total'] === 3.3, 'A line keeps its price, note, portion, weight and discount');
$expect($d['order']['pickup'] === '2026-12-24 09:35:20' && $d['order']['comment'] === "Bougies,\nmerci.", 'Pick-up time and comment as they are');
$expect($x->query('//*[@id="submitOrderBtn"]')->length === 1 && $x->query('//aside//*[@id="submitOrderBtn"][@disabled]')->length === 1 && $x->query('//*[@id="toPickup"]')->length === 0, 'One « Enregistrer » for all steps, off until something changes');

// ── Une commande ──
[$html, $x] = $page('show', 1042);
$expect($text($x, '//h1') === 'Claire Dubois' && $text($x, '//*[@class="k-sub"]') === 'n° 1042Nouvelle', 'Client, number and status at the top');
$expect($text($x, '//*[@class="od-sub"]/p[1]') === 'Prise par Nathan Colin le mer. 23 déc., 17:42', 'Who took it and when, on one line');
$expect($x->query('//a[@data-orders-back="1042"]')->item(0)->getAttribute('href') === ROOT . '/orders?from=2026-12-24&to=2026-12-24', 'Without a known list, back opens the pick-up day');
$expect($x->query('//a[@href="tel:+32470000001"]')->length === 1 && $x->query('//a[@href="mailto:claire@example.com"]')->length === 1, 'Phone and mail open with one tap');
$tiles = $x->query('//*[contains(@class,"od-tiles")]/div');
$expect($tiles->length === 3 && preg_replace('/[\s\x{00A0}]+/u', ' ', trim($tiles->item(1)->textContent)) === 'Total 41,40 € 9 pièces · TVA 6 %', 'Total, pieces (without the kilos) and the single VAT rate');
$rows = $x->query('//ul[contains(@class,"od-lines")]/li');
$row = fn(int $i) => preg_replace('/[\s\x{00A0}]+/u', ' ', trim($rows->item($i)->textContent));
$expect($rows->length === 4 && $row(0) === '6 × Croissant au beurre 1,20 € 7,20 €' && $row(1) === '1 × Tarte aux fraises, 6 parts12 × Thon, 8 × <Club>Joyeux <b>anniversaire</b> 18,90 €' && $row(2) === '0,5 kg × Pâté maison 24,00 € 12,00 €', 'One line per product, unit price only when it tells something, note under the name');
$expect(str_contains($row(3), 'Remise 0,70 €') && !str_contains($html, '<b>anniversaire</b>'), 'Discount shown, note escaped');
$expect(str_contains($html, '12 × Thon, 8 × &lt;Club&gt;') && !str_contains($html, '<Club>'), 'Configuration from the order is visible and escaped');
$expect($x->query('//a[contains(@href,"/orders/1042/edit") and contains(@class,"k-btn-p")]')->length === 1 && $x->query('//*[@id="od"]//*[contains(@class,"k-btn-p")]')->length === 1 && !str_contains($html, '#1042'), 'One red button, no « # »');
foreach ([1041, 1043] as $id) {
    [$html, $x] = $page('show', $id);
    $expect($x->query('//a[contains(@href,"/edit")]')->length === 0 && $x->query('//*[@id="odCancel"]')->length === 0, "Finished order $id: no « Modifier », no « Annuler »");
}
$expect($text($x, '//*[@class="k-sub"]') === 'n° 1043Annulée', 'A cancelled order says so');
[$html, $x] = $page('show', 1044);
$expect(str_contains($text($x, '//ul[contains(@class,"od-lines")]/li[2]'), 'TVA 21 %') && !str_contains($text($x, '//*[contains(@class,"od-tiles")]'), 'TVA'), 'Two VAT rates: each under its product');
$expect(str_contains($text($x, '//ul[contains(@class,"od-lines")]/li[3]'), 'Sans prix') && $x->query('//a[@data-orders-back]')->item(0)->getAttribute('href') === ROOT . '/orders' && $x->query('//*[contains(@class,"od-sub")]/p')->length === 1, 'No price, no date, no employee: said or left out, never an empty label');

// ── Les portions ──
[$html, $x] = $page('show', 1045);
$qty = fn(int $i) => $text($x, "//ul[contains(@class,'od-lines')]/li[$i]//b");
$expect($qty(1) === '1 × 1/2' && $qty(2) === '2 ×' && $qty(3) === '1 ×' && $qty(4) === '3 × 1/4', 'A half and a quarter are written next to the quantity');
[$html, $x] = $page('edit', 1045); file_put_contents("$dir/form-portions.html", $html);
$expect(array_column($dataOf($x)['order']['lines'], 'part') === ['1/2', null, null, '1/4'], 'The form knows the portion of each line');

echo PHP_EOL . "$pass PASS, $fail FAIL" . PHP_EOL;
exit($fail ? 1 : 0);
