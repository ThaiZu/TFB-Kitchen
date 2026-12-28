<?php
namespace App\Kitchen\app\Services\Vente;

/** Ce qui aide à vendre un produit : sa famille (pour les phrases) et ce qu'on propose avec. */
final class VenteSell
{
    /** Le premier motif trouvé gagne. On lit « rayon | nom », dans leur langue de base, le français. */
    private const FAMILIES = [
        'bundle' => '/^[^|]*bundle/iu',
        'platter' => '/plateau|fromages|traiteur|b\.2\.b/iu',
        'drink' => '/boisson/iu',
        'morning' => '/viennois|cougnou|brioch|cramique|craquelin/iu',
        'bread' => '/^pain|boulangerie/iu',
        'lunch' => '/sandwich|salade|wrap|quiche|soupe|plat prepare|snacking/iu',
        'grocery' => '/chocolaterie|épicerie/iu',
        'snack' => '/cookie|financier|^dessert|individ|mignardise|biscuit|glace/iu',
        'dessert' => '/tart|entremet|pâtisserie|cro[uû]te|cake|noël|valentin/iu',
    ];
    /** Une vente de plus, par famille : des motifs cherchés dans « rayon | nom », dans l'ordre. */
    private const WITH = [
        'platter' => ['/^boissons froides/iu', '/^tartes? .*\|/iu', '/^pain tradition/iu', '/^entremets/iu', '/^cookies/iu'],
        'drink' => ['/\| croissant$/iu', '/^sandwiches garnis/iu', '/^cookies/iu', '/\| brownies/iu'],
        'morning' => ['/^boissons chaudes/iu', '/chocolat chaud/iu', '/cécémel/iu', '/\| croissant$/iu', '/\| brioche/iu', '/\| pain au chocolat$/iu', '/^cookies/iu'],
        'bread' => ['/\| croissant$/iu', '/^soupes/iu', '/^fromages/iu', '/^quiches/iu', '/\| pain au chocolat$/iu'],
        'lunch' => ['/^boissons froides/iu', '/^cookies/iu', '/\| brownies/iu', '/^soupes/iu', '/\| baguette tradition/iu'],
        'snack' => ['/^boissons chaudes/iu', '/cécémel/iu', '/^boissons froides/iu', '/\| brownies/iu', '/^cookies/iu', '/\| croissant$/iu'],
        'grocery' => ['/chocolat chaud/iu', '/^cookies/iu', '/^(chocolaterie|épicerie)/iu', '/^cake/iu', '/^financier/iu'],
        'dessert' => ['/^boissons chaudes/iu', '/chocolat chaud/iu', '/cécémel/iu', '/\| croissant$/iu', '/^mignardise/iu', '/^cookies/iu'],
        // Tout est déjà dedans.
        'bundle' => [],
        'other' => ['/\| croissant$/iu', '/^boissons froides/iu', '/^cookies/iu', '/^pain \|/iu'],
    ];

    private static function label(array $p): string { return trim($p['shelf']) . ' | ' . trim($p['base'] ?: $p['name']); }

    public static function family(array $product): string
    {
        $label = self::label($product);
        foreach (self::FAMILIES as $family => $pattern) if (preg_match($pattern, $label)) return $family;
        return 'other';
    }

    /**
     * Quatre produits au plus, d'un rayon différent si possible : en vente aujourd'hui, avec un prix et une
     * photo. Les boissons chaudes n'ont pas de photo et ne sont pas sur le webshop, mais on les vend au comptoir.
     *
     * @return array<array{id:int,name:string,price:float,image:?string}>
     */
    public static function companions(array $catalog, array $product, string $today): array
    {
        $groups = [];
        $hot = static fn($p) => preg_match('/^boissons chaudes/iu', $p['shelf']) === 1;
        $soup = static fn($p) => preg_match('/soupe/iu', self::label($p)) === 1;
        foreach (self::WITH[self::family($product)] as $pattern) {
            $groups[] = array_values(array_filter($catalog, static fn($p) => $p['id'] !== $product['id'] && trim($p['base']) !== trim($product['base']) && !($soup($p) && $soup($product))
                && $p['price'] !== null && !$p['bundle'] && ($hot($p) || $p['image'] !== null && $p['web'])
                && preg_match($pattern, self::label($p)) && array_filter(VenteOffers::periods($p['periods'] ?? [], $today), static fn($x) => $x['on'])));
        }
        $found = [];
        for ($turn = 0; $turn < 4 && count($found) < 4; $turn++) {
            foreach ($groups as $group) if (isset($group[$turn]) && count($found) < 4
                // Une seule sans photo.
                && ($group[$turn]['image'] !== null || !in_array(null, array_column($found, 'image'), true))) $found[$group[$turn]['id']] ??= array_intersect_key($group[$turn], array_flip(['id', 'name', 'price', 'image', 'draw']));
        }
        return array_values($found);
    }

    /** Le dessin du webshop pour un rayon (public/assets/images/vente), d'après son nom de base français. */
    public static function drawing(string $shelf): ?string
    {
        foreach (['boissons chaudes' => 'bc.png', 'boisson' => 'bf.png', 'glace' => 'ice.png', 'quiche' => 'quiches.png', 'viennois' => 'viennoiserie.png', 'cougnou|petite boulangerie' => 'pb.png',
            'pain tradition' => 'bt.png', '\bpain' => 'pains.png', 'boulang|galette' => 'boulangerie.png', 'plateau sandwich' => 'ps.png', 'sandwi|wrap|snack' => 'sandwiches.png', 'salade' => 'salads.png',
            'fromage' => 'pf.png', 'cookie' => 'cookie.png', 'biscuit|financier|choco' => 'biscuiterie.png', 'tarte|tartiss|tartocake|cro[uû]te' => 'tartes.png', 'individuel|mignardise|dessert' => 'p1.png',
            'p[aâ]tiss|cake|entremet|b[uû]che' => 'patisserie.png', 'soupe|\bplat|traiteur' => 'traiteur.svg', '[eé]picerie' => 'epicerie.svg', 'no[eë]l' => 'noel.png', 'valentin' => 'saint-valentin.png',
            'f[eê]te' => 'fetes-occasions.svg', 'bundle' => 'bundle-promotion.svg', 'b\.?2\.?b' => 'b-2-b.svg'] as $pattern => $file) if (preg_match("/$pattern/iu", $shelf)) return $file;
        return null;
    }
}
