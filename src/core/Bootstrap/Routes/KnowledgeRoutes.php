<?php


use FastRoute\RouteCollector;
use App\Kitchen\app\Http\Controllers\Knowledge\Product\RecipePrintController;

return function(RouteCollector $r) {

    $r->addRoute('GET', '/ajax/recipe-print/settings', ['controller' => RecipePrintController::class, 'method' => 'settings']);
    $r->addRoute('POST', '/ajax/recipe-print/create', ['controller' => RecipePrintController::class, 'method' => 'create']);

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


    // L'ancien sommaire : il ne menait qu'à la liste, un favori y arrive directement.
    $r->addRoute('GET', '/knowledge', [
        'controller' => \App\Kitchen\app\Http\Controllers\Knowledge\Product\ProductController::class,
        'method'     => 'home'
    ]);

    $r->addRoute('GET', '/knowledge/products', [
        'controller' => \App\Kitchen\app\Http\Controllers\Knowledge\Product\ProductController::class,
        'method'     => 'index'
    ]);


};