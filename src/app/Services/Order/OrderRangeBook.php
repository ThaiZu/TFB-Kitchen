<?php

namespace App\Kitchen\app\Services\Order;

use App\Kitchen\app\Models\Order\OrderModel;

/**
 * Les commandes d'une période, mises à plat pour l'écran « Commandes à venir ».
 *
 * L'écran filtre par catégorie et par produit sans recharger la page : il lui
 * faut donc, en une fois, la liste des jours, des catégories, des produits et
 * des commandes avec leurs lignes. Ce service construit ce paquet à partir de
 * ce que l'API sert déjà — les commandes, leurs lignes, et le catalogue qui
 * seul connaît la catégorie d'un produit.
 *
 * Service PUR : ni HTTP, ni horloge, ni session. Vérifié par
 * bin/orders-range-test.php.
 */
class OrderRangeBook
{
    /** Clé de la catégorie des produits absents du catalogue. */
    public const NO_CATEGORY = 'none';

    /** Une période plus longue ferait une barre de jours illisible. */
    public const MAX_DAYS = 31;

    /**
     * Les bornes de la période, nettoyées.
     *
     * Une date illisible retombe sur la valeur par défaut (aujourd'hui → J+7),
     * des bornes inversées sont remises dans l'ordre et une période trop longue
     * est raccourcie par la fin : on ne laisse jamais l'écran vide pour une
     * saisie maladroite.
     *
     * @return array{0:string,1:string}
     */
    public static function range(?string $from, ?string $to, string $today, int $defaultDays = 7): array
    {
        $valid = static fn(?string $d): bool => is_string($d)
            && preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) === 1
            && checkdate((int)substr($d, 5, 2), (int)substr($d, 8, 2), (int)substr($d, 0, 4));

        $from = $valid($from) ? $from : $today;
        $to   = $valid($to) ? $to : self::addDays($from, $defaultDays);
        if ($to < $from) {
            [$from, $to] = [$to, $from];
        }
        $last = self::addDays($from, self::MAX_DAYS - 1);
        if ($to > $last) {
            $to = $last;
        }

        return [$from, $to];
    }

    public static function addDays(string $date, int $days): string
    {
        return (new \DateTimeImmutable($date . ' 12:00:00', new \DateTimeZone('UTC')))
            ->modify(($days >= 0 ? '+' : '') . $days . ' day')
            ->format('Y-m-d');
    }

    /** @return string[] */
    public static function days(string $from, string $to): array
    {
        $out = [];
        for ($d = $from; $d <= $to && count($out) < self::MAX_DAYS; $d = self::addDays($d, 1)) {
            $out[] = $d;
        }
        return $out;
    }

    /**
     * @param OrderModel[] $orders  commandes de la période, lignes comprises
     *                              quand on a pu les obtenir
     * @param array<int, array{id:mixed,name:?string}> $catalog catégorie par
     *                              id_product, tirée du catalogue
     * @param int[] $withoutLines   ids des commandes dont les lignes n'ont pas
     *                              pu être lues
     * @return array{from:string,to:string,days:string[],categories:array,products:array,orders:array}
     */
    public function build(array $orders, array $catalog, string $from, string $to, array $withoutLines = []): array
    {
        $unknown = array_flip(array_map('intval', $withoutLines));
        $categories = [];
        $products = [];
        $rows = [];

        foreach ($orders as $order) {
            [$date, $time] = self::splitDatetime($order->getPickUpDatetime());
            if ($date === null || $date < $from || $date > $to) {
                continue;
            }

            $lines = [];
            foreach ($order->getProducts() as $line) {
                $quantity = (float)($line->getQuantity() ?? 0);
                $name = trim((string)($line->getName() ?? ''));
                $idProduct = $line->getIdProduct();
                if ($quantity <= 0 || ($idProduct === null && $name === '')) {
                    continue;
                }

                $key = $idProduct !== null ? 'p' . $idProduct : 'n' . substr(md5(mb_strtolower($name)), 0, 10);
                // Une portion est un article à part : un quart ne s'additionne pas à une tarte entière.
                $part = $line->getPortionLabel();
                if ($part !== null) {
                    $key .= '-' . preg_replace('/[^a-z0-9]+/', '_', strtolower((string)$line->getPortionType()));
                }
                if (!isset($products[$key])) {
                    $cat = $idProduct !== null ? ($catalog[$idProduct] ?? null) : null;
                    $catKey = ($cat !== null && ($cat['id'] ?? null) !== null && $cat['id'] !== '')
                        ? 'c' . $cat['id']
                        : self::NO_CATEGORY;
                    if (!isset($categories[$catKey])) {
                        $categories[$catKey] = [
                            'id'   => $catKey,
                            'name' => $catKey === self::NO_CATEGORY ? null : trim((string)($cat['name'] ?? '')),
                        ];
                    }
                    $products[$key] = [
                        'id'    => $key,
                        'name'  => $name !== '' ? $name : '#' . $idProduct,
                        'cat'   => $catKey,
                        'piece' => $line->isPieceBased() !== false,
                    ] + ($part === null ? [] : ['part' => $part]);
                }

                // La composition contient déjà le multiplicateur de la ligne achetée.
                // Conserver chaque ligne configurée, même avec la même consigne.
                $note = trim((string)$line->getNote());
                $configuration = trim((string)$line->getConfigurationText());
                if ($configuration !== '') {
                    $lines[] = ['p' => $key, 'q' => round($quantity, 3), 'configuration' => $configuration]
                        + ($note === '' ? [] : ['note' => $note]);
                    continue;
                }
                $found = false;
                foreach ($lines as &$existing) {
                    if (!isset($existing['configuration']) && $existing['p'] === $key && ($existing['note'] ?? '') === $note) {
                        $existing['q'] = round($existing['q'] + $quantity, 3);
                        $found = true;
                        break;
                    }
                }
                unset($existing);
                if (!$found) {
                    $lines[] = ['p' => $key, 'q' => round($quantity, 3)] + ($note === '' ? [] : ['note' => $note]);
                }
            }

            $rows[] = [
                'id'     => $order->getId(),
                'date'   => $date,
                'time'   => $time,
                'client' => $order->getClientName(),
                'comment' => $order->getComment(),
                'phone'  => $order->getClientPhone(),
                'b2b'    => $order->isB2B(),
                'status' => $order->getState(),
                'origin' => $order->getOrigin(),
                'known'  => !isset($unknown[(int)$order->getId()]),
                'lines'  => $lines,
            ];
        }

        usort($rows, static fn(array $a, array $b): int
            => [$a['date'], $a['time'] ?? '99:99', $a['id']] <=> [$b['date'], $b['time'] ?? '99:99', $b['id']]);

        // Catégories par nom, « sans catégorie » en dernier ; produits par
        // catégorie puis par nom, l'entier avant ses portions, la plus grande
        // d'abord : c'est l'ordre des listes et du tableau.
        $collator = class_exists(\Collator::class) ? new \Collator('fr_FR') : null;
        $cmp = static fn(string $a, string $b): int => $collator ? $collator->compare($a, $b) : strcasecmp($a, $b);
        uasort($categories, static fn(array $a, array $b): int
            => ($a['name'] === null) <=> ($b['name'] === null) ?: $cmp((string)$a['name'], (string)$b['name']));
        $rank = array_flip(array_keys($categories));
        $size = static function (array $p): float {
            [$n, $of] = array_map('floatval', explode('/', $p['part'] ?? '1/1')) + [1 => 0.0];
            return $of > 0 ? $n / $of : 0.0;
        };
        uasort($products, static fn(array $a, array $b): int
            => $rank[$a['cat']] <=> $rank[$b['cat']] ?: $cmp($a['name'], $b['name']) ?: $size($b) <=> $size($a));

        return [
            'from'       => $from,
            'to'         => $to,
            'days'       => self::days($from, $to),
            'categories' => array_values($categories),
            'products'   => array_values($products),
            'orders'     => $rows,
        ];
    }

    /**
     * Les commandes pour la recherche par nom, numéro ou téléphone, la dernière passée en premier.
     *
     * L'ordre est celui des numéros : ils se suivent, alors que l'API ne donne
     * pas la date de prise de commande sur la liste de façon sûre. Une ligne ne
     * porte que ce que le panneau affiche.
     *
     * @param OrderModel[] $orders
     * @return array<int, array{id:int,date:string,time:?string,client:?string,phone:?string,status:string,origin:?string}>
     */
    public static function searchRows(array $orders): array
    {
        $rows = [];
        foreach ($orders as $order) {
            [$date, $time] = self::splitDatetime($order->getPickUpDatetime());
            if ($date === null || $order->getId() === null) {
                continue;
            }
            $rows[] = [
                'id'     => $order->getId(),
                'date'   => $date,
                'time'   => $time,
                'client' => $order->getClientName(),
                'phone'  => $order->getClientPhone(),
                'status' => $order->getState(),
                'origin' => $order->getOrigin(),
            ];
        }
        usort($rows, static fn(array $a, array $b): int => $b['id'] <=> $a['id']);

        return $rows;
    }

    /**
     * Catégorie par produit, depuis les produits du catalogue.
     *
     * @param iterable<object> $catalog modèles exposant getId(), getIdCategory(), getCategoryName()
     * @return array<int, array{id:mixed,name:?string}>
     */
    public static function categoryIndex(iterable $catalog): array
    {
        $out = [];
        foreach ($catalog as $product) {
            $id = $product->getId();
            if ($id === null || $id === '') {
                continue;
            }
            $name = $product->getCategoryName();
            $catId = $product->getIdCategory();
            if (($catId === null || $catId === '') && is_string($name) && trim($name) !== '') {
                $catId = 'n' . substr(md5(mb_strtolower(trim($name))), 0, 10);
            }
            $out[(int)$id] = ['id' => $catId, 'name' => $name];
        }
        return $out;
    }

    /** @return array{0:?string,1:?string} « 2026-12-18 09:30:00 » → [« 2026-12-18 », « 09:30 »] */
    private static function splitDatetime(?string $raw): array
    {
        if (!is_string($raw) || !preg_match('/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}):(\d{2}))?/', $raw, $m)) {
            return [null, null];
        }
        return [$m[1], isset($m[2]) ? sprintf('%02d:%02d', (int)$m[2], (int)$m[3]) : null];
    }
}
