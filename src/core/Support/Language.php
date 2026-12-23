<?php
namespace App\Kitchen\core\Support;

/** Le bouton FR / NL passe avant la langue de la tablette et du navigateur. */
final class Language
{
    public const COOKIE = 'kitchen_lang';
    public const CHOICES = ['fr', 'nl'];

    public static function chosen(): ?string
    {
        $value = $_COOKIE[self::COOKIE] ?? null;
        return VenteGate::open() && in_array($value, self::CHOICES, true) ? $value : null;
    }
}
