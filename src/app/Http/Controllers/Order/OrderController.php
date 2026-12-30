<?php

namespace App\Kitchen\app\Http\Controllers\Order;

use App\Kitchen\app\Models\Order\OrderModel;
use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\app\Services\Client\ClientService;
use App\Kitchen\app\Services\Knowledge\Product\ProductService;
use App\Kitchen\app\Services\Order\OrderRangeBook;
use App\Kitchen\app\Services\Order\OrderService;
use App\Kitchen\core\Support\GlobalRegistry;
use App\Kitchen\core\Support\Route;
use Symfony\Component\HttpFoundation\Request;

class OrderController extends Controller
{
    public function __construct(
        private OrderService $orderService,
        private ClientService $clientService,
        private ProductService $productService
    ) {}

    /**
     * Commandes à venir : toutes les commandes d'une période, à vérifier par
     * catégorie et par produit.
     *
     * GET /orders[?from=Y-m-d&to=Y-m-d|date=Y-m-d|preset=today|tomorrow|week]
     *
     * Par défaut, aujourd'hui → J+7. Seule la période passe par le serveur :
     * les filtres de catégorie et de produit, la vue et le jour affiché
     * s'appliquent dans la page, sur les commandes déjà chargées, et restent
     * dans l'URL (cat, prod, view) pour qu'un lien rouvre le même écran.
     */
    #[Route('GET', '/orders')]
    public function index(): void
    {
        $today = date('Y-m-d');
        $presets = [
            'today'    => [$today, $today],
            'tomorrow' => [OrderRangeBook::addDays($today, 1), OrderRangeBook::addDays($today, 1)],
            'week'     => [$today, OrderRangeBook::addDays($today, 7)],
        ];

        [$from, $to] = $this->askedRange($today, $presets);

        $result = $this->orderService->getRangeBook($from, $to);

        $flags = JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE;
        $book = $result['book'] + ['today' => $today, 'root' => ROOT];

        $this->view('orders/overview', [
            'from'          => $from,
            'to'            => $to,
            'today'         => $today,
            'presets'       => $presets,
            'available'     => $result['available'],
            'catalog'       => $result['catalog'],
            'without_lines' => $result['without_lines'],
            'max_days'      => OrderRangeBook::MAX_DAYS,
            'book_json'     => json_encode($book, $flags),
        ]);
    }

    /**
     * La période demandée par l'adresse : un préréglage, deux bornes, ou
     * l'ancienne adresse d'un seul jour.
     *
     * @param array<string, array{0:string,1:string}> $presets
     * @return array{0:string,1:string}
     */
    private function askedRange(string $today, array $presets): array
    {
        $preset = is_string($_GET['preset'] ?? null) ? $_GET['preset'] : '';
        if (isset($presets[$preset])) {
            return $presets[$preset];
        }

        // ?date= est l'ancienne adresse d'un seul jour : elle circule encore dans des liens gardés.
        $day = isset($_GET['from']) || isset($_GET['to']) ? null : ($_GET['date'] ?? null);
        $from = $_GET['from'] ?? $day;
        $to = $_GET['to'] ?? $day;

        return OrderRangeBook::range(is_string($from) ? $from : null, is_string($to) ? $to : null, $today);
    }

    /**
     * Les commandes de la période, relues par l'écran sans recharger la page.
     *
     * GET /ajax/orders/range?from=Y-m-d&to=Y-m-d
     *
     * La tablette reste des heures sur « Commandes à venir » : sans cette
     * relecture, elle montre encore l'état du moment où la page a été ouverte,
     * et une commande arrivée depuis reste invisible jusqu'au rechargement.
     * Même paquet que la page, pour que l'écran se redessine tel quel.
     */
    #[Route('GET', '/ajax/orders/range')]
    public function rangeData(): void
    {
        $today = date('Y-m-d');
        [$from, $to] = $this->askedRange($today, []);

        $result = $this->orderService->getRangeBook($from, $to);

        $json = $result['available']
            ? $this->json([
                'available'     => true,
                'catalog'       => $result['catalog'],
                'without_lines' => $result['without_lines'],
                'book'          => $result['book'] + ['today' => $today, 'root' => ROOT],
            ])
            : $this->json(['available' => false], 502);
        $json->send();
    }

    /**
     * Compteur des commandes en attente, pour le sondage du front.
     *
     * GET /ajax/orders/pending-count
     *
     * Volontairement minimal : appelé toutes les dix secondes sur chaque
     * tablette de chaque magasin, il ne doit renvoyer que des nombres. Le
     * détail par mode de remise reste à zéro tant que l'API ne sert pas le
     * champ correspondant (voir docs/ENDPOINTS_COMMANDES_WEB.md).
     *
     * `latest` est le plus grand numéro de commande du jour. C'est lui qui
     * dit qu'une commande vient d'arriver : le total, lui, ne bouge pas
     * quand une commande arrive pendant qu'une autre est retirée, et la
     * tablette restait alors muette.
     */
    #[Route('GET', '/ajax/orders/pending-count')]
    public function pendingCount(): void
    {
        $orders = $this->orderService->getOrders(date('Y-m-d'), null, true);

        $collect = count($this->orderService->filterByFulfilment($orders, OrderModel::MODE_COLLECT));
        $delivery = count($this->orderService->filterByFulfilment($orders, OrderModel::MODE_DELIVERY));
        $latest = 0;
        foreach ($orders as $order) {
            $latest = max($latest, (int)$order->getId());
        }

        $json = $this->json([
            'total'    => count($orders),
            'collect'  => $collect,
            'delivery' => $delivery,
            'latest'   => $latest,
        ], 200);
        $json->send();
    }

    /**
     * Les commandes pour le panneau « Rechercher », lues à son ouverture.
     *
     * GET /ajax/orders/search
     *
     * Toute la liste d'un coup : les 5 dernières commandes passées et la
     * recherche par nom se font dans la page, sans appel à chaque lettre.
     */
    #[Route('GET', '/ajax/orders/search')]
    public function search(): void
    {
        $today = date('Y-m-d');
        $orders = $this->orderService->getSearchList($today);

        $json = $orders === null
            ? $this->json(['available' => false], 502)
            : $this->json(['available' => true, 'today' => $today, 'orders' => $orders]);
        $json->send();
    }

    #[Route('GET', '/orders/new')]
    public function newOrder(): void
    {
        $this->form(null);
    }

    #[Route('GET', '/orders/{id:\d+}/edit')]
    public function edit(int $id): void
    {
        $order = $this->orderOrPage($id);
        if ($order === null) {
            return;
        }

        if ($order->isClosed()) {
            header('Location: ' . ROOT . '/orders/' . $id, true, 302);
            return;
        }

        $this->form($order);
    }

    /** La commande, ou null après avoir montré pourquoi : elle n'existe pas (404), ou l'API ne répond pas (502, « Réessayer »). */
    private function orderOrPage(int $id): ?OrderModel
    {
        $failures = [];
        $read = $this->safeFetch(fn() => $this->orderService->read($id), $failures, null, ['order' => null, 'missing' => false]);
        if ($read['order'] === null) {
            http_response_code($read['missing'] ? 404 : 502);
            $this->view($read['missing'] ? 'errors/404' : 'orders/unavailable', []);
        }
        return $read['order'];
    }

    /** Le même formulaire crée une commande (null) ou en modifie une. */
    private function form(?OrderModel $order): void
    {
        $this->view('client/order/new', [
            'order' => $order,
            'form'  => [
                'shop'     => (int)(GlobalRegistry::get('user')['shop_id'] ?? 0),
                'order'    => $order === null ? null : $this->buildOrderFormData($order),
                'clients'  => array_merge(
                    $this->safeFetch(fn() => $this->clientService->getB2BClients(), $this->warnings, null, []),
                    $this->safeFetch(fn() => $this->clientService->getB2CClients(), $this->warnings, null, [])
                ),
                'products' => $this->catalogue($this->safeFetch(
                    fn() => $this->productService->getAvailableToSale(['period' => date('Y-m-d')]), $this->warnings, null, []
                )),
            ],
        ]);
    }

    /** Ce que le formulaire montre d'un produit. Un prix absent ou à zéro reste vide : l'écran dit « Sans prix ». */
    private function catalogue(array $products): array
    {
        return array_map(static function ($product) {
            $p = $product->jsonSerialize();
            $price = (float)($p['portion_price'] ?? $p['suggested_sale_price'] ?? 0);
            return [
                'id'     => $p['id'],
                'name'   => (string)$p['name'],
                'shelf'  => trim((string)$p['category_name']),
                'image'  => $product->getMainPhotoUrl(),
                'price'  => $price > 0 ? $price : null,
                'weight' => $p['single_weight'] ?? 0,
                'tax'    => $p['tax_val_perc'],
            ];
        }, array_values($products));
    }

    /**
     * Szczegóły zamówienia.
     * GET /orders/{id}
     */
    #[Route('GET', '/orders/{id:\d+}')]
    public function show(int $id): void
    {
        $order = $this->orderOrPage($id);
        if ($order === null) {
            return;
        }

        $this->view('orders/detail', [
            'order' => $order,
        ]);
    }

    #[Route('POST', '/ajax/client-orders')]
    public function ajaxInsert(): void
    {
        $request = Request::createFromGlobals();
        $data = $this->getJson($request);

        if (empty($data)) {
            $response = $this->json(['status' => 'error', 'description' => 'Brak danych zamówienia.'], 400);
            $response->send();
            exit;
        }

        $this->answer($this->orderService->insert($data));
    }

    #[Route('PATCH', '/ajax/client-orders/{id:\d+}')]
    public function ajaxUpdate(int $id): void
    {
        $request = Request::createFromGlobals();
        $data = $this->getJson($request);

        if (empty($data)) {
            $response = $this->json(['status' => 'error', 'description' => 'Brak danych zamówienia.'], 400);
            $response->send();
            exit;
        }

        $this->answer($this->orderService->update($id, $data));
    }

    #[Route('DELETE', '/ajax/client-orders/{id:\d+}')]
    public function ajaxDelete(int $id): void
    {
        $this->answer($this->orderService->delete($id));
    }

    /** Un échec garde un code d'échec, même si l'API n'a pas répondu (0) ou a répondu à moitié. */
    private function answer(array $response): void
    {
        $code = (int)($response['code'] ?? 0);
        $done = ($response['success'] ?? false) === true;
        $json = $this->json($response, $done ? 200 : ($code >= 400 && $code < 600 ? $code : 502));
        $json->send();
        exit;
    }

    /** La note, la portion et la remise d'une ligne ne se modifient pas ici : elles repartent telles quelles. */
    private function buildOrderFormData(OrderModel $order): array
    {
        return [
            'id'      => $order->getId(),
            'client'  => $order->getIdClient(),
            'pickup'  => $order->getPickUpDatetime(),
            'comment' => $order->getComment() ?? '',
            'lines'   => array_map(static fn($line) => [
                'id'       => $line->getIdProduct(),
                'name'     => $line->getName(),
                'q'        => $line->getQuantity() ?? 0,
                'price'    => $line->getUnitGrossPrice() ?? 0,
                'total'    => $line->getTotalGrossValueAfterDiscount() ?? 0,
                'discount' => $line->getItemDiscountValue() ?? 0,
                'weight'   => $line->getWeight() ?? 0,
                'tax'      => $line->getItemTaxPerc(),
                'note'     => $line->getNote(),
                'portion'  => $line->getPortionId(),
                'part'     => $line->getPortionLabel(),
                'kg'       => $line->isPieceBased() === false,
            ], $order->getProducts()),
        ];
    }
}
