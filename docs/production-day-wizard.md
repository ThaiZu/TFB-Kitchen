# Production day: guided workflow

The existing `/production-day` now shows six compact stages when the API returns
`wizard_version: 2`. Without that capability it keeps the previous interface,
which allows API-first rollout and retries of older pending requests.

1. **Yesterday stock** — confirm the saleable quantity, explaining any reduction
   through the existing multi-reason/photo modal. This step does not write stock.
2. **Overnight production** — finished products not recorded before the previous
   closing. The list starts from last night's trays (`prepared_for_today`, the
   preparation saved yesterday for today); the worker corrects only what was not
   baked as planned, and a changed product is named in the opening review.
   Nothing is posted before the final opening. Zeros allow proceeding without
   night work.
3. **Today's production** — enter new production. Each unavailable mandatory
   product has its own reason badges and optional Other comment. Entering a
   positive quantity clears only that product's absence decision. Filters do not
   remove hidden rows from the command; “Show missing products” reveals unresolved
   mandatory products. Only the final action atomically opens the day.
4. **Live stock** (the « Journée » moment) — the working screen of the open day,
   not an instruction to close immediately. It lists what is short now, then what
   runs short before each window ends, each with the quantity to bake rounded up
   to whole batches (« Cuire N »). Products that last until closing, and those
   without a sales forecast, stay folded on one line. Each row shows what was sold
   today, what is in the shop window and what will be short until closing. Two
   drawers at the bottom: « Cuisson » (which product, how many in batches, the
   shop window after it) and « Sortie pour problème » (product, quantity, reason
   and photo). Both are saved as one `adjust` line, `produce` or `waste`, with
   the usual revision checks, conflict reload and retry. Search and shelf-life
   filters live inside the drawers; the page itself has no filters.

   Only the existing Kitchen routes are read: `data`, `windows`, `batches` and
   `stock-values`. The API keeps no list of the day's movements, so « Fait
   aujourd'hui sur cette tablette » is kept in the tablet's localStorage (per
   shop, day and sector, older days removed) and says so. The time shown under
   the title is when the page last read the day; while nothing is open or being
   typed, the page reads the day again every five minutes. Tomorrow's preparation
   and the closing are reached from the « Soir » moment.
5. **Tomorrow preparation** — amounts for products flagged
   `is_prepared_before_sales`, independent of today's stock. Save uses the same
   authenticated shop/employee proxy, revision and persistent retry mechanism.
   Skip sends no preparation command. This does not redefine `is_pdm`.
6. **Closing** — existing shelf-life controls and guided waste/photo cards.
   Overdue open days go directly here and do not allow production/preparation.

Existing palette, fonts and bottom navigation are retained. Wizard navigation,
validation hints, numeric input selection and footer controls support touch use. An explicit stock refresh warns before discarding unsaved opening
entries. Intermediate opening steps are browser-local until the final opening;
there is no partial OPEN day or intermediate inventory posting. Uncertain writes
retain their original payload/request id in sessionStorage, including preparation.
All UI labels are provided in PL, EN, FR, IT and NL.

The opening receipt shows the three quantities and each product's persisted
absence reason, not a shared reason for the whole assortment. Night production
is posted at opening with a distinct movement and stored as overnight evidence;
it does not reopen or backdate the previous day.

API-first rollout is required; see the paired TFB-Api change and its
`docs/kitchen-day-wizard.md`. No migration is needed. The unused older MEP screen
is not re-enabled and its missing endpoint is not used; preparation is recorded
through the real new `production-day/prepare` command on existing day storage.

Checks: `bin/production-day-test.php`, `bin/navigation-test.php`,
`bin/production-day-browser-test.cjs` (legacy compatibility/regression) and
`bin/production-day-wizard-browser-test.cjs` (new flow on 1440, 1024, 768 and
390px), `bin/production-day-morning-list-browser-test.cjs` (the morning) and
`bin/production-day-live-stock-browser-test.cjs`,
`bin/production-day-live-forecast-browser-test.cjs` and
`bin/production-day-live-tools-browser-test.cjs` (the day). PHP suites generate
browser fixtures in `KITCHEN_DAY_FIXTURE_DIR`; use `KITCHEN_DAY_REAL_SHELL=1` for
the legacy browser suite. Browser requests/storage
are mocked. Real API, POS, object storage and physical tablet testing are not
part of these browser checks.

Local fixture screenshots: [tablet opening](screenshots/production-day-wizard/tablet-opening.png),
[independent product reasons](screenshots/production-day-wizard/individual-reasons.png),
[preparation](screenshots/production-day-wizard/tablet-preparation.png).
The device-configuration API banner visible in these fixtures comes from the
existing full-shell test environment, not from the wizard implementation.
