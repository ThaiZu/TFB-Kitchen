<?php
namespace App\Kitchen\core\Support;

/** Production ou Vente : préférence de la tablette, pas un droit d'accès. */
final class AppModule
{
    public const COOKIE = 'kitchen_module';
    public const PRODUCTION = 'production';
    public const VENTE = 'vente';
    public const HOMES = [self::PRODUCTION => '/dashboard', self::VENTE => '/vente/pickup'];

    public static function current(): string
    {
        return VenteGate::open() && ($_COOKIE[self::COOKIE] ?? '') === self::VENTE ? self::VENTE : self::PRODUCTION;
    }

    /** Les pages communes gardent le cadre du module choisi ; les autres ont le leur. */
    public static function forPath(string $path): string
    {
        if (!VenteGate::open()) return self::PRODUCTION;
        if (preg_match('#^/vente(/|$)#', $path)) return self::VENTE;
        return preg_match('#^/(orders|knowledge|me|clients)(/|$)#', $path) ? self::current() : self::PRODUCTION;
    }

    public static function save(string $module): void
    {
        self::cookie(self::COOKIE, $module);
    }

    public static function cookie(string $name, string $value): void
    {
        setcookie($name, $value, ['expires' => time() + 31536000, 'path' => '/', 'secure' => true, 'httponly' => true, 'samesite' => 'Strict']);
        $_COOKIE[$name] = $value;
    }
}
