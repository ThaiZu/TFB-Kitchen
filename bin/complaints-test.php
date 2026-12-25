<?php
// Réclamations : la liste, le tiroir et le formulaire rendus par le serveur, dans les cinq langues.
// Écrit aussi les pages du test navigateur (KITCHEN_COMPLAINTS_FIXTURE_DIR).

require __DIR__ . '/../vendor/autoload.php';
$_SERVER['SERVER_NAME'] = 'localhost'; $_SERVER['REQUEST_METHOD'] = 'GET'; $_SERVER['REQUEST_URI'] = '/kitchen/complaints';
foreach (['JWT_SECRET', 'JWT_ISSUER', 'JWT_ACCESS_TOKEN_EXPIRY', 'JWT_REFRESH_TOKEN_EXPIRY', 'DEFAULT_COUNTRY', 'CURRENCY', 'CURRENCY_SYMBOL', 'APP_NAME', 'APP_DESC'] as $key) $_ENV[$key] = getenv($key) ?: ($key === 'JWT_SECRET' ? 'complaints-test-only' : '');
require __DIR__ . '/../config/app.php'; require __DIR__ . '/../src/core/Support/functions.php';

use App\Kitchen\app\Http\Controllers\Complaint\ComplaintController;
use App\Kitchen\app\Repositories\Complaint\ComplaintRepository;
use App\Kitchen\app\Repositories\Complaint\MaterialOrderForComplaintRepository;
use App\Kitchen\app\Repositories\Material\MaterialStocktakingRepository;
use App\Kitchen\app\Services\Complaint\ComplaintService;
use App\Kitchen\core\Http\ApiClient;
use App\Kitchen\core\Support\GlobalRegistry;

$checks = 0;
$check = static function (bool $condition, string $label) use (&$checks): void { ++$checks; if (!$condition) throw new RuntimeException($label); };

$year = (new DateTimeImmutable('now', new DateTimeZone('Europe/Brussels')))->format('Y');
$claim = static fn (int $id, string $status, array $more = []): array => $more + [
    'id' => $id, 'id_shop' => 2, 'id_material' => 100 + $id, 'material_name' => "Matière $id", 'supplier_name' => 'Moulins', 'supplier_sku' => null,
    'reason_code' => 'DAMAGED', 'reason_name' => 'Produit abîmé', 'description' => null, 'order_key' => "CMD-$id", 'status' => $status,
    'created_at' => "$year-03-0" . ($id % 9 + 1) . ' 08:25:00', 'updated_at' => null, 'complaint_key' => "R-000$id", 'qty' => 1, 'unit_name' => 'pcs',
];
$claims = [
    $claim(1, 'IN_REVIEW', ['material_name' => 'Fraises <img src=x onerror=alert(1)>', 'supplier_name' => 'Primeurs "du" Sablon', 'supplier_sku' => 'PS-0412', 'qty' => 2.4,
        'description' => "Écrasées.\nCoulantes </template><script>window.hacked=1</script>", 'production_response' => 'Nous vérifions.', 'requested_action' => 'REPLACEMENT', 'updated_at' => "$year-03-03 10:05:00",
        'attachments' => [['uuid' => 'aa-1', 'original_name' => 'photo.jpg', 'mime_type' => 'image/jpeg'], ['uuid' => 'bb/2"', 'original_name' => 'bon.pdf', 'mime_type' => 'application/pdf'], ['id' => 3, 'name' => 'IMG.PNG']]]),
    $claim(2, 'NEW', ['qty' => 1.5, 'unit_name' => 'kg']),
    $claim(3, 'ACCEPTED', ['compensation_method' => 'CREDIT_NOTE', 'accepted_qty' => 1200, 'qty' => 1200, 'requested_action' => 'CREDIT']),
    $claim(4, 'REJECTED', ['supplier_name' => 'Emballages', 'accepted_qty' => 0, 'requested_action' => 'SOMETHING_NEW']),
    $claim(5, 'ESCALATED', ['qty' => null, 'reason_name' => null]),
];
$api = new class($claims) extends ApiClient {
    public bool $down = false; public bool $noOrders = false; public bool $noReasons = false; public array $posts = []; public array $answer = ['success' => false, 'description' => 'SQLSTATE <b>boom</b>'];
    public array $files = ['success' => false, 'description' => 'S3'];
    public function __construct(public array $claims) {}
    public function get($endpoint, $decodeJson = true): array {
        if ($this->down) return ['success' => false, 'code' => 503];
        if (str_ends_with($endpoint, '/material-complaints')) return ['success' => true, 'data' => $this->claims];
        return ['success' => true, 'data' => $this->noReasons ? [] : [['code' => 'DAMAGED', 'name' => 'Produit abîmé'], ['code' => 'MISSING', 'name' => 'Produit manquant']]];
    }
    public function where($endpoint, $params, $decode_json = true): array {
        if ($this->noOrders) return ['success' => false, 'code' => 503];
        return ['success' => true, 'data' => [['id' => 7, 'order_key' => 'CMD-7', 'delivered_on' => '2025-12-21 07:35:00', 'products' => [
            ['id_material' => 401, 'material_name' => 'Fraises </script>', 'supplier_sku' => 'PS-0412', 'id_unit' => 5, 'unit_name' => 'pcs', 'pack_quantity' => 1000, 'pack_size_in_base_unit' => 2]]]]];
    }
    public function post($endpoint, $payload): array { $this->posts[] = $payload; return $this->answer; }
    public function postMultipart(string $endpoint, array $fields = [], array $files = []): array { return $this->files; }
};
GlobalRegistry::set('user', ['shop_id' => 2, 'device_id' => 7]);
$render = static function (string $page, string $lang) use ($api): string {
    GlobalRegistry::set('lang_code', $lang); $_GET['url'] = $page === 'create' ? 'complaints/new' : 'complaints';
    $_SERVER['REQUEST_URI'] = '/kitchen/' . $_GET['url'];
    $service = new ComplaintService(new ComplaintRepository($api), new MaterialStocktakingRepository($api));
    ob_start(); (new ComplaintController($service, new MaterialOrderForComplaintRepository($api)))->$page();
    return ob_get_clean();
};
// L'envoi depuis la page répond en JSON puis s'arrête (exit) : il se joue dans un processus à part.
if (($argv[1] ?? '') === '--send') {
    $_SERVER['REQUEST_METHOD'] = 'POST'; $_SERVER['HTTP_X_REQUESTED_WITH'] = 'XMLHttpRequest'; $_POST = ['id_order' => 7];
    if ($argv[2] !== 'refused') $api->answer = ['success' => true, 'inserted_id' => 9];
    $api->files = ['success' => $argv[2] === 'sent'];
    $_FILES = ['attachments' => ['name' => ['a.jpg'], 'type' => ['image/jpeg'], 'tmp_name' => ['/x'], 'error' => [UPLOAD_ERR_OK], 'size' => [1]]];
    register_shutdown_function(static function (): void { echo ' ' . http_response_code(); });
    $render('create', 'fr');
}
$dir = getenv('KITCHEN_COMPLAINTS_FIXTURE_DIR') ?: sys_get_temp_dir() . '/kitchen-complaints';
if (!is_dir($dir)) mkdir($dir, 0777, true);
$words = static fn (string $html): string => trim(preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags(preg_replace(['#<(script|style)\b.*?</\1>#s', '#</(small|dt|dd|p|strong|span|h1|button)>#'], ['', ' '], $html)))));
$pane = static fn (string $html, string $key): string => explode('</section>', explode('id="clPane-' . $key . '"', $html, 2)[1], 2)[0];

$keys = [];
foreach (['fr', 'nl', 'en', 'it', 'pl'] as $lang) {
    $t = json_decode(file_get_contents(__DIR__ . "/../src/core/I18n/translations/page/$lang/complaints.json"), true, 512, JSON_THROW_ON_ERROR);
    $keys[$lang] = array_keys($t); sort($keys[$lang]);
    $check(!in_array('', array_map(static fn ($text): string => trim((string) $text), $t), true), "No empty text in $lang");
    foreach (['foot_order', 'foot_sku', 'photo_n', 'document_n'] as $key) $check(str_contains($t[$key], '{n}'), "$key keeps its number in $lang");
    foreach (['foot_created', 'foot_updated'] as $key) $check(str_contains($t[$key], '{date}'), "$key keeps its date in $lang");

    // ── Liste : deux pages, un seul bouton bordeaux, ni titre répété ni filtre d'état ──
    $html = $render('overview', $lang);
    $body = explode('<nav class="app-tabbar-bar"', $html)[0];
    $check(substr_count($html, '<h1') === 1 && preg_match('#<h1[^>]*>' . preg_quote($t['complaints'], '#') . '</h1>#', $html) === 1, "One title in $lang");
    $check(substr_count($body, 'k-btn-p') === 1 && preg_match('#<a class="k-btn-p" href="[^"]*/complaints/new"[^>]*>.*?<span>' . preg_quote($t['add_complaint'], '#') . '</span></a>#s', $body) === 1, "« + Réclamation » is the only primary button in $lang");
    $check(substr_count($body, 'role="tab"') === 2 && str_contains($body, $t['tab_waiting'] . ' · <span data-cl-count>3</span>') && str_contains($body, $t['tab_closed'] . ' · <span data-cl-count>2</span>'), "Two pages with their numbers in $lang");
    $check(!str_contains($html, 'claimStatus') && substr_count($body, '<select') === 1 && !preg_match('/id="clPane-waiting"[^>]* hidden/', $html) && preg_match('/id="clPane-closed"[^>]* hidden/', $html) === 1, "Only the supplier is left to choose, the waiting page opens first in $lang");
    $check(!str_contains($html, 'complaintDetailsModal') && str_contains($html, '<dialog class="k-drawer" id="clDrawer"'), "The shared drawer replaces the old window in $lang");
    // Textes de l'API échappés, y compris dans le modèle du tiroir.
    $check(!str_contains($html, '<img src=x') && !str_contains($html, '<script>window.hacked') && substr_count($html, '</template>') === 5, "API texts are escaped in $lang");
    $check(!str_contains($words($body), 'ESCALATED') && !str_contains($words($body), 'SOMETHING_NEW') && !str_contains($words($body), 'CREDIT_NOTE'), "No raw code on screen in $lang");

    // ── Formulaire : aucun motif d'avance, plus de bloc « À développer » ──
    $form = $render('create', $lang);
    $check(preg_match('#<select[^>]*id="complaint_reason_code"[^>]* required>\s*<option value="">' . preg_quote($t['choose_reason'], '#') . '</option>#', $form) === 1 && !preg_match('#<option[^>]* selected#', $form), "The reason starts empty and is required in $lang");
    $check(!str_contains($form, 'lotSection') && !str_contains($form, 'is-wip') && !str_contains($form, 'expiry_date') && !str_contains($form, 'cp-wip-tag'), "No « to be developed » block in $lang");
    $check(!str_contains($form, '2025-12-21 07:35:00</') && !preg_match('#<option value="7">[^<]*2025-12-21#', $form) && preg_match('#<option value="7">\s*CMD-7, [^<]*2025#', $form) === 1, "The delivery day is written like everywhere else in $lang");
    $check(!str_contains($form, 'Fraises </script>'), "The inline orders cannot close the script in $lang");
    $check(str_contains($words($form), $t['submit_complaint']) && !str_contains($words($form), $t['send_failed']), "« Envoyer » in $lang");
    if ($lang === 'fr') {
        file_put_contents("$dir/list.html", $html); file_put_contents("$dir/form.html", $form);
        $waiting = $words($pane($html, 'waiting')); $closed = $words($pane($html, 'closed'));
        foreach (['Nouvelle', 'En cours', 'Inconnu', 'Produit abîmé, 2 pièces', 'Produit abîmé, 1,5 kg', 'R-0001, '] as $text) $check(str_contains($waiting, $text), "Waiting page says « $text »");
        foreach (['Acceptée', 'Refusée', '1 200 pièces', 'Compensation accordée', 'Note de crédit'] as $text) $check(str_contains($closed, $text), "Closed page says « $text »");
        $check(!preg_match('/\d{4}-\d{2}-\d{2}/', $words($body)) && !str_contains($words($body), 'pcs'), 'No technical date, no « pcs »');
        // Le tiroir : état, réponse, description, compensation, fichiers, puis les numéros et les dates.
        $first = $words(explode('</template>', explode('id="clClaim-1"', $html)[1])[0]);
        $order = array_map(static fn (string $text) => mb_strpos($first, $text), ['En cours', 'Réponse du fournisseur Nous vérifions.', 'Description Écrasées.', 'Compensation demandée Remplacement', 'Photo 1', 'Document 1', 'Photo 2', 'R-0001, commande CMD-1, référence PS-0412', 'Signalée le ', 'mise à jour le ']);
        $sorted = $order; sort($sorted);
        $check(!in_array(false, $order, true) && $order === $sorted, 'The drawer gives the answer first, the numbers and dates last: ' . $first);
        $check(!str_contains($first, 'Compensation accordée'), 'Nothing is granted while the claim is open');
        $second = $words(explode('</template>', explode('id="clClaim-2"', $html)[1])[0]);
        $check(str_contains($second, 'Aucune réponse') && str_contains($second, 'Aucune description') && !str_contains($second, 'mise à jour') && !str_contains($second, 'Compensation demandée'), 'A bare claim says what is missing and nothing more');
    }
}
$check(count(array_unique(array_map('json_encode', $keys))) === 1, 'The five languages carry the same keys');

// ── Rien à montrer, et liste illisible : deux phrases différentes ──
$all = $api->claims;
// Le navigateur resserre les espaces du texte d'une <option> : seule sa valeur égale data-supplier.
$api->claims = [['supplier_name' => 'Moulins  du Nord '] + $all[0], $all[3]]; $html = $render('overview', 'fr'); $api->claims = $all;
$check(str_contains($html, '<option value="Moulins  du Nord ">') && str_contains($html, 'data-supplier="Moulins  du Nord "'), 'The supplier list compares the exact name');
$api->claims = []; $html = $render('overview', 'fr');
$check(substr_count($words($html), 'Aucune réclamation.') === 2 && !str_contains($html, 'id="clSupplier"'), 'Empty pages say so, no supplier list without a choice');
$api->claims = $all; $api->down = true; $html = @$render('overview', 'fr');
$check(str_contains($words($html), 'Les réclamations ne s’affichent pas.') && !str_contains($words($html), 'Aucune réclamation.') && !str_contains($html, 'complaints_unavailable') && !str_contains($html, 'class="alert alert-danger text-center"'), 'A failed read is never shown as an empty list');
$api->down = false;

// ── Envoi refusé, ou envoyé sans ses photos : une phrase simple, jamais le texte technique ──
$api->noReasons = true; $check(str_contains($words($render('create', 'fr')), 'Les motifs ne s’affichent pas.'), 'Missing reasons are explained'); $api->noReasons = false;
$_SERVER['REQUEST_METHOD'] = 'POST'; $_POST = ['id_order' => 7, 'complaint_reason_code' => 'DAMAGED'];
$html = $render('create', 'fr');
$check(count($api->posts) === 1 && str_contains($words($html), 'La réclamation n’est pas envoyée.') && !str_contains($html, 'SQLSTATE'), 'A refused claim is said in plain words');
file_put_contents("$dir/refused.html", $html);
$_SERVER['REQUEST_METHOD'] = 'GET';
// Envoyée, avec ou sans ses photos : on quitte le formulaire, pour qu'un rechargement ne la renvoie pas.
eval('namespace App\Kitchen\app\Http\Controllers\Complaint; function header(string $line): void { throw new \RuntimeException($line); }');
$send = static function (string $photos) use ($api, $render): string {
    $_SERVER['REQUEST_METHOD'] = 'POST'; $api->answer = ['success' => true, 'inserted_id' => 9]; $api->files = ['success' => $photos === 'photos'];
    $_FILES = ['attachments' => ['name' => ['a.jpg'], 'type' => ['image/jpeg'], 'tmp_name' => ['/x'], 'error' => [UPLOAD_ERR_OK], 'size' => [1]]];
    $level = ob_get_level();
    try { return $render('create', 'fr'); } catch (RuntimeException $e) { while (ob_get_level() > $level) ob_end_clean(); return $e->getMessage(); } finally { $_SERVER['REQUEST_METHOD'] = 'GET'; $_FILES = []; }
};
$check(preg_match('#^Location: \S*/complaints$#', $send('photos')) === 1, 'A sent claim goes back to the list');
$check(preg_match('#^Location: \S*/complaints\?photos=lost$#', $send('lost')) === 1, 'So does a claim whose photos were lost');
$_GET['photos'] = 'lost'; $html = $render('overview', 'fr'); unset($_GET['photos']);
$check(str_contains($words($html), 'La réclamation est envoyée, mais pas les photos.') && str_contains($html, 'id="clDrawer"'), 'The list then says that the photos are missing');
$check(!str_contains($words($render('overview', 'fr')), 'pas les photos'), 'And only then');
// Depuis la page : la même réponse en JSON, pour que la saisie reste là quand l'envoi est refusé.
foreach (['sent' => '#^{"ok":true,"url":"[^"?]*\\\\/complaints"} 200$#', 'lost' => '#^{"ok":true,"url":"[^"]*complaints\?photos=lost"} 200$#', 'refused' => '#^{"ok":false} 502$#'] as $case => $want) {
    $got = (string) shell_exec(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg(__FILE__) . " --send $case 2>/dev/null");
    $check(preg_match($want, $got) === 1, "Sent from the page ($case): $got");
}
// Des livraisons illisibles ne sont pas « aucune commande livrée ».
$api->noOrders = true; $html = @$render('create', 'fr'); $api->noOrders = false;
$check(str_contains($words($html), 'Les livraisons ne s’affichent pas.') && !str_contains($words($html), 'Aucune commande livrée') && !str_contains($html, 'delivered_orders_unavailable'), 'Unreadable deliveries are not « no delivery »');

$shared = file_get_contents(__DIR__ . '/../public/assets/css/kitchen-ux.css');
$check(!str_contains($shared, 'complaintDetailsModal') && !str_contains($shared, 'kux-claim-filters'), 'No leftover rule of the old window in kitchen-ux.css');
echo "Complaints: $checks checks passed\n";
