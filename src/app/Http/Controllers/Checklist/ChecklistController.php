<?php

namespace App\Kitchen\app\Http\Controllers\Checklist;

use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\app\Services\Checklist\ChecklistService;
use App\Kitchen\app\Services\Checklist\PhotoGuideService;
use App\Kitchen\core\Support\ShiftSession;
use App\Kitchen\core\Support\ShopClock;

class ChecklistController extends Controller
{
    public function __construct(
        private ChecklistService $checklistService,
        private PhotoGuideService $photoGuides = new PhotoGuideService()
    ) {}

    /**
     * GET /checklists
     * Widok przeglądania checklist i postępu zadań dla bieżącego sklepu.
     */
    public function index(): void
    {
        $today = ShopClock::today($this->checklistService->shopId());
        if($today===null){$this->json(['success'=>false,'message'=>'shop_clock_unavailable'],503)->send();return;}
        $date        = $_GET['date']         ?? $today;
        $checklistId = isset($_GET['checklist_id']) ? (int)$_GET['checklist_id'] : null;


        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) || $date > $today) {
            $date = $today;
        }

        $shopId = $this->checklistService->shopId();
        // Osoba przy tablecie jest globalnym kontekstem urządzenia, nie
        // kontekstem dnia. Dzięki temu także przy odczycie dnia minionego
        // widzi wyłącznie zadania swojego position-level.
        $activeWorker = $shopId > 0 ? ShiftSession::current($shopId, $today) : null;
        // Podpis bez ponownego PIN-u pozostaje uprawnieniem wyłącznie na dziś.
        // Historyczna realizacja nadal przechodzi dotychczasową weryfikację.
        $shift = $date === $today ? $activeWorker : null;

        $checklists = $this->safeFetch(
            fn() => $this->checklistService->getChecklistsForShop($date),
            $this->errors,
            null,
            []
        );

        $progressByChecklist = [];
        $employeeMode = $activeWorker !== null;
        $employeeNoTasks = false;
        if ($activeWorker) {
            // API otrzymuje ID aktywnej osoby w ścieżce oraz oglądaną datę w
            // query stringu: /employees/{employeeId}/tasks?date={date}.
            $taskIds = $this->checklistService->getTaskIdsForEmployee((int)$activeWorker['id'], $date);
            if ($taskIds === null) {
                $this->errors[] = 'Nie można pobrać zadań przypisanych do pracownika.';
                $checklists = [];
            } else {
                $allowed = array_fill_keys($taskIds, true);
                $filtered = [];
                foreach ($checklists as $checklist) {
                    $id = (int)($checklist['id'] ?? 0);
                    if ($id <= 0) {
                        continue;
                    }
                    $details = $this->safeFetch(
                        fn() => $this->checklistService->getChecklistProgress($id, $date),
                        $this->errors,
                        null,
                        []
                    );
                    $details = $this->filterProgress($details, $allowed);
                    if (($details['tasks'] ?? []) === []) {
                        continue;
                    }
                    $progressByChecklist[$id] = $details;
                    $checklist['tasks_total'] = (int)($details['summary']['total'] ?? 0);
                    $checklist['tasks_done'] = (int)($details['summary']['done'] ?? 0);
                    $filtered[] = $checklist;
                }
                $checklists = $filtered;
                $employeeNoTasks = $checklists === [];
            }
        }

        // Entry always shows the pending checklist overview; selection is explicit.
        $autoFocus = false;
        if ($checklistId !== null && !$this->containsChecklist($checklists, $checklistId)) {
            $checklistId = null;
        }
        if ($checklistId === null) {
            $checklists = array_values(array_filter($checklists, static fn(array $cl): bool =>
                (int) ($cl['tasks_total'] ?? 0) > (int) ($cl['tasks_done'] ?? 0)
            ));
        }

        $progress = null;
        if ($checklistId && !empty($checklists)) {
            $progress = $progressByChecklist[$checklistId] ?? $this->safeFetch(
                fn() => $this->checklistService->getChecklistProgress($checklistId, $date),
                $this->errors,
                null,
                []
            );
        }

        // Qui peut signer, CE jour-là. On demande le planning de la date
        // consultée et pas celui d'aujourd'hui : une checklist se relit pour
        // hier, et c'est l'équipe d'hier qui doit y figurer.
        $employees = $this->safeFetch(
            fn() => $this->checklistService->getEmployeesForShop($date),
            $this->errors,
            null,
            []
        );
        $roster = $this->checklistService->roster($employees);

        $this->view('checklist/index', [
            'shift'                 => $shift ? [
                'name'      => $shift['name'],
                'initials'  => ShiftSession::rules()->initials($shift['name']),
                'remaining' => ShiftSession::rules()->remaining($shift, time()),
            ] : null,
            'selected_date'         => $date,
            'selected_checklist_id' => $checklistId,
            'auto_focus'            => $autoFocus,
            // Le nom de la checklist retenue, pour que le bandeau replié dise
            // ce qu'il cache.
            'focused_name'          => $this->nameOf($checklists, $checklistId),
            'checklists'            => $checklists,
            'progress'              => $progress,
            'today'                 => $today,
            'employees'             => $roster['list'],
            // Trois situations distinctes — voir StaffService::roster().
            'roster_mode'           => $roster['mode'],
            // La route a creer, s'il en manque une. La coque l'affiche : on ne
            // remplace plus une reponse absente par une liste plausible.
            'missing_api'           => $roster['missing'],
            'shift_entry_required'  => $date === $today && $activeWorker === null,
            'employee_mode'         => $employeeMode,
            'employee_no_tasks'     => $employeeNoTasks,
            // Le viseur des photos de contrôle qualité, par tâche (vide hors checklist qualité) — voir
            // PhotoGuideService. La boutique sert de clé au modèle que la tablette garde en attendant TF Buddy.
            'photo_guides'          => $this->photoGuides->guides(is_array($progress) ? $progress : null),
            'shop_id'               => $shopId,
        ]);
    }

    private function filterProgress(array $progress, array $allowedTaskIds): array
    {
        if (!isset($progress['tasks']) || !is_array($progress['tasks'])) {
            return $progress;
        }

        $progress['tasks'] = array_values(array_filter(
            $progress['tasks'],
            static fn(array $task): bool => isset($allowedTaskIds[(int)($task['task_id'] ?? 0)])
        ));
        $total = count($progress['tasks']);
        $done = count(array_filter($progress['tasks'], static fn(array $task): bool => ($task['status'] ?? '') === 'DONE'));
        $progress['summary'] = ['total' => $total, 'done' => $done, 'not_done' => $total - $done];

        return $progress;
    }

    private function containsChecklist(array $checklists, int $checklistId): bool
    {
        foreach ($checklists as $checklist) {
            if ((int)($checklist['id'] ?? 0) === $checklistId) {
                return true;
            }
        }

        return false;
    }

    /** Le nom d'une checklist par son identifiant, ou null. */
    private function nameOf(array $checklists, ?int $id): ?string
    {
        if (!$id) {
            return null;
        }
        foreach ($checklists as $c) {
            if (is_array($c) && (int)($c['id'] ?? 0) === $id) {
                return (string)($c['name'] ?? '') ?: null;
            }
        }

        return null;
    }

    /**
     * POST /checklists/tasks/{taskId}/complete
     * Weryfikuje PIN i oznacza zadanie jako wykonane. Zwraca JSON.
     */
    public function completeTask(string $taskId): \Symfony\Component\HttpFoundation\JsonResponse
    {
        $taskId = (int)$taskId;
        if ($taskId <= 0) {
            return $this->json(['success' => false, 'message' => 'invalid_task'], 400);
        }

        $today = ShopClock::today($this->checklistService->shopId());
        if($today===null)return $this->json(['success'=>false,'message'=>'shop_clock_unavailable'],503);
        $body  = $_POST;
        $date  = $body['date'] ?? $today;
        $note  = trim($body['note'] ?? '');
        $photo = $_FILES['photo'] ?? null;

        /* ── Faite, ou pas faite ──
           Deux issues seulement, et la liste est fermée ici : ce champ vient
           du navigateur, et un statut libre laisserait écrire n'importe quoi
           dans le relevé.

           « Non effectuée » exige une raison. Une tâche déclarée non faite
           sans explication ne dit rien à celui qui relira la checklist, et
           c'est précisément pour ce cas qu'on ouvre encore une fenêtre. */
        $taskStatus = strtoupper(trim($body['status'] ?? 'DONE'));
        if (!in_array($taskStatus, ['DONE', 'FAILED'], true)) {
            return $this->json(['success' => false, 'message' => 'invalid_status'], 400);
        }
        if ($taskStatus === 'FAILED' && $note === '') {
            return $this->json(['success' => false, 'message' => 'note_required'], 400);
        }

        /* ── Qui signe ──
           Le poste ouvert fait foi, et il vient du cookie signé par le serveur.
           On ne lit PAS l'employé envoyé par le formulaire quand un poste est
           ouvert : sinon il suffirait de changer un champ pour signer sous le
           nom d'un collègue, et la prise de poste ne protégerait rien. */
        $shopId = $this->checklistService->shopId();
        $shift = $date === $today && $shopId > 0 ? ShiftSession::current($shopId, $date) : null;

        if ($shift) {
            $employeeId = (int) $shift['id'];
            $pin        = '';
        } else {
            $employeeId = isset($body['employee_id']) ? (int) $body['employee_id'] : 0;
            $pin        = trim($body['pin'] ?? '');

            if ($employeeId <= 0) {
                return $this->json(['success' => false, 'message' => 'employee_required'], 400);
            }
            if ($pin === '') {
                return $this->json(['success' => false, 'message' => 'pin_required'], 400);
            }
        }

        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
            $date = $today;
        }

        $result = $this->checklistService->completeTask(
            $taskId, $employeeId, $pin, $date, $note, $photo, $shift !== null, $taskStatus
        );

        $stayLogged = $date === $today && !$shift && (($body['stay_logged'] ?? '') === '1');
        if (($result['success'] ?? false) && $stayLogged) {
            $verified = $this->checklistService->verifyPin($employeeId, $pin);
            if ($verified['success'] ?? false) {
                ShiftSession::open($employeeId, $verified['name'] ?? '', $shopId, $date);
                $result['stay_logged'] = true;
            }
        }

        // Une tâche validée repousse l'échéance : c'est ce qui permet
        // d'enchaîner une checklist longue sans que le poste se referme au
        // milieu. Seulement si elle a réussi — un échec n'est pas un geste.
        if ($shift && ($result['success'] ?? false)) {
            ShiftSession::touch($shift);
        }

        $status = ($result['success'] ?? false) ? 200 : (($result['message'] ?? '') === 'verification_unavailable' ? 503 : (($result['message'] ?? '') === 'pin_locked' ? 429 : 422));
        return $this->json($result, $status);
    }

    /**
     * POST /ajax/checklists/tasks/{taskId}/photo-guide — le modèle du viseur photo.
     *
     * La photo modèle, l'angle de la tablette au moment de la prise et le plan tracé dans l'éditeur (lignes et
     * zones). Tout vient du navigateur : l'angle et le plan sont bornés par PhotoGuideService, la photo est une
     * image vérifiée par son contenu. Réponses : 200 enregistré ; 501 `not_served` tant que TF Buddy n'a pas la
     * route (la tablette garde alors le modèle pour elle) ; 4xx entrée refusée ; 502 échec côté TF Buddy.
     */
    public function savePhotoGuide(string $taskId): \Symfony\Component\HttpFoundation\JsonResponse
    {
        $taskId = (int) $taskId;
        if ($taskId <= 0) {
            return $this->json(['success' => false, 'message' => 'invalid_task'], 400);
        }

        // « plan_only » : on retouche le plan d'un modèle déjà pris, sans renvoyer la photo (TF Buddy garde la sienne).
        $planOnly = ($_POST['plan_only'] ?? '') === '1';
        $photo = $_FILES['photo'] ?? null;
        $hasPhoto = is_array($photo) && ($photo['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_OK && is_file($photo['tmp_name'] ?? '');
        if (!$hasPhoto && !$planOnly) {
            return $this->json(['success' => false, 'message' => 'photo_required'], 400);
        }
        if ($hasPhoto) {
            if ((int) ($photo['size'] ?? 0) > 8 * 1024 * 1024) {
                return $this->json(['success' => false, 'message' => 'photo_too_large'], 413);
            }
            $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($photo['tmp_name']);
            if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) {
                return $this->json(['success' => false, 'message' => 'photo_invalid'], 415);
            }
            $photo['type'] = $mime;
        }

        $plan = PhotoGuideService::plan($_POST['plan'] ?? null) ?? ['v' => 1, 'traits' => []];
        $tilt = PhotoGuideService::angle($_POST['tilt'] ?? null);
        $roll = PhotoGuideService::angle($_POST['roll'] ?? null);

        $shopId = $this->checklistService->shopId();
        $today = ShopClock::today($shopId);
        $shift = $today !== null && $shopId > 0 ? ShiftSession::current($shopId, $today) : null;

        $fields = [
            'plan'        => json_encode($plan, JSON_UNESCAPED_UNICODE),
            'employee_id' => $shift ? (string) (int) $shift['id'] : '',
        ];
        if ($hasPhoto) {
            // L'angle n'a de sens qu'avec la photo prise sous cet angle.
            $fields['tilt'] = $tilt === null ? '' : (string) $tilt;
            $fields['roll'] = $roll === null ? '' : (string) $roll;
        } else {
            $fields['plan_only'] = '1';
        }
        $result = $this->checklistService->savePhotoGuide($taskId, $fields, $hasPhoto ? $photo : null);

        if ($result['success']) {
            return $this->json(['success' => true, 'plan' => $plan]);
        }

        return $this->json($result, $result['message'] === 'not_served' ? 501 : 502);
    }

    /**
     * POST /ajax/checklists/shift — prendre son poste.
     *
     * Le seul endroit où le PIN est saisi. Ensuite, toute la checklist
     * s'enchaîne.
     */
    #[Route('POST', '/ajax/checklists/shift')]
    public function openShift(): \Symfony\Component\HttpFoundation\JsonResponse
    {
        $employeeId = isset($_POST['employee_id']) ? (int) $_POST['employee_id'] : 0;
        $pin        = trim($_POST['pin'] ?? '');

        if ($employeeId <= 0 || $pin === '') {
            return $this->json(['success' => false, 'message' => 'employee_and_pin_required'], 400);
        }

        $res = $this->checklistService->verifyPin($employeeId, $pin);
        if (!($res['success'] ?? false)) {
            return $this->json($res, ($res['message'] ?? '') === 'verification_unavailable' ? 503 : (($res['message'] ?? '') === 'pin_locked' ? 429 : 422));
        }

        $date = ShopClock::today($this->checklistService->shopId());
        if($date===null)return $this->json(['success'=>false,'message'=>'shop_clock_unavailable'],503);
        if (!$this->checklistService->isScheduledEmployee($employeeId, $date)) {
            return $this->json(['success' => false, 'message' => 'employee_not_scheduled'], 422);
        }

        ShiftSession::open($employeeId, $res['name'] ?? '', $this->checklistService->shopId(), $date);
        $claims = ShiftSession::current();

        return $this->json([
            'success'   => true,
            'name'      => $res['name'] ?? '',
            'initials'  => ShiftSession::rules()->initials($res['name'] ?? ''),
            'remaining' => $claims ? ShiftSession::rules()->remaining($claims, time()) : 0,
        ]);
    }

    /** POST /ajax/checklists/shift/close — passer la main. */
    #[Route('POST', '/ajax/checklists/shift/close')]
    public function closeShift(): \Symfony\Component\HttpFoundation\JsonResponse
    {
        ShiftSession::close();

        return $this->json(['success' => true]);
    }

    /**
     * GET /ajax/tablet-worker/roster — osoby dostępne dziś przy tym tablecie.
     *
     * Sesja zmiany jest globalnym kontekstem tabletu. Lista pozostaje jednak
     * ograniczona do bieżącego grafiku, tak samo jak na ekranie checklist.
     */
    public function tabletWorkerRoster(): \Symfony\Component\HttpFoundation\JsonResponse
    {
        $date=ShopClock::today($this->checklistService->shopId());
        if($date===null)return $this->json(['success'=>false,'message'=>'shop_clock_unavailable'],503);
        $employees = $this->checklistService->getEmployeesForShop($date);
        $roster = $this->checklistService->roster($employees);

        if ($roster['mode'] === 'missing') {
            return $this->json(['success' => false, 'message' => 'employees_unavailable'], 502);
        }

        return $this->json([
            'success' => true,
            'employees' => $roster['list'],
        ]);
    }

    public function eligibleEmployees(string $taskId): \Symfony\Component\HttpFoundation\JsonResponse
    {
        $taskId = (int)$taskId;
        $date = $_GET['date'] ?? ShopClock::today($this->checklistService->shopId());
        if($date===null)return $this->json(['success'=>false,'message'=>'shop_clock_unavailable'],503);
        if ($taskId <= 0 || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
            return $this->json(['success' => false, 'message' => 'invalid_request'], 400);
        }

        $employees = $this->checklistService->getEligibleEmployeesForTask($taskId, $date);
        if ($employees === null) {
            return $this->json(['success' => false, 'message' => 'eligible_employees_unavailable'], 502);
        }

        return $this->json(['success' => true, 'employees' => $employees]);
    }
}
