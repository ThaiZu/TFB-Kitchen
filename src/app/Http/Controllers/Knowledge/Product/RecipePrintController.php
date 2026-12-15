<?php

namespace App\Kitchen\app\Http\Controllers\Knowledge\Product;

use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\core\Http\ApiClient;
use App\Kitchen\core\Support\GlobalRegistry;
use App\Kitchen\core\Support\ShiftSession;
use Symfony\Component\HttpFoundation\JsonResponse;

final class RecipePrintController extends Controller
{
    public function __construct(private ApiClient $api) {}

    private function jsonResult(array $data, int $status): JsonResponse
    {
        $response = $this->json($data, $status);
        $response->headers->set('Cache-Control', 'private, no-store');
        return $response;
    }

    private function context(): ?array
    {
        $user = GlobalRegistry::get('user') ?? [];
        $shop = (int)($user['shop_id'] ?? 0);
        if ($shop < 1 || ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'XMLHttpRequest'
            || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site' || !($shift = ShiftSession::current($shop))) {
            return null;
        }
        return ['shop' => $shop, 'scope' => implode('.', [$shop, $shift['id'], (int)($user['device_id'] ?? 0)])];
    }

    public function settings(): JsonResponse
    {
        if (!($context = $this->context())) return $this->jsonResult(['state' => 'session'], 403);
        $shop = $context['shop'];
        $result = $this->api->get('/shops/'.$shop.'/print-jobs/settings');
        if (!$result['success']) {
            $code = $result['error'] ?? null;
            if (in_array($code, [401, 403], true)) return $this->jsonResult(['state' => 'session'], $code);
            return $this->jsonResult(['state' => 'unavailable'], 502);
        }
        foreach ($result['data']['assignments'] ?? [] as $assignment) {
            if ($assignment['type'] !== 'recipe_ticket') continue;
            $stamp = $assignment['last_seen'] ?? null;
            $seen = is_string($stamp) ? strtotime($stamp.' UTC') : false;
            $state = match (true) {
                empty($assignment['device_id']) => 'unassigned',
                ($assignment['capability'] ?? null) === 'unsupported' => 'unsupported',
                ($assignment['capability'] ?? null) !== 'supported' => 'unreported',
                ($assignment['readiness'] ?? null) === 'unconfigured' => 'unconfigured',
                $seen === false || gmdate('Y-m-d H:i:s', $seen) !== $stamp || $seen > time() + 120 => 'unknown',
                $seen < time() - 120 => 'offline',
                ($assignment['readiness'] ?? null) !== 'ready' => 'unknown',
                default => 'ready',
            };
            return $this->jsonResult(['state' => $state, 'scope' => $context['scope']], 200);
        }
        return $this->jsonResult(['state' => 'unavailable'], 502);
    }

    public function create(): JsonResponse
    {
        if (!($context = $this->context())) return $this->jsonResult(['state' => 'session'], 403);
        $shop = $context['shop'];
        $expectedScope = $_SERVER['HTTP_X_RECIPE_PRINT_SCOPE'] ?? null;
        if ($expectedScope !== null && $expectedScope !== $context['scope']) {
            return $this->jsonResult(['state' => 'session'], 403);
        }
        if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
            return $this->jsonResult(['state' => 'invalid'], 415);
        }
        $bytes = 1048576;
        $body = file_get_contents('php://input', false, null, 0, $bytes + 1);
        if ($body === false || strlen($body) > $bytes) return $this->jsonResult(['state' => 'invalid'], 413);
        $input = json_decode($body, true);
        if (!is_array($input) || !is_string($input['request_id'] ?? null) || !is_array($input['payload'] ?? null)) {
            return $this->jsonResult(['state' => 'invalid'], 422);
        }
        // ApiClient forwards the signed employee session from the HttpOnly cookie.
        $result = $this->api->post('/shops/'.$shop.'/print-jobs/create', [
            'type' => 'recipe_ticket', 'request_id' => $input['request_id'], 'payload' => $input['payload'],
        ]);
        if ($result['success'] && !empty($result['inserted_id'])) {
            $state = match ($result['data']['status'] ?? null) {
                'failed' => 'failed',
                'uncertain' => 'uncertain',
                default => 'accepted',
            };
            return $this->jsonResult(['state' => $state, 'id' => (string)$result['inserted_id']], 200);
        }
        $code = (int)($result['code'] ?? 0);
        $reason = $result['description'] ?? '';
        $state = match (true) {
            $reason === 'PRINT_DEVICE_UNASSIGNED' => 'unassigned',
            $reason === 'PRINT_DEVICE_UNSUPPORTED' => 'unsupported',
            $code === 401, $code === 403 => 'session',
            $code === 422, $code === 413 => 'invalid',
            default => 'unavailable',
        };
        return $this->jsonResult(['state' => $state], $code >= 400 && $code < 600 ? $code : 502);
    }
}
