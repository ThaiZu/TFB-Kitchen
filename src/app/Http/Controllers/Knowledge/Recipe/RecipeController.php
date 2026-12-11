<?php

namespace App\Kitchen\app\Http\Controllers\Knowledge\Recipe;


use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\app\Services\Knowledge\Recipe\RecipeService;
use App\Kitchen\core\Support\Route;

class RecipeController extends Controller
{

    public function __construct(
        private RecipeService $recipeService
    ) {}

    /** « Sous-recettes » tab of the production cards: the list, each opening its technical sheet. */
    #[Route('GET', '/knowledge/recipes')]
    public function index()
    {
        header('Cache-Control: private, no-store');
        $data = ['recipes' => [], 'catalog_unavailable' => false];
        try { $data['recipes'] = $this->recipeService->getAll(); }
        catch (\Throwable $error) { error_log('Kitchen sub-recipe list unavailable: ' . get_class($error) . ' (' . $error->getCode() . ')'); $data['catalog_unavailable'] = true; }

        $this->view("knowledge/recipe/overview", $data);
    }
}
