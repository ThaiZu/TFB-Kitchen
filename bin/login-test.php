<?php
/** La connexion de la tablette : une seule carte par réponse, l'erreur sous le bon champ, le magasin et l'identifiant gardés. */
require __DIR__ . '/../vendor/autoload.php';
$_SERVER['SERVER_NAME'] = 'localhost'; $_SERVER['REQUEST_URI'] = '/kitchen/auth'; $_GET['url'] = 'auth';
foreach (['JWT_SECRET', 'JWT_ISSUER', 'JWT_ACCESS_TOKEN_EXPIRY', 'JWT_REFRESH_TOKEN_EXPIRY', 'DEFAULT_COUNTRY', 'CURRENCY', 'CURRENCY_SYMBOL', 'APP_NAME', 'APP_DESC'] as $key) $_ENV[$key] = getenv($key) ?: '';
require __DIR__ . '/../config/app.php';
require __DIR__ . '/../src/core/Support/functions.php';

use App\Kitchen\app\Http\Controllers\Auth\AuthController;
use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\app\Services\Auth\{AuthGuard, AuthService};
use App\Kitchen\app\Services\Shop\ShopService;
use App\Kitchen\core\Support\GlobalRegistry;

$checks = 0;
$expect = static function (bool $condition, string $message) use (&$checks): void { ++$checks; if (!$condition) throw new RuntimeException($message); };
$auth = new class extends AuthService { public int $calls = 0; public function __construct() {} public function login($data) { ++$this->calls; return false; } };
$guard = new class extends AuthGuard { public function __construct() {} public function ensureAccessToken(): bool { return false; } };
$shops = new class extends ShopService { public function __construct() {} public function getAll(): array { return array_map(fn($id) => new class($id) { public function __construct(private int $id) {} public function getId() { return $this->id; } public function getRepresentativeName() { return 'Magasin <' . $this->id . '>'; } }, [1, 2]); } };
$page = static function (array $post) use ($auth, $guard, $shops): DOMXPath {
    $_POST = $post; $_SERVER['REQUEST_METHOD'] = $post ? 'POST' : 'GET';
    ob_start(); (new AuthController($auth, $guard, $shops))->index(); $html = (string)ob_get_clean();
    $dom = new DOMDocument(); @$dom->loadHTML('<?xml encoding="UTF-8">' . $html);
    return new DOMXPath($dom);
};
foreach (['fr', 'nl', 'en', 'it', 'pl'] as $language) {
    GlobalRegistry::set('lang_code', $language);
    $text = loadTranslations('page', $language, 'auth');
    $blank = $page([]);
    $expect($blank->query('//form')->length === 1 && $blank->query('//*[@aria-invalid] | //*[@role="alert"]')->length === 0, "$language: a clean first screen");
    $expect($blank->query('//button[contains(@class,"k-btn-p")]')->length === 1, "$language: one main button");
    $expect($blank->query('//button[contains(@class,"auth-eye")][@aria-label!=""][@aria-pressed="false"]')->length === 1, "$language: the eye is named for screen readers");

    $auth->calls = 0;
    foreach (['shop' => ['shop_id' => '', 'login' => 'demo', 'password' => 'x'], 'login' => ['shop_id' => '2', 'login' => '', 'password' => 'x'], 'password' => ['shop_id' => '2', 'login' => 'demo', 'password' => '']] as $field => $post) {
        $x = $page($post);
        $expect($x->query('//form')->length === 1, "$language/$field: the page is written once");
        $bad = $x->query('//*[@aria-invalid="true"]');
        $expect($bad->length === 1 && $bad->item(0)->getAttribute('id') === $field && $bad->item(0)->hasAttribute('autofocus'), "$language/$field: only this field is wrong, and it gets the cursor");
        $under = $x->query('//*[@id="' . $bad->item(0)->getAttribute('aria-describedby') . '"]');
        $expect($under->length === 1 && trim($under->item(0)->textContent) === $text["error_{$field}_required"], "$language/$field: its message, translated, sits under it");
        $expect($x->query('//input[@id="login"]')->item(0)->getAttribute('value') === $post['login'], "$language/$field: login kept");
        $chosen = $x->query('//select[@id="shop"]/option[@selected]');
        $expect($post['shop_id'] === '' ? $chosen->length === 0 : $chosen->length === 1 && $chosen->item(0)->getAttribute('value') === '2', "$language/$field: shop kept");
        $expect($x->query('//input[@id="password"]')->item(0)->getAttribute('value') === '', "$language/$field: password never sent back");
    }
    $expect($auth->calls === 0, "$language: an incomplete form never tries to log in");
    $x = $page(['shop_id' => '2', 'login' => 'demo', 'password' => 'x']);
    $expect($auth->calls === 1 && $x->query('//form')->length === 1 && trim($x->query('//*[@role="alert"]')->item(0)?->textContent ?? '') === $text['error_invalid_credentials'], "$language: refused login says who to ask, once");

    $_POST = []; ob_start(); (new Controller())->view('errors/404'); $lost = (string)ob_get_clean();
    $dom = new DOMDocument(); @$dom->loadHTML('<?xml encoding="UTF-8">' . $lost); $x = new DOMXPath($dom);
    $expect($x->query('//a | //button')->length === 1 && $x->query('//a[contains(@class,"k-btn-p")][@href="' . ROOT . '/dashboard"]')->length === 1, "$language: a lost page has one way out");
}
echo "$checks login checks OK\n";
