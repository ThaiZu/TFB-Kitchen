<?php

require __DIR__ . '/../vendor/autoload.php';
$_SERVER['SERVER_NAME'] = 'localhost'; $_SERVER['REQUEST_METHOD'] = 'GET'; $_SERVER['REQUEST_URI'] = '/kitchen/material-stocktaking';
foreach (['JWT_SECRET', 'JWT_ISSUER', 'JWT_ACCESS_TOKEN_EXPIRY', 'JWT_REFRESH_TOKEN_EXPIRY', 'DEFAULT_COUNTRY', 'CURRENCY', 'CURRENCY_SYMBOL', 'APP_NAME', 'APP_DESC'] as $key) $_ENV[$key] = getenv($key) ?: ($key === 'JWT_SECRET' ? 'material-stocktaking-test-only' : '');
require __DIR__ . '/../config/app.php'; require __DIR__ . '/../src/core/Support/functions.php';

use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\app\Repositories\Material\MaterialStocktakingRepository;
use App\Kitchen\app\Services\Material\MaterialStocktakingService;
use App\Kitchen\core\Http\ApiClient;
use App\Kitchen\core\Support\GlobalRegistry;
use App\Kitchen\core\Support\ShiftSession;

$checks = 0;
$check = static function (bool $condition, string $label) use (&$checks): void { ++$checks; if (!$condition) throw new RuntimeException($label); };

$api = new class extends ApiClient {
    public array $calls = [];
    public array $materials = [
        ['id_material' => 10, 'material_name' => 'Flour', 'category_name' => 'Raw', 'unit_name' => 'kg', 'current_quantity' => '5.5000'],
        ['id_material' => 11, 'material_name' => 'Butter', 'category_name' => 'Raw', 'unit_name' => 'kg', 'current_quantity' => '0.0000'],
    ];
    public function __construct() {}
    public function get($endpoint, $decodeJson = true): array {
        $this->calls[] = ['GET', $endpoint];
        return ['success' => true, 'data' => $this->materials];
    }
    public function post($endpoint, $payload): array {
        $this->calls[] = ['POST', $endpoint, $payload];
        if (str_ends_with($endpoint, '/verify-codes')) return ['success' => true, 'data' => ['data' => [[
            'code' => '12345678901234567890', 'id_package' => 50, 'id_material' => 10, 'name' => 'Flour', 'unit_name' => 'kg',
            'package_size_in_base_unit' => '2.5', 'id_unit' => 1,
        ]]]];
        return ['success' => true, 'inserted_id' => 99, 'data' => ['inserted_id' => 99]];
    }
};

GlobalRegistry::set('user', ['shop_id' => 7, 'device_id' => 3]);
ShiftSession::open(17, 'Anna', 7, '2026-10-13');
$service = new MaterialStocktakingService(new MaterialStocktakingRepository($api));
$screen = $service->screen();
$check($screen['available'] && $screen['has_shift'] && count($screen['lines']) === 2, 'Loads material inventory and signed worker context');
$check($screen['lines'][0]['name'] === 'Butter' && $screen['lines'][1]['unit'] === 'kg', 'Normalises material labels and units');
$preview = $service->previewScanner(['codes' => ['12345678901234567890']]);
$check($preview['success'] && $preview['items'][0]['id_material'] === 10 && $preview['items'][0]['quantity'] === 1, 'Uses the established scanner decoder');
$manual = $service->save(['type' => 'manual', 'quantities' => ['10' => '6.2500', '11' => '0']]);
$check($manual === ['success' => true, 'inserted_id' => 99], 'Saves a complete manual material count');
$last = end($api->calls);
$check($last[1] === '/shops/7/materials/stocktakings' && $last[2]['type'] === 'MANUAL' && $last[2]['id_employee'] === 17 && count($last[2]['elements']) === 2, 'Manual count sends all materials with server-owned employee');
$incomplete = $service->save(['type' => 'manual', 'quantities' => ['10' => '6.2500']]);
$check($incomplete === ['success' => false, 'reason' => 'manual_incomplete', 'code' => 422], 'Rejects partial manual counts before they could clear hidden materials');
$scanner = $service->save(['type' => 'scanner', 'codes' => ['12345678901234567890']]);
$check($scanner['success'], 'Verifies scanner codes again immediately before saving');

// The page's own stylesheet and script, referenced with a cache-busting version.
$css = file_get_contents(__DIR__ . '/../public/assets/css/material-stocktaking.css');
$js = file_get_contents(__DIR__ . '/../public/assets/js/material-stocktaking.js');
$check(str_contains($js, 'quantityForInput') && str_contains($js, 'kitchen:worker-session-expired') && str_contains($js, 'kitchen:worker-session-restored'), 'Readable quantities and shift expiry recovery stay in the page script');
$check(str_contains($js, 'drawer.showModal()') && str_contains($js, "'/ajax/material-stocktaking/save'") && !str_contains($js, "$('msCategory')"), 'Filters open in a drawer; the native category select is gone');
$check(str_contains($css, 'grid-template-columns: minmax(0,1fr) 176px') && str_contains($css, 'grid-template-columns: 44px minmax(0,1fr) 44px'), 'Quantity column and stepper tracks as wide as their 44 px buttons');
$check((bool) preg_match('/#msManual \.ms-actions \{[^}]*position: sticky; bottom: var\(--app-tabbar-h, 72px\)[^}]*margin: 12px -15px -15px[^}]*background: #fff/', $css), 'Sticky footer sits on the measured tab bar and covers the whole card width');
$check(str_contains($css, 'scroll-margin-bottom: calc(var(--ms-bottom) + 12px)'), 'A focused row is scrolled clear of the sticky footer');
$check(!preg_match('/border-radius:\s*(999|50%)/', $css) && !preg_match('/border-(left|top):\s*[2-9]px/', $css), 'Rounded rectangles only, no pills and no edge stripes');
$check(str_contains($css, 'grid-template-columns: repeat(6, minmax(0,1fr))') && str_contains($css, 'grid-auto-rows: 1fr'), 'Drawer tiles share equal tracks and heights');

$keys = ['filters', 'close_filters', 'filter_status', 'filter_categories', 'status_all', 'status_todo', 'status_done', 'show_material', 'show_materials', 'material_count', 'materials_count', 'clear_filters', 'filter_empty', 'search_short'];
$loader = new Twig\Loader\ChainLoader([new Twig\Loader\ArrayLoader(['layouts/base.twig' => '<html>{% block head %}{% endblock %}{% block content %}{% endblock %}{% block scripts %}{% endblock %}</html>']), new Twig\Loader\FilesystemLoader(__DIR__ . '/../src/app/Views')]);
$twig = new Twig\Environment($loader, ['autoescape' => 'html']);
$twig->addExtension(new App\Kitchen\core\Twig\KitExtension('fr', '2026-12-25'));
$keySets = [];
foreach (['pl', 'en', 'fr', 'nl', 'it'] as $language) {
    $translations = json_decode(file_get_contents(__DIR__ . '/../src/core/I18n/translations/page/' . $language . '/material_stocktaking.json'), true, 512, JSON_THROW_ON_ERROR);
    $keySets[$language] = array_keys($translations);
    $check(array_filter($keys, static fn (string $key): bool => trim((string) ($translations[$key] ?? '')) === '') === [], "Filter drawer strings are translated in $language");
    $check(str_contains($translations['show_materials'], '{count}') && str_contains($translations['materials_count'], '{count}'), "Material counts keep their placeholder in $language");
    $html = $twig->render('material_stocktaking/index.twig', array_merge($screen, ['ROOT' => '/kitchen', 'translations' => $translations]));
    $check(str_contains($html, 'id="msCode"') && str_contains($html, 'type="search"') && str_contains($html, 'id="msManualLines"'), "Tablet scanner and complete manual count render in $language");
    $check((bool) preg_match('#/kitchen/assets/css/material-stocktaking\.css\?v=[0-9a-f]{16}\b#', $html) && (bool) preg_match('#/kitchen/assets/js/material-stocktaking\.js\?v=[0-9a-f]{16}\b#', $html), "Page assets are versioned in $language");
    $check(preg_match('#<script type="application/json" id="msData">(.*?)</script>#s', $html, $data) === 1 && count(json_decode($data[1], true, 512, JSON_THROW_ON_ERROR)['screen']['lines']) === 2, "Screen data ships as JSON in $language");
    $check(str_contains($html, 'id="msFilterOpen"') && str_contains($html, 'aria-haspopup="dialog"') && str_contains($html, '<dialog id="msFilterDrawer"') && str_contains($html, 'id="msStatusTiles"') && str_contains($html, 'id="msCategoryTiles"') && str_contains($html, 'id="msFilterResult"'), "Search, « Filtres » button, drawer and active-filter line render in $language");
    $check(!str_contains($html, '<select'), "No native category dropdown in $language");
}
$check(count(array_unique(array_map(static fn (array $set): string => implode(',', array_sort($set)), $keySets))) === 1, 'The five locales carry the same keys');

// Full page (real layout) with a long list, for the browser test.
$api->materials = [];
$id = 100;
foreach (['Biscuiterie' => 14, 'Boissons' => 6, 'Chocolaterie' => 9, 'Emballages' => 12, 'Œufs' => 3, 'Entremets - 4/6 personnes' => 5, 'Étiquettes' => 4, '' => 1] as $category => $count) {
    for ($i = 1; $i <= $count; $i++) $api->materials[] = ['id_material' => $id++, 'material_name' => ($category ?: 'Ficelle') . ' article ' . $i, 'category_name' => $category, 'unit_name' => 'pcs', 'current_quantity' => (string) ($i % 4)];
}
$dir = getenv('KITCHEN_MATERIAL_FIXTURE_DIR') ?: sys_get_temp_dir() . '/kitchen-material-stocktaking';
if (!is_dir($dir)) mkdir($dir, 0777, true);
$container = require __DIR__ . '/../src/core/Container/Container.php';
GlobalRegistry::set('lang_code', 'fr'); $_GET['url'] = 'material-stocktaking';
ob_start(); $container->get(Controller::class)->view('material_stocktaking/index', $service->screen()); $page = ob_get_clean();
$check(str_contains($page, 'app-tabbar-bar') && str_contains($page, 'id="msFilterDrawer"') && substr_count($page, '"id_material"') === 54, 'Full page renders with the tab bar and the long list');
file_put_contents($dir . '/material-stocktaking.html', $page);

$dispatcher = FastRoute\simpleDispatcher(require __DIR__ . '/../src/core/Bootstrap/routes.php');
foreach ([['GET', '/material-stocktaking'], ['POST', '/ajax/material-stocktaking/preview'], ['POST', '/ajax/material-stocktaking/save']] as [$method, $path]) $check($dispatcher->dispatch($method, $path)[0] === FastRoute\Dispatcher::FOUND, "Route resolves: $method $path");

function array_sort(array $values): array { sort($values); return $values; }

echo "Kitchen material stocktaking: {$checks} checks passed\n";
