<?php
namespace App\Kitchen\app\Http\Controllers\Dashboard;
use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\app\Services\Checklist\ChecklistService;
use App\Kitchen\app\Services\Order\OrderService;
use App\Kitchen\app\Repositories\Production\ProductionDayRepository;
use App\Kitchen\core\Support\ProductionSector;
use App\Kitchen\core\Support\ShopClock;
use App\Kitchen\core\Support\Route;
class DashboardController extends Controller
{
    public function __construct(
        private ChecklistService $checklistService,
        private OrderService $orders,
        private ProductionDayRepository $production
    ) {}
    #[Route('GET', '/dashboard')]
    public function index()
    {
        // Une tablette réglée sur Vente s'ouvre sur Vente, même après la connexion.
        if (\App\Kitchen\core\Support\AppModule::current() === \App\Kitchen\core\Support\AppModule::VENTE) {
            return new \Symfony\Component\HttpFoundation\RedirectResponse(ROOT . \App\Kitchen\core\Support\AppModule::HOMES['vente']);
        }
        // Le retour arrière redemande la page : l'accueil dit qui est en service et ce qui reste à faire maintenant.
        header('Cache-Control: private, no-store');
        $shopId = $this->checklistService->shopId();
        $result = $shopId > 0 ? $this->safeFetch(
            fn () => $this->production->sheet($shopId, null, ProductionSector::current($shopId)),
            $this->warnings,
            null,
            []
        ) : [];
        $day = ($result['success'] ?? false) ? ($result['data'] ?? []) : [];
        $today = $day['today'] ?? ShopClock::today($shopId) ?? date('Y-m-d');
        if (isset($day['today'])) {
            ShopClock::remember($shopId, $today);
        }
        // Une liste vide veut dire « rien aujourd'hui » ou « pas de réponse », les services ne le distinguent pas :
        // la case reste sans état plutôt que d'annoncer « À jour ».
        $lists = $shopId > 0 ? $this->safeFetch(fn() => $this->checklistService->getChecklistsForShop($today), $this->warnings, null, []) : [];
        $now = (new \DateTimeImmutable('now', new \DateTimeZone('Europe/Brussels')))->format('H:i');
        $late = array_filter($lists, fn($list) => (int)($list['tasks_total'] ?? 0) > (int)($list['tasks_done'] ?? 0)
            && ($time = substr((string)($list['execution_time'] ?? ''), 0, 5)) !== '' && $time < $now);
        $orders = $shopId > 0 ? $this->safeFetch(fn() => $this->orders->getOrders($today), $this->warnings, null, []) : [];
        $times = array_filter(array_map(fn($order) => $order->getPickUpDatetime(), $orders));
        $this->view("dashboard/dashboard", [
            'day_summary' => $day,
            'dashboard_date' => $today,
            'late_checklists' => $lists ? count($late) : null,
            'orders_count' => count($orders),
            'first_order' => $times ? date('H:i', strtotime(min($times))) : null,
        ]);
    }
}
