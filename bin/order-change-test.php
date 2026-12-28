<?php
/**
 * Modifier ou annuler une commande : ce que le serveur refuse, et l'échec qui remonte toujours jusqu'à l'écran.
 *
 *     php bin/order-change-test.php
 */
require __DIR__ . '/../vendor/autoload.php';
$_SERVER['SERVER_NAME'] = 'localhost'; $_SERVER['REQUEST_METHOD'] = 'GET'; $_SERVER['REQUEST_URI'] = '/kitchen/orders';
foreach (['JWT_SECRET', 'JWT_ISSUER', 'JWT_ACCESS_TOKEN_EXPIRY', 'JWT_REFRESH_TOKEN_EXPIRY', 'DEFAULT_COUNTRY', 'CURRENCY', 'CURRENCY_SYMBOL', 'APP_NAME', 'APP_DESC'] as $key) $_ENV[$key] = getenv($key) ?: ($key === 'JWT_SECRET' ? 'test-only-orders-secret' : '');
require __DIR__ . '/../config/app.php'; require __DIR__ . '/../src/core/Support/functions.php';

use App\Kitchen\app\Http\Controllers\Order\OrderController;
use App\Kitchen\app\Models\Order\OrderModel;
use App\Kitchen\app\Repositories\Order\OrderRepository;
use App\Kitchen\app\Services\Knowledge\Product\ProductService;
use App\Kitchen\app\Services\Order\OrderRangeBook;
use App\Kitchen\app\Services\Order\OrderService;
use App\Kitchen\core\Http\ApiClient;
use App\Kitchen\core\Cookie\CookieManager;
use App\Kitchen\core\Support\GlobalRegistry;
use App\Kitchen\core\Support\UserHeaderProvider;

$repository = new class extends OrderRepository {
    public ?string $status = 'new';
    public array $answer = ['success' => true, 'code' => 200];
    public array $calls = [];
    public ?array $list = [];
    public function __construct() {}
    public function getListByShopRange(int $shopId, string $dateFrom, string $dateTo): ?array { $this->calls[] = ['list', $shopId, $dateFrom, $dateTo]; return $this->list; }
    public function insert(array $data): array { $this->calls[] = ['insert', $data]; return $this->answer; }
    public bool $down = false;
    public function read(int $id): array { return ['order' => $this->status === null ? null : new OrderModel(['id' => $id, 'order_status' => $this->status]), 'missing' => $this->status === null && !$this->down]; }
    public function getByShop(int $shopId, ?string $date = null, ?string $clientName = null, bool $pendingOnly = true): array
    {
        return array_map(static fn($status) => new OrderModel(['order_status' => $status]), ['picked_up', 'new', 'cancelled', 'completed', 'unpicked']);
    }
    public function update(int $id, array $data): array { $this->calls[] = ['update', $id, $data]; return $this->answer; }
    public function delete(int $id): array { $this->calls[] = ['delete', $id]; return $this->answer; }
};
$products = new class extends ProductService { public function __construct() {} };
$service = new OrderService($repository, $products, new OrderRangeBook());
GlobalRegistry::set('user', ['shop_id' => 7, 'device_id' => 16]); GlobalRegistry::set('lang_code', 'fr');

// Une action du contrôleur finit par exit : elle se joue dans un processus à part, qui rend son code et son corps.
if (($argv[1] ?? '') === '--play') {
    [, , $method, $status, $answer] = $argv;
    $repository->status = in_array($status, ['-', 'down'], true) ? null : $status; $repository->down = $status === 'down'; $repository->answer = json_decode($answer, true);
    $container = require __DIR__ . '/../src/core/Container/Container.php';
    $container->set(OrderService::class, $service);
    ob_start();
    register_shutdown_function(static function (): void { $body = ob_get_clean(); echo json_encode(['code' => http_response_code(), 'body' => json_decode($body, true), 'length' => strlen($body)] + (str_contains($body, '<html') ? ['page' => $body] : [])); });
    $container->get(OrderController::class)->$method(1042);
    exit;
}

$checks = 0;
$expect = function (bool $ok, string $what) use (&$checks): void { if (!$ok) throw new RuntimeException($what); $checks++; };

// ── La règle, au même endroit pour l'écran et pour le serveur ──
foreach (['new' => false, 'in_production' => false, 'completed' => false, '' => false, 'surprise' => false, 'picked_up' => true, 'PICKED_UP ' => true, 'unpicked' => true, 'cancelled' => true, 'canceled' => true] as $status => $closed)
    $expect((new OrderModel(['order_status' => $status]))->isClosed() === $closed, "Closed or not: « $status »");
$expect((new OrderModel([]))->isClosed() === false, 'No status: still open');

foreach (['new', 'completed'] as $repository->status) {
    $repository->calls = [];
    $expect($service->update(5, ['comment' => 'x'])['success'] && $service->delete(5)['success'] && $repository->calls === [['update', 5, ['comment' => 'x']], ['delete', 5]], "An open order goes through ($repository->status)");
}
foreach (['picked_up', 'unpicked', 'cancelled'] as $repository->status) {
    $repository->calls = [];
    foreach ([$service->update(5, ['comment' => 'x']), $service->delete(5)] as $answer) $expect($answer['success'] === false && $answer['code'] === 409 && $answer['closed'] === true, "Refused ($repository->status)");
    $expect($repository->calls === [], "Nothing is sent for a closed order ($repository->status)");
}
$repository->status = null; $repository->calls = [];
$expect($service->update(5, [])['code'] === 502 && $service->delete(5)['code'] === 502 && $repository->calls === [], 'An order that cannot be read is neither changed nor cancelled');

// ── Un nouvel essai ne crée pas une deuxième commande ──
$new = ['id_client' => 302, 'pick_up_datetime' => '2026-12-26 10:00:00', 'products' => [['total_gross_value_after_discount' => 6.5], ['total_gross_value_after_discount' => 1.4]]];
$placed = fn(array $more = []): OrderModel => new OrderModel($more + ['id' => 1051, 'id_client' => 302, 'pick_up_datetime' => '2026-12-26T10:00:00', 'total_value' => '7.90', 'order_status' => 'new']);
$try = function (?array $list, array $data) use ($repository, $service): array { $repository->calls = []; $repository->list = $list; return [$service->insert($data), array_column($repository->calls, 0)]; };
$repository->answer = ['success' => true, 'code' => 201, 'inserted_id' => 1060];
[$answer, $calls] = $try([$placed()], $new);
$expect($answer['inserted_id'] === 1060 && $calls === ['insert'], 'First try: sent without looking anything up');
[$answer, $calls] = $try([$placed(['id' => 1050]), $placed()], $new + ['retry' => true]);
$expect($answer['success'] && $answer['inserted_id'] === 1051 && $calls === ['list'] && $repository->calls[0] === ['list', 7, '2026-12-26', '2026-12-26'], 'Tried again after a lost answer: the order is found, not sent twice');
foreach (['client' => ['id_client' => 303], 'time' => ['pick_up_datetime' => '2026-12-26 11:00:00'], 'amount' => ['total_value' => 8], 'no amount' => ['total_value' => null], 'cancelled' => ['order_status' => 'cancelled']] as $what => $more) {
    [$answer, $calls] = $try([$placed($more)], $new + ['retry' => true]);
    $expect($answer['inserted_id'] === 1060 && $calls === ['list', 'insert'] && !isset($repository->calls[1][1]['retry']), "Another order ($what): this one is sent, without the mark");
}
[$answer, $calls] = $try(null, $new + ['retry' => true]);
$expect($answer === ['success' => false, 'code' => 502] && $calls === ['list'], 'The list does not answer: nothing is sent blindly');

// ── Ce que reçoit la page ──
$play = fn(string $method, string $status, array $answer): array => json_decode((string)shell_exec(implode(' ', array_map('escapeshellarg', [PHP_BINARY, __FILE__, '--play', $method, $status, json_encode($answer)])) . ' 2>/dev/null'), true) ?? [];
$got = $play('ajaxDelete', 'new', ['success' => true, 'message' => '', 'code' => 204]);
$expect($got['code'] === 200 && $got['body']['success'] === true, 'Cancelled: 200, since a 204 has no body for the page to read');
foreach ([500 => 500, 404 => 404, 0 => 502, 200 => 502] as $code => $want) {
    $got = $play('ajaxDelete', 'new', ['success' => false, 'code' => $code]);
    $expect($got['code'] === $want && $got['body']['success'] === false, "Cancel refused by the API ($code) reaches the page as $want");
}
$expect($play('ajaxDelete', 'new', ['success' => false, 'description' => 'x'])['code'] === 502, 'A failure without a code is still a failure');
$expect($play('ajaxDelete', 'picked_up', ['success' => true, 'code' => 200])['code'] === 409, 'Cancelling a collected order: 409');
$expect($play('edit', 'picked_up', []) === ['code' => 302, 'body' => null, 'length' => 0], 'The edit address of a collected order goes back to the order');
// Une panne n'est pas une commande absente : l'une propose « Réessayer », l'autre dit que la page n'existe pas.
foreach (['show', 'edit'] as $method) {
    $gone = $play($method, '-', []); $out = $play($method, 'down', []);
    $expect($gone['code'] === 404 && str_contains($gone['page'], 'Page introuvable') && !str_contains($gone['page'], 'Zamówienie nie'), "$method: an order that does not exist is a 404");
    $expect($out['code'] === 502 && str_contains($out['page'], 'Impossible d&#039;afficher cette commande.') && preg_match('#<a class="k-btn-p" href="">.*?Réessayer</a>#s', $out['page']) === 1 && !str_contains($out['page'], 'Page introuvable'), "$method: an outage says so, with « Réessayer »");
}
// L'accueil et la barre du bas comptent ce qui attend encore, même quand l'API ne trie pas.
$expect(array_map(static fn(OrderModel $o) => $o->isClosed(), $service->getOrders('2026-12-25')) === [false, false] && count($service->getOrders('2026-12-25', null, false)) === 5, 'A collected or cancelled order no longer waits');

// ── ApiClient::delete lit vraiment la réponse ──
$port = random_int(20000, 40000);
$router = tempnam(sys_get_temp_dir(), 'orders-api');
file_put_contents($router, '<?php $c = (int)basename($_SERVER["REQUEST_URI"]); http_response_code($c); if ($c === 422) echo \'{"description":"FAILED_DELETE_ORDER"}\'; elseif ($c === 503) echo "<html>down</html>";');
$server = proc_open([PHP_BINARY, '-S', "127.0.0.1:$port", $router], [['file', '/dev/null', 'r'], ['file', '/dev/null', 'w'], ['file', '/dev/null', 'w']], $pipes);
try {
    for ($i = 0; $i < 50 && !@fsockopen('127.0.0.1', $port); $i++) usleep(100000);
    $at = fn(string $url): ApiClient => new ApiClient($url, new CookieManager(), new UserHeaderProvider());
    $client = $at("http://127.0.0.1:$port");
    $orders = new OrderRepository($client);
    $expect($orders->read(404) === ['order' => null, 'missing' => true] && $orders->read(503) === ['order' => null, 'missing' => false] && (new OrderRepository($at('http://127.0.0.1:1')))->read(5) === ['order' => null, 'missing' => false], 'read: only a 404 says that the order does not exist');
    set_error_handler(static function (int $level, string $message): bool { throw new ErrorException($message); });
    $expect($client->delete('/204') === ['success' => true, 'message' => '', 'code' => 204], 'delete: 204');
    $expect($client->delete('/422') === ['success' => false, 'code' => 422, 'description' => 'FAILED_DELETE_ORDER'], 'delete: refusal with its reason');
    $expect($client->delete('/503') === ['success' => false, 'code' => 503, 'description' => null], 'delete: an outage page is a failure, without a warning');
    $expect($at('http://127.0.0.1:1')->delete('/204') === ['success' => false, 'code' => 0, 'description' => null], 'delete: nobody answers');
    restore_error_handler();
} finally {
    proc_terminate($server); unlink($router);
}
echo "PASS: $checks checks\n";
