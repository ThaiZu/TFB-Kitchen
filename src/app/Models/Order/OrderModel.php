<?php

namespace App\Kitchen\app\Models\Order;

class OrderModel
{
    /** Les états que l'écran sait dire ; leurs mots viennent du kit (core/Twig/KitExtension). */
    public const STATES = ['new', 'in_production', 'completed', 'picked_up', 'unpicked', 'cancelled'];

    private ?int $id;
    private ?int $idShop;
    private ?int $idClient;
    private ?int $idClientDepartment;
    private ?int $idTransaction;
    private ?string $comment;
    private ?string $pickUpDatetime;
    private ?int $idOrderStatus;
    private ?string $orderStatus;
    private ?int $idAcceptingEmployee;
    private ?string $acceptingEmployeeDisplayName;
    private ?string $acceptingEmployeeInitials;
    private ?int $idIssuingEmployee;
    private ?string $issuingEmployeeDisplayName;
    private ?string $issuingEmployeeInitials;
    private ?string $acceptingTimestamp;
    private ?string $completionTimestamp;
    private ?string $issuingTimestamp;
    private ?int $nonCollectionIdReason;
    private ?string $nonCollectionComment;
    private ?int $idPaymentType;
    private ?string $poHash;
    private ?float $totalValue;

    /**
     * Mode de remise : 'collect' (Click & Collect) ou 'delivery' (livraison).
     * null tant que l'API ne le renvoie pas — voir getFulfilmentMode().
     */
    private ?string $fulfilmentMode;

    /** Canal de prise de commande : 'web', 'shop', … ; null si non fourni. */
    private ?string $channel;

    /** @var OrderProductModel[] */
    private array $products = [];

    private ?array $clientData;

    public function __construct(array $data)
    {
        $this->id = isset($data['id']) ? (int)$data['id'] : null;
        $this->idShop = isset($data['id_shop']) ? (int)$data['id_shop'] : null;
        $this->idClient = isset($data['id_client']) ? (int)$data['id_client'] : null;
        $this->idClientDepartment = isset($data['id_client_department']) ? (int)$data['id_client_department'] : null;
        $this->idTransaction = isset($data['id_transaction']) ? (int)$data['id_transaction'] : null;
        $this->comment = $data['comment'] ?? null;
        $this->pickUpDatetime = $data['pick_up_datetime'] ?? null;
        $this->idOrderStatus = isset($data['id_order_status']) ? (int)$data['id_order_status'] : null;
        $this->orderStatus = $data['order_status'] ?? null;
        $this->idAcceptingEmployee = isset($data['id_accepting_employee']) ? (int)$data['id_accepting_employee'] : null;
        $this->acceptingEmployeeDisplayName = $data['accepting_employee_display_name'] ?? null;
        $this->acceptingEmployeeInitials = $data['accepting_employee_initials'] ?? null;
        $this->idIssuingEmployee = isset($data['id_issuing_employee']) ? (int)$data['id_issuing_employee'] : null;
        $this->issuingEmployeeDisplayName = $data['issuing_employee_display_name'] ?? null;
        $this->issuingEmployeeInitials = $data['issuing_employee_initials'] ?? null;
        $this->acceptingTimestamp = $data['accepting_timestamp'] ?? null;
        $this->completionTimestamp = $data['completion_timestamp'] ?? null;
        $this->issuingTimestamp = $data['issuing_timestamp'] ?? null;
        $this->nonCollectionIdReason = isset($data['non_collection_id_reason']) ? (int)$data['non_collection_id_reason'] : null;
        $this->nonCollectionComment = $data['non_collection_comment'] ?? null;
        $this->idPaymentType = isset($data['id_payment_type']) ? (int)$data['id_payment_type'] : null;
        $this->poHash = $data['po_hash'] ?? null;
        $this->totalValue = isset($data['total_value']) ? (float)$data['total_value'] : null;
        $this->fulfilmentMode = self::readFulfilmentMode($data);
        $this->channel = self::readChannel($data);
        $this->clientData = $data['client'] ?? null;
        if (is_array($data['pickup_contact'] ?? null)) {
            // Fulfilment uses the contact supplied for this purchase only.
            $this->clientData = ['is_b2b'=>false] + $data['pickup_contact'];
        }

        foreach ($data['products'] ?? [] as $product) {
            if (is_array($product)) {
                $this->products[] = new OrderProductModel($product);
            }
        }
    }

    // ── Podstawowe gettery ────────────────────────────────────────────────────

    public function getId(): ?int { return $this->id; }
    public function getIdShop(): ?int { return $this->idShop; }
    public function getIdClient(): ?int { return $this->idClient; }
    public function getIdClientDepartment(): ?int { return $this->idClientDepartment; }
    public function getIdTransaction(): ?int { return $this->idTransaction; }
    public function getComment(): ?string { return $this->comment; }
    public function getPickUpDatetime(): ?string { return $this->pickUpDatetime; }
    public function getIdOrderStatus(): ?int { return $this->idOrderStatus; }
    public function getOrderStatus(): ?string { return $this->orderStatus; }
    public function getIdAcceptingEmployee(): ?int { return $this->idAcceptingEmployee; }
    public function getAcceptingEmployeeDisplayName(): ?string { return $this->acceptingEmployeeDisplayName; }
    public function getAcceptingEmployeeInitials(): ?string { return $this->acceptingEmployeeInitials; }
    public function getIdIssuingEmployee(): ?int { return $this->idIssuingEmployee; }
    public function getIssuingEmployeeDisplayName(): ?string { return $this->issuingEmployeeDisplayName; }
    public function getIssuingEmployeeInitials(): ?string { return $this->issuingEmployeeInitials; }
    public function getAcceptingTimestamp(): ?string { return $this->acceptingTimestamp; }
    public function getCompletionTimestamp(): ?string { return $this->completionTimestamp; }
    public function getIssuingTimestamp(): ?string { return $this->issuingTimestamp; }
    public function getNonCollectionIdReason(): ?int { return $this->nonCollectionIdReason; }
    public function getNonCollectionComment(): ?string { return $this->nonCollectionComment; }
    public function getIdPaymentType(): ?int { return $this->idPaymentType; }
    public function getPoHash(): ?string { return $this->poHash; }

    /** L'état de la commande, écrit pareil partout ; « unknown » si l'API en envoie un que l'écran ne connaît pas. */
    public function getState(): string
    {
        $state = strtolower(trim((string)$this->orderStatus));
        if ($state === 'canceled') $state = 'cancelled';
        return in_array($state, self::STATES, true) ? $state : 'unknown';
    }

    /** Retirée, non retirée ou annulée : on ne la modifie plus et on ne l'annule plus. */
    public function isClosed(): bool
    {
        return in_array($this->getState(), ['picked_up', 'unpicked', 'cancelled'], true);
    }

    // ── Mode de remise et canal ───────────────────────────────────────────────

    /**
     * Normalise le mode de remise à partir des noms de champs plausibles.
     *
     * L'API ne renvoie aujourd'hui aucun de ces champs : la méthode retourne
     * donc null, et l'écran des commandes le signale au lieu de filtrer sur du
     * vide. On accepte plusieurs graphies pour que le jour où le back-end le
     * livre — sous l'un ou l'autre de ces noms — rien n'ait à changer ici.
     */
    private static function readFulfilmentMode(array $data): ?string
    {
        foreach (['fulfilment_mode', 'fulfillment_mode', 'delivery_type', 'delivery_mode', 'order_type'] as $key) {
            $raw = $data[$key] ?? null;
            if (!is_scalar($raw) || $raw === '') {
                continue;
            }
            $v = strtolower((string)$raw);
            if (str_contains($v, 'deliv') || str_contains($v, 'livr') || $v === 'dostawa') {
                return self::MODE_DELIVERY;
            }
            if (str_contains($v, 'collect') || str_contains($v, 'pickup') || str_contains($v, 'pick_up') || $v === 'odbior') {
                return self::MODE_COLLECT;
            }
        }

        // Certains back-ends expriment la même chose par un booléen.
        foreach (['is_delivery', 'delivery'] as $key) {
            if (is_scalar($data[$key] ?? null) && $data[$key] !== '') {
                return filter_var($data[$key], FILTER_VALIDATE_BOOLEAN)
                    ? self::MODE_DELIVERY
                    : self::MODE_COLLECT;
            }
        }

        // Un objet « delivery » ne vaut livraison que s'il porte une adresse : il peut
        // être joint, vide, à toutes les commandes.
        if (is_array($data['delivery'] ?? null)) {
            foreach (['address', 'street', 'city', 'postal_code'] as $key) {
                if (array_filter((array)($data['delivery'][$key] ?? null))) {
                    return self::MODE_DELIVERY;
                }
            }
        }

        return null;
    }

    private static function readChannel(array $data): ?string
    {
        foreach (['channel', 'source', 'origin', 'order_source'] as $key) {
            $raw = $data[$key] ?? null;
            if (is_scalar($raw) && trim((string)$raw) !== '') {
                return strtolower(trim((string)$raw));
            }
        }
        return null;
    }

    public const MODE_COLLECT  = 'collect';
    public const MODE_DELIVERY = 'delivery';

    /** 'collect', 'delivery', ou null si l'API ne fournit pas l'information. */
    public function getFulfilmentMode(): ?string { return $this->fulfilmentMode; }

    public function isDelivery(): bool { return $this->fulfilmentMode === self::MODE_DELIVERY; }
    public function isClickAndCollect(): bool { return $this->fulfilmentMode === self::MODE_COLLECT; }

    public function getChannel(): ?string { return $this->channel; }

    /** Commande passée sur le web (par opposition au comptoir), « click & collect » compris. */
    public function isWebOrder(): bool
    {
        return $this->channel !== null
            && preg_match('/web|online|click|collect/', $this->channel) === 1;
    }

    public const ORIGIN_WEB      = 'web';
    public const ORIGIN_COUNTER  = 'counter';
    public const ORIGIN_DELIVERY = 'delivery';

    /**
     * Ce que l'équipe veut savoir d'un coup d'œil : livraison, web ou comptoir.
     *
     * Une livraison prime sur son canal : c'est elle qui change la préparation.
     * null si l'API ne le dit pas, ou avec un mot inconnu : on n'affiche alors
     * rien plutôt qu'une supposition.
     */
    public function getOrigin(): ?string
    {
        if ($this->isDelivery() || preg_match('/deliv|livr/', (string)$this->channel) === 1) {
            return self::ORIGIN_DELIVERY;
        }
        if ($this->isWebOrder()) {
            return self::ORIGIN_WEB;
        }
        return in_array($this->channel, ['shop', 'store', 'in_store', 'counter', 'pos'], true)
            ? self::ORIGIN_COUNTER
            : null;
    }

    /** Complète l'origine avec ce que disait la liste, si le détail ne la répète pas. */
    public function withOriginOf(self $listed): self
    {
        $this->fulfilmentMode ??= $listed->fulfilmentMode;
        $this->channel ??= $listed->channel;
        return $this;
    }

    /** @return OrderProductModel[] */
    public function getProducts(): array { return $this->products; }

    // ── Wartość zamówienia ────────────────────────────────────────────────────

    /**
     * Zwraca całkowitą wartość brutto zamówienia.
     * Jeśli API zwróciło pole total_value (subquery), używa go.
     * W przeciwnym razie sumuje z pozycji zamówienia.
     */
    public function getTotalValue(): float
    {
        if ($this->totalValue !== null) {
            return $this->totalValue;
        }
        $total = 0.0;
        foreach ($this->products as $product) {
            $total += (float)($product->getTotalGrossValueAfterDiscount() ?? 0);
        }
        return $total;
    }

    // ── Dane klienta ──────────────────────────────────────────────────────────

    public function isB2B(): bool
    {
        return (bool)($this->clientData['is_b2b'] ?? false);
    }

    public function getClientName(): ?string
    {
        if (!$this->clientData) {
            return null;
        }
        if (!empty($this->clientData['is_b2b'])) {
            return $this->clientData['company_name'] ?? null;
        }
        $name = trim(($this->clientData['name'] ?? '') . ' ' . ($this->clientData['surname'] ?? ''));
        return $name ?: null;
    }

    public function getClientPhone(): ?string
    {
        return $this->clientData['phone'] ?? null;
    }

    public function getClientEmail(): ?string
    {
        return $this->clientData['email'] ?? null;
    }

    public function getClientTaxNumber(): ?string
    {
        return $this->clientData['tax_number'] ?? null;
    }

    public function getClientCity(): ?string
    {
        return $this->clientData['city'] ?? null;
    }

    public function getClientComment(): ?string
    {
        return $this->clientData['comment'] ?? null;
    }

    public function getClientPaymentTerms(): ?string
    {
        return $this->clientData['payment_terms'] ?? null;
    }

    public function getClientPersonalDiscountPercent(): ?float
    {
        $v = $this->clientData['personal_discount_percent'] ?? null;
        return $v !== null ? (float)$v : null;
    }
}

