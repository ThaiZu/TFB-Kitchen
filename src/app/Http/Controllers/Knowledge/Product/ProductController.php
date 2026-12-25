<?php

namespace App\Kitchen\app\Http\Controllers\Knowledge\Product;


use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\app\Services\Knowledge\Product\ProductService;
use App\Kitchen\core\Support\{AppModule, Route};
use Symfony\Component\HttpFoundation\RedirectResponse;

class ProductController extends Controller
{

    public function __construct(
        private ProductService $productService
    ) {}

    #[Route('GET', '/knowledge')]
    public function home(): RedirectResponse
    {
        return new RedirectResponse(ROOT . '/knowledge/products');
    }

    #[Route('GET', '/knowledge/products')]
    public function index()
    {
        // Vente a sa propre liste.
        if (AppModule::current() === AppModule::VENTE) return new RedirectResponse(ROOT . '/vente/products');
        header('Cache-Control: private, no-store');
        $data=['products'=>[],'catalog_unavailable'=>false];
        try{$data['products']=$this->productService->getAvailableToSale(['include'=>['kitchen_cards']]);}
        catch(\Throwable $error){error_log('Kitchen product catalogue unavailable: '.get_class($error).' ('.$error->getCode().')');$data['catalog_unavailable']=true;}

        $this->view("knowledge/product/overview", $data);
    }

}