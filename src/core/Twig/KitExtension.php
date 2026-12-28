<?php
namespace App\Kitchen\core\Twig;

use Twig\Extension\AbstractExtension;
use Twig\TwigFilter;
use Twig\TwigFunction;

/**
 * Le kit côté serveur : une date, un nombre et un état s'écrivent partout pareil, dans les cinq langues.
 * public/assets/js/kit.js fait la même chose dans la page ; bin/kit-test.php vérifie que les deux répondent pareil.
 * Mois et jours viennent de translations/page/<langue>/kit.json : l'extension intl n'est pas garantie en magasin.
 */
final class KitExtension extends AbstractExtension
{
    /** Gris pas commencé ou fini, bleu en cours, vert bon, bordeaux retard ou refus. */
    private const ORDER = ['new' => 'idle', 'in_production' => 'run', 'completed' => 'ok', 'picked_up' => 'idle', 'unpicked' => 'late', 'cancelled' => 'idle'];
    private const CLAIM = ['new' => 'idle', 'in_review' => 'run', 'accepted' => 'ok', 'rejected' => 'late'];
    private const ASSETS = __DIR__ . '/../../../public/assets/';

    private array $text;
    private string $today;

    /** @param string|null $today le jour du magasin (AAAA-MM-JJ) ; il décide si l'année s'écrit */
    public function __construct(string $lang, ?string $today = null)
    {
        // Lu ici, sans loadTranslations : un test qui monte son propre Twig n'a besoin de rien d'autre.
        $file = fn(string $code, string $page): string => __DIR__ . '/../I18n/translations/page/' . $code . '/' . $page . '.json';
        $code = preg_match('/^[a-z]{2}$/D', $lang) && is_file($file($lang, 'kit')) ? $lang : 'fr';
        $read = fn(string $page): array => json_decode((string)file_get_contents($file($code, $page)), true);
        $this->text = $read('kit');
        // « Annulée » est écrit avec les textes de la commande ; ici, il sert à la fiche, à la liste, à la recherche et à la Vente.
        $this->text['order_states']['cancelled'] = $read('orders')['order_cancelled'];
        $this->today = $today ?? (new \DateTimeImmutable('now', self::zone()))->format('Y-m-d');
    }

    public function getFilters(): array
    {
        return [
            new TwigFilter('date_short', [$this, 'dateShort']),
            new TwigFilter('date_title', [$this, 'dateTitle']),
            new TwigFilter('nombre', [$this, 'number']),
            new TwigFilter('nombre_champ', [$this, 'typed']),
            new TwigFilter('order_state', fn($code) => $this->state(self::ORDER, 'order_states', $code)),
            new TwigFilter('claim_state', fn($code) => $this->state(self::CLAIM, 'claim_states', $code)),
        ];
    }

    public function getFunctions(): array
    {
        return [
            new TwigFunction('asset', [$this, 'asset'], ['needs_context' => true]),
            new TwigFunction('kit_text', fn(string $key): string => (string)($this->text[$key] ?? '')),
            new TwigFunction('kit_data', fn(): array => ['today' => $this->today, 'text' => $this->text,
                'order' => self::ORDER, 'claim' => self::CLAIM]),
        ];
    }

    /** « lun. 21 déc. », ou « lun. 21 déc., 07:35 » avec l'heure. Vide ou illisible : ''. */
    public function dateShort(mixed $value, bool $time = false): string
    {
        if (!$date = self::read($value)) return '';
        return $this->text['days_short'][(int)$date->format('w')] . ' ' . $this->day($date) . ' '
            . $this->text['months_short'][(int)$date->format('n') - 1] . $this->yearAndTime($date, $time && self::hasTime($value));
    }

    /** « Samedi 26 décembre », ou « Samedi 26 décembre, 10:00 » avec l'heure. */
    public function dateTitle(mixed $value, bool $time = false): string
    {
        if (!$date = self::read($value)) return '';
        $text = strtr($this->text['date_title'], ['{day}' => $this->text['days'][(int)$date->format('w')],
            '{d}' => $this->day($date), '{month}' => $this->text['months'][(int)$date->format('n') - 1]]);
        return mb_strtoupper(mb_substr($text, 0, 1)) . mb_substr($text, 1) . $this->yearAndTime($date, $time && self::hasTime($value));
    }

    /** « 1 250,5 », « −3 » avec le vrai signe moins ; signed met aussi le « + ». Pas un nombre : ''. */
    public function number(mixed $value, int $decimals = 3, bool $signed = false): string
    {
        if (is_bool($value) || !is_numeric($value)) return '';
        $scale = 10 ** $decimals;
        $size = floor(abs((float)$value) * $scale + .5 + 1e-7) / $scale;
        [$whole, $rest] = explode('.', number_format($size, $decimals, '.', '')) + [1 => ''];
        $rest = rtrim($rest, '0');
        $sign = $size == 0 ? '' : ((float)$value < 0 ? "\u{2212}" : ($signed ? '+' : ''));
        return $sign . preg_replace('/\B(?=(\d{3})+$)/', $this->text['group'], $whole)
            . ($rest === '' ? '' : $this->text['decimal'] . $rest);
    }

    /** Le même nombre dans un champ : sans séparateur de milliers et avec un moins du clavier, pour être relu tel quel. */
    public function typed(mixed $value): string
    {
        return strtr($this->number($value), [$this->text['group'] => '', "\u{2212}" => '-']);
    }

    /** L'adresse d'une feuille ou d'un script, avec l'empreinte du contenu : rien à changer à la main. */
    public function asset(array $context, string $file): string
    {
        $path = self::ASSETS . $file;
        return ($context['ROOT'] ?? '') . '/assets/' . $file . (is_file($path) ? '?v=' . substr(hash_file('sha256', $path), 0, 16) : '');
    }

    /** @return array{label:string,tone:string} un état inconnu reste lisible, en gris */
    private function state(array $tones, string $texts, mixed $code): array
    {
        $key = is_scalar($code) ? strtolower((string)$code) : '';
        return ['label' => $this->text[$texts][$key] ?? $this->text['state_unknown'], 'tone' => $tones[$key] ?? 'idle'];
    }

    private function day(\DateTimeImmutable $date): string
    {
        return $date->format('j') === '1' ? $this->text['first'] : $date->format('j');
    }

    private function yearAndTime(\DateTimeImmutable $date, bool $time): string
    {
        return ($date->format('Y') === substr($this->today, 0, 4) ? '' : ' ' . $date->format('Y')) . ($time ? $date->format(', H:i') : '');
    }

    /** « 2026-12-21 » ne dit pas d'heure : on n'écrit pas minuit à sa place. */
    private static function hasTime(mixed $value): bool { return !is_string($value) || strlen(trim($value)) > 10; }

    /** Une date sans fuseau se lit telle quelle ; avec un fuseau, elle passe à l'heure du magasin.
        Un objet au fuseau par défaut de PHP n'en a pas choisi : il se lit tel quel lui aussi. */
    private static function read(mixed $value): ?\DateTimeImmutable
    {
        if ($value instanceof \DateTimeInterface) {
            $date = \DateTimeImmutable::createFromInterface($value);
            return $date->getTimezone()->getName() === date_default_timezone_get() ? $date : $date->setTimezone(self::zone());
        }
        if (!is_string($value) || !preg_match('/^(\d{4})-(\d\d)-(\d\d)(?:[T ]([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?(Z|[+-](?:0\d|1[0-4]):?[0-5]\d)?)?$/D', trim($value), $m)
            || !checkdate((int)$m[2], (int)$m[3], (int)$m[1])) return null;
        $date = new \DateTimeImmutable(trim($value), new \DateTimeZone('UTC'));
        return isset($m[6]) ? $date->setTimezone(self::zone()) : $date;
    }

    private static function zone(): \DateTimeZone { return new \DateTimeZone('Europe/Brussels'); }
}
