> Aktualizacja interfejsu: [uproszczony Kitchen](kitchen-simplified-shell.md). Przyciski „Pokaż” i „Odśwież stany” zostały usunięte; po błędzie odczytu dostępne jest kontekstowe ponowienie.

# Physical count, automatic date changes and visible request state

When the API advertises stock_check.required and can_count, Kitchen asks the
employee to verify real quantities before continuing the selected workflow.
The count appears directly on the production day page when required. On wider
screens the product list remains next to the editor. On phones the List button
opens it. The editor shows the system balance, actual quantity, the difference
and shortcuts for pieces, configured portions or weight. The employee can
revisit products and reviews all quantities before submitting the count once.

During an open day, the separate count for products outside daily production
opens in a side drawer. It offers product search and shows the system balance
and the resulting balance before saving. See the [Compter le stock design board](ux-audit/production/07-compter.webp).

The authenticated count command records a physical checkpoint. No waste reason
or photo is needed: a count correction is not a disposal or invented production.
The original workflow resumes after the refreshed server state arrives. Events
are retained for financial/integration resolution; confirming the physical stock
is the employee's responsibility, interpreting technical source events is not.
See the paired API's docs/kitchen-physical-checkpoint.md for ordering guarantees,
ambiguous event handling and limits around already closed financial dates.

Changing a valid date automatically requests that day's server-rendered screen
and current stock. “Show” remains a keyboard/no-JavaScript fallback, not a
required second click. Unsaved opening, preparation or closing values trigger a
confirmation; cancelling restores the original date and keeps the quantities.
Navigation is blocked during an uncertain write so the request can be resolved
using its original id.

Buttons/controls are locked immediately while a write or read is in flight. The
performing button shows a spinner and aria-busy; a visible status describes saving
or loading. The inline count or write dialog stays visible throughout POST and
the subsequent GET. Upload inputs and modal
cancellation are blocked while photos are processed/uploaded, with local progress
spinners. Dialog Escape/close cannot interrupt an active write/read/upload.

On an uncertain write failure, an open dialog closes after the request fails
and a visible retry uses the original request ID and payload. The inline count
keeps its summary visible while awaiting the retry. After an
acknowledged write followed by a failed read, action buttons remain disabled
until Refresh/date navigation obtains definitive state; the acknowledged write
is not sent again. “Refresh” bypasses the unsaved-data warning in that case,
because the operation was already persisted.

The two interfaces use the existing count operations and translations in PL, EN, FR, IT and NL.

Checks: production-day PHP proxy/routes, full-shell navigation, legacy browser,
wizard browser, recovery browser and production-day-count-browser-test.cjs.
The new suite delays POST/GET to verify spinners, locks, double-submit protection,
count retry, failed refresh after a successful opening, date navigation and draft
preservation at 1024, 768 and 390px. Browser responses are mocked; API inventory
semantics are tested separately against isolated MySQL and ledger unit tests.
Real devices, actual POS/API/storage and the full unrelated application suite
are not exercised.

Previous modal: [tablet](screenshots/physical-count/tablet.png), [mobile](screenshots/physical-count/mobile.png).
