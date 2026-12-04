const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// Matin en listes (maquette B) : restes d'hier, plaques d'hier et production du jour se valident ligne par ligne (la quantité et une coche),
// une catégorie entière se coche d'un geste, les tuiles filtrent, et l'ouverture envoyée est celle des fiches produit.
const root = path.resolve(__dirname, '..');
const fixtureDir = process.env.KITCHEN_DAY_FIXTURE_DIR || path.join(os.tmpdir(), 'kitchen-day-mvp');
const fixture = fs.readFileSync(path.join(fixtureDir, 'kitchen-runtime-day.html'), 'utf8');
const seedPattern = /(<script id="pd-seed"[^>]*>)([\s\S]*?)(<\/script>)/;
const textPattern = /(<script id="pd-translations"[^>]*>)([\s\S]*?)(<\/script>)/;
const original = JSON.parse(fixture.match(seedPattern)[2]);
// The fixture is in Polish: its own wordings for « closing » (*_closing) do not belong in French, which says « la fermeture » in the main text.
const french = { ...Object.fromEntries(Object.entries(JSON.parse(fixture.match(textPattern)[2])).filter(([key]) => !key.endsWith('_closing'))), ...JSON.parse(fs.readFileSync(path.join(root, 'src/core/I18n/translations/page/fr/production_day.json'), 'utf8')) };

const CROISSANT = 1, PAIN_CHOCOLAT = 2, BAGUETTE = 3, QUICHE = 4, TARTE = 5, ECLAIR = 6;
// [id, name, stock, PDM, mandatory, unit, category]
const catalogue = [
    [CROISSANT, 'Croissant', '10.0000', 1, false, 'piece', [10, 'Viennoiserie']],
    [PAIN_CHOCOLAT, 'Pain au chocolat', '6.0000', 0, false, 'piece', [10, 'Viennoiserie']],
    [BAGUETTE, 'Baguette tradition', '4.0000', 1, false, 'piece', [20, 'Pains']],
    [QUICHE, 'Quiche lorraine', '1.2000', 0, false, 'kg', [30, 'Traiteur']],
    [TARTE, 'Tarte au sucre', '0.0000', 0, true, 'piece', [40, 'Pâtisserie']],
    [ECLAIR, 'Éclair chocolat', '0.0000', 1, false, 'piece', [40, 'Pâtisserie']],
];

function products(many = 0) {
    const base = original.products[0];
    const rows = catalogue.map(([id_product, name, stock, pdm, mandatory, unit, [category_id, category_name]]) => ({
        ...base, id_product, name, in_stock: stock, stock_quantity: stock, unit, is_piece_based: unit === 'kg' ? 0 : 1, is_divisible: unit === 'kg' ? 1 : 0,
        portions: [], stock_portions: [], shelf_life_category: 'SSL', sector_id: 1, sector_name: 'Boulangerie', category_id, category_name, category_groups: [],
        is_active: 1, sale_enabled: 1, supported: true, is_pdm: pdm, is_mandatory_assortment: mandatory, default_opening: true, previous_carryover: null,
    }));
    for (let i = 0; i < many; i++) {
        const id_product = 1000 + i, stock = String(i % 7) + '.0000';
        rows.push({ ...rows[i % 4], id_product, name: 'Produit ' + String(i + 1).padStart(3, '0'), in_stock: stock, stock_quantity: stock,
            is_pdm: i % 3 === 0 ? 1 : 0, category_id: 100 + i % 12, category_name: 'Catégorie ' + (i % 12 + 1) });
    }
    return rows;
}

async function open(browser, { width = 1024, height = 900, many = 0, edit = () => {}, windows = null, sold = null, shift = true, ready = '[data-morning-product]' } = {}) {
    const page = await browser.newPage({ locale: 'fr-BE', viewport: { width, height }, isMobile: width < 1000, hasTouch: width < 1000 });
    const errors = [], writes = [];
    page.on('pageerror', error => errors.push(error.message));
    const rows = products(many);
    edit(rows);
    const sheet = {
        ...structuredClone(original), wizard_version: 2, status: 'NOT_OPEN', revision: 0, read_only: false, default_view: 'opening', opening_blocker: null,
        stock_check: null, production_issue: null, late_closing: false, scope_conflict: false, overview_only: false, preparation_revision: 0, can_prepare: true,
        absence_reasons: ['missing_ingredients', 'other'], reconciliation_pilot: true, products: rows, prepared_for_today: { lines: [{ id_product: CROISSANT, quantity: '24' }] },
    };
    const average = value => Object.fromEntries(rows.map(p => [p.id_product, value(p)]));
    const forecast = windows ? windows(average) : [
        { key: 'morning', label: '07:00–11:00', current: true, average: average(p => p.id_product === TARTE ? '0' : '6'), remaining_average: average(p => p.id_product === TARTE ? '0' : '6') },
        { key: 'noon', label: '11:00–14:00', current: false, average: average(p => p.id_product === CROISSANT ? '30' : '2') },
        { key: 'afternoon', label: '14:00–19:00', current: false, average: average(() => '1') },
    ];
    await page.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.pathname.startsWith('/kitchen/assets/')) {
            const file = path.join(root, 'public', url.pathname.slice('/kitchen/'.length));
            return route.fulfill({ contentType: file.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.existsSync(file) ? fs.readFileSync(file) : '' });
        }
        if (request.method() === 'POST' && url.pathname.startsWith('/kitchen/production-day/')) {
            writes.push({ path: url.pathname, body: request.postDataJSON() });
            return route.fulfill({ status: 500, json: { success: false } });
        }
        if (url.pathname === '/kitchen/production-day/windows') return route.fulfill({ json: { success: true, data: { status: 'available', windows: forecast } } });
        if (url.pathname === '/kitchen/production-day/stock-values' && sold) return route.fulfill({ json: { success: true, data: { date: sheet.date, currency: 'EUR', prices: {}, sold } } });
        if (url.pathname === '/kitchen/production-day/batches') return route.fulfill({ json: { success: true, data: { sizes: { [CROISSANT]: 24 } } } });
        if (url.pathname.startsWith('/kitchen/ajax/')) return route.fulfill({ json: { success: true, count: 0, total: 0 } });
        if (url.pathname !== '/kitchen/production-day') return route.fulfill({ status: 404, json: { success: false } });
        return route.fulfill({ contentType: 'text/html', body: fixture
            .replace(/<html lang="[^"]*"/, '<html lang="fr"')
            .replace('data-shift="1"', 'data-shift="' + (shift ? '1' : '0') + '"')
            .replace(textPattern, (_, before, _text, after) => before + JSON.stringify(french).replace(/</g, '\\u003c') + after)
            .replace(seedPattern, (_, before, _seed, after) => before + JSON.stringify(sheet).replace(/</g, '\\u003c') + after) });
    });
    await page.goto('http://kitchen.test/kitchen/production-day');
    await page.waitForSelector(ready);
    return { page, errors, writes };
}

const row = (page, id) => page.locator(`[data-morning-product="${id}"]`);
const tick = (page, id) => page.locator(`[data-morning-check="${id}"]`);
const input = (page, id) => row(page, id).locator('input');
const ids = page => page.locator('[data-morning-product]').evaluateAll(rows => rows.map(r => Number(r.dataset.morningProduct)));
const tiles = page => page.locator('[data-morning-quick]').evaluateAll(tiles => Object.fromEntries(tiles.map(t => [t.dataset.morningQuick, t.querySelector('strong').textContent])));
const focused = page => page.evaluate(() => { const a = document.activeElement; return a ? Object.entries(a.dataset).map(([k, v]) => k + '=' + v).join(' ') || a.id : ''; });
const text = async (page, selector) => (await page.locator(selector).innerText()).replace(/\s+/g, ' ').trim();

(async () => {
    const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
    let checks = 0;
    const ok = (value, message) => { assert.ok(value, message); checks++; };
    const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
    try {
        // ---------- Restes d'hier ----------
        const { page, errors, writes } = await open(browser);
        eq(await page.locator('[data-carry-card]').count(), 0, 'The morning opens as a list, not as product cards');
        eq(await ids(page), [BAGUETTE, QUICHE, CROISSANT, PAIN_CHOCOLAT], 'Step 1 lists every product left from yesterday, by category');
        eq(await text(page, '.pd-morning-title h2'), 'Restes d’hier : 0 sur 4 vérifiés');
        eq(await tiles(page), { todo: '4', gap: '0', done: '0', all: '4' });
        eq(await page.locator('#pd-wizard-next').isDisabled(), true, 'The step cannot be left before every row is checked');
        eq(await text(page, '.pd-morning-hint'), '4 produits à vérifier');
        eq(await page.locator('.pd-morning-actions > button').evaluateAll(b => b.map(x => x.id)), ['pd-morning-todo', 'pd-wizard-next'], 'Two buttons at the bottom, like the mockup');
        // Matin / Journée / Soir, then the steps of the moment.
        eq(await page.locator('[data-wizard-moment]').allInnerTexts(), ['Matin', 'Journée', 'Soir']);
        eq(await page.locator('[data-wizard-moment="morning"]').getAttribute('aria-current'), 'true');
        eq(await page.locator('[data-wizard-moment="day"]').isDisabled(), true, 'The day is reached by opening it');
        eq(await page.locator('[data-wizard-step]').count(), 6, 'The six steps stay in the page');
        eq(await page.locator('[data-wizard-step]:visible').allInnerTexts().then(t => t.map(x => x.replace(/\s+/g, ' ').trim())), ['1 Restes d’hier', '2 Plaques d’hier', '3 Production']);
        eq(await page.locator('[data-wizard-step="0"]').getAttribute('aria-current'), 'step');
        eq(await page.locator('[data-wizard-step="1"]').isDisabled(), true);
        eq(await text(page, '[data-morning-open="1"] small'), 'Hier soir : 10 pièces');
        eq(await page.locator('.pd-morning-group-head .pd-morning-col').first().innerText(), 'Encore vendable', 'The panel names the quantity column');
        eq(await row(page, CROISSANT).locator('button').count(), 2, 'A row is its name, its quantity and its tick: no − / +');

        await tick(page, CROISSANT).click();
        eq(await tick(page, CROISSANT).getAttribute('aria-pressed'), 'true');
        eq(await focused(page), 'morningCheck=2', 'A tick sends the focus to the next row to check');
        await tick(page, CROISSANT).click();
        eq(await focused(page), 'morningCheck=1', 'Unticking keeps the focus on the same tick');
        await tick(page, CROISSANT).click();
        eq(await text(page, '.pd-morning-title h2'), 'Restes d’hier : 1 sur 4 vérifiés');
        eq(await tiles(page), { todo: '3', gap: '0', done: '1', all: '4' });
        eq(await text(page, '.pd-morning-hint'), '3 produits à vérifier');
        eq(await page.locator('.pd-morning-head progress').evaluate(p => [p.value, p.max]), [1, 4]);

        // A smaller leftover turns the row orange: its reason and photo come before the trays.
        await input(page, PAIN_CHOCOLAT).fill('5');
        eq(await focused(page), 'openingProduct=2 openingField=carried_quantity', 'Typing keeps the cursor in the field');
        eq(await text(page, '[data-morning-open="2"] small'), '1 pièce de moins : motif et photo avant de continuer');
        ok(await row(page, PAIN_CHOCOLAT).evaluate(r => r.classList.contains('is-gap')), 'The gap row is marked');
        eq(await tick(page, PAIN_CHOCOLAT).locator('svg').count(), 1);
        eq((await tiles(page)).gap, '1', 'A smaller leftover counts as a gap');
        eq(await text(page, '.pd-morning-hint'), '3 produits à vérifier et 1 écart à justifier');
        await input(page, QUICHE).fill('1,1');
        eq(await text(page, '[data-morning-open="4"] small'), '0,1 kg de moins : motif et photo avant de continuer');
        await input(page, QUICHE).fill('1,2');
        await input(page, CROISSANT).fill('11');
        ok(await row(page, CROISSANT).evaluate(r => r.classList.contains('is-invalid')), 'More than yesterday’s stock is refused');
        eq(await tick(page, CROISSANT).getAttribute('aria-pressed'), 'false', 'A changed quantity must be checked again');
        await input(page, CROISSANT).fill('10');

        // An invalid quantity cannot be ticked: the tick sends the cursor to the field.
        await input(page, BAGUETTE).fill('abc');
        ok(await row(page, BAGUETTE).evaluate(r => r.classList.contains('is-invalid')), 'Invalid row is marked');
        await tick(page, BAGUETTE).click();
        eq(await tick(page, BAGUETTE).getAttribute('aria-pressed'), 'false');
        eq(await focused(page), 'openingProduct=3 openingField=carried_quantity', 'The tick of an invalid row focuses its quantity');
        await input(page, BAGUETTE).fill('4');

        // Quick filters, then « Suivant à vérifier ».
        await page.locator('[data-morning-quick="todo"]').click();
        eq(await ids(page), [BAGUETTE, QUICHE, CROISSANT, PAIN_CHOCOLAT]);
        eq(await focused(page), 'morningQuick=todo', 'Focus follows the chosen filter');
        await page.locator('[data-morning-quick="gap"]').click();
        eq(await ids(page), [PAIN_CHOCOLAT]);
        await page.locator('[data-morning-quick="all"]').click();
        await page.locator('#pd-morning-todo').click();
        eq(await focused(page), 'morningCheck=3', '« Suivant à vérifier » goes to the first row left');

        // Search narrows the list, and the tiles count within it.
        await page.locator('.pd-opening-filters input').first().fill('quiche');
        eq(await ids(page), [QUICHE]);
        eq(await tiles(page), { todo: '1', gap: '0', done: '0', all: '1' });
        await page.locator('.pd-opening-filters input').first().fill('');

        // The heading tick of a panel ticks the whole category, and unticks it again.
        const viennoiserie = page.locator('[data-morning-check-group="1:10"]');
        eq(await viennoiserie.getAttribute('aria-label'), 'Tout cocher (2)');
        await viennoiserie.click();
        eq(await viennoiserie.getAttribute('aria-pressed'), 'true');
        eq(await viennoiserie.getAttribute('aria-label'), 'Tout décocher (2)');
        eq(await focused(page), 'morningCheck=3', 'A category ticked sends the focus to the next row to check, from the top');
        eq(await tick(page, PAIN_CHOCOLAT).getAttribute('aria-pressed'), 'true');
        eq(await text(page, '.pd-morning-group:has([data-morning-check-group="1:10"]) .pd-morning-group-head p'), '2 sur 2');
        await viennoiserie.click();
        eq(await tick(page, CROISSANT).getAttribute('aria-pressed'), 'false', 'A second tap unticks the category');
        await viennoiserie.click();
        await viennoiserie.click();
        eq(await focused(page), 'morningCheckGroup=1:10', 'Unticking a category keeps the focus on its tick');
        await viennoiserie.click();
        for (const id of [BAGUETTE, QUICHE]) await tick(page, id).click();
        eq(await page.locator('#pd-wizard-next').isEnabled(), true, 'Every row checked: the step can be left');
        eq(await page.evaluate(() => document.activeElement?.id), 'pd-wizard-next', 'Last row checked: the focus goes to the step button');
        eq(await text(page, '.pd-morning-hint'), '1 écart à justifier');

        // The gap still needs its reason and photo before the next step.
        await page.locator('#pd-wizard-next').click();
        await page.locator('.pd-decision:visible').waitFor();
        ok((await page.locator('.pd-decision:visible').innerText()).includes('Pain au chocolat'), 'The shortage wizard opens for the gap');
        eq(writes.length, 0);
        await page.locator('#pd-dialog-cancel').click();
        await input(page, PAIN_CHOCOLAT).fill('6');
        eq(await tick(page, PAIN_CHOCOLAT).getAttribute('aria-pressed'), 'false', 'A changed quantity must be checked again');
        await tick(page, PAIN_CHOCOLAT).click();
        eq(await text(page, '.pd-morning-hint'), 'Tout est vérifié');

        // Cards stay one tap away: the name opens its card, « Voir la liste » comes back to the same row.
        await page.locator('[data-morning-open="3"]').click();
        await page.locator('[data-carry-card]').waitFor();
        ok((await page.locator('[data-carry-card]').innerText()).includes('Baguette tradition'), 'The name opens the product card');
        await page.locator('#pd-list-mode').click();
        await page.locator('[data-morning-product]').first().waitFor();
        eq(await focused(page), 'morningCheck=3', 'Back to the list on the same product');
        await page.locator('#pd-walk-mode').click();
        await page.locator('[data-carry-card]').waitFor();
        await page.locator('#pd-list-mode').click();

        await page.locator('#pd-wizard-next').click();
        // ---------- Plaques d'hier ----------
        await page.locator('[data-opening-field="overnight_quantity"]').first().waitFor();
        eq(await ids(page), [BAGUETTE, ECLAIR, CROISSANT], 'Step 2 lists PDM products only');
        eq(await tiles(page), { todo: '3', done: '0', all: '3' }, 'No gap tile for the trays');
        eq(await text(page, '[data-morning-open="1"] small'), 'Préparé hier : 24 pièces');
        eq(await text(page, '.pd-morning-title h2'), 'Plaques d’hier : 0 sur 3 vérifiées');
        eq(await page.locator('.pd-morning-group-head .pd-morning-col').first().innerText(), 'Cuit cette nuit');
        eq(await page.locator('[data-wizard-step="0"]').evaluate(b => b.classList.contains('is-done')), true, 'The leftovers step shows its green tick');
        eq(await page.locator('#pd-add-toggle').evaluate(b => !!b.closest('.pd-morning-tools')), true, '« Ajouter un produit » sits with the list, not in the footer');
        await input(page, CROISSANT).fill('24');
        for (const id of [CROISSANT, BAGUETTE, ECLAIR]) await tick(page, id).click();
        eq(await page.locator('#pd-wizard-next').innerText(), 'Passer à la production');
        await page.locator('#pd-wizard-next').click();

        // ---------- Production du jour ----------
        await page.locator('[data-opening-field="production_quantity"]').first().waitFor();
        await page.waitForSelector('[data-morning-add]');
        eq(await ids(page), [BAGUETTE, ECLAIR, TARTE, QUICHE, CROISSANT, PAIN_CHOCOLAT], 'Step 3 lists every product');
        eq(await page.locator('.pd-morning-group-head').first().locator('.pd-morning-col').allInnerTexts(), ['Restes', 'Plaques', 'Production']);
        eq(await row(page, CROISSANT).locator('.pd-morning-num').allInnerTexts(), ['10', '24'], 'Leftovers and trays sit in their columns');
        eq(await text(page, '[data-morning-open="1"] small'), 'À l’ouverture : 34 pièces');
        eq(await text(page, '.pd-morning-title h2'), 'Production du jour : 0 sur 6 vérifiés');
        eq(await page.locator('[data-morning-product] .pd-gauge').count(), 6, 'Every row shows its stock gauge');
        ok((await text(page, '[data-morning-product="1"] .pd-gauge-caption')).startsWith('Ouverture 34'), 'The gauge starts from the opening');
        eq(await page.locator('.pd-gauge-sold').count(), 0, 'No sales yet today: the gauge has no sold part');
        const before = await tiles(page);
        ok(Number(before.short) + Number(before.soon) + Number(before.ok) <= 6 && before.all === '6', 'The day’s tiles count the opening stock');
        // The croissant runs out in the noon rush: the suggestion is rounded to its batch of 24.
        eq(await text(page, '[data-morning-add="1"]'), '+24 1 fournée');
        eq(await page.locator('[data-morning-add="1"]').getAttribute('aria-label'), 'Ajouter 24 pièces — Croissant');
        await page.locator('[data-morning-add="1"]').click();
        eq(await input(page, CROISSANT).inputValue(), '24', 'The suggestion is added to today’s production');
        eq(await focused(page), 'morningCheck=1', 'The next gesture is the tick of the same row');
        eq(await text(page, '[data-morning-open="1"] small'), 'À l’ouverture : 58 pièces');
        await tick(page, CROISSANT).click();
        await input(page, CROISSANT).fill('25');
        eq(await tick(page, CROISSANT).getAttribute('aria-pressed'), 'false', 'A changed production must be checked again');
        await input(page, CROISSANT).fill('24');

        // The mandatory tart at 0 still needs its reason: its tick opens its card.
        eq(await text(page, '[data-morning-open="5"] small'), 'Produit obligatoire à 0 : ouvrez la fiche pour donner le motif');
        for (const id of [BAGUETTE, ECLAIR, QUICHE, CROISSANT, PAIN_CHOCOLAT]) await tick(page, id).click();
        eq(await focused(page), 'morningOpen=5', 'Only a decision left: the focus goes to the name that opens its card');
        eq(await page.locator('#pd-wizard-next').isDisabled(), true);
        eq(await text(page, '.pd-morning-hint'), '1 produit à vérifier et 1 décision avant d’ouvrir');
        await tick(page, TARTE).click();
        const absence = page.locator('[data-absence-product="5"]');
        await absence.waitFor();
        await absence.locator('[data-absence-reason="missing_ingredients"]').click();
        await page.locator('#pd-list-mode').click();
        await page.locator('[data-morning-product]').first().waitFor();
        eq(await text(page, '[data-morning-open="5"] small'), 'À l’ouverture : 0 pièces');
        await tick(page, TARTE).click();
        eq(await page.locator('#pd-wizard-next').isEnabled(), true, 'All set: the day can open');
        eq(await page.evaluate(() => document.activeElement?.id), 'pd-wizard-next', 'All set: the focus is on « Ouvrir »');
        eq(await text(page, '.pd-morning-hint'), 'Tout est vérifié : la journée peut ouvrir');

        // The opening sent is the cards' one.
        await page.locator('#pd-wizard-next').click();
        await page.waitForFunction(() => document.querySelector('#pd-wizard-next') !== null);
        await page.waitForTimeout(200);
        eq(writes.map(w => w.path), ['/kitchen/production-day/open']);
        const lines = Object.fromEntries(writes[0].body.lines.map(line => [line.id_product, line]));
        eq(Object.keys(lines).map(Number).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6]);
        eq(lines[CROISSANT].quantity, '58');
        eq(lines[CROISSANT].opening_details, { carried_quantity: '10', overnight_quantity: '24', production_quantity: '24', stock_checked: true, absence_reason: null, absence_comment: null });
        eq(lines[QUICHE].opening_details.carried_quantity, '1.2');
        eq(lines[PAIN_CHOCOLAT].opening_details.carried_quantity, '6');
        eq(lines[TARTE].opening_details.absence_reason, 'missing_ingredients');
        eq(Object.values(lines).every(line => line.opening_details.stock_checked === true), true);
        eq(writes[0].body.workflow_version, 2);
        eq(errors, [], 'No page errors');
        await page.close();

        // ---------- Layouts: nothing wider than the screen, whole step names, finger-sized ticks ----------
        for (const width of [768, 390]) {
            const { page, errors } = await open(browser, { width, height: 860 });
            eq(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, width + ' px: no sideways scroll');
            for (const id of [CROISSANT, QUICHE]) {
                const box = await row(page, id).boundingBox(), t = await tick(page, id).boundingBox(), q = await input(page, id).boundingBox();
                ok(t.x + t.width <= box.x + box.width + 1 && q.x >= box.x - 1, width + ' px: quantity and tick stay inside the row');
                ok(t.height >= 44 && t.width >= 44, width + ' px: the tick is a finger-sized target');
            }
            const labels = await page.locator('[data-wizard-step]:visible .pd-wizard-label').evaluateAll(l => l.map(x => x.scrollWidth <= x.clientWidth + 1));
            eq(labels, [true, true, true], width + ' px: step names are never cut inside a word');
            eq(await page.locator('.pd-morning-hint').isVisible(), true, width + ' px: what is left stays written under the buttons');
            const [a, b] = await page.locator('.pd-morning-actions > button').evaluateAll(x => x.map(y => y.getBoundingClientRect().top));
            eq(Math.round(a), Math.round(b), width + ' px: the two buttons share one line');
            eq(errors, []);
            await page.close();
        }

        // ---------- Portions: a quarter less is a gap of 0,25 ----------
        {
            const half = { id: 1, type: 'ONE_HALF', label: '1/2', numerator: 1, denominator: 2 }, quarter = { id: 2, type: 'ONE_QUARTER', label: '1/4', numerator: 1, denominator: 4 };
            const { page, errors } = await open(browser, { edit: rows => { rows.find(p => p.id_product === CROISSANT).portions = [half, quarter]; } });
            await input(page, CROISSANT).fill('9,75');
            eq(await row(page, CROISSANT).evaluate(r => r.classList.contains('is-invalid')), false, 'A product sold in quarters takes a quarter');
            eq(await text(page, '[data-morning-open="1"] small'), '0,25 pièces de moins : motif et photo avant de continuer');
            eq(errors, []);
            await page.close();
        }

        // ---------- Checked late: today's sales and the last window, open until closing ----------
        {
            const late = average => [{ key: 'evening', label: '14:00 +', start: '14:00:00', end: '24:00:00', current: true, average: average(() => '5'), remaining_average: average(() => '2') }];
            const { page, errors } = await open(browser, { windows: late, sold: { [CROISSANT]: '12', [BAGUETTE]: '3.0000' } });
            const groups = page.locator('[data-morning-check-group]');
            for (let i = 0; i < await groups.count(); i++) await groups.nth(i).click();
            await page.locator('#pd-wizard-next').click();
            await page.locator('[data-opening-field="overnight_quantity"]').first().waitFor();
            for (let i = 0; i < await groups.count(); i++) await groups.nth(i).click();
            await page.locator('#pd-wizard-next').click();
            await page.locator('[data-morning-product="1"] .pd-gauge-sold').waitFor();
            const caption = await row(page, CROISSANT).locator('.pd-gauge-caption span').allInnerTexts();
            eq(caption.slice(0, 2), ['Vendu 12', 'Ouverture 10'], 'Sales made today come first, then the opening');
            ok(caption[2].startsWith('Prévu '), 'Then the sales still expected');
            eq(await row(page, BAGUETTE).locator('.pd-gauge-caption span').first().innerText(), 'Vendu 3', 'Each product shows its own sales');
            eq(await page.locator('.pd-gauge-legend .pd-gauge-sold').count(), 1, 'The legend explains the sold part');
            const statuses = await page.locator('[data-morning-product] .pd-gauge-status').allInnerTexts();
            ok(statuses.some(line => line.includes('la fermeture')), 'A window open until closing says « la fermeture »: ' + statuses.join(' | '));
            eq(statuses.filter(line => line.includes('14:00')), [], 'No status ends at the start of the last window');
            eq(errors, []);
            await page.close();
        }

        // ---------- Phone: one tap per row, the next row shows clear of the sticky bars ----------
        {
            const { page, errors } = await open(browser, { width: 390, height: 740, many: 24 });
            await page.emulateMedia({ reducedMotion: 'reduce' });
            const first = await page.locator('[data-morning-product]').first().getAttribute('data-morning-product');
            await tick(page, first).click();
            for (let i = 0; i < 12; i++) {
                const shown = await page.evaluate(() => {
                    const active = document.activeElement, rowNode = active?.closest('[data-morning-product]');
                    const top = document.querySelector('.app-topbar')?.getBoundingClientRect().bottom || 0, bottom = document.querySelector('.pd-bottom-dock').getBoundingClientRect().top;
                    const box = rowNode?.getBoundingClientRect();
                    return { tick: active?.dataset.morningCheck || '', clear: !!box && box.top >= top - 1 && box.bottom <= bottom + 1 };
                });
                ok(shown.tick !== '' && shown.clear, 'Row ' + (i + 2) + ' to check has the focus, clear of the sticky bars (' + JSON.stringify(shown) + ')');
                await page.keyboard.press('Enter');
            }
            await page.screenshot({ path: path.join(fixtureDir, 'production-morning-next-390.png') });
            eq(await page.locator('[data-morning-check][aria-pressed="true"]').count(), 13, 'Thirteen rows checked with one tap each');
            eq(errors, []);
            await page.close();
        }

        // ---------- Without an employee: one line, no second employee list ----------
        {
            const { page, errors } = await open(browser, { shift: false, ready: '#pd-worker-hint' });
            eq(await page.locator('#pd-worker-required, #pd-body .tablet-worker-grid, #pd-body [data-shift-action]').count(), 0, 'No employee list on the page: the header drawer is the only one');
            eq(await text(page, '#pd-worker-hint'), 'Commencez le service, en haut de l’écran, pour saisir et ouvrir la journée.');
            eq(await page.locator('[data-morning-product] input').count(), 0, 'Nothing to enter before an employee starts');
            eq(errors, []);
            await page.close();
        }

        // ---------- 477 products ----------
        {
            const { page, errors } = await open(browser, { width: 1024, height: 900, many: 471 });
            const count = await page.locator('[data-morning-product]').count();
            ok(count > 400, 'Every product with stock is listed (' + count + ')');
            const time = async action => page.evaluate(action => new Promise(resolve => {
                const start = performance.now();
                document.querySelector(action).click();
                requestAnimationFrame(() => setTimeout(() => resolve(performance.now() - start)));
            }), action);
            const filter = await time('[data-morning-quick="todo"]');
            ok(filter < 1500, '477 products: a filter redraws in ' + Math.round(filter) + ' ms');
            await page.locator('[data-morning-quick="all"]').click();
            const groups = page.locator('[data-morning-check-group]');
            const n = await groups.count();
            for (let i = 0; i < n; i++) await groups.nth(i).click();
            eq(await groups.evaluateAll(g => g.every(b => b.getAttribute('aria-pressed') === 'true')), true);
            eq(await page.locator('#pd-wizard-next').isEnabled(), true, '477 products: every category ticked in ' + n + ' taps');
            await page.locator('#pd-wizard-next').click();
            await page.locator('[data-opening-field="overnight_quantity"]').first().waitFor();
            for (let i = 0; i < await groups.count(); i++) await groups.nth(i).click();
            const start = Date.now();
            await page.locator('#pd-wizard-next').click();
            await page.locator('[data-morning-product] .pd-gauge').first().waitFor();
            ok(Date.now() - start < 4000, '477 products: the production list with gauges opens in ' + (Date.now() - start) + ' ms');
            eq(await page.locator('[data-morning-product]').count(), 477);
            eq(errors, []);
            await page.close();
        }
        console.log('Production-day morning list: ' + checks + ' checks PASS (list by default, moments, ticks, category tick, filters, gaps, kg, cards on demand, focus to the next row, production ticks, open payload, today’s sales, window until closing, no employee list, 2 layouts, 477 products)');
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exit(1); });
