<?php

namespace App\Kitchen\app\Http\Controllers\Staff;

use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\app\Services\Staff\PlanningService;
use Symfony\Component\HttpFoundation\JsonResponse;

/** Le planning du magasin : tout le monde le lit, qui a ouvert son service peut le changer. */
final class PlanningController extends Controller
{
    public function __construct(private PlanningService $service) {}

    public function index(): void
    {
        header('Cache-Control: private, no-store');
        $this->view('planning/index', $this->service->week($this->from()));
    }

    public function week(): JsonResponse
    {
        if (!$this->fromPage()) return $this->json(['success' => false, 'reason' => 'forbidden'], 403);
        header('Cache-Control: private, no-store');
        $week = $this->service->week($this->from(), ($_GET['team'] ?? '') === '1');

        return $this->json(['success' => $week['available'], 'data' => $week], $week['available'] ? 200 : 503);
    }

    public function command(string $operation): JsonResponse
    {
        if (!$this->fromPage() || stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
            return $this->json(['success' => false, 'reason' => 'forbidden'], 403);
        }
        $input = json_decode((string) file_get_contents('php://input', false, null, 0, 4096), true);
        if (!is_array($input)) return $this->json(['success' => false, 'reason' => 'invalid'], 422);
        $result = $this->service->command($operation, $input);

        return $this->json($result, PlanningService::STATUS[$result['reason'] ?? ''] ?? 200);
    }

    private function from(): ?string
    {
        return is_string($_GET['week'] ?? null) ? $_GET['week'] : null;
    }

    private function fromPage(): bool
    {
        return ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') === 'XMLHttpRequest' && ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') !== 'cross-site';
    }
}
