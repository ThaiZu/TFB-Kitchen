<?php
namespace App\Kitchen\app\Http\Controllers\Dashboard;
use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\app\Services\Checklist\ChecklistService;
use App\Kitchen\app\Services\Order\OrderService;
use App\Kitchen\app\Repositories\Production\ProductionDayRepository;
use App\Kitchen\core\Support\ProductionSector;
use App\Kitchen\core\Support\ShopClock;
use App\Kitchen\core\Support\Route;
use App\Kitchen\core\Support\ShiftSession;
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
        try {
            $checklists = $shopId > 0 ? $this->checklistService->getChecklistsForShop($today) : [];
        } catch (\Throwable) {
            $checklists = null;
        }
        try {
            $orders = $shopId > 0 ? $this->orders->getOrders($today) : [];
        } catch (\Throwable) {
            $orders = null;
        }
        $nextOrder = null;
        foreach ($orders ?? [] as $order) {
            $pickup = $order->getPickUpDatetime();
            if ($pickup !== null && ($nextOrder === null || $pickup < $nextOrder->getPickUpDatetime())) {
                $nextOrder = $order;
            }
        }
        $shift = $shopId > 0 ? ShiftSession::current($shopId, $today) : null;
        $entryEmployees = [];
        if ($shift === null) {
            $employees = $this->safeFetch(
                fn() => $this->checklistService->getEmployeesForShop($today),
                $this->warnings,
                null,
                []
            );
            $entryEmployees = $this->checklistService->roster($employees)['list'];
        }
        $this->view("dashboard/dashboard", [
            'entry_employees' => $entryEmployees,
            'has_active_shift' => $shift !== null,
            'day_summary' => $day,
            'dashboard_date' => $today,
            'dashboard_checklists' => $checklists,
            'dashboard_orders' => $orders,
            'dashboard_next_order' => $nextOrder,
        ]);
    }
}
