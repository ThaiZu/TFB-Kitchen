<?php
namespace App\Kitchen\app\Http\Controllers\Complaint;
use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\app\Repositories\Complaint\MaterialOrderForComplaintRepository;
use App\Kitchen\app\Services\Complaint\ComplaintService;
use App\Kitchen\core\Support\GlobalRegistry;
use App\Kitchen\core\Support\Route;
class ComplaintController extends Controller
{
    public function __construct(
        private ComplaintService                    $complaintService,
        private MaterialOrderForComplaintRepository $materialOrderRepository
    ) {}
    /**
     * Lista reklamacji sklepu.
     * GET /complaints
     */
    #[Route('GET', '/complaints')]
    public function overview(): void
    {
        // Les pannes se disent dans la page, une fois et en mots simples : elles ne passent
        // pas par $this->errors, que la mise en page afficherait en plus.
        $failures = [];
        $complaints = $this->safeFetch(
            fn() => $this->complaintService->getAll(),
            $failures,
            null,
            []
        );
        $this->view('complaints/overview', [
            'complaints'  => $complaints,
            'list_failed' => $failures !== [],
            'photos_lost' => ($_GET['photos'] ?? '') === 'lost',
        ]);
    }
    /**
     * Formularz nowej reklamacji (GET) + zapis (POST).
     * GET  /complaints/new
     * POST /complaints/new
     */
    #[Route('GET', '/complaints/new')]
    #[Route('POST', '/complaints/new')]
    public function create(): void
    {
        $failures = $orderFailures = [];
        $reasons = $this->safeFetch(
            fn() => $this->complaintService->getAllReasons(),
            $failures,
            null,
            []
        );
        $shopId = (int)(GlobalRegistry::get('user')['shop_id'] ?? 0);
        $deliveredOrders = $this->safeFetch(
            fn() => $this->materialOrderRepository->getDeliveredByShop($shopId),
            $orderFailures,
            null,
            []
        );
        $refused = false;
        // Retour du scanner caméra : /complaints/new?code=… Le code est
        // reconnu côté serveur, la vue présélectionne commande et produit.
        $scan = null;
        if ($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['code'])) {
            $scan = $this->safeFetch(
                fn() => $this->complaintService->identifyScannedCode($_GET['code'], $deliveredOrders),
                $failures,
                null,
                null
            );
        }
        if ($_SERVER['REQUEST_METHOD'] === 'POST') {
            $post  = $_POST  ?? [];
            $files = $_FILES ?? [];
            $res = $this->safeFetch(
                fn() => $this->complaintService->insert($post, $files),
                $failures,
                null,
                null
            );
            if ($res['complaint']['success'] ?? false) {
                $attachmentsOk = !is_array($res['attachments']) || ($res['attachments']['success'] ?? false);
                // Envoyée, même sans ses photos : on quitte toujours le formulaire. Y rester,
                // c'était renvoyer la même réclamation en rechargeant la page.
                $list = ROOT . '/complaints' . ($attachmentsOk ? '' : '?photos=lost');
                if ($this->fromScript()) {
                    $this->answer(['ok' => true, 'url' => $list]);
                }
                header('Location: ' . $list);
                exit;
            }
            if ($this->fromScript()) {
                $this->answer(['ok' => false], 502);
            }
            $refused = true;
        }
        $this->view('complaints/create', [
            'complaint_reasons' => $reasons,
            'delivered_orders'  => $deliveredOrders,
            'scan'              => $scan,
            'orders_failed'     => $orderFailures !== [],
            'refused'           => $refused,
        ]);
    }
    /** Le formulaire s'envoie sans quitter la page : il garde ainsi la saisie et les photos si l'envoi échoue. */
    private function fromScript(): bool
    {
        return ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') === 'XMLHttpRequest';
    }
    private function answer(array $data, int $code = 200): never
    {
        http_response_code($code);
        header('Content-Type: application/json');
        echo json_encode($data);
        exit;
    }
    /**
     * Presigned URL dla załącznika (AJAX).
     * GET /ajax/complaints/attachment/{id}/presigned-url
     */
    #[Route('GET', '/ajax/complaints/attachment/{id:[^/]+}/presigned-url')]
    public function ajaxPresignedUrl(string $id): void
    {
        $result = $this->safeFetch(
            fn() => $this->complaintService->getPresignedUrl($id),
            $this->errors,
            null,
            null
        );
        header('Content-Type: application/json');
        if ($result === null || !($result['success'] ?? false)) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'message' => 'Nie można pobrać URL załącznika.']);
            exit;
        }
        echo json_encode([
            'ok'  => true,
            'url' => $result['data']['url'] ?? null,
        ]);
        exit;
    }
}
