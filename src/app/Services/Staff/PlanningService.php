<?php

namespace App\Kitchen\app\Services\Staff;

use App\Kitchen\app\Repositories\Staff\StaffRepository;
use App\Kitchen\core\Support\GlobalRegistry;
use App\Kitchen\core\Support\ShiftSession;
use App\Kitchen\core\Support\ShopClock;

/**
 * Le planning d'une semaine, et ses trois changements : ajouter, changer les heures, retirer.
 *
 * Les mêmes règles que le Panel (services/ShopDashboard/team.php) : d'un mois avant à quatre mois après, par pas de cinq
 * minutes, jamais deux services d'une personne en même temps. Le jour est relu avant chaque écriture : un numéro de
 * service ou d'employé reçu de la page n'est jamais cru sur parole.
 *
 * La fiche d'un employé porte son code et son salaire : seuls son nom et sa fonction sortent d'ici.
 */
class PlanningService
{
    public const STATUS = ['invalid' => 422, 'shift_required' => 403, 'refused' => 403, 'changed' => 409, 'overlap' => 409, 'unavailable' => 503];
    private const PAST = 31;
    private const AHEAD = 120;
    private const DAY = 1440;
    /** Quand la fiche de l'équipe est refusée à la tablette : qui était au planning ces jours-là. */
    private const RECENT = 28;

    public function __construct(private StaffRepository $staff) {}

    /**
     * $team : la page connaît-elle déjà l'équipe ? Alors on ne relit pas quatre semaines pour elle.
     *
     * @return array{available:bool,has_shift:bool,recent?:bool,today?:string,week?:string,previous?:?string,next?:?string,people?:?array,days?:array}
     */
    public function week(?string $from, bool $team = true): array
    {
        $shop = $this->shop();
        $today = ShopClock::today($shop);
        if ($today === null) return ['available' => false, 'has_shift' => false];
        $first = self::monday($from !== null && self::inRange($from, $today) ? $from : $today);
        $dates = array_map(static fn (int $n): string => self::plus($first, $n), range(0, 6));
        [$rows, $employees] = $this->staff->getPlanning($shop, $dates);
        $days = [];
        foreach ($dates as $date) {
            $days[] = ['date' => $date, 'open' => self::inRange($date, $today),
                'shifts' => $rows[$date] === null ? null : self::shifts($rows[$date], $shop, $date)];
        }

        $recent = $employees === null && $team ? $this->recentPeople($shop, $today) : null;

        return ['available' => array_filter($days, static fn (array $day): bool => $day['shifts'] !== null) !== [],
            'has_shift' => ShiftSession::current($shop, $today) !== null, 'today' => $today, 'week' => $first,
            'previous' => self::inRange(self::plus($first, -1), $today) ? self::plus($first, -7) : null,
            'next' => self::inRange(self::plus($first, 7), $today) ? self::plus($first, 7) : null,
            'people' => $employees === null ? $recent : self::people($employees, $shop), 'recent' => $recent !== null, 'days' => $days];
    }

    /** @return array{success:bool,reason?:string,from?:string,to?:string} */
    public function command(string $operation, array $input): array
    {
        $shop = $this->shop();
        $today = ShopClock::today($shop);
        if ($today === null) return self::no('unavailable');
        $shift = ShiftSession::current($shop, $today);
        if ($shift === null) return self::no('shift_required');

        $date = $input['date'] ?? null;
        if (!is_string($date) || !self::inRange($date, $today)) return self::no('invalid');
        $start = $end = 0;
        if ($operation !== 'remove') {
            $start = self::minutes($input['start'] ?? null);
            $end = self::minutes($input['end'] ?? null);
            if ($start === null || $end === null || $end <= $start || $start % 5 || $end % 5) return self::no('invalid');
        }
        $id = $input[$operation === 'add' ? 'employee' : 'id'] ?? null;
        if (!is_int($id) || $id < 1) return self::no('invalid');

        [$rows, $employees] = $this->staff->getPlanning($shop, [$date]);
        if ($rows[$date] === null) return self::no('unavailable');
        $people = $operation !== 'add' ? [] : ($employees === null ? $this->recentPeople($shop, $today) : self::people($employees, $shop));
        if ($people === null) return self::no('unavailable');
        $shifts = self::shifts($rows[$date], $shop, $date);
        $hours = ['start_hour' => self::hour($start), 'end_hour' => self::hour($end)];

        if ($operation === 'add') {
            $person = array_filter($people, static fn (array $p): bool => $p['id'] === $id && $p['active']);
            if ($person === []) return self::no('changed');
            // Une première demande dont la réponse s'est perdue : le service est déjà là, on ne le double pas.
            foreach ($shifts as $s) if ($s['employee'] === $id && self::same($s, $start, $end)) return $this->done($shift);
            if ($busy = self::overlap($shifts, $id, $start, $end)) return $busy;

            return $this->answer($this->staff->addShift(['id_employee' => $id, 'work_date' => $date] + $hours), $shift);
        }

        $found = array_values(array_filter($shifts, static fn (array $s): bool => $s['id'] === $id))[0] ?? null;
        if ($found === null) return $operation === 'remove' ? $this->done($shift) : self::no('changed');
        if ($operation === 'change' && self::same($found, $start, $end)) return $this->done($shift);
        // Quelqu'un d'autre a changé ces heures depuis l'affichage : l'écran relit au lieu d'écraser.
        if ($found['start'] !== ($input['was_start'] ?? null) || $found['end'] !== ($input['was_end'] ?? null)) return self::no('changed');
        if ($operation === 'remove') return $this->answer($this->staff->removeShift($id), $shift);
        if ($busy = self::overlap($shifts, $found['employee'], $start, $end, $id)) return $busy;

        return $this->answer($this->staff->changeShift($id, $hours), $shift);
    }

    /** Les services d'un jour, dans l'ordre des heures. Une ligne d'un autre jour ou d'un autre magasin est écartée. */
    public static function shifts(array $rows, int $shop, string $date): array
    {
        $out = [];
        foreach ($rows as $row) {
            if (!is_array($row) || substr((string) ($row['work_date'] ?? $date), 0, 10) !== $date) continue;
            if ((int) ($row['id_shop'] ?? 0) > 0 && (int) $row['id_shop'] !== $shop) continue;
            $id = (int) ($row['id_schedule'] ?? $row['id'] ?? 0);
            $employee = (int) ($row['id_employee'] ?? $row['employee_id'] ?? $row['employee']['id'] ?? 0);
            $start = self::minutes($row['start_hour'] ?? null);
            $end = self::minutes($row['end_hour'] ?? null);
            if ($id < 1 || $employee < 1 || $start === null || $end === null) continue;
            $out[] = ['id' => $id, 'employee' => $employee, 'name' => self::name($row), 'start' => self::clock($start), 'end' => self::clock($end),
                // Un service qui passe minuit se lit ici et se change dans le Panel.
                'night' => $end <= $start];
        }
        usort($out, static fn (array $a, array $b): int => [$a['start'], $a['end'], $a['name']] <=> [$b['start'], $b['end'], $b['name']]);

        return $out;
    }

    /** L'équipe du magasin : numéro, nom, fonction, et rien d'autre de la fiche. */
    public static function people(array $employees, int $shop): array
    {
        $out = [];
        foreach ($employees as $row) {
            $id = is_array($row) ? (int) ($row['id'] ?? 0) : 0;
            $name = $id > 0 ? self::name($row) : '';
            if ($name === '' || ((int) ($row['id_shop'] ?? 0) > 0 && (int) $row['id_shop'] !== $shop)) continue;
            $roles = [];
            foreach (['positions', 'workstations'] as $list) {
                foreach (is_array($row[$list] ?? null) ? $row[$list] : [] as $role) $roles[] = is_array($role) ? trim((string) ($role['name'] ?? '')) : '';
            }
            $out[] = ['id' => $id, 'name' => $name, 'role' => array_values(array_filter($roles))[0] ?? '',
                'active' => empty($row['soft_delete']) && StaffService::activeOnly([$row]) !== []];
        }
        usort($out, static fn (array $a, array $b): int => strcasecmp($a['name'], $b['name']));

        return $out;
    }

    /** Les personnes au planning ces quatre dernières semaines, sans fonction. null = aucun jour n'a répondu. */
    private function recentPeople(int $shop, string $today): ?array
    {
        $days = $this->staff->getShifts($shop, array_map(static fn (int $n): string => self::plus($today, -$n), range(0, self::RECENT - 1)));
        if ($days === []) return null;
        $out = [];
        foreach ($days as $date => $rows) {
            foreach (self::shifts($rows, $shop, $date) as $s) {
                if ($s['name'] !== '') $out[$s['employee']] ??= ['id' => $s['employee'], 'name' => $s['name'], 'role' => '', 'active' => true];
            }
        }
        usort($out, static fn (array $a, array $b): int => strcasecmp($a['name'], $b['name']));

        return $out;
    }

    private static function overlap(array $shifts, int $employee, int $start, int $end, int $except = 0): ?array
    {
        foreach ($shifts as $s) {
            if ($s['employee'] !== $employee || $s['id'] === $except) continue;
            if ($start < ($s['night'] ? self::DAY : self::minutes($s['end'])) && $end > self::minutes($s['start'])) {
                return self::no('overlap') + ['from' => $s['start'], 'to' => $s['end']];
            }
        }

        return null;
    }

    private function answer(array $result, array $shift): array
    {
        if ($result['success'] ?? false) return $this->done($shift);
        if (str_starts_with((string) ($result['description'] ?? ''), 'KITCHEN_SHIFT_')) return self::no('shift_required');

        return self::no(match ((int) ($result['code'] ?? 0)) { 401, 403 => 'refused', 404, 409 => 'changed', 400, 422 => 'invalid', default => 'unavailable' });
    }

    private function done(array $shift): array
    {
        ShiftSession::touch($shift);

        return ['success' => true];
    }

    private static function no(string $reason): array
    {
        return ['success' => false, 'reason' => $reason];
    }

    private function shop(): int
    {
        return (int) (GlobalRegistry::get('user')['shop_id'] ?? 0);
    }

    private static function same(array $shift, int $start, int $end): bool
    {
        return $shift['start'] === self::clock($start) && $shift['end'] === self::clock($end);
    }

    private static function name(array $row): string
    {
        $row = is_array($row['employee'] ?? null) ? $row['employee'] : $row;

        return trim((string) ($row['name'] ?? '') . ' ' . (string) ($row['surname'] ?? '')) ?: trim((string) ($row['display_name'] ?? ''));
    }

    /** « 07:30 » ou « 07:30:00 » en minutes ; l'API écrit minuit du soir « 23:59:59 ». */
    private static function minutes(mixed $hour): ?int
    {
        if (!is_string($hour) || !preg_match('/^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/D', $hour, $m)) return null;
        $minutes = (int) $m[1] * 60 + (int) $m[2];
        if ($minutes === self::DAY - 1 && ($m[3] ?? '') === '59') return self::DAY;

        return $minutes <= self::DAY ? $minutes : null;
    }

    private static function clock(int $minutes): string
    {
        return sprintf('%02d:%02d', intdiv($minutes, 60), $minutes % 60);
    }

    private static function hour(int $minutes): string
    {
        return $minutes === self::DAY ? '23:59:59' : self::clock($minutes) . ':00';
    }

    private static function inRange(string $date, string $today): bool
    {
        $day = \DateTimeImmutable::createFromFormat('!Y-m-d', $date, new \DateTimeZone('UTC'));

        return $day && $day->format('Y-m-d') === $date && $date >= self::plus($today, -self::PAST) && $date <= self::plus($today, self::AHEAD);
    }

    private static function plus(string $date, int $days): string
    {
        return (new \DateTimeImmutable($date, new \DateTimeZone('UTC')))->modify(sprintf('%+d days', $days))->format('Y-m-d');
    }

    private static function monday(string $date): string
    {
        return self::plus($date, 1 - (int) (new \DateTimeImmutable($date, new \DateTimeZone('UTC')))->format('N'));
    }
}
