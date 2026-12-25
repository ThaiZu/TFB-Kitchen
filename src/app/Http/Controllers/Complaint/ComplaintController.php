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
        $complaints = $this->safeFetch(
            fn() => $this->complaintService->getAll(),
            $this->errors,
            null,
            []
        );
        $this->view('complaints/overview', [
            'complaints' => $complaints,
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
        $reasons = $this->safeFetch(
            fn() => $this->complaintService->getAllReasons(),
            $this->errors,
            null,
            []
        );
        $shopId = (int)(GlobalRegistry::get('user')['shop_id'] ?? 0);
        $deliveredOrders = $this->safeFetch(
            fn() => $this->materialOrderRepository->getDeliveredByShop($shopId),
            $this->warnings,
            null,
            []
        );
        $sent = null; // null : rien envoyé, false : refusé, 'photos' : envoyée sans ses photos
        // Retour du scanner caméra : /complaints/new?code=… Le code est
        // reconnu côté serveur, la vue présélectionne commande et produit.
        $scan = null;
        if ($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['code'])) {
            $scan = $this->safeFetch(
                fn() => $this->complaintService->identifyScannedCode($_GET['code'], $deliveredOrders),
                $this->warnings,
                null,
                null
            );
        }
        if ($_SERVER['REQUEST_METHOD'] === 'POST') {
            $post  = $_POST  ?? [];
            $files = $_FILES ?? [];
            $res = $this->safeFetch(
                fn() => $this->complaintService->insert($post, $files),
                $this->errors,
                null,
                null
            );
            if ($res !== null) {
                $complaintOk   = $res['complaint']['success'] ?? false;
                $attachmentsOk = $res['attachments'] === false
                    || $res['attachments'] === null
                    || ($res['attachments']['success'] ?? false);
                if ($complaintOk && $attachmentsOk) {
                    header('Location: ' . ROOT . '/complaints');
                    exit;
                }
                $sent = $complaintOk ? 'photos' : false;
            } else {
                $sent = false;
            }
        }
        $this->view('complaints/create', [
            'complaint_reasons' => $reasons,
            'delivered_orders'  => $deliveredOrders,
            'scan'              => $scan,
            'sent'              => $sent,
        ]);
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
