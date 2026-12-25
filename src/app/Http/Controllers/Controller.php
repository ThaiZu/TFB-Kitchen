<?php

namespace App\Kitchen\app\Http\Controllers;


use App\Kitchen\core\Exceptions\DataNotFoundException;
use App\Kitchen\core\Exceptions\ProtectedResourceException;
use App\Kitchen\core\Support\DeviceMode;
use App\Kitchen\core\Support\GlobalRegistry;
use App\Kitchen\core\Support\ShiftSession;
use App\Kitchen\core\Twig\AppExtension;
use App\Kitchen\core\Twig\KitExtension;
use Exception;
use ReflectionClass;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Twig\Environment;
use Twig\Extension\DebugExtension;
use Twig\Loader\FilesystemLoader;

class Controller
{
    public $errors = []; // krytyczne błędy, blokują działanie
    public $information = []; // informacje niezwiązane bezpośrednio z akcją
    public $warnings = []; // błędy operacji, nie blokują GUI
    public $successes = []; // sukcesy operacji
    public $ignored_messages = [];

    /**
     * Bezpieczne pobieranie danych z serwisu z obsługą wyjątków.
     * @param callable $callback - Funkcja zwracająca dane.
     * @param array &$errors - Tablica błędów do zapisu komunikatów.
     * @param mixed $default - Wartość domyślna w przypadku błędu (np. pusta tablica).
     * @return mixed - Zwraca wynik funkcji lub wartość domyślną.
     */
    protected function safeFetch(callable $callback, array &$errors, mixed $params = null, $default = []) {
        try {
            if ($params === null) {
                return call_user_func($callback);
            } elseif (is_array($params)) {
                return call_user_func_array($callback, $params);
            } else {
                return call_user_func($callback, $params);
            }
        } catch (DataNotFoundException $e) {
            $errors[] = $e->getMessage();
            return $default;
        } catch (ProtectedResourceException $e) {
            $errors[] = $e->getMessage();
            return $default;
        } catch (Exception $e) {
            $errors[] = $this->unexpected($e);
            error_log($e->getMessage());
            return $default;
        } catch (\Throwable $e) {
            // Une TypeError n'est pas une Exception : elle passait à travers ce
            // filet et emportait la page entière, alors que safeFetch existe
            // précisément pour qu'un panneau en panne n'en emporte pas d'autres.
            // C'est ainsi que « Nouvelle réclamation » rendait un 500 muet.
            // L'erreur reste journalisée — on cesse seulement de la laisser
            // remonter jusqu'à l'écran.
            $errors[] = $this->unexpected($e);
            error_log($e->getMessage());
            return $default;
        }
    }

    public function view($name, $data = [])
    {
        $reflector = new ReflectionClass($this);
        $namespace = $reflector->getNamespaceName();

        $baseViewPath =  __DIR__ . "/../../../app/";
        if (strpos($namespace, 'App\\Kitchen\\app\\Http\\Controllers') !== false) {
            $baseViewPath .= "Views/";
        }

        $moduleName = "login";
        $splittedPathElems = explode("/", $name);
        //nazwą modułu jest katalog w którym znajdują się pliki otwierane przez Controller/view
        if(isset($splittedPathElems[0])){
            $moduleName = $splittedPathElems[0];
        }

        $langCode = GlobalRegistry::get('lang_code');

        $globalTranslations = loadTranslations('page', $langCode, 'page_components');
        $moduleTranslations = loadTranslations('page', $langCode, $moduleName);

        $data['translations'] = array_merge($globalTranslations, $moduleTranslations);
        $data['lang_code'] = $langCode;

        $data['errors'] = $this->errors;
        $data['information'] = $this->information;
        $data['warnings'] = $this->warnings;
        $data['successes'] = $this->successes;

        $data['ROOT'] = ROOT;
        $data['shared_files_url'] = SHARED_FILES_URL;
        // Toutes les pages portent la version servie : c'est ce qui permet de
        // distinguer « la fonctionnalité n'y est pas » de « le navigateur
        // montre une page d'hier ».
        $data['app_build'] = APP_BUILD;
        // Content-based URL invalidates the service worker's cached stylesheet.
        $themeFile = __DIR__ . '/../../../../public/assets/css/atelier-theme.css';
        $data['atelier_theme_version'] = substr(hash_file('sha256', $themeFile), 0, 16);
        if($name==='knowledge/product/overview'){
            foreach(['css','js'] as $extension)$data['knowledge_'.$extension.'_version']=substr(hash_file('sha256',__DIR__.'/../../../../public/assets/'.$extension.'/knowledge-products.'.$extension),0,16);
        }
        $data['current_path'] = '/' . trim($_GET['url'] ?? '', '/');

        // Le module Vente n'est servi que sur le serveur de test (core/Support/VenteGate).
        $data['vente_available'] = \App\Kitchen\core\Support\VenteGate::open();
        if ($data['vente_available']) {
            $data['translations'] = array_merge($data['translations'], loadTranslations('page', $langCode, 'vente_shell'));
        }
        $data['app_module'] = \App\Kitchen\core\Support\AppModule::forPath($data['current_path']);
        // Production dit « vous », Vente dit « tu » : ici, les phrases des pages communes redites en « tu ». Les autres langues n'en ont pas besoin.
        if ($data['app_module'] === \App\Kitchen\core\Support\AppModule::VENTE && in_array($langCode, ['fr', 'nl'], true)) {
            $data['translations'] = array_merge($data['translations'], loadTranslations('page', $langCode, 'vente_tu'));
        }
        $data['sections'] = \App\Kitchen\core\Support\Sections::for($data['app_module'], $data['current_path'], $data['translations']);
        if ($data['vente_available']) {
            foreach (['css' => 'css/vente.css', 'orders' => 'css/orders-range.css', 'js' => 'js/vente.js', 'shell' => 'js/vente-shell.js'] as $key => $file) {
                $data['vente_assets'][$key] = substr(hash_file('sha256', __DIR__ . '/../../../../public/assets/' . $file), 0, 16);
            }
        }

        // Le mode de la tablette décide de la navigation, donc de toutes les
        // pages : il est exposé ici, au seul endroit par où passent toutes les
        // vues, plutôt que répété dans chaque contrôleur. Voir
        // core/Support/DeviceMode et docs/MODE_TABLETTE.md.
        $mode  = DeviceMode::current();
        $rules = DeviceMode::rules();
        $shopId = (int)(GlobalRegistry::get('user')['shop_id'] ?? 0);
        $data['device_session_active'] = $shopId > 0 && (int)(GlobalRegistry::get('user')['device_id'] ?? 0) > 0;
        $data['session_script_version'] = substr(hash_file('sha256', __DIR__.'/../../../../public/assets/js/kitchen-session.js'), 0, 16);
        $data['production_sector_id'] = \App\Kitchen\core\Support\ProductionSector::current($shopId);
        $data['production_sector_name']=\App\Kitchen\core\Support\ProductionSector::name($shopId);
        // Dans Vente, aucun bouton ne montre l'atelier : il ne doit donc pas filtrer les produits en cachette.
        if ($data['app_module'] === \App\Kitchen\core\Support\AppModule::VENTE) {
            $data['production_sector_id'] = $data['production_sector_name'] = null;
        }
        $shopDate = \App\Kitchen\core\Support\ShopClock::today($shopId);
        $shift = $shopDate !== null ? ShiftSession::current($shopId, $shopDate) : null;

        // Ces valeurs sont des DÉFAUTS, pas des surcharges : un contrôleur qui
        // a déjà tranché garde son verdict. Sans cette règle, l'écran WebShop
        // ne pouvait pas dire « jeton révoqué » — le calcul générique, qui ne
        // connaît que les cookies, écrasait sa réponse par « non configuré ».
        $defaults = [
            'device_mode' => $mode,
            'nav_keys'    => $rules->navKeys($mode),
            'tab_keys'    => $rules->tabKeys($mode),
            'mode_home'   => $data['app_module'] === \App\Kitchen\core\Support\AppModule::VENTE ? \App\Kitchen\core\Support\AppModule::HOMES['vente'] : $rules->home($mode),
            // Tożsamość wykonawcy checklist jest niezależna od konta urządzenia.
            // Każda strona pokazuje ten sam stan, aby nie podpisać zadania pod
            // cudzym nazwiskiem po przejściu między modułami.
            'checklist_identity' => $shift ? [
                'id' => (int)$shift['id'],
                'name' => (string)$shift['name'],
                'opened_at' => (int)$shift['opened_at'],
                'max_end_at' => (int)$shift['opened_at'] + \App\Kitchen\app\Services\Checklist\ShiftService::MAX_S,
                'initials' => ShiftSession::rules()->initials((string)$shift['name']),
            ] : null,
            // La vue courante d'un module à onglets internes : la barre du bas
            // en a besoin pour savoir lequel de ses trois onglets est actif,
            // tous trois pointant sur le même chemin.
            'current_view' => $_GET['view'] ?? '',
            // Le menu doit savoir si l'entrée WebShop mène quelque part avant
            // de l'afficher : une entrée qui ouvre une page d'erreur est une
            // entrée morte, et le brief n'en veut aucune.
            'webshop_blocker' => $rules->webshopBlocker(
                DeviceMode::webshopBase(),
                DeviceMode::webshopToken()
            ),
        ];
        foreach ($defaults as $key => $value) {
            if (!array_key_exists($key, $data)) {
                $data[$key] = $value;
            }
        }

        /* ── Les routes que le back doit encore servir ──
           Une LISTE, pas une valeur : un écran peut manquer de deux choses à la
           fois — la configuration des modes ET la liste des employés — et n'en
           nommer qu'une enverrait corriger la moins importante, puis revenir.

           C'est le seul champ que la coque CUMULE au lieu de laisser au
           contrôleur : les deux savent chacun une partie, aucun ne sait tout. */
        $manque = $data['missing_api'] ?? [];
        $manque = is_array($manque) ? $manque : [$manque];
        $manque[] = $rules->missingApi();
        $data['missing_api'] = array_values(array_unique(array_filter($manque)));

        // Jeśli istnieje plik .twig, renderuj przez Twig
        $twigTemplate = $name . ".twig";
        if (file_exists($baseViewPath . $twigTemplate)) {
            $this->render($baseViewPath, $twigTemplate, $data);
            return;
        } else {
            $this->render($baseViewPath, "errors/404.twig", $data);
        }
    }

    private function render($baseViewPath, $twigTemplate, $data)
    {
        $loader = new FilesystemLoader($baseViewPath);
        $twig = new Environment($loader, [
            'cache' => false, // Możesz zmienić na ścieżkę do cache w produkcji
            'autoescape' => 'html',
            // Le mode debug de Twig suit celui de l'application. Allumé en dur,
            // il exposait la trace complète du gabarit à la moindre erreur, sur
            // l'écran du magasin.
            'debug' => DEBUG,
        ]);

        $twig->addExtension(new DebugExtension());
        $twig->addExtension(new AppExtension($_POST));
        $twig->addExtension(new KitExtension((string)GlobalRegistry::get('lang_code'), \App\Kitchen\core\Support\ShopClock::today((int)(GlobalRegistry::get('user')['shop_id'] ?? 0))));
        echo $twig->render($twigTemplate, $data);
    }

    protected function getJson(Request $request): array
    {
        return json_decode($request->getContent(), true) ?? [];
    }

    /** Sur le serveur de test, une phrase dans la langue choisie ; ailleurs, le texte d'origine. */
    private function unexpected(\Throwable $e): string
    {
        $text = \App\Kitchen\core\Support\VenteGate::open()
            ? (loadTranslations('page', (string)GlobalRegistry::get('lang_code'), 'vente_shell')['vt_partial'] ?? '') : '';
        return $text !== '' ? $text : "Nieoczekiwany błąd: " . $e->getMessage();
    }

    protected function json($data, int $status = 200): JsonResponse
    {
        return new JsonResponse($data, $status);
    }
}
