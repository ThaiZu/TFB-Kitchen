<?php

namespace App\Kitchen\app\Repositories\Order;

use App\Kitchen\app\Models\Order\OrderModel;
use App\Kitchen\core\Http\ApiClient;

class OrderRepository
{
    public function __construct(
        private ApiClient $apiClient
    ) {}

    /**
     * Pobiera zamówienia dla danego sklepu z filtrowaniem po dniu odbioru i nazwie klienta.
     *
     * @param int         $shopId      ID sklepu
     * @param string|null $date        Dzień odbioru (format Y-m-d); null = bieżący dzień
     * @param string|null $clientName  Fragment nazwy klienta (LIKE)
     * @param bool        $pendingOnly Filtruj tylko oczekujące (status=new / id_order_status=1 / NULL)
     * @return OrderModel[]
     */
    public function getByShop(int $shopId, ?string $date = null, ?string $clientName = null, bool $pendingOnly = true): array
    {
        $params = [];

        // Domyślnie filtruj po bieżącym dniu
        $targetDate = $date ?? date('Y-m-d');
        $params['date_from'] = $targetDate;
        $params['date_to']   = $targetDate;

        if ($clientName !== null && $clientName !== '') {
            $params['client_name'] = $clientName;
        }

        if ($pendingOnly) {
            $params['pending_only'] = 1;
        }

        $response = $this->apiClient->where("/shops/{$shopId}/client-orders", $params);

        if (!($response['success'] ?? false)) {
            return [];
        }

        $orders = [];
        foreach ($response['data'] ?? [] as $item) {
            if (is_array($item)) {
                $orders[] = new OrderModel($item);
            }
        }

        return $orders;
    }

    /**
     * Les commandes d'une période, tous statuts confondus, lignes comprises si
     * l'API les sert.
     *
     * `include=products` est demandé sur la liste : l'API ne le gère aujourd'hui
     * que sur le détail (voir docs/ENDPOINTS_COMMANDES_WEB.md). Tant qu'elle
     * l'ignore, les commandes reviennent sans lignes et le service va les
     * chercher une par une.
     *
     * @return OrderModel[]|null null = liste non servie, à ne pas confondre
     *         avec une période sans commande.
     */
    public function getByShopRange(int $shopId, string $dateFrom, string $dateTo): ?array
    {
        $response = $this->apiClient->where("/shops/{$shopId}/client-orders", [
            'date_from' => $dateFrom,
            'date_to'   => $dateTo,
            'include'   => 'products',
        ]);

        if (!($response['success'] ?? false)) {
            return null;
        }

        $orders = [];
        foreach (is_array($response['data'] ?? null) ? $response['data'] : [] as $item) {
            if (is_array($item)) {
                $orders[] = new OrderModel($item);
            }
        }

        return $orders;
    }

    /**
     * Les commandes d'une période sans leurs lignes, pour la recherche par client.
     *
     * Passe par getMany pour son délai de 20 s, et parce qu'il n'écrit rien dans
     * la réponse si le réseau tombe : celle-ci part en JSON.
     *
     * @return OrderModel[]|null null = liste non servie
     */
    public function getListByShopRange(int $shopId, string $dateFrom, string $dateTo): ?array
    {
        $query = http_build_query(['date_from' => $dateFrom, 'date_to' => $dateTo]);
        $response = $this->apiClient->getMany(['list' => "/shops/{$shopId}/client-orders?{$query}"])['list'] ?? [];

        if (!($response['success'] ?? false)) {
            // L'API répond 404 pour une période sans commande : ce n'est pas une panne.
            return ($response['error'] ?? null) === 404 ? [] : null;
        }
        if (!is_array($response['data'] ?? null)) {
            return null;
        }

        return array_values(array_map(
            static fn(array $item): OrderModel => new OrderModel($item),
            array_filter($response['data'], 'is_array')
        ));
    }

    /**
     * Le détail de plusieurs commandes, lignes comprises, en parallèle.
     *
     * @param int[] $ids
     * @return array<int, OrderModel> indexé par id ; une commande dont le
     *         détail n'a pas répondu est absente.
     */
    public function getManyByIds(array $ids): array
    {
        $endpoints = [];
        foreach ($ids as $id) {
            $endpoints[(int)$id] = "/client-orders/" . (int)$id . "?include=products";
        }
        if (!$endpoints) {
            return [];
        }

        $out = [];
        foreach ($this->apiClient->getMany($endpoints) as $id => $response) {
            $data = $response['data'] ?? null;
            if (($response['success'] ?? false) && is_array($data)) {
                $out[(int)$id] = new OrderModel($data);
            }
        }

        return $out;
    }

    /**
     * Pobiera szczegóły pojedynczego zamówienia wraz z pozycjami.
     *
     * @param int $id ID zamówienia
     * @return OrderModel|null
     */
    public function getById(int $id): ?OrderModel
    {
        return $this->read($id)['order'];
    }

    /**
     * La même lecture, qui dit aussi si l'API répond que la commande n'existe
     * pas (404). Tout autre échec est une panne : la commande est peut-être là.
     *
     * @return array{order: ?OrderModel, missing: bool}
     */
    public function read(int $id): array
    {
        $response = $this->apiClient->get("/client-orders/{$id}?include=products");
        $data = $response['data'] ?? null;
        $ok = ($response['success'] ?? false) && is_array($data);

        return ['order' => $ok ? new OrderModel($data) : null, 'missing' => ($response['error'] ?? null) === 404];
    }

    public function insert(array $data): array
    {
        return $this->apiClient->post('/client-orders', $data);
    }

    public function update(int $id, array $data): array
    {
        return $this->apiClient->patch("/client-orders/{$id}", $data);
    }

    public function delete(int $id): array
    {
        return $this->apiClient->delete("/client-orders/{$id}");
    }
}

