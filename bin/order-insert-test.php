<?php
/**
 * Enregistrement d'une commande : qui la prend, et ce qui remonte en cas d'échec.
 *
 *     php bin/order-insert-test.php
 */
require __DIR__ . '/../vendor/autoload.php';

use App\Kitchen\app\Repositories\Order\OrderRepository;
use App\Kitchen\app\Services\Checklist\ShiftService;
use App\Kitchen\app\Services\Knowledge\Product\ProductService;
use App\Kitchen\app\Services\Order\OrderRangeBook;
use App\Kitchen\app\Services\Order\OrderService;
use App\Kitchen\core\Support\GlobalRegistry;
use App\Kitchen\core\Support\ShiftSession;

if (!defined('JWT_SECRET_KEY')) {
    define('JWT_SECRET_KEY', 'secret-de-test');
}

$checks = 0;
$expect = function (bool $ok, string $what) use (&$checks): void {
    if (!$ok) {
        throw new RuntimeException($what);
    }
    $checks++;
};

$repository = new class extends OrderRepository {
    public array $sent = [];
    public array $response = ['success' => true, 'code' => 201];
    public function __construct() {}
    public function insert(array $data): array { $this->sent = $data; return $this->response; }
};
$products = new class extends ProductService {
    public function __construct() {}
};
$service = new OrderService($repository, $products, new OrderRangeBook());
GlobalRegistry::set('user', ['shop_id' => 7, 'device_id' => 16]);

$open = function (int $shop) : void {
    $_COOKIE[ShiftSession::COOKIE] = (new ShiftService())->sign(41, 'Nathan Colin', time(), time(), JWT_SECRET_KEY, $shop, date('Y-m-d'));
};

$open(7);
$service->insert(['id_client' => 3, 'id_accepting_employee' => 999, 'id_shop' => 1]);
$expect($repository->sent['id_shop'] === 7, 'Shop comes from the session');
$expect($repository->sent['id_accepting_employee'] === 41, 'Employee comes from the open shift, not from the browser');

$repository->response = ['success' => false, 'code' => 500, 'description' => 'FAILED_INSERT_ORDER'];
$expect($service->insert(['id_client' => 3])['without_shift'] === false, 'Failure with a shift');

$open(8);
$response = $service->insert(['id_client' => 3, 'id_accepting_employee' => 999]);
$expect(!array_key_exists('id_accepting_employee', $repository->sent), 'Shift of another shop is ignored');
$expect($response['without_shift'] === true && $response['description'] === 'FAILED_INSERT_ORDER', 'Failure without a shift is flagged');

echo "PASS: $checks checks\n";
