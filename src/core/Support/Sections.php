<?php

namespace App\Kitchen\core\Support;

/**
 * Les pages de l'application : un nom court et une icône chacune, écrits une seule fois.
 * L'accueil, la barre du bas et le menu ☰ lisent tous cette liste (Controller::view, variable « sections »).
 */
final class Sections
{
    /** clé => [adresse, texte, icône] ; l'ordre est celui de l'accueil et du menu */
    private const PRODUCTION = [
        'dashboard'            => ['/dashboard', 'nav_dashboard', 'home'],
        'production_day'       => ['/production-day', 'nav_production_day', 'list-checks'],
        'checklists'           => ['/checklists', 'nav_checklists', 'clipboard-check'],
        'planning'             => ['/planning', 'nav_planning', 'users'],
        'orders'               => ['/orders', 'nav_orders', 'receipt'],
        'baking'               => ['/production-day?view=stock&add=1', 'nav_baking', 'flame'],
        'product_labels'       => ['/product-labels', 'lp_title', 'tag'],
        'deliveries'           => ['/deliveries', 'nav_deliveries', 'truck'],
        'production_plan'      => ['/production-plan', 'nav_production_plan', 'calendar-days'],
        'material_stocktaking' => ['/material-stocktaking', 'nav_material_stocktaking', 'layers'],
        'production_cards'     => ['/knowledge/products', 'nav_production_cards', 'notebook'],
        'complaints'           => ['/complaints', 'complaints', 'circle-alert'],
        'me'                   => ['/me', 'nav_settings', 'sliders'],
    ];
    private const VENTE = [
        'orders'    => ['/orders', 'nav_orders', 'receipt'],
        'pickup'    => ['/vente/pickup', 'vt_pickup', 'shopping-bag'],
        'products'  => ['/vente/products', 'vt_products', 'package'],
        'allergens' => ['/vente/allergens', 'vt_allergens', 'wheat'],
        'waste'     => ['/vente/waste', 'vt_waste', 'trash'],
        'new_order' => ['/vente/order', 'vt_order_new', 'plus'],
    ];
    private const TABS = [
        'production' => ['dashboard', 'production_day', 'production_cards', 'checklists', 'orders', 'deliveries'],
        'vente'      => ['orders', 'pickup', 'products', 'allergens', 'waste'],
    ];
    /** Au téléphone, cinq cases : ces deux-là passent dans « Plus ». */
    private const WIDE = ['production_cards', 'deliveries'];

    /**
     * @param array<string, string> $text les traductions de la page
     * @return array{all: array<string, array>, tabs: string[], lit: ?string, more: ?bool}
     *   lit : un onglet allumé pour une page qui n’en a pas ; more : « Plus » est-il allumé, null sans « Plus »
     */
    public static function for(string $module, string $path, array $text): array
    {
        $vente = $module === AppModule::VENTE;
        $all = [];
        foreach ($vente ? self::VENTE : self::PRODUCTION as $key => [$href, $label, $icon]) {
            $all[$key] = ['href' => ROOT . $href, 'label' => $text[$label] ?? '', 'icon' => $icon, 'active' => self::at($path, $key, $href),
                'wide' => !$vente && in_array($key, self::WIDE, true),
                // Ajouter une cuisson se signe : sans personne en service, le code d'abord.
                'first' => $key === 'baking'];
        }
        $tabs = self::TABS[$vente ? 'vente' : 'production'];
        // La commande au comptoir se prend depuis « À retirer ».
        $lit = $vente && $all['new_order']['active'] ? 'pickup' : null;
        $more = $vente ? null : !array_filter($tabs, fn($key) => $all[$key]['active'] && !$all[$key]['wide']);

        return ['all' => $all, 'tabs' => $tabs, 'lit' => $lit, 'more' => $more];
    }

    private static function at(string $path, string $key, string $href): bool
    {
        $root = ['production_cards' => '/knowledge'][$key] ?? $href;

        return $path === $root || str_starts_with($path, $root . '/');
    }
}
