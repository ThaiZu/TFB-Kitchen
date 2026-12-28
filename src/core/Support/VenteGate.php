<?php
namespace App\Kitchen\core\Support;

/**
 * Le module Vente n'existe que sur test.tfbuddy.com.
 *
 * Test et production partent de la même branche : c'est donc le code qui garde
 * le module hors de la production. Tout ce qui n'est pas reconnu est fermé :
 * hôte inconnu, ou serveur de test relié à une autre API que celle de test.
 * Fermé, il ne reste ni route, ni menu, ni bouton de langue.
 */
final class VenteGate
{
    private const TEST_HOST = 'test.tfbuddy.com';

    public static function open(): bool
    {
        return self::allows(
            (string)($_SERVER['SERVER_NAME'] ?? ''),
            defined('API_BASE_URL') ? (string)API_BASE_URL : '',
            PHP_SAPI
        );
    }

    public static function allows(string $host, string $apiBase, string $sapi): bool
    {
        $api = strtolower((string)(parse_url($apiBase, PHP_URL_HOST) ?: ''));
        if (strtolower($host) === self::TEST_HOST) {
            return $api === self::TEST_HOST;
        }
        // Serveur de développement et scripts bin/ : sur la machine elle-même.
        $local = ['127.0.0.1', 'localhost'];
        return in_array($sapi, ['cli', 'cli-server'], true)
            && in_array(strtolower(explode(':', $host)[0]), $local, true)
            && in_array($api, $local, true);
    }
}
