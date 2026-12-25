<?php

namespace App\Kitchen\app\Http\Controllers\Production;

use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\app\Models\Production\OrderLineModel;
use App\Kitchen\app\Services\Production\ForecastService;
use App\Kitchen\app\Services\Production\OrderBookService;
use App\Kitchen\app\Services\Production\ProductionService;

/**
 * Les gestes de l'atelier servis en JSON. Ses écrans ont laissé la place à la Journée de production
 * (ProductionDayController, qui reçoit aussi l'ancienne adresse /production).
 */
class ProductionController extends Controller
{
    public function __construct(
        private ProductionService $productionService,
        private OrderBookService $orderBook
    ) {}

    /**
     * Les commandes fermes du jour, ramenées au secteur ouvert.
     *
     * @return array{available: bool, lines: OrderLineModel[]}
     *         available = false quand le carnet n'est pas servi. La distinction
     *         compte : un carnet vide affiché à la place d'un endpoint muet
     *         ferait produire pile la vitrine, et repartir les clients qui
     *         avaient commandé.
     */
    private function orders(string $today, ?string $sector): array
    {
        $lines = $this->productionService->getOrders($today);
        if ($lines === null) {
            return ['available' => false, 'lines' => []];
        }

        $ids = $this->productionService->sectorIds($sector);

        return [
            'available' => true,
            'lines'     => $this->productionService->filterToSector(
                $lines,
                fn(OrderLineModel $o) => $o->getIdProduct(),
                $sector,
                $ids
            ),
        ];
    }

    /**
     * GET /ajax/production/stock
     *
     * Stock et propositions dans une seule réponse : deux sondages séparés
     * afficheraient un stock et des propositions calculées sur un autre.
     */
    public function ajaxStock(): void
    {
        $today    = date('Y-m-d');
        $sector   = $this->productionService->resolveSector(
            isset($_GET['sector']) ? (string)$_GET['sector'] : null
        );
        $ids      = $this->productionService->sectorIds($sector);
        $products = $this->productionService->productsInSector($sector);

        $stock = $this->productionService->getStock();
        $stock = $stock === null ? null : $this->productionService->filterToSector(
            $stock,
            fn($s) => $s->getIdProduct(),
            $sector,
            $ids
        );

        $orders  = $this->orders($today, $sector);
        $rebakes = $this->productionService->getRebakeSuggestions(
            $products,
            $stock,
            $today,
            null,
            $this->orderBook->dueForProducts(
                $orders['lines'],
                $products ?? [],
                ForecastService::minutesOf(date('H:i')),
                (int)round((float)$this->productionService->getParams()['forecast_hours'] * 60)
            )
        );

        $this->json([
            'success'           => $stock !== null,
            'stock_available'   => $stock !== null,
            'stock'             => $stock ?? [],
            'rebakes_available' => $rebakes['available'],
            'rebakes_samples'   => $rebakes['samples'],
            'rebakes'           => $rebakes['suggestions'],
        ], $stock !== null ? 200 : 502)->send();
    }

    /**
     * POST /ajax/production/mep/validate
     *
     * Corps : { lines: [ { id, quantity, skipped? } ] } — toujours pour
     * aujourd'hui.
     */
    public function ajaxValidateMep(): void
    {
        $input = json_decode(file_get_contents('php://input') ?: '', true);
        if (!is_array($input) || !is_array($input['lines'] ?? null)) {
            $this->json(['success' => false, 'description' => 'invalid_payload'], 400)->send();
            return;
        }

        $lines = [];
        foreach ($input['lines'] as $line) {
            if (!is_array($line) || !isset($line['id'])) {
                continue;
            }
            $entry = [
                'id'       => (int)$line['id'],
                'quantity' => max(0, (float)($line['quantity'] ?? 0)),
            ];
            if (!empty($line['skipped'])) {
                $entry['skipped'] = true;
            }
            $lines[] = $entry;
        }

        if ($lines === []) {
            $this->json(['success' => false, 'description' => 'nothing_to_validate'], 400)->send();
            return;
        }

        $response = $this->productionService->validateMep(date('Y-m-d'), $lines);
        $this->json($response, ($response['success'] ?? false) ? 200 : 502)->send();
    }

    /**
     * POST /ajax/production/mep
     *
     * Corps : { date, lines: [ { id_product, quantity } ] }
     * Encodage de la mise en place du lendemain.
     */
    public function ajaxSaveMep(): void
    {
        $input = json_decode(file_get_contents('php://input') ?: '', true);
        if (!is_array($input) || !is_array($input['lines'] ?? null)) {
            $this->json(['success' => false, 'description' => 'invalid_payload'], 400)->send();
            return;
        }

        $lines = [];
        foreach ($input['lines'] as $line) {
            if (!is_array($line) || empty($line['id_product'])) {
                continue;
            }
            $quantity = max(0, (float)($line['quantity'] ?? 0));
            // Une ligne à zéro n'est pas une mise en place : elle est omise
            // plutôt qu'envoyée, sinon la MEP de demain s'ouvrirait sur
            // quarante lignes vides.
            if ($quantity <= 0) {
                continue;
            }
            $lines[] = ['id_product' => (int)$line['id_product'], 'quantity' => $quantity];
        }

        $date = (string)($input['date'] ?? '');
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
            $date = date('Y-m-d', strtotime('+1 day'));
        }

        $response = $this->productionService->saveMep($date, $lines);
        $this->json($response, ($response['success'] ?? false) ? 200 : 502)->send();
    }

    /**
     * POST /ajax/production/shelf
     *
     * Corps : { id_product, quantity, id_mep_line?, id_employee? }
     *
     * C'est ce geste qui met en vente : la validation de MEP constate ce qui
     * est sorti du four, la mise en rayon décide de ce que la caisse peut
     * vendre. Voir docs/ENDPOINTS_PRODUCTION.md.
     */
    public function ajaxShelve(): void
    {
        $input = json_decode(file_get_contents('php://input') ?: '', true);

        $idProduct = (int)($input['id_product'] ?? 0);
        $quantity  = (float)($input['quantity'] ?? 0);

        if ($idProduct <= 0 || $quantity <= 0) {
            $this->json(['success' => false, 'description' => 'invalid_payload'], 400)->send();
            return;
        }

        $response = $this->productionService->shelve(
            $idProduct,
            $quantity,
            isset($input['id_mep_line']) ? (int)$input['id_mep_line'] : null,
            isset($input['id_employee']) ? (int)$input['id_employee'] : null
        );

        $this->json($response, ($response['success'] ?? false) ? 200 : 502)->send();
    }

    /**
     * POST /ajax/production/rebake
     *
     * Corps : { id_product, quantity, id_employee? }
     */
    public function ajaxRebake(): void
    {
        $input = json_decode(file_get_contents('php://input') ?: '', true);

        $idProduct = (int)($input['id_product'] ?? 0);
        $quantity  = (float)($input['quantity'] ?? 0);

        if ($idProduct <= 0 || $quantity <= 0) {
            $this->json(['success' => false, 'description' => 'invalid_payload'], 400)->send();
            return;
        }

        $response = $this->productionService->createRebake(
            $idProduct,
            $quantity,
            isset($input['id_employee']) ? (int)$input['id_employee'] : null
        );

        $this->json($response, ($response['success'] ?? false) ? 200 : 502)->send();
    }
}
