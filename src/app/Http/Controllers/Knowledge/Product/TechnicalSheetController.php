<?php

namespace App\Kitchen\app\Http\Controllers\Knowledge\Product;


use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\app\Services\Knowledge\Product\TechnicalSheetService;
use App\Kitchen\core\Support\{AppModule, Route};
use Symfony\Component\HttpFoundation\RedirectResponse;

class TechnicalSheetController extends Controller
{

    public function __construct(
        private TechnicalSheetService $technicalSheetService
    ) {}

    #[Route('GET', '/knowledge/products/{id:\d+}')]
    public function show($id)
    {
        // Vente a sa propre fiche : composition, allergènes, description. Pas la recette.
        if (AppModule::current() === AppModule::VENTE) return new RedirectResponse(ROOT . '/vente/products/' . (int)$id);
        header('Cache-Control: private, no-store');
        $product = $this->technicalSheetService->getById($id);

        if ($product === null) {
            $this->errors[] = 'Produkt nie został znaleziony.';
            $this->view("errors/404", []);
            return;
        }

        $data['product'] = $product;

        $this->view("knowledge/product/detail", $data);
    }
}

