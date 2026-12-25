<?php
namespace App\Kitchen\app\Http\Controllers\Vente;

use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\app\Services\Production\ProductionDayService;
use App\Kitchen\app\Services\Vente\{VenteOffers, VenteService};
use App\Kitchen\core\Support\{AppModule, GlobalRegistry, Language, ProductionSector, ShiftSession, ShopClock};
use Symfony\Component\HttpFoundation\{JsonResponse, RedirectResponse, Response};

class VenteController extends Controller
{
    public function __construct(private VenteService $vente, private ProductionDayService $day) {}

    /** Le module parle français et néerlandais ; une tablette réglée autrement le voit en français. */
    private function speak(): void
    {
        if (!in_array(GlobalRegistry::get('lang_code'), Language::CHOICES, true)) GlobalRegistry::set('lang_code', 'fr');
    }

    private function today(): string
    {
        return ShopClock::today($this->vente->shop()) ?? date('Y-m-d');
    }

    private function page(string $name, array $seed = []): void
    {
        header('Cache-Control: private, no-store');
        $shop = $this->vente->shop();
        $this->view('vente/' . $name, ['seed' => $seed + ['shop' => $shop, 'today' => $this->today(),
            'shift' => ShiftSession::current($shop, $this->today()) !== null]]);
    }

    public function home(): Response { return new RedirectResponse(ROOT . AppModule::HOMES[AppModule::VENTE]); }

    public function pickup(): void
    {
        $this->speak();
        $day = $this->askedDay();
        $this->page('pickup', ['orders' => $this->nextOrders($day), 'show' => $day === null ? null : ['date' => $day, 'order' => (int)($_GET['order'] ?? 0)]]);
    }

    /** Le jour de la commande qu'on vient de prendre, donné par « Voir les commandes ». */
    private function askedDay(): ?string
    {
        $day = is_string($_GET['date'] ?? null) ? $_GET['date'] : '';
        $at = \DateTimeImmutable::createFromFormat('!Y-m-d', $day);
        return $at !== false && $at->format('Y-m-d') === $day && $day >= $this->today() ? $day : null;
    }

    private function nextOrders(?string $day): ?array
    {
        $from = $this->today();
        $to = date('Y-m-d', strtotime($from . ' +6 days'));
        $orders = $this->vente->pickup($from, $to);
        // Au-delà des sept jours, on lit aussi ce jour-là. S'il ne vient pas, la liste reste juste sans lui.
        return $orders === null || $day === null || $day <= $to ? $orders : [...$orders, ...($this->vente->pickup($day, $day) ?? [])];
    }

    /** L'écran reste ouvert toute la journée : il se met à jour par ici. */
    public function pickupData(): JsonResponse
    {
        if (!$this->local()) return $this->json(['success' => false], 403);
        header('Cache-Control: private, no-store');
        $orders = $this->nextOrders($this->askedDay());
        return $this->json(['success' => $orders !== null, 'today' => $this->today(), 'orders' => $orders], $orders === null ? 502 : 200);
    }

    public function order(): void
    {
        $this->speak();
        $products = $this->vente->catalog(',availability_periods', true);
        // Un produit d'une prochaine période se commande déjà ; un produit que ce magasin ne vend pas, non.
        if ($products !== null) $products = array_values(array_filter($products, static fn($p) => $p['sold'] !== 'no'));
        $today = $this->today();
        $keep = array_flip(['id', 'name', 'base', 'cat', 'price', 'al', 'image', 'draw', 'menu', 'bundle']);
        // null = période pas remplie : on n'en conclut rien.
        $on = static fn($p) => ($rows = VenteOffers::periods($p['periods'] ?? [], $today)) ? in_array(true, array_column($rows, 'on'), true) : null;
        $this->page('order', ['products' => $products === null ? null : array_map(static fn($p) => array_intersect_key($p, $keep) + ['on' => $on($p)], $products)]);
    }

    public function allergens(): void
    {
        $this->speak();
        $products = $this->vente->catalog();
        $keep = array_flip(['id', 'name', 'base', 'cat', 'al', 'ing', 'menu', 'bundle']);
        $this->page('allergens', ['products' => $products === null ? null : array_map(static fn($p) => array_intersect_key($p, $keep), $products)]);
    }

    /** La liste de la vendeuse : seulement ce que son magasin vend aujourd'hui. Celle de Production ne change pas. */
    public function products(): void
    {
        $this->speak();
        $today = $this->today();
        $products = $this->vente->catalog(',availability_periods', true);
        if ($products !== null) $products = array_values(array_filter($products, static fn($p) => VenteService::onSale($p, $today)));
        $keep = array_flip(['id', 'name', 'base', 'cat', 'price', 'image', 'draw', 'menu', 'bundle']);
        $this->page('products', ['products' => $products === null ? null : array_map(static fn($p) => array_intersect_key($p, $keep)
            + ['periods' => $p['periods'] === null ? null : VenteOffers::periods($p['periods'], $today)], $products)]);
    }

    /** Le dessin du rayon de chaque produit, pour la Poubelle : la journée de production ne le connaît pas. */
    public function drawings(): JsonResponse
    {
        if (!$this->local()) return $this->json(['success' => false], 403);
        header('Cache-Control: private, no-store');
        $products = $this->vente->catalog();
        return $this->json(['success' => $products !== null, 'drawings' => (object)array_filter(array_column($products ?? [], 'draw', 'id'))], $products === null ? 502 : 200);
    }

    public function offerIds(): JsonResponse
    {
        if (!$this->local()) return $this->json(['success' => false], 403);
        header('Cache-Control: private, no-store');
        $offers = $this->vente->offerIds($this->now());
        return $this->json(['success' => $offers !== null] + ($offers ?? []), $offers === null ? 502 : 200);
    }

    /** Les promotions « X achetés, Y offerts » du magasin, pour la jauge de la commande. */
    public function promotions(): JsonResponse
    {
        if (!$this->local()) return $this->json(['success' => false], 403);
        header('Cache-Control: private, no-store');
        $found = $this->vente->promotions();
        return $this->json(['success' => $found !== null, 'rules' => $found['rules'] ?? [], 'parts' => (object)($found['parts'] ?? [])], $found === null ? 502 : 200);
    }

    private function now(): \DateTimeImmutable { return new \DateTimeImmutable('now', new \DateTimeZone('Europe/Brussels')); }

    /** La fiche produit de la vendeuse : ce qu'on dit au client, rien de la recette. */
    public function product(string $id): void
    {
        $this->speak();
        $this->page('product', ['product' => $this->vente->product((int)$id, (string)GlobalRegistry::get('lang_code'), $this->today())]);
    }

    public function offers(string $id): JsonResponse
    {
        if (!$this->local()) return $this->json(['success' => false], 403);
        header('Cache-Control: private, no-store');
        $offers = $this->vente->offers((int)$id, $this->now());
        return $this->json(['success' => $offers !== null] + ($offers ?? []), $offers === null ? 502 : 200);
    }

    public function waste(): void { $this->speak(); $this->page('waste', ['worker' => $this->worker()]); }
    public function end(): void { $this->speak(); $this->page('end', ['worker' => $this->worker()]); }
    public function soon(string $page): void { $this->speak(); $this->view('vente/soon', ['soon' => $page]); }

    private function worker(): string
    {
        return (string)(ShiftSession::current($this->vente->shop(), $this->today())['name'] ?? '');
    }

    /* ---------- écritures ---------- */

    private function local(): bool
    {
        return ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') === 'XMLHttpRequest' && ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') !== 'cross-site';
    }

    private function input(): ?array
    {
        if (!$this->local() || stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) return null;
        $input = json_decode((string)file_get_contents('php://input', false, null, 0, 262144), true);
        return is_array($input) && !array_is_list($input) ? $input : [];
    }

    private function answer(array $result): JsonResponse
    {
        $code = (int)($result['code'] ?? 200);
        return $this->json($result, $code >= 200 && $code < 600 ? $code : 502);
    }

    private function write(callable $action): JsonResponse
    {
        $input = $this->input();
        return $input === null ? $this->json(['success' => false, 'reason' => 'forbidden'], 403) : $this->answer($action($input));
    }

    public function module(): JsonResponse
    {
        return $this->write(function (array $input) {
            $home = AppModule::HOMES[$module = (string)($input['module'] ?? '')] ?? null;
            if ($home === null) return ['success' => false, 'code' => 422];
            AppModule::save($module);
            return ['success' => true, 'home' => $home];
        });
    }

    public function language(): JsonResponse
    {
        return $this->write(function (array $input) {
            $lang = $input['lang'] ?? null;
            if (!in_array($lang, Language::CHOICES, true)) return ['success' => false, 'code' => 422];
            AppModule::cookie(Language::COOKIE, $lang);
            GlobalRegistry::set('lang_code', $lang);
            // Le nom de l'atelier est gardé tel quel dans un cookie : on le reprend dans la nouvelle langue.
            $sector = ProductionSector::current($this->vente->shop());
            if ($sector !== null) {
                try { $this->day->selectSector($sector); } catch (\Throwable) { /* l'ancien nom reste */ }
            }
            return ['success' => true];
        });
    }

    public function clients(): JsonResponse
    {
        if (!$this->local()) return $this->json(['success' => false], 403);
        header('Cache-Control: private, no-store');
        $found = $this->vente->findClients(mb_substr((string)($_GET['q'] ?? ''), 0, 80));
        return $this->json(['success' => $found !== null, 'clients' => $found ?? []], $found === null ? 502 : 200);
    }

    public function addClient(): JsonResponse { return $this->write(fn(array $i) => $this->vente->addClient($i)); }
    public function createOrder(): JsonResponse { return $this->write(fn(array $i) => $this->vente->createOrder($i, $this->today())); }
    public function price(): JsonResponse { return $this->write(fn(array $i) => $this->vente->price($i, $this->today())); }
    public function handover(string $id): JsonResponse { return $this->write(fn(array $i) => $this->vente->handover((int)$id, $this->today())); }

    public function saveWaste(): JsonResponse
    {
        return $this->write(function (array $input) {
            $payload = VenteService::wastePayload($input);
            if ($payload === null) return ['success' => false, 'code' => 422, 'reason' => 'invalid'];
            $worker = $this->worker();
            if ($worker === '') return ['success' => false, 'code' => 403, 'reason' => 'KITCHEN_SHIFT_REQUIRED'];
            $result = $this->day->command('adjust', $payload);
            if ($result['success'] ?? false) return ['success' => true, 'worker' => $worker];
            $code = (int)($result['code'] ?? 0);
            return ['success' => false, 'code' => $code >= 400 ? $code : 502, 'reason' => (string)($result['description'] ?? '')];
        });
    }

    public function photo(string $token): Response
    {
        $url = $this->vente->photoUrl($token);
        $headers = ['Cache-Control' => 'private, no-store'];
        return $url === null ? new Response('', 404, $headers) : new RedirectResponse($url, 302, $headers);
    }
}
