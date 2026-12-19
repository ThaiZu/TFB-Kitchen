<?php
/**
 * Opérateurs d'une étiquette de recette (GET /ajax/product-labels/operators),
 * sans serveur ni réseau : le planning est simulé.
 *
 *     php bin/product-label-operators-test.php
 *
 * Ce qui doit tenir : seule une personne au planning du jour de fabrication est
 * proposée ; un planning illisible est une panne (502), pas un jour vide ; une
 * date mal formée ou une requête hors application n'atteint pas l'API.
 */
require __DIR__ . '/../vendor/autoload.php';

use App\Kitchen\app\Http\Controllers\ProductLabels\ProductLabelController;
use App\Kitchen\app\Repositories\Staff\StaffRepository;
use App\Kitchen\app\Services\Staff\StaffService;
use App\Kitchen\core\Http\ApiClient;
use App\Kitchen\core\Support\GlobalRegistry;

final class FakeSchedule extends StaffRepository
{
    public array $asked = [];
    public function __construct(public ?array $rows) {}
    public function getSchedule(int $shopId, string $date): ?array { $this->asked[] = $date; return $this->rows; }
    public function getEmployeesWithPositions(int $shopId): ?array
    {
        return [['id' => 41, 'positions' => [['name' => 'Pâtisserie', 'level_name' => '']]]];
    }
}

$ok = 0;
$ko = [];
function check(string $what, $got, $want): void
{
    global $ok, $ko;
    if ($got === $want) { $ok++; return; }
    $ko[] = sprintf("  ✗ %s\n      attendu : %s\n      obtenu  : %s", $what,
        json_encode($want, JSON_UNESCAPED_UNICODE), json_encode($got, JSON_UNESCAPED_UNICODE));
}

$api = (new ReflectionClass(ApiClient::class))->newInstanceWithoutConstructor();
$call = function (?array $rows, array $query, bool $ajax = true) use ($api): array {
    $repo = new FakeSchedule($rows);
    $_GET = $query;
    $_SERVER['HTTP_X_REQUESTED_WITH'] = $ajax ? 'XMLHttpRequest' : '';
    $_SERVER['HTTP_SEC_FETCH_SITE'] = 'same-origin';
    $response = (new ProductLabelController($api, new StaffService($repo)))->operators();
    return [$response->getStatusCode(), json_decode($response->getContent(), true), $repo->asked];
};

GlobalRegistry::set('user', ['shop_id' => 1]);
$day = '2026-12-15';
$rows = [
    ['date' => $day, 'employee' => ['id' => 41, 'first_name' => 'Ana', 'last_name' => 'K.']],
    ['date' => $day, 'employee' => ['id' => 41, 'first_name' => 'Ana', 'last_name' => 'K.']],
    ['date' => $day, 'employee' => ['id' => 57, 'first_name' => 'Marek', 'last_name' => 'W.']],
    ['date' => '2026-12-14', 'employee' => ['id' => 63, 'first_name' => 'Veille', 'last_name' => 'X.']],
    ['date' => $day, 'employee' => ['id' => 70, 'first_name' => 'Inactif', 'last_name' => 'Y.', 'is_active' => false]],
];

[$status, $body, $asked] = $call($rows, ['date' => $day]);
check('planning servi : 200', $status, 200);
check('jour demandé à l’API', $asked, [$day]);
check('date renvoyée', $body['data']['date'] ?? null, $day);
check('au planning seulement, dédoublonnés, actifs', array_column($body['data']['operators'] ?? [], 'id'), ['41', '57']);
check('nom et poste', $body['data']['operators'][0] ?? null, ['id' => '41', 'name' => 'Ana K.', 'responsibility' => 'Pâtisserie']);

[$status, $body] = $call([], ['date' => $day]);
check('planning vide : réponse, pas panne', [$status, $body['data']['operators'] ?? null], [200, []]);

[$status, $body] = $call(null, ['date' => $day]);
check('planning absent : 502 schedule', [$status, $body['reason'] ?? null], [502, 'schedule']);

[$status, $body] = $call([['date' => $day, 'shift' => 'matin']], ['date' => $day]);
check('planning sans nom : 502 schedule', [$status, $body['reason'] ?? null], [502, 'schedule']);

foreach (['', '2026-02-30', '15/12/2026', '2026-12-15x'] as $bad) {
    [$status, , $asked] = $call($rows, ['date' => $bad]);
    check("date « $bad » refusée sans appel", [$status, $asked], [422, []]);
}
[$status, , $asked] = $call($rows, ['date' => ['x']]);
check('date en tableau refusée', [$status, $asked], [422, []]);

[$status, , $asked] = $call($rows, ['date' => $day], false);
check('hors requête de l’application : 403', [$status, $asked], [403, []]);

GlobalRegistry::set('user', []);
[$status, , $asked] = $call($rows, ['date' => $day]);
check('sans boutique : 403', [$status, $asked], [403, []]);

if ($ko) {
    fwrite(STDERR, "FAIL: " . count($ko) . " / " . ($ok + count($ko)) . "\n" . implode("\n", $ko) . "\n");
    exit(1);
}
echo "PASS: $ok recipe label operator checks\n";
