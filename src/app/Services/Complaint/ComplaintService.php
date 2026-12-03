<?php
namespace App\Kitchen\app\Services\Complaint;
use App\Kitchen\app\Models\Complaint\ComplaintModel;
use App\Kitchen\app\Repositories\Complaint\ComplaintRepository;
use App\Kitchen\app\Repositories\Material\MaterialStocktakingRepository;
use App\Kitchen\core\Support\GlobalRegistry;
class ComplaintService
{
    public function __construct(
        private ComplaintRepository $complaintRepository,
        private MaterialStocktakingRepository $materialCodes
    ) {}
    /** @return ComplaintModel[] */
    public function getAll(): array
    {
        $shopId = (int)(GlobalRegistry::get('user')['shop_id'] ?? 0);
        if ($shopId <= 0) {
            return [];
        }
        return $this->complaintRepository->getByShop($shopId);
    }
    public function getAllReasons(): array
    {
        return $this->complaintRepository->getAllReasons();
    }
    public function insert(array $post, array $files = []): array
    {
        return $this->complaintRepository->insert($post, $files);
    }
    public function getPresignedUrl(string $attachmentId): array
    {
        return $this->complaintRepository->getPresignedUrl($attachmentId);
    }

    /**
     * Retrouve la matière d'un code lu par la caméra, puis les commandes
     * livrées qui la contiennent.
     *
     * Le code est reconnu par la route que l'inventaire matières utilise déjà
     * pour sa douchette (verify-codes) : aucune API nouvelle, et une seule
     * vérité sur « quel code est quelle matière ». Le navigateur ne fait que
     * lire le code ; il ne décide jamais du produit.
     *
     * @param array $deliveredOrders commandes livrées, la plus récente d'abord
     * @return array{status: string, code: string, id_material: ?int, material_name: ?string, order_ids: int[]}
     *   status : found (au moins une commande), not_delivered (matière connue,
     *   absente des commandes livrées), unknown (code inconnu), failed (la
     *   vérification n'a pas abouti), invalid (code vide ou trop long).
     */
    public function identifyScannedCode(mixed $rawCode, array $deliveredOrders): array
    {
        $code = is_string($rawCode) ? trim($rawCode) : '';
        $result = ['status' => 'invalid', 'code' => $code, 'id_material' => null, 'material_name' => null, 'order_ids' => []];
        // Même borne que l'inventaire par douchette.
        if ($code === '' || mb_strlen($code) > 160) {
            $result['code'] = mb_substr($code, 0, 160);
            return $result;
        }

        $shopId = (int)(GlobalRegistry::get('user')['shop_id'] ?? 0);
        $response = $shopId > 0 ? $this->materialCodes->verifyCodes($shopId, [$code]) : ['success' => false];
        if (!($response['success'] ?? false)) {
            $result['status'] = 'failed';
            return $result;
        }

        $match = null;
        $items = $response['data']['data'] ?? [];
        foreach (is_array($items) ? $items : [] as $item) {
            if (!is_array($item)) continue;
            $id = filter_var($item['id_material'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
            if ($id === false) continue;
            // La réponse peut porter d'autres codes : on garde celui qui a été lu.
            if (isset($item['code']) && (string) $item['code'] !== $code) continue;
            $match = ['id' => $id, 'name' => (string) ($item['name'] ?? '')];
            break;
        }
        if ($match === null) {
            $result['status'] = 'unknown';
            return $result;
        }

        $result['id_material'] = $match['id'];
        $result['material_name'] = $match['name'];
        foreach ($deliveredOrders as $order) {
            if (!is_array($order) || !is_array($order['products'] ?? null)) continue;
            $orderId = (int) ($order['id'] ?? 0);
            if ($orderId <= 0) continue;
            foreach ($order['products'] as $product) {
                if (is_array($product) && (int) ($product['id_material'] ?? 0) === $match['id']) {
                    $result['order_ids'][] = $orderId;
                    // Sans nom dans la réponse, on reprend celui de la commande.
                    if ($result['material_name'] === '') $result['material_name'] = (string) ($product['material_name'] ?? '');
                    break;
                }
            }
        }
        $result['status'] = $result['order_ids'] === [] ? 'not_delivered' : 'found';
        return $result;
    }
}
