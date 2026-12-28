<?php

use App\Kitchen\app\Http\Controllers\Vente\VenteController;
use App\Kitchen\core\Support\VenteGate;
use FastRoute\RouteCollector;

return function (RouteCollector $r) {
    // Hors du serveur de test, aucune de ces adresses n'existe (404).
    if (!VenteGate::open()) return;

    $get = ['/vente' => 'home', '/vente/pickup' => 'pickup', '/vente/order' => 'order', '/vente/allergens' => 'allergens',
        '/vente/waste' => 'waste', '/vente/end' => 'end', '/vente/{page:day|sales|team|goals}' => 'soon',
        '/vente/products' => 'products', '/vente/products/{id:\d+}' => 'product', '/ajax/vente/offers' => 'offerIds', '/ajax/vente/drawings' => 'drawings', '/ajax/vente/promotions' => 'promotions', '/vente/photo/{token:[a-f0-9]{32}}' => 'photo', '/ajax/vente/clients' => 'clients', '/ajax/vente/products/{id:\d+}/offers' => 'offers', '/ajax/vente/pickup' => 'pickupData'];
    $post = ['/ajax/module' => 'module', '/ajax/language' => 'language', '/ajax/vente/clients' => 'addClient',
        '/ajax/vente/orders' => 'createOrder', '/ajax/vente/price' => 'price', '/ajax/vente/orders/{id:\d+}/handover' => 'handover', '/ajax/vente/waste' => 'saveWaste'];
    foreach (['GET' => $get, 'POST' => $post] as $verb => $routes) {
        foreach ($routes as $path => $method) {
            $r->addRoute($verb, $path, ['controller' => VenteController::class, 'method' => $method]);
        }
    }
};
