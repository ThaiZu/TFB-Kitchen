<?php
use FastRoute\RouteCollector;
use App\Kitchen\app\Http\Controllers\Staff\PlanningController;
return function (RouteCollector $r): void {
    $r->addRoute('GET', '/planning', ['controller' => PlanningController::class, 'method' => 'index']);
    $r->addRoute('GET', '/planning/week', ['controller' => PlanningController::class, 'method' => 'week']);
    $r->addRoute('POST', '/planning/{operation:add|change|remove}', ['controller' => PlanningController::class, 'method' => 'command']);
};
