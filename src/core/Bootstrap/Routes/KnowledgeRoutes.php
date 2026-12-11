<?php


use FastRoute\RouteCollector;

return function(RouteCollector $r) {

    // Keep the singular URL used in older bookmarks as an alias.
    $r->addRoute('GET', '/knowledge/product/{id:\\d+}', [
        'controller' => \App\Kitchen\app\Http\Controllers\Knowledge\Product\TechnicalSheetController::class,
        'method' => 'show'
    ]);

    // VIEW
    $r->addRoute('GET', '/knowledge/products/{id:\d+}', [
        'controller' => \App\Kitchen\app\Http\Controllers\Knowledge\Product\TechnicalSheetController::class,
        'method'     => 'show'
    ]);


    // VIEW
    $r->addRoute('GET', '/knowledge', [
        'controller' => \App\Kitchen\app\Http\Controllers\Knowledge\KnowledgeController::class,
        'method'     => 'index'
    ]);

    // « Sous-recettes » tab of the production cards, and each sub-recipe's technical sheet.
    $r->addRoute('GET', '/knowledge/recipes', [
        'controller' => \App\Kitchen\app\Http\Controllers\Knowledge\Recipe\RecipeController::class,
        'method'     => 'index'
    ]);

    $r->addRoute('GET', '/knowledge/recipes/{id:\d+}', [
        'controller' => \App\Kitchen\app\Http\Controllers\Knowledge\Recipe\TechnicalSheetController::class,
        'method'     => 'show'
    ]);

    $r->addRoute('GET', '/knowledge/products', [
        'controller' => \App\Kitchen\app\Http\Controllers\Knowledge\Product\ProductController::class,
        'method'     => 'index'
    ]);


};