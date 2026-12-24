<?php
namespace App\Kitchen\app\Services\Vente;

use App\Kitchen\app\Models\Knowledge\Product\ProductModel;
use App\Kitchen\app\Models\Order\OrderModel;
use App\Kitchen\app\Repositories\Order\OrderRepository;
use App\Kitchen\app\Services\Order\OrderService;
use App\Kitchen\core\Http\ApiClient;
use App\Kitchen\core\Support\GlobalRegistry;
use App\Kitchen\core\Support\ShiftSession;

class VenteService
{
    public const STATUSES = ['new', 'in_production', 'completed', 'picked_up', 'unpicked'];
    public const PICKED_UP = 3;
    public const PORTIONS = ['ONE_EIGHTH' => '1/8', 'ONE_SIXTH' => '1/6', 'ONE_QUARTER' => '1/4', 'ONE_THIRD' => '1/3', 'ONE_HALF' => '1/2', 'TWO_THIRDS' => '2/3', 'THREE_QUARTERS' => '3/4'];
    /**
     * L'API ne dit pas ce que devient le reste d'une commande quand on ne lui
     * envoie que le statut. Tant que ce n'est pas vérifié sur une commande
     * d'essai, seule une commande marquée TEST peut être remise.
     */
    public const HANDOVER_PROVEN = false;
    public const REASONS = ['expiration', 'damage', 'quality', 'tasting', 'other_waste'];

    public function __construct(
        private ApiClient $api,
        private OrderRepository $orders,
        private OrderService $orderService
    ) {}

    public function shop(): int
    {
        return (int)(GlobalRegistry::get('user')['shop_id'] ?? 0);
    }

    /** getMany : délai de 20 s, et rien d'écrit dans la page si le réseau tombe. */
    private function fetch(array $endpoints): array
    {
        return $this->api->getMany($endpoints);
    }

    /* ---------- commandes à retirer ---------- */

    /** @return array[]|null null = la liste n'a pas pu être chargée */
    public function pickup(string $from, string $to): ?array
    {
        $shop = $this->shop();
        if ($shop < 1) return null;
        $answer = $this->fetch(['list' => "/shops/{$shop}/client-orders?" . http_build_query(['date_from' => $from, 'date_to' => $to, 'include' => 'products'])])['list'] ?? [];
        if (!($answer['success'] ?? false)) {
            // L'API répond 404 pour une période sans commande : ce n'est pas une panne.
            return ($answer['error'] ?? null) === 404 ? [] : null;
        }
        if (!is_array($answer['data'] ?? null)) return null;
        $models = $missing = [];
        foreach ($answer['data'] as $row) {
            if (!is_array($row)) continue;
            $order = new OrderModel($row);
            $models[(int)$order->getId()] = $order;
            if (!$order->getProducts()) $missing[] = (int)$order->getId();
        }
        foreach ($this->orders->getManyByIds($missing) as $id => $order) $models[$id] = $order;
        $rows = array_values(array_filter(array_map([self::class, 'orderRow'], $models)));
        usort($rows, static fn($a, $b) => [$a['date'], $a['time'], $a['id']] <=> [$b['date'], $b['time'], $b['id']]);
        return $rows;
    }

    public static function orderRow(OrderModel $order): ?array
    {
        if (!preg_match('/^(\d{4}-\d\d-\d\d)(?:[ T](\d\d:\d\d))?/', (string)$order->getPickUpDatetime(), $m)) return null;
        $lines = [];
        foreach ($order->getProducts() as $line) {
            $lines[] = ['name' => (string)$line->getName(), 'q' => (float)$line->getQuantity(), 'note' => (string)$line->getNote(),
                'part' => $line->getPortionType() === null ? '' : (self::PORTIONS[$line->getPortionType()] ?? $line->getPortionType())];
        }
        $status = (string)$order->getOrderStatus();
        return [
            'id' => (int)$order->getId(), 'date' => $m[1], 'time' => $m[2] ?? '',
            'client' => (string)$order->getClientName(), 'phone' => (string)$order->getClientPhone(),
            'comment' => (string)$order->getComment(), 'status' => in_array($status, self::STATUSES, true) ? $status : 'unknown',
            'total' => $order->getTotalValue(),
            // Une vente liée se voit ; son absence ne prouve pas que rien n'est payé.
            'sale' => $order->getIdTransaction() !== null,
            'give' => self::canHandOver($order),
            'lines' => $lines,
        ];
    }

    public static function canHandOver(OrderModel $order): bool
    {
        return self::HANDOVER_PROVEN || preg_match('/\bTEST\b/', (string)$order->getComment()) === 1;
    }

    /** Ce qui ne doit pas bouger quand on note qu'une commande est remise. */
    public static function fingerprint(OrderModel $order): array
    {
        $lines = array_map(static fn($l) => [$l->getIdProduct(), $l->getPortionId(), $l->getQuantity(), $l->getTotalGrossValueAfterDiscount(), (string)$l->getNote()], $order->getProducts());
        sort($lines);
        return [$order->getIdClient(), (string)$order->getComment(), (string)$order->getPickUpDatetime(), $lines];
    }

    public function handover(int $id, string $today): array
    {
        $shop = $this->shop();
        $shift = $shop > 0 ? ShiftSession::current($shop, $today) : null;
        if ($shift === null) return ['success' => false, 'code' => 403, 'reason' => 'shift'];
        $before = $this->orders->getById($id);
        if ($before === null || $before->getIdShop() !== $shop) return ['success' => false, 'code' => 404, 'reason' => 'order'];
        if (in_array($before->getOrderStatus(), ['picked_up', 'unpicked'], true)) return ['success' => false, 'code' => 409, 'reason' => 'done', 'order' => self::orderRow($before)];
        if (!self::canHandOver($before)) return ['success' => false, 'code' => 409, 'reason' => 'not_ready'];

        $answer = $this->orders->update($id, ['id_order_status' => self::PICKED_UP, 'id_issuing_employee' => (int)$shift['id']]);
        // La réponse est vide : on relit la commande, et on vérifie que rien d'autre n'a changé.
        $after = $this->orders->getById($id);
        if (!($answer['success'] ?? false) && $after?->getOrderStatus() !== 'picked_up') return ['success' => false, 'code' => 502, 'reason' => 'failed'];
        if ($after === null) return ['success' => false, 'code' => 502, 'reason' => 'unknown'];
        if (self::fingerprint($after) !== self::fingerprint($before)) {
            error_log("Vente: order {$id} changed during handover, before " . json_encode(self::fingerprint($before), JSON_UNESCAPED_UNICODE) . ' after ' . json_encode(self::fingerprint($after), JSON_UNESCAPED_UNICODE));
            return ['success' => false, 'code' => 502, 'reason' => 'changed'];
        }
        if ($after->getOrderStatus() !== 'picked_up') return ['success' => false, 'code' => 502, 'reason' => 'failed'];
        ShiftSession::touch($shift);
        return ['success' => true, 'code' => 200, 'order' => self::orderRow($after)];
    }

    /* ---------- produits et allergènes ---------- */

    /** @return array[]|null null = catalogue indisponible, jamais « aucun allergène » */
    public function catalog(string $more = '', bool $till = false): ?array
    {
        $shop = $this->shop();
        if ($shop < 1) return null;
        $answers = $this->fetch(['p' => "/shops/{$shop}/products/available?include=webshop,kitchen_cards{$more}"]
            + ($till ? ['t' => "/shops/{$shop}/products/sale-diagnostics"] : []));
        $answer = $answers['p'] ?? [];
        // Quand TF Buddy ne sait plus lire la partie webshop, la liste simple porte encore prix, périodes, allergènes et ingrédients.
        if (!($answer['success'] ?? false) && (int)($answer['error'] ?? 0) >= 500) {
            error_log("Vente: products of shop {$shop} with webshop data answered {$answer['error']}, plain list used");
            $answer = $this->fetch(['p' => "/shops/{$shop}/products/available?include=kitchen_cards{$more}"])['p'] ?? [];
        }
        if (!($answer['success'] ?? false) || !is_array($answer['data'] ?? null) || !$answer['data']) return null;
        $rows = [];
        foreach ($answer['data'] as $row) {
            if (is_array($row) && (int)($row['id'] ?? 0) > 0) $rows[] = self::productRow($row);
        }
        usort($rows, static fn($a, $b) => strcasecmp($a['name'], $b['name']));
        if (!$till) return $rows;
        $sold = ($answers['t']['success'] ?? false) ? self::sold($answers['t']['data']) : null;
        if ($sold === null) error_log("Vente: sale diagnostics of shop {$shop} not readable, code " . json_encode($answers['t']['error'] ?? null));
        return array_map(static fn($p) => $p + ['sold' => $sold === null ? null : $sold[$p['id']] ?? 'no'], $rows);
    }

    /**
     * Ce que la caisse de ce magasin vend : `now`, `later` (seule la période manque), `no`.
     * Un stock à zéro n'enlève rien : le produit reste vendu ici, il est juste épuisé.
     *
     * @return array<int,string>|null null = réponse illisible, ou qui ne vend rien du tout
     */
    public static function sold(mixed $data): ?array
    {
        $rows = is_array($data) ? $data['data']['products'] ?? $data['products'] ?? null : null;
        if (!is_array($rows)) return null;
        $sold = [];
        foreach ($rows as $row) {
            if (!is_array($row) || (int)($row['id'] ?? 0) < 1 || !is_array($row['reasons'] ?? null)) continue;
            $why = array_map(static fn($r) => is_array($r) ? $r['code'] ?? '?' : $r, $row['reasons']);
            $why = array_diff($why, ['INVENTORY_INITIALIZED', 'STOCK_POSITIVE']);
            $sold[(int)$row['id']] = !$why ? 'now' : (array_values(array_unique($why)) === ['ACTIVE_PERIOD'] ? 'later' : 'no');
        }
        return array_diff($sold, ['no']) ? $sold : null;
    }

    /** Vendu aujourd'hui dans ce magasin. Sans la réponse de la caisse : une période en cours, un prix, et un rayon pour les clients. */
    public static function onSale(array $p, string $today): bool
    {
        if (($p['sold'] ?? null) !== null) return $p['sold'] === 'now';
        return $p['price'] !== null && !preg_match('/^\s*(b\.?2\.?b|extra)\b/iu', $p['shelf'])
            && in_array(true, array_column(VenteOffers::periods($p['periods'] ?? [], $today), 'on'), true);
    }

    /** « Œufs, Lait » ou « Eieren, Melk » en codes. Un nom inconnu reste écrit tel quel : un allergène ne se perd jamais. */
    public static function allergenCodes(string $names): array
    {
        $known = ['cereals_gluten' => 'gluten', 'crustaceans' => 'crustac|schaaldier', 'molluscs' => 'mollus|weekdier', 'peanuts' => 'arachide|pinda|aardno', 'nuts' => 'coque|noten|schaalvrucht',
            'eggs' => 'œuf|oeuf|eieren', 'fish' => 'poisson|^vis', 'soybeans' => 'soja', 'milk' => 'lait|melk', 'celery' => 'c[ée]leri|selder', 'mustard' => 'moutarde|mosterd',
            'sesame_seeds' => 's[ée]same?', 'sulphur_dioxide_sulphites' => 'sulfi|zwavel', 'lupin' => 'lupin'];
        $codes = [];
        foreach (array_filter(array_map('trim', explode(',', $names))) as $name) {
            $found = array_filter($known, static fn($re) => preg_match("/$re/iu", $name) === 1);
            $codes[] = count($found) === 1 ? array_key_first($found) : $name;
        }
        return array_values(array_unique($codes));
    }

    /** Liste blanche : les lignes de l'API portent aussi des coûts et des marges. */
    public static function productRow(array $row): array
    {
        $codes = $row['webshop']['allergen_codes'] ?? null;
        $codes = is_array($codes) ? array_values(array_filter($codes, 'is_string')) : self::allergenCodes((string)($row['grouped_allergens'] ?? ''));
        $price = (float)($row['portion_price_gross'] ?? $row['portion_price'] ?? 0);
        // Le serveur de test n'a ni Info 1 et 2, ni les dernières photos : on montre les textes publics de la production.
        static $copy = null;
        $copy ??= str_contains(API_BASE_URL, '//test.') ? (json_decode((string)file_get_contents(__DIR__ . '/test-copy.json'), true) ?: []) : [];
        $more = $copy[(int)$row['id']] ?? [];
        $image = (new ProductModel($row))->getMainPhotoUrl() ?: ($row['webshop_image']['url'] ?? $more['image'] ?? null);
        // Le nom de base du rayon ne change pas avec la langue.
        $shelf = (string)($row['category']['base_name'] ?? $row['base_category_name'] ?? $row['category_name'] ?? '');
        return [
            'id' => (int)$row['id'], 'name' => (string)($row['name'] ?? ''), 'base' => (string)($row['base_name'] ?? ''),
            'cat' => (string)($row['category_name'] ?? ''), 'shelf' => $shelf, 'price' => $price > 0 ? round($price, 2) : null,
            'image' => is_string($image) && $image !== '' ? $image : null, 'draw' => VenteSell::drawing($shelf),
            // null = pas rempli. Ne jamais le changer en liste vide.
            'al' => $codes ?: null,
            'ing' => trim((string)($row['webshop']['ingredients'] ?? $row['label_ingredients'] ?? '')),
            // Info 1 est le texte pour le client en français, Info 2 le même en néerlandais.
            'info' => ['fr' => trim((string)($row['information_1'] ?? '')) ?: $more['fr'] ?? '', 'nl' => trim((string)($row['information_2'] ?? '')) ?: $more['nl'] ?? ''],
            // Les allergènes d'un menu dépendent de ce que le client choisit.
            'menu' => !empty($row['has_menu_options']), 'web' => !empty($row['webshop_active']),
            'bundle' => preg_match('/\bbundles?\b/i', $shelf) === 1,
            'id_cat' => (int)($row['id_category'] ?? 0), 'periods' => is_array($row['availability_periods'] ?? null) ? $row['availability_periods'] : null,
            'weight' => (float)($row['single_weight'] ?? 0), 'tax' => isset($row['tax_val_perc']) ? (float)$row['tax_val_perc'] : null,
        ];
    }

    /** @return array|false|null null = catalogue indisponible, false = pas dans ce magasin */
    public function product(int $id, string $lang, string $today): array|false|null
    {
        $catalog = $this->catalog(',availability_periods', true);
        if ($catalog === null) return null;
        $here = array_values(array_filter($catalog, static fn($p) => self::onSale($p, $today)));
        foreach ($catalog as $p) {
            if ($p['id'] !== $id) continue;
            return array_intersect_key($p, array_flip(['id', 'name', 'cat', 'shelf', 'price', 'image', 'draw', 'al', 'menu', 'bundle']))
                + ['family' => VenteSell::family($p), 'with' => VenteSell::companions($here, $p, $today)]
                + ['periods' => $p['periods'] === null ? null : VenteOffers::periods($p['periods'], $today)]
                + ['info' => $lang === 'nl' && $p['info']['nl'] !== '' ? $p['info']['nl'] : $p['info']['fr'], 'comp' => self::composition($p['ing'], [$p['name'], $p['base']])];
        }
        return false;
    }

    /**
     * Le calcul de panier du webshop pour une pièce : il ne réserve et n'enregistre rien, et sa
     * réponse donne toutes les promotions du magasin. Route publique, donc sans le jeton de la tablette.
     */
    private function quote(int $shop, int $product): ?array
    {
        $line = ['line_key' => 'web-1', 'id_product' => $product, 'quantity' => 1, 'shopping_context' => ['mode' => 'standard']];
        $ch = curl_init(API_BASE_URL . '/webshop/cart/quote');
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 12, CURLOPT_POST => true, CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json'],
            CURLOPT_POSTFIELDS => json_encode(['id_shop' => $shop, 'fulfilment_mode' => 'collect', 'shopping_context' => ['mode' => 'standard'], 'products' => [$line], 'promotion_preview_line_key' => 'web-1'])]);
        $body = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($code !== 200) error_log("Vente: cart quote for product {$product} in shop {$shop} answered {$code}");
        return $code === 200 ? VenteOffers::suggestions(json_decode((string)$body, true)) : null;
    }

    /** Un produit vendu sur le webshop : le calcul refuse les autres. */
    private static function anchor(array $catalog): int
    {
        foreach ($catalog as $p) if ($p['web'] && $p['price'] !== null) return $p['id'];
        return 0;
    }

    /** Les remises à heure fixe de la caisse. @return array{items:array[],sure:bool} */
    private function discounts(int $shop): array
    {
        $answer = $this->fetch(['d' => "/shops/{$shop}/scheduled-product-discounts/active"])['d'] ?? [];
        $items = ($answer['success'] ?? false) ? VenteOffers::items($answer['data']) : null;
        if ($items === null) error_log("Vente: scheduled discounts of shop {$shop} not readable, code " . json_encode($answer['error'] ?? null));
        return ['items' => $items ?? [], 'sure' => $items !== null];
    }

    /** @return array|null les bundles et promotions du jour pour un produit */
    public function offers(int $id, \DateTimeImmutable $now): ?array
    {
        $catalog = array_column($this->catalog() ?? [], null, 'id');
        if (!isset($catalog[$id])) return null;
        $shop = $this->shop();
        $own = $catalog[$id]['web'] ? $this->quote($shop, $id) : null;
        // Pas sur le webshop : la liste du magasin peut dire oui, jamais non.
        $all = $own ?? (($anchor = self::anchor($catalog)) ? $this->quote($shop, $anchor) : null) ?? [];
        $out = ['promos' => ['rows' => [], 'sure' => $own !== null], 'bundles' => ['rows' => [], 'sure' => $own !== null]];
        foreach ($all as $s) if (in_array($id, $s['products'], true)) $out[$s['bundle'] ? 'bundles' : 'promos']['rows'][] = VenteOffers::deal($s, $id);
        $till = VenteOffers::forProduct($this->discounts($shop), $id, $catalog[$id]['id_cat'], $shop, $now);
        $known = array_filter(array_column($out['promos']['rows'], 'id'));
        foreach ($till['rows'] as $row) if (!in_array($row['id'], $known, true)) $out['promos']['rows'][] = $row;
        $out['promos']['sure'] = $out['promos']['sure'] && $till['sure'];
        return $out;
    }

    /** @return array{promos:object,bundles:object}|null pour la liste : numéro du produit => nom de l'offre */
    public function offerIds(\DateTimeImmutable $now): ?array
    {
        $catalog = $this->catalog();
        if ($catalog === null) return null;
        $shop = $this->shop();
        $out = ['promos' => [], 'bundles' => []];
        foreach (($anchor = self::anchor($catalog)) ? $this->quote($shop, $anchor) ?? [] : [] as $s) {
            $kind = $s['bundle'] ? 'bundles' : 'promos';
            foreach ($s['products'] as $id) $out[$kind][$id] ??= $s['name'];
        }
        $till = $this->discounts($shop);
        foreach ($till['items'] ? $catalog : [] as $p) if ($row = VenteOffers::forProduct($till, $p['id'], $p['id_cat'], $shop, $now)['rows'][0] ?? null) $out['promos'][$p['id']] ??= $row['name'];
        return array_map(static fn($names) => (object)$names, $out);
    }

    /**
     * « Ingrédients: Fraises, Crème Chibouste (Crème, Sucre (Blanc)). » devient une ligne par
     * ingrédient, avec le détail d'une préparation en dessous. Aucun mot n'est ajouté ni retiré.
     *
     * @return array<array{name:string,sub:string}>
     */
    public static function composition(string $text, array $names = []): array
    {
        $text = trim(preg_replace('/^\p{L}{4,20}\s*:\s*/u', '', trim($text)));
        if (str_ends_with($text, '.')) $text = rtrim(substr($text, 0, -1));
        if ($text === '') return [];
        // Un nom de produit peut contenir une virgule.
        foreach ($names as $name) if (self::flat($text) === self::flat(trim($name))) return [['name' => $text, 'sub' => '']];
        $rows = [];
        foreach (self::split($text) as $part) {
            if (str_ends_with($part, ')')) {
                for ($i = strlen($part) - 1, $depth = 0; $i >= 0; $i--) {
                    $depth += $part[$i] === ')' ? 1 : ($part[$i] === '(' ? -1 : 0);
                    if ($depth === 0) break;
                }
                $inner = $i > 0 ? substr($part, $i + 1, -1) : '';
                // « Sucre (Blanc) » est un nom ; « Crème (lait, sucre) » est une préparation.
                if (count(self::split($inner)) > 1) { $rows[] = ['name' => trim(substr($part, 0, $i)), 'sub' => $inner]; continue; }
            }
            $rows[] = ['name' => $part, 'sub' => ''];
        }
        return $rows;
    }

    /** Coupe aux virgules suivies d'un espace, hors parenthèses : « 2,5CM » reste entier. */
    private static function split(string $text): array
    {
        if (substr_count($text, '(') !== substr_count($text, ')')) return [$text];
        $parts = [''];
        for ($i = $depth = 0, $n = strlen($text); $i < $n; $i++) {
            $c = $text[$i];
            $depth += $c === '(' ? 1 : ($c === ')' ? -1 : 0);
            if ($c === ',' && $depth === 0 && ($text[$i + 1] ?? '') === ' ') $parts[] = ''; else $parts[array_key_last($parts)] .= $c;
        }
        return array_values(array_filter(array_map('trim', $parts), static fn($p) => $p !== ''));
    }

    /* ---------- clients ---------- */

    private function clients(): ?array
    {
        $shop = $this->shop();
        if ($shop < 1) return null;
        $all = [];
        foreach ($this->fetch(['b2c' => "/shops/{$shop}/clients?type=b2c", 'b2b' => "/shops/{$shop}/clients?type=b2b"]) as $answer) {
            if (!($answer['success'] ?? false) || !is_array($answer['data'] ?? null)) {
                if (($answer['error'] ?? null) === 404) continue;
                return null;
            }
            foreach ($answer['data'] as $row) if (is_array($row) && (int)($row['id'] ?? 0) > 0) $all[(int)$row['id']] = self::clientRow($row);
        }
        return $all;
    }

    public static function clientRow(array $row): array
    {
        $person = trim(($row['name'] ?? '') . ' ' . ($row['surname'] ?? ''));
        return ['id' => (int)$row['id'], 'name' => !empty($row['is_b2b']) && !empty($row['company_name']) ? (string)$row['company_name'] : $person, 'phone' => (string)($row['phone'] ?? '')];
    }

    /** « +32 470 00 00 01 », « 0032 470… » et « 0470 00 00 01 » sont le même numéro. */
    public static function phoneKey(string $phone): string
    {
        $digits = preg_replace('/\D/', '', str_replace('(0)', '', $phone));
        if (preg_match('/^\s*(\+|00)\s*32/', $phone)) $digits = preg_replace('/^(00)?32/', '', $digits);
        return ltrim(preg_replace('/^32(?=0?\d{8,9}$)/', '', $digits), '0');
    }

    public static function flat(string $text): string
    {
        $text = mb_strtolower($text);
        return strtr($text, ['à'=>'a','â'=>'a','ä'=>'a','á'=>'a','ç'=>'c','é'=>'e','è'=>'e','ê'=>'e','ë'=>'e','î'=>'i','ï'=>'i','í'=>'i','ô'=>'o','ö'=>'o','ó'=>'o','ù'=>'u','û'=>'u','ü'=>'u','ú'=>'u','œ'=>'oe','æ'=>'ae']);
    }

    public static function matches(array $client, string $query): bool
    {
        $phone = self::phoneKey($query);
        if ($phone !== '' && strlen(preg_replace('/\D/', '', $query)) >= 4 && !preg_match('/\p{L}/u', $query)) return str_contains(self::phoneKey($client['phone']), $phone);
        foreach (preg_split('/\s+/', trim(self::flat($query))) as $word) {
            if ($word !== '' && !str_contains(self::flat($client['name']), $word)) return false;
        }
        return trim($query) !== '';
    }

    public function findClients(string $query): ?array
    {
        $all = $this->clients();
        return $all === null ? null : array_slice(array_values(array_filter($all, static fn($c) => self::matches($c, $query))), 0, 20);
    }

    public function addClient(array $input): array
    {
        $first = trim((string)($input['first'] ?? ''));
        $last = trim((string)($input['last'] ?? ''));
        $phone = trim((string)($input['phone'] ?? ''));
        $key = self::phoneKey($phone);
        if ($last === '' || strlen($key) < 8 || strlen($key) > 15 || mb_strlen($first . $last) > 150) return ['success' => false, 'code' => 422, 'reason' => 'client'];
        $all = $this->clients();
        if ($all === null) return ['success' => false, 'code' => 502, 'reason' => 'clients'];
        foreach ($all as $client) {
            if (self::phoneKey($client['phone']) === $key) return ['success' => true, 'code' => 200, 'client' => $client, 'existing' => true];
        }
        // Retrouve ou crée le client par son numéro : pas de doublon.
        $answer = $this->api->post("/shops/{$this->shop()}/clients", ['phone' => $phone, 'surname' => $last] + ($first !== '' ? ['name' => $first] : []));
        $row = $answer['data']['data'] ?? null;
        if (!($answer['success'] ?? false) || !is_array($row) || (int)($row['id'] ?? 0) < 1) {
            return ['success' => false, 'code' => 502, 'reason' => (int)($answer['code'] ?? 0) === 422 ? 'client' : 'client_failed'];
        }
        return ['success' => true, 'code' => 200, 'existing' => ($answer['data']['client_created'] ?? true) === false,
            'client' => self::clientRow($row + ['name' => $first, 'surname' => $last, 'phone' => $phone])];
    }

    /* ---------- commande au comptoir ---------- */

    /**
     * Le navigateur n'envoie que des numéros et des quantités ; les prix
     * viennent du catalogue, ici.
     *
     * @return array{data?:array,total?:float,reason?:string}
     */
    public static function orderPayload(array $input, array $catalog, string $today): array
    {
        $date = (string)($input['date'] ?? '');
        $time = (string)($input['time'] ?? '');
        $day = \DateTimeImmutable::createFromFormat('!Y-m-d', $date);
        if (!$day || $day->format('Y-m-d') !== $date || $date < $today || !preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $time)) return ['reason' => 'when'];
        $client = $input['client'] ?? null;
        if (!is_int($client) || $client < 1) return ['reason' => 'client'];
        $byId = array_column($catalog, null, 'id');
        $lines = $input['lines'] ?? null;
        if (!is_array($lines) || !$lines || count($lines) > 200) return ['reason' => 'lines'];
        $products = [];
        $total = 0.0;
        foreach ($lines as $line) {
            $id = is_array($line) ? ($line['id'] ?? null) : null;
            $q = is_array($line) ? ($line['q'] ?? null) : null;
            if (!is_int($id) || !is_int($q) || $q < 1 || $q > 999 || isset($products[$id])) return ['reason' => 'lines'];
            $p = $byId[$id] ?? null;
            if ($p === null || $p['price'] === null) return ['reason' => 'price'];
            $sum = round($p['price'] * $q, 2);
            $total += $sum;
            $products[$id] = ['id_product' => $id, 'name' => $p['name'], 'weight' => $p['weight'], 'item_discount_value' => 0,
                'quantity' => $q, 'unit_gross_price' => $p['price'], 'total_gross_value_after_discount' => $sum]
                + ($p['tax'] !== null ? ['item_tax_perc' => $p['tax']] : []);
        }
        $comment = mb_substr(trim((string)($input['comment'] ?? '')), 0, 500);
        return ['total' => round($total, 2), 'data' => ['id_client' => $client, 'pick_up_datetime' => "$date $time:00", 'comment' => $comment, 'products' => array_values($products)]];
    }

    public function createOrder(array $input, string $today): array
    {
        // Une commande porte le nom de la personne qui la prend.
        if (ShiftSession::current($this->shop(), $today) === null) return ['success' => false, 'code' => 403, 'reason' => 'shift'];
        $catalog = $this->catalog();
        if ($catalog === null) return ['success' => false, 'code' => 502, 'reason' => 'catalog'];
        $order = self::orderPayload($input, $catalog, $today);
        if (isset($order['reason'])) return ['success' => false, 'code' => 422, 'reason' => $order['reason']];
        // Le total affiché à la vendeuse doit être celui qui part.
        if (abs((float)($input['total'] ?? -1) - $order['total']) > 0.004) return ['success' => false, 'code' => 409, 'reason' => 'price_changed'];
        $clients = $this->clients();
        if ($clients === null) return ['success' => false, 'code' => 502, 'reason' => 'clients'];
        if (!isset($clients[$input['client']])) return ['success' => false, 'code' => 422, 'reason' => 'client'];
        $known = $this->sameOrders($order['data']);
        if ($known && ($input['again'] ?? false) !== true) return ['success' => false, 'code' => 409, 'reason' => 'twice'];
        $answer = $this->orderService->insert($order['data']);
        if ($answer['success'] ?? false) return ['success' => true, 'code' => 200, 'id' => (int)($answer['inserted_id'] ?? 0)];
        error_log('Vente: order not confirmed, ' . (int)($answer['code'] ?? 0) . ' ' . json_encode($answer['description'] ?? null));
        if (in_array((int)($answer['code'] ?? 0), [400, 404, 422], true)) return ['success' => false, 'code' => 502, 'reason' => 'order_refused'];
        // Sans réponse claire, on regarde si la commande est arrivée quand même.
        $found = $known === null ? null : $this->sameOrders($order['data']);
        $new = $found === null ? [] : array_values(array_diff($found, $known));
        return $new ? ['success' => true, 'code' => 200, 'id' => $new[0]] : ['success' => false, 'code' => 502, 'reason' => 'order_unknown'];
    }

    /** @return int[]|null les commandes de ce client, à cette heure, avec cette remarque */
    private function sameOrders(array $data): ?array
    {
        $date = substr($data['pick_up_datetime'], 0, 10);
        $answer = $this->fetch(['l' => "/shops/{$this->shop()}/client-orders?" . http_build_query(['date_from' => $date, 'date_to' => $date])])['l'] ?? [];
        if (!($answer['success'] ?? false)) return ($answer['error'] ?? null) === 404 ? [] : null;
        if (!is_array($answer['data'] ?? null)) return null;
        $ids = [];
        foreach ($answer['data'] as $row) {
            if (!is_array($row)) continue;
            $o = new OrderModel($row);
            if ($o->getIdClient() === $data['id_client'] && substr((string)$o->getPickUpDatetime(), 0, 16) === substr($data['pick_up_datetime'], 0, 16)
                && (string)$o->getComment() === $data['comment']) $ids[] = (int)$o->getId();
        }
        return $ids;
    }

    /* ---------- poubelle ---------- */

    /** Un article, une photo : vérifié ici, pas seulement à l'écran. */
    public static function wastePayload(array $input): ?array
    {
        $line = $input['line'] ?? null;
        if (!is_array($line)) return null;
        $text = static fn(string $k): ?string => is_string($line[$k] ?? null) && $line[$k] !== '' ? $line[$k] : null;
        $comment = trim((string)($text('comment') ?? ''));
        $sector = $input['sector_id'] ?? null;
        $ok = preg_match('/^\d{4}-\d\d-\d\d$/', (string)($input['date'] ?? ''))
            && is_int($input['expected_revision'] ?? null) && $input['expected_revision'] >= 0
            && preg_match('/^[0-9a-f-]{36}$/', (string)($input['request_id'] ?? ''))
            && ($sector === null || is_int($sector))
            && is_int($line['id_product'] ?? null) && $line['id_product'] > 0
            && preg_match('/^[1-9]\d{0,4}$/', (string)($text('quantity') ?? ''))
            && in_array($text('reason'), self::REASONS, true)
            && ($text('reason') !== 'other_waste' || $comment !== '') && mb_strlen($comment) <= 500
            && preg_match('/^[a-f0-9]{32}$/', (string)($text('photo') ?? ''))
            && $text('expected_stock') !== null && $text('expected_movement_id') !== null;
        if (!$ok) return null;
        return (($input['workflow_version'] ?? null) === 2 ? ['workflow_version' => 2] : []) + [
            'sector_id' => $sector, 'date' => $input['date'], 'expected_revision' => $input['expected_revision'], 'request_id' => $input['request_id'],
            'lines' => [['id_product' => $line['id_product'], 'expected_stock' => $line['expected_stock'],
                'expected_initialized_at' => $text('expected_initialized_at'), 'expected_movement_id' => $line['expected_movement_id'],
                'mode' => 'waste', 'quantity' => $line['quantity'], 'reason' => $line['reason'], 'comment' => $comment === '' ? null : $comment,
                'photo_ids' => [$line['photo']], 'discard_confirmed' => true]],
        ];
    }

    public function photoUrl(string $token): ?string
    {
        $answer = $this->fetch(['p' => "/shops/{$this->shop()}/production-day/photos/{$token}"])['p'] ?? [];
        $url = ($answer['success'] ?? false) ? ($answer['data']['url'] ?? null) : null;
        return is_string($url) && preg_match('#^https?://#i', $url) ? $url : null;
    }
}
