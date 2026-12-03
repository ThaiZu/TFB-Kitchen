<?php
/**
 * Le viseur des photos de contrôle qualité (docs/photo-viseur.md) : ce que décide le serveur, sans réseau.
 *   - quelles checklists ont un viseur, et le bornage du modèle (angle, plan) ;
 *   - la route POST /ajax/checklists/tasks/{id}/photo-guide (photo vérifiée, retouche du plan seul, 501 quand
 *     TF Buddy ne sert pas encore la route) ;
 *   - la vue : le guide posé sur les seules tâches à photo, les scripts chargés, les textes dans les cinq langues.
 * Écrit aussi les pages que bin/photo-viseur-browser-test.cjs ouvre (CHECKLIST_FIXTURE_DIR).
 */
require __DIR__ . '/../vendor/autoload.php';
$_SERVER['SERVER_NAME'] = 'localhost';
$_SERVER['REQUEST_METHOD'] = 'GET';
$_GET['url'] = 'checklists';
foreach (['JWT_SECRET', 'JWT_ISSUER', 'JWT_ACCESS_TOKEN_EXPIRY', 'JWT_REFRESH_TOKEN_EXPIRY', 'DEFAULT_COUNTRY', 'CURRENCY', 'CURRENCY_SYMBOL', 'APP_NAME', 'APP_DESC'] as $key) {
    $_ENV[$key] = '';
}
require __DIR__ . '/../config/app.php';
require __DIR__ . '/../src/core/Support/functions.php';

use App\Kitchen\app\Http\Controllers\Checklist\ChecklistController;
use App\Kitchen\app\Services\Checklist\ChecklistService;
use App\Kitchen\app\Services\Checklist\PhotoGuideService as G;
use App\Kitchen\core\Support\{DeviceMode, GlobalRegistry, ShopClock};

GlobalRegistry::set('user', ['shop_id' => 2, 'device_id' => 7]);
DeviceMode::rules()->applyConfig(null);
ShopClock::remember(2, '2026-12-03');

$checks = 0;
$expect = function ($v, string $why) use (&$checks) {
    $checks++;
    if (!$v) {
        throw new RuntimeException($why);
    }
};

/* ── Quelles checklists ─────────────────────────────────────────────────────────────────────────────── */
$expect(G::code('1.1.02 · Photos des comptoirs') === '1.1.02', 'Code de la nomenclature lu en tête');
$expect(G::code('  CQ-02 — Photos') === 'CQ-02', 'Ancien code lu en tête');
$expect(G::code('1.1.021 Photos') === null && G::code('Photos 1.1.02') === null, 'Code partiel ou ailleurs que en tête : rien');
$expect(G::type('1.1.02 · Photos des comptoirs') === 'comptoir' && G::type('1.3.02 Comptoirs après-midi') === 'comptoir', 'Comptoirs');
$expect(G::type('2.2.02 · Contrôle qualité pâtisserie') === 'produit' && G::type('3.2.01 Plats traiteur') === 'produit', 'Produits');
$expect(G::type('Ouverture du magasin') === null && G::type('1.1.01 · Ouverture') === null, 'Hors contrôle qualité : pas de viseur');

/* ── Le modèle, borné ───────────────────────────────────────────────────────────────────────────────── */
$expect(G::angle('12.345') === 12.3 && G::angle(-180) === -180.0, 'Angle arrondi au dixième');
$expect(G::angle('abc') === null && G::angle(181) === null && G::angle(NAN) === null && G::angle('') === null, 'Angle invalide : null');
$plan = G::plan(json_encode(['traits' => [
    ['t' => 'ligne', 'p' => [[0.1, 0.5], [1.4, -0.2]]],
    ['t' => 'ligne', 'p' => [[0.1, 0.5]]],
    ['t' => 'zone', 'p' => [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]]],
    ['t' => 'zone', 'p' => [[0, 0], [1, 1]]],
    ['t' => 'cercle', 'p' => [[0, 0], [1, 1]]],
    ['t' => 'ligne', 'p' => [['x', 0], [1, 1]]],
    'n\'importe quoi',
]]));
$expect($plan['v'] === 1 && count($plan['traits']) === 2, 'Seuls les traits bien formés restent');
$expect($plan['traits'][0]['p'][1] === [1.0, 0.0], 'Les points sont ramenés dans la photo');
$expect(G::plan('{"traits":' . json_encode(array_fill(0, 200, ['t' => 'ligne', 'p' => [[0, 0], [1, 1]]])) . '}')['traits'] === array_fill(0, G::MAX_TRAITS, ['t' => 'ligne', 'p' => [[0.0, 0.0], [1.0, 1.0]]]), 'Au plus MAX_TRAITS traits');
$expect(G::plan('pas du json') === null && G::plan(['v' => 1]) === null, 'Pas un plan : null');
$expect(G::model(['photo_url' => 'javascript:alert(1)']) === null && G::model(['photo_url' => '']) === null && G::model('x') === null, 'Modèle sans photo utilisable : null');
$m = G::model(['photo_url' => 'https://cdn.example/m.jpg', 'tilt' => '14.26', 'roll' => 'x', 'plan' => '{"traits":[]}', 'updated_at' => '2026-12-03T09:00:00+01:00']);
$expect($m['tilt'] === 14.3 && $m['roll'] === null && $m['plan'] === ['v' => 1, 'traits' => []], 'Modèle servi par TF Buddy, normalisé');

/* ── Les guides d'une checklist ─────────────────────────────────────────────────────────────────────── */
$tasks = [
    ['task_id' => 401, 'name' => 'Comptoir viennoiseries', 'status' => 'PENDING', 'is_mandatory' => 1, 'requires_photo' => 1, 'execution_time' => '07:30:00', 'note' => ''],
    ['task_id' => 402, 'name' => 'Comptoir pains', 'status' => 'PENDING', 'is_mandatory' => 1, 'requires_photo' => 1, 'execution_time' => '07:35:00', 'note' => '',
     'photo_guide' => ['photo_url' => '/uploads/m402.jpg', 'tilt' => 11.5, 'roll' => 0.2, 'plan' => ['traits' => [['t' => 'ligne', 'p' => [[0.05, 0.6], [0.95, 0.6]]]]], 'updated_at' => '2026-12-01T08:00:00+01:00']],
    ['task_id' => 403, 'name' => 'Étiquettes en place', 'status' => 'PENDING', 'is_mandatory' => 1, 'requires_photo' => 0, 'execution_time' => '07:40:00', 'note' => ''],
];
$progress = ['checklist' => ['id' => 4, 'name' => '1.1.02 · Photos des comptoirs'], 'tasks' => $tasks, 'summary' => ['total' => 3, 'done' => 0, 'not_done' => 3]];
$guides = (new G())->guides($progress);
$expect(array_keys($guides) === [401, 402], 'Un guide pour chaque tâche à photo, aucune autre');
$expect($guides[401]['type'] === 'comptoir' && $guides[401]['tolerance'] === 3 && $guides[401]['model'] === null && $guides[401]['checklist'] === '1.1.02', 'Comptoir, 3°, sans modèle');
$expect($guides[402]['model']['photo_url'] === '/uploads/m402.jpg' && count($guides[402]['model']['plan']['traits']) === 1, 'Modèle servi sur la tâche');
$expect((new G())->guides(['checklist' => ['name' => 'Fermeture'], 'tasks' => $tasks]) === [] && (new G())->guides(null) === [], 'Hors contrôle qualité : aucun guide');

/* ── La route d'enregistrement ──────────────────────────────────────────────────────────────────────── */
$service = new class extends ChecklistService {
    public array $calls = [];
    public string $answer = 'saved';
    public function __construct() {}
    public function shopId(): int { return 2; }
    public function savePhotoGuide(int $taskId, array $fields, ?array $photo): array
    {
        $this->calls[] = compact('taskId', 'fields', 'photo');
        return $this->answer === 'saved' ? ['success' => true, 'message' => 'saved'] : ['success' => false, 'message' => $this->answer];
    }
};
$controller = new ChecklistController($service);
$tmp = sys_get_temp_dir() . '/photo-viseur-test';
@mkdir($tmp, 0777, true);
$jpeg = $tmp . '/m.jpg';
$im = imagecreatetruecolor(32, 24);
imagejpeg($im, $jpeg);
$text = $tmp . '/t.jpg';
file_put_contents($text, 'pas une image');
$call = function (array $post, ?string $file) use ($controller) {
    $_POST = $post;
    $_FILES = $file ? ['photo' => ['name' => 'm.jpg', 'type' => 'image/jpeg', 'tmp_name' => $file, 'error' => UPLOAD_ERR_OK, 'size' => filesize($file)]] : [];
    $r = $controller->savePhotoGuide('401');
    return [$r->getStatusCode(), json_decode($r->getContent(), true)];
};
[$code, $body] = $call(['plan' => '{"traits":[]}'], null);
$expect($code === 400 && $body['message'] === 'photo_required' && $service->calls === [], 'Sans photo ni plan_only : refusé, rien n\'est envoyé');
[$code] = $call(['plan' => '{"traits":[]}'], $text);
$expect($code === 415 && $service->calls === [], 'Un fichier qui n\'est pas une image est refusé sur son contenu');
[$code, $body] = $call(['tilt' => '12.34', 'roll' => '999', 'plan' => json_encode(['traits' => [['t' => 'ligne', 'p' => [[0, 0.5], [1, 0.5]]], ['t' => 'x']]])], $jpeg);
$c = $service->calls[0] ?? null;
$expect($code === 200 && $body['success'] === true && count($body['plan']['traits']) === 1, 'Modèle enregistré, plan normalisé renvoyé');
$expect($c['taskId'] === 401 && $c['fields']['tilt'] === '12.3' && $c['fields']['roll'] === '' && $c['photo']['type'] === 'image/jpeg', 'Angle borné, photo typée par son contenu');
$expect(json_decode($c['fields']['plan'], true)['traits'][0]['p'] === [[0, 0.5], [1, 0.5]] && !isset($c['fields']['plan_only']), 'Le plan part en JSON');
[$code] = $call(['plan_only' => '1', 'plan' => '{"traits":[]}', 'tilt' => '10'], null);
$c = $service->calls[1] ?? null;
$expect($code === 200 && $c['photo'] === null && $c['fields']['plan_only'] === '1' && !isset($c['fields']['tilt']), 'Retouche du plan seul : sans photo ni angle');
$service->answer = 'not_served';
[$code, $body] = $call(['plan' => '{"traits":[]}'], $jpeg);
$expect($code === 501 && $body['message'] === 'not_served', 'TF Buddy sans la route : 501, la tablette garde le modèle');
$service->answer = 'save_failed';
[$code] = $call(['plan' => '{"traits":[]}'], $jpeg);
$expect($code === 502, 'Échec côté TF Buddy : 502');
$_POST = $_FILES = [];

/* ── La vue ─────────────────────────────────────────────────────────────────────────────────────────── */
$container = require __DIR__ . '/../src/core/Container/Container.php';
$view = $container->get(\App\Kitchen\app\Http\Controllers\Controller::class);
$dir = getenv('CHECKLIST_FIXTURE_DIR') ?: sys_get_temp_dir() . '/kitchen-photo-viseur';
if (!is_dir($dir)) {
    mkdir($dir, 0777, true);
}
$base = ['selected_date' => '2026-12-03', 'today' => '2026-12-03', 'employees' => [['id' => 7, 'name' => 'Anna', 'initials' => 'A', 'on_schedule' => true]],
    'roster_mode' => 'scheduled', 'missing_api' => null, 'auto_focus' => false, 'shift' => ['name' => 'Anna', 'initials' => 'A', 'remaining' => 3600],
    'employee_mode' => true, 'employee_no_tasks' => false, 'shift_entry_required' => false, 'shop_id' => 2];
$render = function (array $data) use ($view) {
    ob_start();
    $view->view('checklist/index', $data);
    return ob_get_clean();
};
$fr = json_decode(file_get_contents(__DIR__ . '/../src/core/I18n/translations/page/fr/checklist.json'), true);
$viseurKeys = array_values(array_filter(array_keys($fr), fn($k) => str_starts_with($k, 'viseur_')));
$expect(count($viseurKeys) >= 40, 'Les textes du viseur existent');
foreach (['fr', 'en', 'nl', 'pl', 'it'] as $lang) {
    GlobalRegistry::set('lang_code', $lang);
    $data = $base + ['selected_checklist_id' => 4, 'focused_name' => $progress['checklist']['name'], 'progress' => $progress, 'photo_guides' => $guides,
        'checklists' => [['id' => 4, 'name' => '1.1.02 · Photos des comptoirs', 'tasks_done' => 0, 'tasks_total' => 3, 'execution_time' => '07:30:00']]];
    $html = $render($data);
    $expect(substr_count($html, 'data-photo-guide=') === 2, "$lang : le guide sur les deux tâches à photo");
    $expect(str_contains($html, '/assets/js/photo-viseur.js') && str_contains($html, '/assets/js/photo-plan.js') && str_contains($html, '/assets/css/photo-viseur.css'), "$lang : viseur chargé");
    preg_match('/const VISEUR_T = (\{.*?\});/', $html, $mm);
    $vt = json_decode($mm[1] ?? 'null', true);
    $expect(is_array($vt) && count($vt) === count($viseurKeys), "$lang : tous les textes du viseur");
    foreach ($vt as $k => $v) {
        $expect(is_string($v) && $v !== '' && $v !== 'viseur_' . $k, "$lang : viseur_$k traduit");
    }
    $expect(str_contains($vt['plus_haut'], '{n}') && str_contains($vt['garder_propositions'], '{n}'), "$lang : les degrés et le nombre de lignes ont leur place");
    preg_match('/data-photo-guide="([^"]*)"/', $html, $mm);
    $g = json_decode(html_entity_decode($mm[1] ?? '', ENT_QUOTES), true);
    $expect(($g['type'] ?? null) === 'comptoir' && $g['tolerance'] === 3, "$lang : le guide se relit depuis l'attribut");
    if ($lang === 'fr') {
        file_put_contents($dir . '/qc-comptoir.html', $html);
    }
}
GlobalRegistry::set('lang_code', 'fr');
$produit = ['checklist' => ['id' => 5, 'name' => '2.2.02 · Contrôle qualité pâtisserie'], 'tasks' => [
    ['task_id' => 501, 'name' => 'Pâtisserie du jour, vue de dessus', 'status' => 'PENDING', 'is_mandatory' => 1, 'requires_photo' => 1, 'execution_time' => '10:00:00', 'note' => ''],
], 'summary' => ['total' => 1, 'done' => 0, 'not_done' => 1]];
$html = $render($base + ['selected_checklist_id' => 5, 'focused_name' => $produit['checklist']['name'], 'progress' => $produit, 'photo_guides' => (new G())->guides($produit),
    'checklists' => [['id' => 5, 'name' => $produit['checklist']['name'], 'tasks_done' => 0, 'tasks_total' => 1, 'execution_time' => '10:00:00']]]);
$expect(str_contains($html, '&quot;type&quot;:&quot;produit&quot;'), 'Pâtisserie : viseur produit');
file_put_contents($dir . '/qc-produit.html', $html);
$autre = ['checklist' => ['id' => 1, 'name' => 'Ouverture du magasin'], 'tasks' => [$tasks[0]], 'summary' => ['total' => 1, 'done' => 0, 'not_done' => 1]];
$html = $render($base + ['selected_checklist_id' => 1, 'focused_name' => 'Ouverture du magasin', 'progress' => $autre, 'photo_guides' => (new G())->guides($autre),
    'checklists' => [['id' => 1, 'name' => 'Ouverture du magasin', 'tasks_done' => 0, 'tasks_total' => 1, 'execution_time' => '06:00:00']]]);
$expect(!str_contains($html, 'data-photo-guide=') && !str_contains($html, 'photo-viseur.js') && str_contains($html, 'id="modalOpenCameraBtn"'), 'Hors contrôle qualité : la caméra simple, sans viseur');
$expect(str_contains($html, 'width: { ideal: 1920 }') && str_contains($html, 'object-fit:contain'), 'La caméra simple : 1920 px, aperçu non coupé');
file_put_contents($dir . '/qc-aucun.html', $html);

echo "Viseur photo : $checks vérifications PASS (codes, bornage du modèle, route d'enregistrement, vue en cinq langues).\n";
