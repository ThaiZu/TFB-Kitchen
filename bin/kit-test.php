<?php
/* Le kit commun : dates, nombres, états, macros, icônes jumelles, textes des cinq langues, titres et couleurs à un seul endroit.
   --page <langue> imprime une page de démonstration, --cases <langue> les réponses attendues : bin/kit-browser-test.cjs s'en sert. */
declare(strict_types=1);
require __DIR__ . '/../vendor/autoload.php';
defined('APP_FALLBACK_LANGUAGE') || define('APP_FALLBACK_LANGUAGE', 'fr');
require_once __DIR__ . '/../src/core/Support/functions.php';
use App\Kitchen\core\Twig\KitExtension;

const LANGS = ['fr', 'nl', 'en', 'it', 'pl'];
$root = dirname(__DIR__);
$twig = static function (string $lang) use ($root): Twig\Environment {
    $t = new Twig\Environment(new Twig\Loader\FilesystemLoader($root . '/src/app/Views'), ['autoescape' => 'html', 'strict_variables' => true]);
    $t->addExtension(new KitExtension($lang, '2026-12-25'));
    return $t;
};
$dates = ['2026-12-21', '2026-12-21 07:35:00', '2026-12-21T07:35', '2025-03-01 23:05:09', '2026-12-31T23:30:00Z', '2026-07-01T10:00:00+0000', '2026-07-01T10:00:00.250+02:00', '2026-12-21T10:00:00+99:99',
    '', null, 'demain', '2026-02-30', '2026-13-01', '2026-12-21 25:00', '0000-00-00', '21/12/2026', 5, true];
$numbers = [0, -0.0, 3, -3, '3.50', 1.005, 0.0004, 2.4, 1250, '1234567.125', -1250.5, '', null, 'abc', true, '3,5', 999.9996];

if (($argv[1] ?? '') === '--cases') {
    $kit = new KitExtension($argv[2], '2026-12-25');
    $state = fn(string $f, $v) => $twig($argv[2])->createTemplate("{{ v|$f|json_encode|raw }}")->render(['v' => $v]);
    echo json_encode([
        'dates' => array_map(fn($v) => [$v, $kit->dateShort($v), $kit->dateShort($v, true), $kit->dateTitle($v), $kit->dateTitle($v, true)], $dates),
        'numbers' => array_map(fn($v) => [$v, $kit->number($v), $kit->number($v, 1), $kit->number($v, 2, true)], $numbers),
        'orders' => array_map(fn($v) => [$v, json_decode($state('order_state', $v), true)], ['new', 'IN_PRODUCTION', 'completed', 'picked_up', 'unpicked', 'cancelled', 'martien', null]),
        'claims' => array_map(fn($v) => [$v, json_decode($state('claim_state', $v), true)], ['NEW', 'in_review', 'ACCEPTED', 'rejected', '', null]),
    ], JSON_UNESCAPED_UNICODE);
    exit;
}
if (($argv[1] ?? '') === '--page') {
    echo $twig($argv[2])->createTemplate(<<<'T'
<!doctype html><html lang="{{ lang }}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>kit</title>
<link rel="stylesheet" href="/assets/css/bootstrap.css"><link rel="stylesheet" href="/assets/css/app.css"><link rel="stylesheet" href="/assets/css/atelier-theme.css"><link rel="stylesheet" href="/assets/css/kitchen-ux.css"><link rel="stylesheet" href="/assets/css/kit.css">
<script id="kitData" type="application/json">{{ kit_data()|json_encode(constant('JSON_HEX_TAG'))|raw }}</script><script src="/assets/js/kit.js"></script></head><body style="padding:12px">
{% import "components/kit.twig" as kit %}{% import "components/_icons.twig" as icons %}
{% set actions %}{{ kit.btn('Nouvelle commande', {primary: true, href: '/new', short: 'Nouvelle', icon: 'plus'}) }}{% endset %}
{{ kit.head(long, {back: '/orders', sub: 'n° 1042', state: 'new'|order_state, actions: actions}) }}
{{ kit.message('error', evil, {attrs: {id: 'err'}}) }}{{ kit.message('ok', 'Enregistré', {attrs: {id: 'ok'}}) }}{{ kit.message('warn', 'À vérifier') }}{{ kit.message('info', 'Rien') }}
<div class="k-seg" id="seg"><button type="button" aria-pressed="true">Un</button><button type="button" aria-pressed="false">Deux</button><label><input type="radio" name="r">Trois</label></div>
<div class="k-tiles" style="--k-cols:3" id="tiles"><button type="button" class="k-tile" aria-pressed="true">{{ icons.svg('tag', 24) }}A</button><button type="button" class="k-tile">B</button><button type="button" class="k-tile">Un libellé plus long que les autres</button></div>
{{ kit.search('Rechercher', {id: 'q', value: ''}) }}
{{ kit.field('Nom', 'nom', {value: evil, help: 'Aide', error: 'Manque'}) }}{{ kit.field('Rayon', 'rayon', {options: [{value: 1, label: 'Un'}, {value: 2, label: 'Deux'}], value: '2'}) }}{{ kit.field('Jour', 'jour', {type: 'date', value: '2026-12-21'}) }}{{ kit.field('Heure', 'heure', {type: 'time'}) }}{{ kit.field('Note', 'note', {type: 'textarea'}) }}
{{ kit.step(1, {name: 'Croissant', min: 1, max: 3, remove: true, attrs: {id: 's1'}}) }}{{ kit.step(2.5, {input: true, step: 0.5, attrs: {id: 's2'}, field: {name: 'poids', id: 'poids'}}) }}{{ kit.step(1250, {input: true, step: 50, attrs: {id: 's3'}, field: {name: 'grammes', id: 'grammes'}}) }}
<ul class="k-list"><li><a class="k-row" id="row" href="#x"><span class="k-grow"><b>{{ long }}</b><small>{{ '2026-12-21 07:35'|date_short(true) }}</small></span>{{ kit.state('unpicked'|order_state) }}</a></li>{% for i in 1..14 %}<li class="k-row"><span class="k-grow">Ligne {{ i }}</span><span class="k-num">{{ (-i)|nombre }}</span></li>{% endfor %}</ul>
<button type="button" class="btn btn-primary" id="plain">Bouton</button><button type="button" class="btn btn-primary" disabled id="off">Éteint</button>
{% set bar %}{{ kit.ib('trash', 'Vider') }}{{ kit.btn('Enregistrer', {primary: true, disabled: true, attrs: {id: 'save'}}) }}{% endset %}{{ kit.bar('3 produits', {sub: 'prêts', actions: bar}) }}
<button type="button" data-k-open="d1" id="open1">Ouvrir</button><button type="button" data-k-open="d2" id="open2">Bas</button>
{% embed "components/kit_drawer.twig" with {id: 'd1', title: long, sub: 'Sous-titre'} %}{% block body %}<p style="height:2000px">Corps</p>{% endblock %}{% block foot %}<button type="button" class="k-btn" data-k-close>Annuler</button><button type="button" class="k-btn-p">Valider</button>{% endblock %}{% endembed %}
{% embed "components/kit_drawer.twig" with {id: 'd2', title: 'Bas', side: 'bottom'} %}{% block body %}Corps{% endblock %}{% endembed %}
</body></html>
T)->render(['lang' => $argv[2], 'long' => 'Marie-Antoinette Vandenbroucke-Van Overstraeten de Watermael-Boitsfort', 'evil' => '<img src=x onerror="window.kitEvil=1">']);
    exit;
}

$n = 0; $bad = 0;
$is = static function (mixed $got, mixed $want, string $what) use (&$n, &$bad): void {
    $n++;
    if ($got === $want) return;
    $bad++;
    fwrite(STDERR, "FAIL $what\n  attendu : " . json_encode($want, JSON_UNESCAPED_UNICODE) . "\n  reçu    : " . json_encode($got, JSON_UNESCAPED_UNICODE) . "\n");
};

/* Dates */
$fr = new KitExtension('fr', '2026-12-25');
$is($fr->dateShort('2026-12-21'), 'lun. 21 déc.', 'date courte');
$is($fr->dateShort('2026-12-21 07:35:00', true), 'lun. 21 déc., 07:35', 'date courte et heure');
$is($fr->dateShort('2025-03-01'), 'sam. 1er mars 2025', "l'année s'écrit si elle n'est pas en cours, et le premier du mois");
$is($fr->dateTitle('2026-12-26 10:00', true), 'Samedi 26 décembre, 10:00', 'date en titre');
$is($fr->dateTitle('2027-01-02'), 'Samedi 2 janvier 2027', "titre d'une autre année");
$is($fr->dateShort('2026-12-31T23:30:00Z', true), 'ven. 1er janv. 2027, 00:30', "avec un fuseau, l'heure du magasin");
$is($fr->dateShort(new DateTimeImmutable('2026-12-21 09:00'), true), 'lun. 21 déc., 09:00', 'un objet date');
$is($fr->dateShort(new DateTimeImmutable('2026-12-21T10:00:00Z'), true), 'lun. 21 déc., 11:00', "un objet date avec son fuseau passe à l'heure du magasin");
$is($fr->dateShort(new DateTimeImmutable('@' . gmmktime(23, 30, 0, 12, 31, 2026)), true), 'ven. 1er janv. 2027, 00:30', "un instant en secondes passe à l'heure du magasin");
$is([$fr->dateShort('2026-12-21', true), $fr->dateTitle('2026-12-21', true)], ['lun. 21 déc.', 'Lundi 21 décembre'], "sans heure dans la donnée, on n'invente pas minuit");
foreach (['', null, 'demain', '2026-02-30', '2026-12-21 25:00', '2026-12-21T10:00:00+99:99', '0000-00-00', '21/12/2026', 5, true, []] as $v) {
    $is([$fr->dateShort($v), $fr->dateTitle($v, true)], ['', ''], 'date illisible : ' . json_encode($v));
}
$is((new KitExtension('pl', '2026-12-25'))->dateTitle('2026-12-26 10:00', true), 'Sobota, 26 grudnia, 10:00', 'polonais');
$is((new KitExtension('nl', '2026-12-25'))->dateShort('2026-12-21 07:35', true), 'ma 21 dec., 07:35', 'néerlandais');

/* Nombres */
$is($fr->number('3.50'), '3,5', 'virgule, zéros de fin retirés');
$is($fr->number(-3), "\u{2212}3", 'vrai signe moins');
$is($fr->number(3, signed: true), '+3', 'plus demandé');
$is($fr->number(0, signed: true), '0', 'zéro sans signe');
$is($fr->number(-0.0001), '0', 'pas de moins zéro');
$is($fr->number(1250.5), "1\u{A0}250,5", 'milliers');
$is($fr->number(1.005, 2), '1,01', 'arrondi au plus près');
$is((new KitExtension('en', '2026-12-25'))->number(1250.5), '1,250.5', 'anglais');
foreach (['', null, 'abc', true, []] as $v) $is($fr->number($v), '', 'pas un nombre : ' . json_encode($v));
foreach (['fr' => '1250,5', 'nl' => '1250,5', 'en' => '1250.5', 'it' => '1250,5', 'pl' => '1250,5'] as $lang => $want) {
    $is([(new KitExtension($lang, '2026-12-25'))->typed(1250.5), (new KitExtension($lang, '2026-12-25'))->typed(-3)], [$want, '-3'], "un nombre à écrire n'a pas de séparateur de milliers : $lang");
}

/* États, langues, macros */
$render = static fn(string $src, array $data = [], string $lang = 'fr') => trim($twig($lang)->createTemplate('{% import "components/kit.twig" as kit %}' . $src)->render($data + ['ROOT' => '/kitchen']));
$is((new KitExtension('../../etc', '2026-12-25'))->dateShort('2026-12-21'), 'lun. 21 déc.', 'langue inconnue : français');
$is($render('{{ kit.state("in_production"|order_state) }}'), '<span class="k-state is-run">En préparation</span>', 'état en cours');
$is($render('{{ kit.state("rejected"|claim_state) }}'), '<span class="k-state is-late">Refusée</span>', 'réclamation refusée');
$is($render('{{ kit.state("cancelled"|order_state) }}'), '<span class="k-state is-idle">Annulée</span>', 'le même mot que la fiche, dans toutes les listes');
$is($render('{{ kit.state("martien"|order_state) }}{{ kit.state(null|claim_state) }}'), str_repeat('<span class="k-state is-idle">Inconnu</span>', 2), 'état inconnu : lisible et gris');
$shape = null;
foreach (LANGS as $lang) {
    $text = loadTranslations('page', $lang, 'kit');
    $keys = array_map(fn($v) => is_array($v) ? (array_is_list($v) ? count($v) : array_keys($v)) : 'texte', $text);
    $is($keys, $shape ??= $keys, "kit.json complet en $lang");
    $is(count(array_filter($text, fn($v) => $v === '' || $v === [])), 0, "aucun texte vide en $lang");
}
$evil = '<b>x</b>"';
foreach (['kit.head(v, {sub: v, back: v, back_label: v})', 'kit.message("error", v)', 'kit.bar(v, {sub: v})', 'kit.search(v, {value: v, placeholder: v})', 'kit.field(v, "i", {value: v, help: v, error: v})',
    'kit.field(v, "i", {options: [{value: v, label: v}], value: v})', 'kit.step(1, {name: v})', 'kit.btn(v, {href: v, short: v, attrs: {title: v}})', 'kit.ib("x", v)', 'kit.state({label: v, tone: "ok"})'] as $call) {
    $html = $render('{{ ' . $call . ' }}', ['v' => $evil]);
    $is(str_contains($html, '<b>') || str_contains($html, 'x</b>'), false, "échappé : $call");
    $is(str_contains($html, '&lt;b&gt;x&lt;/b&gt;&quot;'), true, "affiché : $call");
}
$is($render('{{ kit.btn("Envoyer", {disabled: true, href: "/x"}) }}'), '<button class="k-btn" type="button" disabled><span>Envoyer</span></button>', 'un lien éteint devient un bouton éteint');
$is(str_contains($render('{{ kit.step(0, {remove: true}) }}'), 'aria-label="Retirer"'), true, 'la poubelle remplace le moins');
$is(str_contains($render('{{ kit.step(0) }}'), 'data-k-less aria-label="Diminuer" disabled'), true, 'le moins est éteint au minimum');
$is($render('{{ asset("css/kit.css") }}'), '/kitchen/assets/css/kit.css?v=' . substr(hash_file('sha256', "$root/public/assets/css/kit.css"), 0, 16), "l'adresse suit le contenu");

/* Une icône de kit.js a le même tracé que dans Twig ; toute icône de la police employée existe */
preg_match_all("/^  '([a-z-]+)':\s*'(.*?)',?$/m", file_get_contents("$root/src/app/Views/components/_icons.twig"), $m);
$svg = array_combine($m[1], $m[2]);
preg_match('/const ICONS=\{\n(.*?)\n\};/s', file_get_contents("$root/public/assets/js/kit.js"), $block);
preg_match_all("/^'([a-z-]+)':'(.*)',$/m", $block[1], $m);
$is(count($m[1]) > 30, true, 'icônes de kit.js lues');
foreach ($m[1] as $i => $name) $is($m[2][$i], $svg[$name] ?? null, "icône $name identique dans kit.js et _icons.twig");
$font = file_get_contents("$root/public/assets/vendors/bootstrap-icons/bootstrap-icons.css");
$files = [...glob("$root/public/assets/js/*.js")];
foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator("$root/src/app/Views", FilesystemIterator::SKIP_DOTS)) as $file) $files[] = (string)$file;
$themed = [];
foreach ($files as $file) {
    $source = file_get_contents($file);
    preg_match_all('/\bbi-[a-z0-9]+(?:-[a-z0-9]+)*\b(?!-)/', $source, $used);
    foreach (array_unique($used[0]) as $icon) if (!str_contains($font, ".$icon::before")) $themed[] = basename($file) . " $icon";
}
$is($themed, [], 'aucune icône absente de la police');

/* Une page, une feuille ou le service worker ne demande que des fichiers présents ; et chaque feuille, chaque script sert encore. */
$cited = '';
foreach (array_merge($files, ["$root/public/sw.js"], glob("$root/public/assets/{css,js,js/modules}/*.{css,js}", GLOB_BRACE)) as $file) $cited .= file_get_contents($file) . "\n";
preg_match_all("~(?:assets/|asset\\(')((?:css|js|vendors|images|brand|fonts)/[\\w./-]+\\.\\w+)~", $cited, $m);
$is(count($m[1]) > 60, true, 'fichiers cités lus');
$is(array_values(array_filter(array_unique($m[1]), fn($f) => !is_file("$root/public/assets/$f"))), [], 'aucun fichier cité ne manque');
$is(array_values(array_filter(array_map('basename', glob("$root/public/assets/{css,js,js/modules}/*.{css,js}", GLOB_BRACE)), fn($f) => !str_contains($cited, "/$f"))), [], 'aucune feuille ni script oublié');

/* Une seule taille de titre, dans le thème et le kit : ni dans une feuille d'écran, ni dans le <style> d'un gabarit */
$styles = [];
foreach (glob("$root/public/assets/css/*.css") as $css) if (!in_array(basename($css), ['bootstrap.css', 'app.css', 'atelier-theme.css', 'kit.css'], true)) $styles[substr($css, strlen($root) + 1)] = file_get_contents($css);
foreach ($files as $file) if (str_ends_with($file, '.twig')) {
    preg_match_all('~<style[^>]*>(.*?)</style>~s', file_get_contents($file), $m);
    if ($m[1]) $styles[substr($file, strlen($root) + 1)] = implode("\n", $m[1]);
}
$is(count(array_filter(array_keys($styles), fn($f) => str_ends_with($f, '.twig'))) > 5, true, 'styles des gabarits lus');
$sizes = [];
foreach ($styles as $file => $css) {
    preg_match_all('/[^{}]*\bh1\b[^{}]*\{[^}]*font(?:-size|-weight)?:[^}]*\}/', $css, $m);
    foreach ($m[0] as $rule) if (!str_contains($rule, 'font:var(--title)')) $sizes[] = "$file " . trim($rule);
}
$is($sizes, [], 'aucune feuille ne redonne une taille au titre');

/* Vank soude « tt », « fi » et « ct » dès que l'espacement est nul, et « font: » efface le réglage posé plus haut */
$glued = [];
foreach ($styles + ['atelier-theme.css' => file_get_contents("$root/public/assets/css/atelier-theme.css"), 'kit.css' => file_get_contents("$root/public/assets/css/kit.css")] as $file => $css) {
    preg_match_all('/[^{}]*\{[^}]*font:\s*(?:var\(--title\)|[^;}]*var\(--font-display\))[^}]*\}/', $css, $m);
    foreach ($m[0] as $rule) if (!preg_match('/font:.*font-variant-ligatures:\s*none/s', $rule)) $glued[] = "$file " . trim($rule);
}
$is($glued, [], 'aucun titre en Vank aux lettres soudées');

/* Une couleur retirée d'une feuille ne laisse pas une autre feuille sans couleur : le texte retomberait en noir, sans rien dire */
$sheets = [];
foreach (array_merge(glob("$root/public/assets/css/*.css"), glob("$root/public/assets/{js,js/modules}/*.js", GLOB_BRACE), array_filter($files, fn($f) => str_ends_with($f, '.twig'))) as $file) $sheets[basename($file)] = ($sheets[basename($file)] ?? '') . preg_replace('~/\*.*?\*/~s', '', file_get_contents($file));
preg_match_all('/(--[a-z][\w-]*)["\']?\s*[:,]/i', implode("\n", $sheets), $m);
$known = array_flip($m[1]); $lost = [];
$is(count($known) > 40, true, 'variables lues');
foreach ($sheets as $file => $css) {
    preg_match_all('/var\(\s*(--[\w-]+)\s*\)/', $css, $m);
    foreach (array_unique($m[1]) as $name) if (!isset($known[$name])) $lost[] = "$file $name";
}
$is($lost, [], 'aucune variable employée sans être définie ni remplacée');

/* L'apostrophe courbe de Vank est un accent détaché : dans un titre, elle vient d'une autre police */
preg_match_all("/@font-face \\{ font-family:'Vank';[^}]*url\\('([^']+)'[^}]*unicode-range:([^;]+);/", file_get_contents("$root/public/assets/css/atelier-theme.css"), $m);
$is([array_map('basename', $m[1]), $m[2]], [['GC_Vank.ttf', 'Gotham_Medium.otf'], ['U+0-2018,U+201A-FFFF', 'U+2019']], "l'apostrophe des titres");

/* La page demande ces fichiers avec leur empreinte : une copie sans numéro dans la coque ne servirait jamais */
preg_match('/const SHELL = \[(.*?)\];/s', file_get_contents("$root/public/sw.js"), $m);
preg_match_all("/'([^']+)'/", $m[1], $shell);
$base = file_get_contents("$root/src/app/Views/layouts/base.twig");
preg_match_all("/asset\('([^']+)'\)/", $base, $a);
preg_match_all('~/assets/([^"?]+)\?v=~', $base, $b);
$stamped = array_map(fn($f) => "assets/$f", [...$a[1], ...$b[1]]);
$is(in_array('assets/css/kit.css', $stamped, true) && in_array('assets/css/atelier-theme.css', $stamped, true) && count($shell[1]) > 5, true, 'coque et adresses lues');
$is(array_values(array_intersect($shell[1], $stamped)), [], 'aucun fichier à empreinte dans la coque');
foreach ($shell[1] as $file) $is(is_file("$root/public/$file"), true, "$file de la coque existe");

/* Une tablette garde chaque fichier jusqu'à ce que son adresse change : nos styles et scripts portent leur empreinte */
$bare = [];
foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator("$root/src/app/Views", FilesystemIterator::SKIP_DOTS)) as $view) {
    preg_match_all('~\{\{ ?ROOT ?\}\}/assets/((?:css|js)/[^"?]+\.(?:css|js))"~', file_get_contents((string)$view), $m);
    foreach ($m[1] as $file) if (!str_contains($file, 'bootstrap')) $bare[] = basename((string)$view) . " $file";
}
$is($bare, [], 'aucun style ni script à nous appelé sans empreinte');
foreach (['test', 'production'] as $name) $is(str_contains((string)@file_get_contents("$root/.github/workflows/deploy-$name.yml"), '> BUILD'), true, "la mise en ligne $name écrit sa version");

echo $bad ? "kit-test : $bad échec(s) sur $n\n" : "kit-test : $n contrôles\n";
exit($bad ? 1 : 0);
