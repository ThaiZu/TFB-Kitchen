<?php
/* Le planning : ce qui sort de la fiche d'un employé, les dates, et ce qui part à l'API pour chaque changement.
   Écrit aussi les pages du test navigateur (KITCHEN_PLANNING_FIXTURE_DIR). */
$_SERVER += ['SERVER_NAME' => 'localhost', 'REQUEST_METHOD' => 'GET', 'REQUEST_URI' => '/kitchen/planning'];
require __DIR__ . '/../vendor/autoload.php';
foreach (['JWT_SECRET', 'JWT_ISSUER', 'JWT_ACCESS_TOKEN_EXPIRY', 'JWT_REFRESH_TOKEN_EXPIRY', 'DEFAULT_COUNTRY', 'CURRENCY', 'CURRENCY_SYMBOL', 'APP_NAME', 'APP_DESC'] as $key) $_ENV[$key] = getenv($key) ?: 'test';
require __DIR__ . '/../config/app.php';
require __DIR__ . '/../src/core/Support/functions.php';
$container = require __DIR__ . '/../src/core/Container/Container.php';

use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\app\Http\Controllers\Staff\PlanningController;
use App\Kitchen\app\Repositories\Staff\StaffRepository;
use App\Kitchen\app\Services\Staff\PlanningService;
use App\Kitchen\core\Http\ApiClient;
use App\Kitchen\core\Support\GlobalRegistry;
use App\Kitchen\core\Support\ShiftSession;
use App\Kitchen\core\Support\ShopClock;

$checks = 0;
$check = static function (bool $ok, string $label) use (&$checks): void { ++$checks; if (!$ok) throw new RuntimeException($label); };
$equal = static function (mixed $got, mixed $want, string $label) use ($check): void {
    $check($got === $want, $label . "\n  got  " . json_encode($got, JSON_UNESCAPED_UNICODE) . "\n  want " . json_encode($want, JSON_UNESCAPED_UNICODE));
};
$api = new class extends ApiClient {
    public array $writes = [];
    public array $reads = [];
    public array $answer = ['success' => true];
    public array $down = [];
    public array $days = [];
    public array $team = [];
    public function __construct() {}
    public function get($endpoint, $decode_json = true) { return ['success' => true, 'data' => ['shop_id' => 2, 'today' => '2026-12-28']]; }
    public function getMany(array $endpoints, int $concurrency = 8): array
    {
        $this->reads[] = $endpoints; $out = [];
        foreach ($endpoints as $key => $path) $out[$key] = in_array($key, $this->down, true) ? ['success' => false, 'code' => 500] : ['success' => true, 'data' => $key === 'team' ? $this->team : ($this->days[$key] ?? [])];
        return $out;
    }
    public function post($endpoint, $data) { $this->writes[] = ['POST', $endpoint, $data]; return $this->answer; }
    public function patch($endpoint, $data) { $this->writes[] = ['PATCH', $endpoint, $data]; return $this->answer; }
    public function delete($endpoint) { $this->writes[] = ['DELETE', $endpoint]; return $this->answer; }
};
$row = static fn (int $id, int $who, string $name, string $start, string $end, string $date = '2026-12-28', int $shop = 2): array =>
    ['id_schedule' => $id, 'id_employee' => $who, 'name' => $name, 'surname' => '', 'start_hour' => $start, 'end_hour' => $end, 'work_date' => $date, 'id_shop' => $shop];
$member = static fn (int $id, string $name, ?string $role, array $more = []): array => $more + ['id' => $id, 'id_shop' => 2, 'name' => $name, 'surname' => '', 'active' => 1,
    'pin' => '4821', 'money_per_hour' => 15.75, 'phone' => '0470000000', 'employment_type' => 'cdi', 'positions' => $role === null ? [] : [['id' => 1, 'name' => $role]], 'workstations' => $role === null ? [['id' => 4, 'name' => 'Caisse']] : []];
$api->days = [
    '2026-12-28' => [$row(12, 3, 'Karim', '12:00:00', '19:00:00'), $row(11, 1, 'Sofia', '06:30:00', '14:30:00'), $row(13, 5, 'Ines', '16:00:00', '23:59:59'),
        $row(90, 1, 'Sofia', '08:00:00', '10:00:00', '2026-12-29'), $row(91, 1, 'Sofia', '15:00:00', '16:00:00', '2026-12-28', 9), $row(92, 4, 'Mia', '22:00:00', '02:00:00'), 'broken'],
    '2026-12-29' => [$row(21, 1, 'Sofia', '06:30:00', '14:30:00', '2026-12-29')],
];
$api->team = [$member(1, 'Sofia', 'Boulangerie'), $member(2, 'Lucas', 'Comptoir'), $member(3, 'Karim', 'Comptoir'), $member(4, 'Mia', null), $member(5, 'Ines', 'Pâtisserie'),
    $member(6, 'Partie', 'Comptoir', ['active' => 0]), $member(7, 'Effacée', 'Comptoir', ['soft_delete' => 1]), $member(8, 'Ailleurs', 'Comptoir', ['id_shop' => 9]), $member(9, 'Nora </script><b>', 'Pâtisserie')];
GlobalRegistry::set('user', ['shop_id' => 2, 'device_id' => 7]);
ShopClock::initialize($api);
$service = new PlanningService(new StaffRepository($api));

// ── La lecture ──
$week = $service->week(null);
$equal([$week['available'], $week['has_shift'], $week['today'], $week['week'], $week['previous'], $week['next']], [true, false, '2026-12-28', '2026-12-28', '2026-12-21', '2027-01-04'], 'This week, from Monday');
$equal(array_column($week['days'], 'date'), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'], 'Seven days over the new year');
$equal(count($api->reads), 1, 'One batch of reads');
$equal($week['days'][0]['shifts'], [
    ['id' => 11, 'employee' => 1, 'name' => 'Sofia', 'start' => '06:30', 'end' => '14:30', 'night' => false],
    ['id' => 12, 'employee' => 3, 'name' => 'Karim', 'start' => '12:00', 'end' => '19:00', 'night' => false],
    ['id' => 13, 'employee' => 5, 'name' => 'Ines', 'start' => '16:00', 'end' => '24:00', 'night' => false],
    ['id' => 92, 'employee' => 4, 'name' => 'Mia', 'start' => '22:00', 'end' => '02:00', 'night' => true],
], 'By hour, this day and this shop only, midnight and nights kept');
$equal(array_column($week['people'], 'name'), ['Effacée', 'Ines', 'Karim', 'Lucas', 'Mia', 'Nora </script><b>', 'Partie', 'Sofia'], 'The team of the shop');
$equal(array_column(array_filter($week['people'], static fn ($p) => !$p['active']), 'name'), ['Effacée', 'Partie'], 'Who left is not offered');
foreach ($week['people'] as $p) $equal(array_keys($p), ['id', 'name', 'role', 'active'], 'Nothing else of the record');
$equal(array_column($week['people'], 'role', 'id')[4], 'Caisse', 'The workstation when there is no position');
foreach (['4821', '15.75', '0470000000', 'cdi'] as $secret) $check(!str_contains(json_encode($week), $secret), "Never sent to the page: $secret");
$equal($service->week('2027-01-06')['week'], '2027-01-04', 'Any day opens its week');
foreach (['2026-02-30', 'demain', '2020-01-01', '2030-01-01', "2026-12-28\n"] as $bad) $equal($service->week($bad)['week'], '2026-12-28', 'A date out of reach opens this week');
$equal([$service->week('2026-11-27')['previous'], $service->week('2027-04-27')['next']], [null, null], 'The ends of the planning');
$api->down = ['2026-12-29', 'team'];
$partial = $service->week(null);
$equal([$partial['available'], $partial['days'][1]['shifts']], [true, null], 'A day that does not answer is not an empty day');

// ── La fiche de l'équipe est refusée à la tablette : les personnes viennent du planning des quatre dernières semaines ──
$api->down = ['team']; $api->reads = [];
$api->days['2026-12-01'] = [$row(70, 2, 'Lucas', '12:00:00', '19:00:00', '2026-12-01'), $row(71, 1, 'Sofia', '06:30:00', '14:30:00', '2026-12-01'), $row(72, 77, 'Ailleurs', '06:30:00', '14:30:00', '2026-12-01', 9)];
$api->days['2026-11-30'] = [$row(60, 66, 'Ancienne', '12:00:00', '19:00:00', '2026-11-30')];
$refused = $service->week(null);
$equal($refused['people'], array_map(static fn (int $id, string $name): array => ['id' => $id, 'name' => $name, 'role' => '', 'active' => true], [5, 3, 2, 4, 1], ['Ines', 'Karim', 'Lucas', 'Mia', 'Sofia']), 'Each person once, this shop only, four weeks and no more');
$equal([$refused['recent'], $week['recent'], count($api->reads), count($api->reads[1])], [true, false, 2, 28], 'One more batch, only when refused');
$api->reads = [];
$equal([$service->week(null, false)['people'], count($api->reads)], [null, 1], 'Not read again when the page has them');
$api->down = array_column($week['days'], 'date');
$equal($service->week(null)['available'], false, 'No answer at all');
$api->down = [];

// ── L'écriture ──
$add = ['date' => '2026-12-28', 'employee' => 2, 'start' => '12:00', 'end' => '19:00'];
$change = ['date' => '2026-12-28', 'id' => 11, 'start' => '07:00', 'end' => '14:30', 'was_start' => '06:30', 'was_end' => '14:30'];
$remove = ['date' => '2026-12-28', 'id' => 11, 'was_start' => '06:30', 'was_end' => '14:30'];
foreach (['add' => $add, 'change' => $change, 'remove' => $remove] as $operation => $input) $equal($service->command($operation, $input), ['success' => false, 'reason' => 'shift_required'], "$operation needs a code");
$_COOKIE[ShiftSession::COOKIE] = ShiftSession::rules()->sign(8, 'Employee', time(), time(), JWT_SECRET_KEY, 2, '2026-12-27');
$equal($service->command('add', $add)['reason'], 'shift_required', "Yesterday's code is over");
$_COOKIE[ShiftSession::COOKIE] = ShiftSession::rules()->sign(8, 'Employee', time(), time(), JWT_SECRET_KEY, 2, '2026-12-28');
$check($service->week(null)['has_shift'], 'Signed in');
$equal($api->writes, [], 'Nothing was written');
$run = static function (string $operation, array $input) use ($service, $api): array { $api->writes = []; return [$service->command($operation, $input), $api->writes]; };
$equal($run('add', $add), [['success' => true], [['POST', '/schedule', ['id_employee' => 2, 'work_date' => '2026-12-28', 'start_hour' => '12:00:00', 'end_hour' => '19:00:00']]]], 'Add');
$equal($run('add', ['end' => '24:00'] + $add)[1][0][2]['end_hour'], '23:59:59', 'Midnight as the API writes it');
$equal($run('change', $change), [['success' => true], [['PATCH', '/schedule/11', ['start_hour' => '07:00:00', 'end_hour' => '14:30:00']]]], 'Change');
$equal($run('remove', $remove), [['success' => true], [['DELETE', '/schedule/11']]], 'Remove');
foreach ([['start' => '19:00', 'end' => '12:00'], ['start' => '12:00', 'end' => '12:00'], ['start' => '12:03'], ['start' => '25:00'], ['start' => null], ['start' => ['12:00']], ['end' => '24:05'], ['employee' => '2'], ['employee' => 0],
    ['date' => '2026-02-30'], ['date' => '2020-01-01'], ['date' => '2030-01-01'], ['date' => null]] as $bad) $equal($run('add', $bad + $add), [['success' => false, 'reason' => 'invalid'], []], 'Refused before the API: ' . json_encode($bad));
foreach ([6, 7, 8, 404] as $who) $equal($run('add', ['employee' => $who] + $add), [['success' => false, 'reason' => 'changed'], []], "Not in the team: $who");
$equal($run('add', ['employee' => 3, 'start' => '18:00', 'end' => '20:00'] + $add), [['success' => false, 'reason' => 'overlap', 'from' => '12:00', 'to' => '19:00'], []], 'Never twice at the same time');
$equal($run('add', ['employee' => 4, 'start' => '21:00', 'end' => '23:00'] + $add)[0]['reason'], 'overlap', 'A night counts until midnight');
$equal($run('add', ['employee' => 3, 'start' => '19:00', 'end' => '20:00'] + $add)[0], ['success' => true], 'One after the other is fine');
$equal($run('add', ['employee' => 3] + $add), [['success' => true], []], 'The same request twice adds one shift');
$equal($run('change', ['start' => '06:30'] + $change), [['success' => true], []], 'The same hours write nothing');
$equal($run('change', ['was_start' => '06:00'] + $change), [['success' => false, 'reason' => 'changed'], []], 'Hours changed by someone else are not overwritten');
$equal($run('remove', ['was_end' => '15:00'] + $remove), [['success' => false, 'reason' => 'changed'], []], 'Nor removed');
foreach ([90, 91, 999] as $id) $equal($run('change', ['id' => $id] + $change), [['success' => false, 'reason' => 'changed'], []], "Not a shift of this day and shop: $id");
$equal($run('remove', ['id' => 999] + $remove), [['success' => true], []], 'Already removed');
$api->days['2026-12-28'][] = $row(14, 1, 'Sofia', '15:00:00', '18:00:00');
$equal($run('change', ['end' => '15:30'] + $change)[0], ['success' => false, 'reason' => 'overlap', 'from' => '15:00', 'to' => '18:00'], 'A change cannot run into the next shift');
array_pop($api->days['2026-12-28']);
foreach ([[401, 'refused'], [403, 'refused'], [404, 'changed'], [409, 'changed'], [422, 'invalid'], [500, 'unavailable'], [0, 'unavailable']] as [$code, $reason]) {
    $api->answer = ['success' => false, 'code' => $code];
    $equal($run('add', $add)[0], ['success' => false, 'reason' => $reason], "API $code");
}
$api->answer = ['success' => false, 'code' => 403, 'description' => 'KITCHEN_SHIFT_EXPIRED'];
$equal($run('add', $add)[0]['reason'], 'shift_required', 'The API ended the service');
$api->answer = ['success' => true];
$api->down = ['team'];
$equal($run('add', $add), [['success' => true], [['POST', '/schedule', ['id_employee' => 2, 'work_date' => '2026-12-28', 'start_hour' => '12:00:00', 'end_hour' => '19:00:00']]]], 'Added without the team list');
foreach ([66, 77, 404] as $who) $equal($run('add', ['employee' => $who] + $add), [['success' => false, 'reason' => 'changed'], []], "Not on the recent schedule: $who");
$equal($run('change', $change)[0], ['success' => true], 'A change does not need the team');
$api->down = ['2026-12-28']; $equal($run('change', $change), [['success' => false, 'reason' => 'unavailable'], []], 'No write on a day that cannot be read'); $api->down = [];

// ── Les adresses et la page ──
$routes = FastRoute\simpleDispatcher(require __DIR__ . '/../src/core/Bootstrap/Routes/PlanningRoutes.php');
foreach ([['GET', '/planning'], ['GET', '/planning/week'], ['POST', '/planning/add'], ['POST', '/planning/change'], ['POST', '/planning/remove']] as [$method, $path]) $equal($routes->dispatch($method, $path)[0], FastRoute\Dispatcher::FOUND, "$method $path");
$equal($routes->dispatch('POST', '/planning/other')[0], FastRoute\Dispatcher::NOT_FOUND, 'No other operation');
$check($container->get(PlanningController::class) instanceof PlanningController, 'Built by the container');

$dir = getenv('KITCHEN_PLANNING_FIXTURE_DIR') ?: sys_get_temp_dir() . '/kitchen-planning';
if (!is_dir($dir)) mkdir($dir, 0777, true);
$page = static function (string $lang, array $data) use ($container): string {
    GlobalRegistry::set('lang_code', $lang); $_GET['url'] = 'planning';
    ob_start(); $container->get(Controller::class)->view('planning/index', $data);
    return ob_get_clean();
};
$keys = null;
foreach (['fr', 'nl', 'en', 'it', 'pl'] as $lang) {
    $t = json_decode(file_get_contents(__DIR__ . "/../src/core/I18n/translations/page/$lang/planning.json"), true, 512, JSON_THROW_ON_ERROR);
    $keys ??= array_keys($t); $equal(array_keys($t), $keys, "Same texts in $lang");
    foreach ($t as $key => $text) $check(trim($text) !== '', "Empty $key in $lang");
    $html = $page($lang, $service->week(null));
    $check(substr_count($html, '<h1') === 1 && str_contains($html, 'id="pnAdd"') && !str_contains($html, 'Nora </script>'), "Page in $lang");
    file_put_contents("$dir/$lang.html", $html);
}
file_put_contents("$dir/recent.html", $page('fr', ['has_shift' => true] + $refused));
$closed = $page('fr', ['has_shift' => false] + $service->week(null));
$check(!str_contains($closed, 'id="pnAdd"') && preg_match('/pn-foot">.*data-shift-action="login"/s', $closed) === 1, 'Without a code: read, and sign in');
file_put_contents("$dir/closed.html", $closed);
$check(str_contains($page('fr', ['available' => false, 'has_shift' => false]), 'Le planning ne répond pas.'), 'Says when it does not answer');
echo "Planning: $checks checks passed\n";
