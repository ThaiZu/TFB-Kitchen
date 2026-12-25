<?php

namespace App\Kitchen\app\Services\Order;

use App\Kitchen\app\Models\Order\OrderModel;
use App\Kitchen\app\Repositories\Order\OrderRepository;
use App\Kitchen\app\Services\Knowledge\Product\ProductService;
use App\Kitchen\core\Support\GlobalRegistry;
use App\Kitchen\core\Support\ShiftSession;

class OrderService
{
    /** Jours de retrait couverts par la recherche, avant et après aujourd'hui. */
    private const SEARCH_DAYS_BEFORE = 30;
    private const SEARCH_DAYS_AFTER  = 90;

    public function __construct(
        private OrderRepository $orderRepository,
        private ProductService $productService,
        private OrderRangeBook $rangeBook
    ) {}

    /**
     * Les commandes d'une période, avec leurs lignes et la catégorie de chaque
     * produit, pour l'écran « Commandes à venir ».
     *
     * Trois sources, parce que l'API n'a pas encore d'appel qui les réunisse :
     * la liste des commandes de la période, le détail de chaque commande quand
     * la liste ne porte pas ses lignes, et le catalogue, seul à connaître la
     * catégorie d'un produit. Une source muette ne vide pas l'écran : sans
     * catalogue, les produits restent « sans catégorie » ; sans détail, la
     * commande reste listée, avec ses articles signalés comme non lus.
     *
     * @return array{available:bool, catalog:bool, without_lines:int, book:array}
     */
    public function getRangeBook(string $from, string $to): array
    {
        $shopId = (int)(GlobalRegistry::get('user')['shop_id'] ?? 0);
        $orders = $shopId > 0 ? $this->orderRepository->getByShopRange($shopId, $from, $to) : null;

        if ($orders === null) {
            return ['available' => false, 'catalog' => false, 'without_lines' => 0,
                    'book' => $this->rangeBook->build([], [], $from, $to)];
        }

        // Les commandes revenues sans lignes : on va chercher leur détail.
        $missing = [];
        foreach ($orders as $i => $order) {
            if ($order->getId() !== null && !$order->getProducts()) {
                $missing[$i] = $order->getId();
            }
        }
        $withoutLines = [];
        $uncounted = 0;
        if ($missing) {
            $details = $this->orderRepository->getManyByIds(array_values($missing));
            foreach ($missing as $i => $id) {
                if (isset($details[$id])) {
                    $orders[$i] = $details[$id]->withOriginOf($orders[$i]);
                } else {
                    $withoutLines[] = $id;
                    // Annulée : rien à préparer, donc rien à signaler comme non compté.
                    $uncounted += $orders[$i]->getState() !== 'cancelled' ? 1 : 0;
                }
            }
        }

        try {
            $catalog = OrderRangeBook::categoryIndex($this->productService->getAvailableToSale());
            $catalogOk = true;
        } catch (\Throwable) {
            $catalog = [];
            $catalogOk = false;
        }

        return [
            'available'     => true,
            'catalog'       => $catalogOk,
            'without_lines' => $uncounted,
            'book'          => $this->rangeBook->build($orders, $catalog, $from, $to, $withoutLines),
        ];
    }

    /**
     * Les commandes du magasin pour la recherche par client, la dernière passée
     * en premier, quelle que soit la période affichée à l'écran.
     *
     * @return array[]|null null = liste non servie, à ne pas confondre avec
     *         l'absence de commande
     */
    public function getSearchList(string $today): ?array
    {
        $shopId = (int)(GlobalRegistry::get('user')['shop_id'] ?? 0);
        $orders = $shopId > 0 ? $this->orderRepository->getListByShopRange(
            $shopId,
            OrderRangeBook::addDays($today, -self::SEARCH_DAYS_BEFORE),
            OrderRangeBook::addDays($today, self::SEARCH_DAYS_AFTER)
        ) : null;

        return $orders === null ? null : OrderRangeBook::searchRows($orders);
    }

    /**
     * Pobiera listę zamówień dla sklepu zalogowanego urządzenia.
     *
     * @param string|null $date        Dzień odbioru (Y-m-d). Domyślnie: dziś.
     * @param string|null $clientName  Fragment nazwy klienta do wyszukiwania.
     * @param bool        $pendingOnly Tylko oczekujące na realizację : une commande retirée, non retirée ou annulée n'attend plus.
     * @return OrderModel[]
     */
    public function getOrders(?string $date = null, ?string $clientName = null, bool $pendingOnly = true): array
    {
        $shopId = (int)(GlobalRegistry::get('user')['shop_id'] ?? 0);

        if ($shopId <= 0) {
            return [];
        }

        $orders = $this->orderRepository->getByShop($shopId, $date, $clientName, $pendingOnly);

        return $pendingOnly ? array_values(array_filter($orders, static fn(OrderModel $o) => !$o->isClosed())) : $orders;
    }

    /**
     * Filtre une liste de commandes sur le mode de remise.
     *
     * Le tri se fait ici, en PHP, et non par un paramètre d'API : l'API ne
     * connaît pas encore ce champ (voir docs/ENDPOINTS_COMMANDES_WEB.md). Le
     * jour où elle le filtrera elle-même, ce tri deviendra redondant mais pas
     * faux.
     *
     * @param OrderModel[] $orders
     * @return OrderModel[]
     */
    public function filterByFulfilment(array $orders, string $mode): array
    {
        if ($mode !== OrderModel::MODE_COLLECT && $mode !== OrderModel::MODE_DELIVERY) {
            return $orders;
        }

        return array_values(array_filter(
            $orders,
            fn(OrderModel $o) => $o->getFulfilmentMode() === $mode
        ));
    }

    /**
     * Vrai si au moins une commande porte un mode de remise.
     *
     * Sert à distinguer « aucune commande en Click & Collect aujourd'hui » de
     * « l'API ne renvoie pas encore l'information ». Sans cette nuance, le
     * filtre paraîtrait cassé : il viderait la liste sans rien expliquer.
     *
     * @param OrderModel[] $orders
     */
    public function hasFulfilmentData(array $orders): bool
    {
        foreach ($orders as $o) {
            if ($o->getFulfilmentMode() !== null) {
                return true;
            }
        }
        return false;
    }

    /**
     * Pobiera szczegóły zamówienia.
     *
     * @param int $id ID zamówienia
     * @return OrderModel|null
     */
    public function getById(int $id): ?OrderModel
    {
        return $this->orderRepository->getById($id);
    }

    /** @return array{order: ?OrderModel, missing: bool} missing = la commande n'existe pas ; sans elle ni commande, c'est une panne. */
    public function read(int $id): array
    {
        return $this->orderRepository->read($id);
    }

    public function insert(array $data): array
    {
        $shopId = (int)(GlobalRegistry::get('user')['shop_id'] ?? 0);
        $data['id_shop'] = $shopId;

        // La personne en service prend la commande. Son identité vient de la
        // session signée, jamais du navigateur.
        unset($data['id_accepting_employee']);
        $again = !empty($data['retry']);
        unset($data['retry']);
        if ($again) {
            $id = $this->alreadyPlaced($shopId, $data);
            if ($id !== 0) {
                return $id === null ? ['success' => false, 'code' => 502] : ['success' => true, 'code' => 200, 'inserted_id' => $id];
            }
        }
        $shift = $shopId > 0 ? ShiftSession::current($shopId) : null;
        if ($shift !== null) {
            $data['id_accepting_employee'] = (int)$shift['id'];
        }

        $response = $this->orderRepository->insert($data);
        if (!($response['success'] ?? false)) {
            $response['without_shift'] = $shift === null;
        }

        return $response;
    }

    /**
     * Après un échec, la commande est peut-être partie quand même : seule la
     * réponse s'est perdue. Même client, même minute de retrait, même montant :
     * c'est elle, on ne l'envoie pas une deuxième fois.
     *
     * @return int|null son numéro ; 0 = pas trouvée ; null = liste non servie
     */
    private function alreadyPlaced(int $shopId, array $data): ?int
    {
        $client = (int)($data['id_client'] ?? 0);
        $minute = substr((string)($data['pick_up_datetime'] ?? ''), 0, 16);
        if ($shopId <= 0 || $client <= 0 || strlen($minute) < 16) {
            return 0;
        }
        $day = substr($minute, 0, 10);
        $orders = $this->orderRepository->getListByShopRange($shopId, $day, $day);
        if ($orders === null) {
            return null;
        }
        $total = array_sum(array_column((array)($data['products'] ?? []), 'total_gross_value_after_discount'));

        $found = 0;
        foreach ($orders as $order) {
            if ($order->getIdClient() === $client && !$order->isClosed() && $order->getTotalValue() !== null
                && substr(str_replace('T', ' ', (string)$order->getPickUpDatetime()), 0, 16) === $minute
                && abs($order->getTotalValue() - $total) < .005) {
                $found = max($found, (int)$order->getId());
            }
        }

        return $found;
    }

    public function update(int $id, array $data): array
    {
        return $this->refusal($id) ?? $this->orderRepository->update($id, $data);
    }

    public function delete(int $id): array
    {
        return $this->refusal($id) ?? $this->orderRepository->delete($id);
    }

    /** Une page restée ouverte peut encore proposer « Enregistrer » : la règle se vérifie ici aussi. */
    private function refusal(int $id): ?array
    {
        $order = $this->orderRepository->getById($id);
        if ($order === null) {
            return ['success' => false, 'code' => 502];
        }

        return $order->isClosed() ? ['success' => false, 'code' => 409, 'closed' => true] : null;
    }
}

