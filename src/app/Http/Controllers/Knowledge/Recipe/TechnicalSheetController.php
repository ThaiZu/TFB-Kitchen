<?php

namespace App\Kitchen\app\Http\Controllers\Knowledge\Recipe;


use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\app\Services\Knowledge\Product\TechnicalSheetService;
use App\Kitchen\core\Support\Route;

/**
 * A sub-recipe's technical sheet: the product sheet's page (knowledge/product/detail), in its « subrecipe » kind — recipe,
 * mise en œuvre, photos and competences; no baking and no sales, a sub-recipe is neither baked nor sold on its own.
 */
class TechnicalSheetController extends Controller
{

    public function __construct(
        private TechnicalSheetService $technicalSheetService
    ) {}

    #[Route('GET', '/knowledge/recipes/{id:\d+}')]
    public function show($id)
    {
        header('Cache-Control: private, no-store');
        $sheet = null;
        try { $sheet = $this->technicalSheetService->getSubrecipeById($id); }
        catch (\Throwable $error) { error_log('Kitchen sub-recipe sheet unavailable: ' . get_class($error) . ' (' . $error->getCode() . ')'); }

        if ($sheet === null) {
            http_response_code(404);
            $this->view("errors/404", []);
            return;
        }

        $this->view("knowledge/product/detail", ['product' => $sheet]);
    }
}
