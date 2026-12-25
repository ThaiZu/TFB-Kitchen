const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// Matin en quatre écrans (option A) : restes d'hier, plaques d'hier, production, puis ouverture. Pas de coche : « Suivant » valide tout
// l'écran, ou amène à la première ligne à compléter (quantité, motif et photo d'un reste plus petit, motif d'un produit obligatoire à 0).
// L'ouverture envoyée est celle des fiches produit.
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
        portions: [], stock_portions: [], shelf_life_category: 'SSL', sector_id: category_id, sector_name: category_name, category_id, category_name, category_groups: [],
        is_active: 1, sale_enabled: 1, supported: true, is_pdm: pdm, is_mandatory_assortment: mandatory, default_opening: true, previous_carryover: null,
    }));
    for (let i = 0; i < many; i++) {
        const id_product = 1000 + i, stock = String(i % 7) + '.0000';
        rows.push({ ...rows[i % 4], id_product, name: 'Produit ' + String(i + 1).padStart(3, '0'), in_stock: stock, stock_quantity: stock,
            is_pdm: i % 3 === 0 ? 1 : 0, sector_id: 100 + i % 12, sector_name: 'Atelier ' + (i % 12 + 1), category_id: 100 + i % 12, category_name: 'Catégorie ' + (i % 12 + 1) });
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
        waste_reasons: [{ key: 'expiration', label: 'Périmé' }, { key: 'damage', label: 'Abîmé' }, { key: 'tasting', label: 'Dégustation' }, { key: 'quality', label: 'Qualité' }, { key: 'other_waste', label: 'Autre' }],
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
        if (request.method() === 'POST' && url.pathname === '/kitchen/production-day/photos') return route.fulfill({ json: { success: true, data: { id: request.postDataJSON().upload_id } } });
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
const input = (page, id) => row(page, id).locator('input[data-opening-field]');
const ids = page => page.locator('[data-morning-product]').evaluateAll(rows => rows.map(r => Number(r.dataset.morningProduct)));
const focused = page => page.evaluate(() => { const a = document.activeElement; return a ? Object.entries(a.dataset).map(([k, v]) => k + '=' + v).join(' ') || a.id : ''; });
// Rows are laid out only near the screen (content-visibility: auto); away from it, innerText is empty: read the text content then.
const read = node => (node.innerText.trim() || node.textContent).replace(/\s+/g, ' ').trim();
const text = (page, selector) => page.locator(selector).evaluate(read);
const texts = (page, selector) => page.locator(selector).evaluateAll(nodes => nodes.map(node => (node.innerText.trim() || node.textContent).replace(/\s+/g, ' ').trim()));
const next = page => page.locator('#pd-wizard-next');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');
// The main day: the croissant runs out in the noon rush; the pain au chocolat and the quiche have enough for the day.
const day = average => [
    { key: 'morning', label: '07:00–11:00', current: true, average: average(p => ({ [TARTE]: '0', [PAIN_CHOCOLAT]: '1', [QUICHE]: '0.3' })[p.id_product] || '6'), remaining_average: average(p => ({ [TARTE]: '0', [PAIN_CHOCOLAT]: '1', [QUICHE]: '0.3' })[p.id_product] || '6') },
    { key: 'noon', label: '11:00–14:00', current: false, average: average(p => ({ [CROISSANT]: '30', [PAIN_CHOCOLAT]: '1', [QUICHE]: '0.3' })[p.id_product] || '2') },
    { key: 'afternoon', label: '14:00–19:00', current: false, average: average(p => p.id_product === QUICHE ? '0.2' : '1') },
];

(async () => {
    const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
    let checks = 0;
    const ok = (value, message) => { assert.ok(value, message); checks++; };
    const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
    try {
        // ---------- Restes d'hier ----------
        const { page, errors, writes } = await open(browser, { windows: day });
        eq(await page.locator('[data-carry-card]').count(), 0, 'The morning opens as a list, not as product cards');
        eq(await ids(page), [BAGUETTE, QUICHE, CROISSANT, PAIN_CHOCOLAT], 'Step 1 lists every product left from yesterday, by workshop');
        eq(await text(page, '.pd-morning-head h2'), 'Ce qui reste d’hier');
        eq(await page.locator('[data-morning-check], [data-morning-check-group], [data-morning-quick], #pd-morning-todo, #pd-walk-mode, .pd-morning-head progress').count(), 0, 'No ticks, quick tiles, walk button or progress bar');
        eq(await page.locator('.pd-morning-actions > button').evaluateAll(b => b.map(x => x.id)), ['pd-wizard-next'], 'Nothing before the first step: one button at the bottom');
        eq(await next(page).innerText(), 'Suivant : plaques d’hier');
        eq(await next(page).isEnabled(), true, '« Suivant » is always there to press');
        eq(await page.locator('.pd-morning-hint').evaluate(h => h.textContent), '', 'Nothing to say: no sentence above the button');
        // Matin / Journée / Soir, then the four steps of the morning.
        eq(await page.locator('[data-wizard-moment]').allInnerTexts(), ['Matin', 'Journée', 'Soir']);
        eq(await page.locator('[data-wizard-moment="morning"]').getAttribute('aria-current'), 'true');
        eq(await page.locator('[data-wizard-moment="day"]').isDisabled(), true, 'The day is reached by opening it');
        eq(await page.locator('[data-wizard-step]').count(), 9, 'The steps of the three moments stay in the page');
        eq(await texts(page, '[data-wizard-step]:visible'), ['Restes', 'Plaques', 'Production', 'Ouverture'], 'One bar per step, with its name, as on the mockup');
        eq(await page.locator('.pd-step-count').count(), 0, 'The bars say it: no « Étape 1 sur 4 »');
        ok(await page.evaluate(() => document.querySelector('.pd-morning-head h2').getBoundingClientRect().bottom <= document.querySelector('.pd-moment-steps').getBoundingClientRect().top), 'The step bars stand under the title');
        eq(await page.locator('[data-wizard-moment="evening"]').isDisabled(), true, 'The evening is greyed out before the opening');
        eq(await page.locator('[data-wizard-step="0"]').getAttribute('aria-current'), 'step');
        eq(await page.locator('[data-wizard-step="1"]').isDisabled(), true);
        eq(await page.locator('[data-wizard-step="6"]').isDisabled(), true);
        eq(await text(page, '[data-morning-open="1"] small'), 'Hier soir : 10 pièces');
        eq(await page.locator('.pd-morning-list').count(), 1, 'One white list, with a band per workshop');
        eq(await texts(page, '.pd-moment-band span'), ['1 produit', '1 produit', '2 produits'], 'Each band counts its products');
        eq(await row(page, CROISSANT).locator('button:visible').count(), 1, 'A row is its name and its quantity: no tick, no − / +');

        // A smaller leftover turns the row orange and asks its reason and its photo on the row.
        await input(page, PAIN_CHOCOLAT).fill('5');
        eq(await focused(page), 'openingProduct=2 openingField=carried_quantity', 'Typing keeps the cursor in the field');
        eq(await text(page, '[data-morning-open="2"] small'), 'Hier soir : 6 pièces. 1 de moins : pourquoi ?');
        ok(await row(page, PAIN_CHOCOLAT).evaluate(r => r.classList.contains('is-gap')), 'The gap row is marked');
        eq(await texts(page, '[data-morning-product="2"] [data-morning-reason]'), ['Périmé', 'Abîmé', 'Qualité', 'Dégustation', 'Autre'], 'The waste reasons as tiles, in the mockup order');
        eq(await row(page, PAIN_CHOCOLAT).locator('[data-waste-photo-input]').count(), 1, 'The photo is a tile of the row, after the reasons');
        eq(await text(page, '[data-morning-product="2"] .pd-photo-tile'), 'Photo');
        eq(await text(page, '.pd-morning-hint'), '1 écart à justifier. Suivant vous y amène.');
        ok(await page.locator('.pd-morning-hint').evaluate(h => h.classList.contains('is-left')), 'What is left is written in amber');
        await input(page, QUICHE).fill('1,1');
        eq(await text(page, '[data-morning-open="4"] small'), 'Hier soir : 1,2 kg. 0,1 kg de moins : pourquoi ?');
        await input(page, QUICHE).fill('1,2');
        eq(await row(page, QUICHE).locator('.pd-morning-fix').isHidden(), true, 'No difference left: the reason goes');
        await input(page, CROISSANT).fill('11');
        ok(await row(page, CROISSANT).evaluate(r => r.classList.contains('is-invalid')), 'More than yesterday’s stock is refused');
        eq(await text(page, '[data-morning-open="1"] small'), 'Quantité invalide : entre 0 et 10 pièces');
        eq(await text(page, '.pd-morning-hint'), '1 quantité à corriger et 1 écart à justifier. Suivant vous y amène.');

        // « Suivant » goes to the first row to complete, in the order of the list.
        await next(page).click({ force: true });
        eq(await focused(page), 'openingProduct=1 openingField=carried_quantity', '« Suivant » takes the cursor to the invalid quantity first');
        eq(await page.locator('[data-wizard-step="0"]').getAttribute('aria-current'), 'step', 'The step stays');
        await input(page, CROISSANT).fill('10');
        // A search that hides the row: « Suivant » clears it and shows the row.
        await page.locator('.pd-moment-search input').fill('quiche');
        eq(await ids(page), [QUICHE]);
        await next(page).click({ force: true });
        eq(await page.locator('.pd-moment-search input').inputValue(), '', 'The search is cleared to show the row');
        eq(await focused(page), 'morningReason=2:expiration', '« Suivant » takes the focus to the first reason of the gap');
        await page.locator('[data-morning-reason="2:damage"]').click();
        eq(await page.locator('[data-morning-reason="2:damage"]').getAttribute('aria-pressed'), 'true');
        eq(await focused(page), 'wastePhotoInput=gallery', 'The reason chosen: the focus goes to the photo');
        eq(await text(page, '.pd-morning-hint'), '1 écart à justifier. Suivant vous y amène.', 'Still a photo to add');
        await page.locator('[data-morning-reason="2:expiration"]').focus();
        await next(page).click({ force: true });
        eq(await focused(page), 'wastePhotoInput=gallery', '« Suivant » with the reason given: the photo is next');
        await row(page, PAIN_CHOCOLAT).locator('[data-waste-photo-input="gallery"]').setInputFiles({ name: 'vitrine.png', mimeType: 'image/png', buffer: png });
        await page.waitForFunction(() => document.querySelector('.pd-morning-hint')?.textContent === '1 corrigé');
        eq(await text(page, '[data-morning-open="2"] small'), 'Hier soir : 6 pièces. 1 de moins : Abîmé, photo jointe.');
        eq(await page.locator('.pd-morning-hint').evaluate(h => h.classList.contains('is-left')), false);
        // A new count keeps the reason and the photo while a difference is left.
        await input(page, PAIN_CHOCOLAT).fill('4');
        eq(await text(page, '[data-morning-open="2"] small'), 'Hier soir : 6 pièces. 2 de moins : Abîmé, photo jointe.');
        await input(page, PAIN_CHOCOLAT).fill('5');
        eq(writes.length, 0, 'Nothing is written before the opening');

        // Cards stay one tap away: the name opens its card, « Voir la liste » comes back to the same row.
        await page.locator('[data-morning-open="3"]').click();
        await page.locator('[data-carry-card]').waitFor();
        ok((await page.locator('[data-carry-card]').innerText()).includes('Baguette tradition'), 'The name opens the product card');
        await page.locator('#pd-list-mode').click();
        await page.locator('[data-morning-product]').first().waitFor();
        eq(await focused(page), 'openingProduct=3 openingField=carried_quantity', 'Back to the list on the same product');

        await next(page).click({ force: true });
        // ---------- Plaques d'hier ----------
        await page.locator('[data-opening-field="overnight_quantity"]').first().waitFor();
        eq(await ids(page), [BAGUETTE, ECLAIR, CROISSANT], 'Step 2 lists PDM products only');
        eq(await text(page, '.pd-morning-head h2'), 'Ce qui a été cuit cette nuit');
        eq(await input(page, CROISSANT).inputValue(), '24', 'Last night’s trays are filled in, as on the approved mockup');
        eq(await text(page, '[data-morning-open="1"] small'), 'Sur plaques hier soir : 24');
        eq(await row(page, CROISSANT).evaluate(r => r.classList.contains('is-gap')), false, 'Baked as on the trays: nothing to note');
        eq(await text(page, '[data-morning-open="3"] small'), 'Rien sur plaques hier soir');
        eq(await page.locator('.pd-morning-col, .pd-morning-group-head').count(), 0, 'No column heads: each row says what it holds, as on the mockup');
        eq(await page.locator('[data-wizard-step="0"]').evaluate(b => b.classList.contains('is-done')), true, 'The leftovers step shows its green tick');
        eq(await page.locator('#pd-add-toggle').evaluate(b => !!b.closest('.pd-moment-more') && !b.closest('.pd-morning-actions')), true, '« Ajouter un produit » sits under the list, not in the footer');
        eq(await page.locator('#pd-morning-back').isEnabled(), true);
        eq(await page.locator('.pd-morning-hint').evaluate(h => h.textContent), '');
        await input(page, CROISSANT).fill('20');
        ok(await row(page, CROISSANT).evaluate(r => r.classList.contains('is-gap')), 'Trays changed: the row is marked');
        eq(await text(page, '[data-morning-open="1"] small'), 'Sur plaques hier soir : 24. Cuit : 20.');
        eq(await text(page, '.pd-morning-hint'), '1 corrigé');
        // « Précédent » keeps everything typed in.
        await page.locator('#pd-morning-back').click();
        await page.locator('[data-opening-field="carried_quantity"]').first().waitFor();
        eq(await input(page, PAIN_CHOCOLAT).inputValue(), '5');
        eq(await page.locator('[data-morning-reason="2:damage"]').getAttribute('aria-pressed'), 'true');
        eq(await text(page, '.pd-morning-hint'), '1 corrigé');
        await next(page).click({ force: true });
        await page.locator('[data-opening-field="overnight_quantity"]').first().waitFor();
        eq(await input(page, CROISSANT).inputValue(), '20');
        eq(await next(page).innerText(), 'Suivant : production');
        await next(page).click({ force: true });

        // ---------- Production ----------
        await page.locator('[data-opening-field="production_quantity"]').first().waitFor();
        await page.locator('[data-morning-product] .pd-morning-bar').first().waitFor();
        eq(await text(page, '.pd-morning-head h2'), 'Ce qu’il faut produire');
        eq(await texts(page, '.pd-moment-band h3'), ['À produire'], 'What to make comes first, in one band');
        const make = await ids(page);
        eq([...make].sort((a, b) => a - b), [CROISSANT, BAGUETTE, TARTE, ECLAIR], 'What runs short and the mandatory tart are listed: ' + make.join(','));
        eq(await text(page, '.pd-morning-enough strong'), '2 produits ont assez pour la journée');
        const fold = page.locator('[data-morning-show]');
        eq([await fold.innerText(), await fold.getAttribute('aria-expanded')], ['Afficher', 'false']);
        await fold.click();
        eq(await texts(page, '.pd-moment-band h3'), ['À produire', 'Assez pour la journée']);
        eq((await ids(page)).slice(make.length).sort((a, b) => a - b), [PAIN_CHOCOLAT, QUICHE], 'The products with enough, once shown');
        eq([await page.locator('[data-morning-show]').innerText(), await focused(page)], ['Masquer', 'morningShow=1'], 'The focus stays on the toggle');
        await page.locator('[data-morning-show]').click();
        eq(await page.locator('.pd-morning-col, .pd-morning-num').count(), 0, 'No column heads: the row says what is there');
        eq(await text(page, '[data-morning-open="1"] small'), 'Assez', 'Under the name: is it enough, in one word');
        eq(await text(page, '[data-morning-product="1"] .pd-morning-line'), 'Restes 10 · plaques 20 · ouverture 54 · ventes 37', 'Under the bar: only the parts that exist');
        eq(await text(page, '[data-morning-product="6"] .pd-morning-line'), 'Ouverture 9 · ventes 9');
        eq(await page.locator('[data-morning-product] .pd-morning-bar').count(), make.length, 'Every row shows its bar');
        eq(await page.locator('.pd-gauge, .pd-gauge-legend, [data-morning-add]').count(), 0, 'The mockup’s bar: no gauge legend, no « + » suggestion buttons');
        // The croissant runs out in the noon rush: one batch of 24 is proposed and already filled in, as on the mockup.
        eq(await input(page, CROISSANT).inputValue(), '24', 'The proposal is filled in');
        eq(await page.locator('.pd-morning-qty-note').evaluateAll(n => n.map(x => x.textContent).join('')), '', 'The number is the proposal: nothing repeats it');
        // One scale for the list: the croissant fills its bar, the baguette only a part of it.
        eq(await row(page, CROISSANT).locator('.pd-morning-bar i').evaluateAll(i => i.map(x => x.className)), ['pd-morning-open', 'pd-morning-make']);
        eq(await row(page, BAGUETTE).locator('.pd-morning-bar i').evaluateAll(i => i.map(x => x.className)), ['pd-morning-open', 'pd-morning-make', 'pd-morning-rest'], 'A smaller product has a shorter bar');
        eq(await row(page, CROISSANT).locator('.pd-morning-stepper').evaluate(s => s.classList.contains('is-set')), false, 'The number proposed is left plain');
        // − / + by batch, or by piece without a batch size.
        eq(await page.locator('[data-morning-step="1:1"]').getAttribute('aria-label'), 'Augmenter de 1 fournée — Croissant');
        eq(await page.locator('[data-morning-step="3:-1"]').getAttribute('aria-label'), 'Diminuer de 1 pièce — Baguette tradition');
        await page.locator('[data-morning-step="1:1"]').click();
        eq(await input(page, CROISSANT).inputValue(), '48', '+ adds one batch');
        eq(await text(page, '[data-morning-product="1"] .pd-morning-qty-note'), 'Proposé 24', 'A changed number keeps the proposal under it');
        ok(await row(page, CROISSANT).locator('.pd-morning-stepper').evaluate(s => s.classList.contains('is-set')), 'and is marked as changed');
        eq(await text(page, '[data-morning-product="1"] .pd-morning-line'), 'Restes 10 · plaques 20 · ouverture 78 · ventes 37', 'The row keeps what was there before production');
        await page.locator('[data-morning-step="1:-1"]').click();
        await page.locator('[data-morning-step="1:-1"]').click();
        eq(await input(page, CROISSANT).inputValue(), '0', '− takes one batch away');
        eq(await page.locator('[data-morning-step="1:-1"]').isDisabled(), true, 'Nothing under 0');
        eq(await text(page, '[data-morning-open="1"] small'), 'Manque 7 avant 14:00', 'Without production, the name says what will be missing and when');
        ok(await page.locator('[data-morning-open="1"] small').evaluate(n => n.className !== ''), 'In its own colour');
        eq(await row(page, CROISSANT).locator('.pd-morning-missing').count(), 1, 'The missing part is drawn');
        await page.locator('[data-morning-step="1:1"]').click();
        eq(await input(page, CROISSANT).inputValue(), '24');
        eq(await focused(page), 'morningStep=1:1', 'The focus stays on the button pressed');

        // The mandatory tart brought down to 0 asks its reason on its row.
        for (let i = 0; i < 3; i++) await page.locator('[data-morning-step="5:-1"]').click();
        eq(await input(page, TARTE).inputValue(), '0');
        eq(await text(page, '[data-morning-open="5"] small'), 'Obligatoire, rien à l’ouverture : pourquoi ?');
        eq(await texts(page, '[data-morning-product="5"] [data-morning-absence]'), ['Ingrédients manquants', 'Autre motif']);
        eq(await text(page, '.pd-morning-hint'), '1 produit obligatoire à justifier. Suivant vous y amène.');
        eq(await next(page).innerText(), 'Suivant : ouverture');
        await next(page).click({ force: true });
        eq(await focused(page), 'morningAbsence=5:missing_ingredients', '« Suivant » takes the focus to the first reason');
        await page.locator('[data-morning-absence="5:other"]').click();
        eq(await focused(page), 'morningComment=5', '« Autre motif » takes the focus to its comment');
        eq(await text(page, '.pd-morning-hint'), '1 produit obligatoire à justifier. Suivant vous y amène.', 'The comment is still missing');
        await input(page, CROISSANT).focus();
        await next(page).click({ force: true });
        eq(await focused(page), 'morningComment=5', '« Suivant » goes back to the comment');
        await page.locator('[data-morning-comment="5"]').fill('Four en panne');
        eq(await text(page, '.pd-morning-hint'), '38 pièces pour 3 produits. Tarte au sucre : il en manquera encore avant 14:00.', 'Nothing left: the footer says what is made, and what stays short');
        await page.locator('[data-morning-absence="5:missing_ingredients"]').click();
        eq(await page.locator('[data-morning-comment="5"]').isHidden(), true, 'Another reason: no comment');
        eq(await page.locator('[data-morning-absence="5:missing_ingredients"]').getAttribute('aria-pressed'), 'true');
        await next(page).click({ force: true });

        // ---------- Ouverture ----------
        await page.locator('.pd-moment-tiles').waitFor();
        eq(await text(page, '.pd-morning-head h2'), 'Vérifier et ouvrir la journée');
        eq(await page.locator('[data-wizard-step="6"]').getAttribute('aria-current'), 'step');
        eq(await page.locator('[data-wizard-step="2"]').evaluate(b => b.classList.contains('is-done')), true);
        eq(await texts(page, '.pd-moment-tile'), ['Restes d’hier 4 produits, 1 corrigé', 'Plaques d’hier 3 produits, 1 corrigé', 'Production 38 pièces pour 3 produits']);
        const notes = async () => page.locator('.pd-moment-note').evaluateAll(n => n.map(x => [x.querySelector('strong').textContent, x.querySelector('small').textContent, x.querySelector('button').textContent]));
        const reviewed = await notes();
        eq(reviewed.slice(0, 3), [
            ['Pain au chocolat', '5 au lieu de 6 hier soir. Abîmé, photo jointe.', 'Restes'],
            ['Croissant', '20 cuit cette nuit au lieu des 24 sur plaques.', 'Plaques'],
            ['Tarte au sucre', 'Rien à l’ouverture. Motif : Ingrédients manquants.', 'Production'],
        ]);
        eq(reviewed.slice(3), [['Tarte au sucre', 'Rien de produit\u00a0: il en manquera 3 avant 14:00.', 'Production']], 'Then what stays short with this production');
        eq(await next(page).innerText(), 'Ouvrir la journée');
        eq(await text(page, '.pd-morning-hint'), '');
        // A note takes the worker back to its row, and the opening review is one tap away again.
        await page.locator('[data-morning-note="1:1"]').click();
        await page.locator('[data-opening-field="overnight_quantity"]').first().waitFor();
        eq(await focused(page), 'openingProduct=1 openingField=overnight_quantity', 'The note opens its step on its row');
        eq(await page.locator('[data-wizard-step="6"]').isEnabled(), true, 'The opening review stays reachable');
        await page.locator('[data-wizard-step="6"]').click();
        await page.locator('.pd-moment-tiles').waitFor();

        // The opening sent is the cards' one.
        await next(page).click({ force: true });
        await page.locator('#pd-footer .k-msg.is-error').waitFor();
        eq(writes.map(w => w.path), ['/kitchen/production-day/open']);
        // This server refused it: the review stays, and the same button sends the same request again.
        eq(await text(page, '#pd-footer .k-msg'), 'Pas encore enregistré.');
        await page.getByRole('button', { name: 'Réessayer' }).click();
        await page.waitForTimeout(400);
        eq(writes.length, 2);
        eq(writes[1].body, writes[0].body, 'Same request, same identifier: never a second opening');
        eq(typeof writes[0].body.request_id, 'string');
        const lines = Object.fromEntries(writes[0].body.lines.map(line => [line.id_product, line]));
        eq(Object.keys(lines).map(Number).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6]);
        eq(lines[CROISSANT].quantity, '54');
        eq(lines[CROISSANT].opening_details, { carried_quantity: '10', overnight_quantity: '20', production_quantity: '24', stock_checked: true, absence_reason: null, absence_comment: null });
        eq(lines[QUICHE].opening_details.carried_quantity, '1.2');
        eq(lines[PAIN_CHOCOLAT].opening_details.carried_quantity, '5');
        eq(lines[PAIN_CHOCOLAT].waste_allocations, [{ reason: 'damage', quantity: '1', comment: null }], 'The gap’s reason, for the whole difference');
        eq([lines[PAIN_CHOCOLAT].photo_ids.length, lines[PAIN_CHOCOLAT].discard_confirmed], [1, true], 'With its photo');
        eq(lines[TARTE].opening_details.absence_reason, 'missing_ingredients');
        eq(Object.values(lines).every(line => line.opening_details.stock_checked === true), true);
        eq(writes[0].body.workflow_version, 2);
        eq(errors, [], 'No page errors');
        await page.close();

        // ---------- Layouts: nothing wider than the screen, whole step names, reason tiles inside the row ----------
        for (const width of [768, 390]) {
            const { page, errors } = await open(browser, { width, height: 860 });
            eq(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, width + ' px: no sideways scroll');
            await input(page, PAIN_CHOCOLAT).fill('5');
            for (const id of [CROISSANT, QUICHE, PAIN_CHOCOLAT]) {
                const box = await row(page, id).boundingBox(), q = await input(page, id).boundingBox();
                ok(q.x >= box.x - 1 && q.x + q.width <= box.x + box.width + 1 && q.height >= 44, width + ' px: the quantity is a finger-sized field inside the row');
            }
            const box = await row(page, PAIN_CHOCOLAT).boundingBox();
            const reasons = await page.locator('[data-morning-product="2"] [data-morning-reason]').evaluateAll(b => b.map(x => { const r = x.getBoundingClientRect(); return { left: r.left, right: r.right, height: r.height, cut: x.scrollWidth > x.clientWidth + 1 }; }));
            ok(reasons.every(r => r.left >= box.x - 1 && r.right <= box.x + box.width + 1 && r.height >= 44 && !r.cut), width + ' px: the reason tiles fit in the row, finger-sized: ' + JSON.stringify(reasons));
            const labels = await page.locator('[data-wizard-step]:visible .pd-wizard-label').evaluateAll(l => l.map(x => x.scrollWidth <= x.clientWidth + 1 && x.getClientRects().length <= Math.max(1, x.textContent.split(' ').length)));
            eq(labels, [true, true, true, true], width + ' px: step names are never cut inside a word');
            eq(await page.locator('.pd-morning-hint').isVisible(), true, width + ' px: what is left stays written under the buttons');
            const alone = await page.locator('.pd-morning-actions').evaluate(n => [n.children.length, Math.round(n.clientWidth - n.firstElementChild.offsetWidth)]);
            ok(alone[0] === 1 && alone[1] <= 32, width + ' px: the only button of the first step takes the whole line: ' + alone);
            eq(await next(page).innerText(), width < 700 ? 'Suivant' : 'Suivant : plaques d’hier', width + ' px: the next step is named on the tablet only');
            await input(page, PAIN_CHOCOLAT).fill('6');
            await next(page).click();
            await page.locator('#pd-morning-back').waitFor();
            const [a, b] = await page.locator('.pd-morning-actions > button').evaluateAll(x => x.map(y => y.getBoundingClientRect().top));
            eq(Math.round(a), Math.round(b), width + ' px: then the two buttons share one line');
            eq(errors, []);
            await page.close();
        }

        // ---------- Portions: a quarter less is a gap of 0,25 ----------
        {
            const half = { id: 1, type: 'ONE_HALF', label: '1/2', numerator: 1, denominator: 2 }, quarter = { id: 2, type: 'ONE_QUARTER', label: '1/4', numerator: 1, denominator: 4 };
            const { page, errors } = await open(browser, { edit: rows => { rows.find(p => p.id_product === CROISSANT).portions = [half, quarter]; } });
            await input(page, CROISSANT).fill('9,75');
            eq(await row(page, CROISSANT).evaluate(r => r.classList.contains('is-invalid')), false, 'A product sold in quarters takes a quarter');
            eq(await text(page, '[data-morning-open="1"] small'), 'Hier soir : 10 pièces. 0,25 de moins : pourquoi ?');
            eq(errors, []);
            await page.close();
        }

        // ---------- Checked late: the sales still expected, and the last window open until closing ----------
        {
            const late = average => [{ key: 'evening', label: '14:00 +', start: '14:00:00', end: '24:00:00', current: true, average: average(() => '5'), remaining_average: average(() => '2') }];
            const { page, errors } = await open(browser, { windows: late });
            await next(page).click({ force: true });
            await page.locator('[data-opening-field="overnight_quantity"]').first().waitFor();
            await next(page).click({ force: true });
            await page.locator('[data-morning-product] .pd-morning-bar').first().waitFor();
            if (await page.locator('[data-morning-show][aria-expanded="false"]').count()) await page.locator('[data-morning-show]').click();
            eq(await text(page, '[data-morning-product="1"] .pd-morning-line'), 'Restes 10 · plaques 24 · ouverture 34 · ventes 2', 'Only the sales still expected count');
            while (Number(await input(page, ECLAIR).inputValue()) > 0) await page.locator('[data-morning-step="6:-1"]').click();
            eq(await text(page, '[data-morning-open="6"] small'), 'Manque 2 d’ici la fermeture', 'A window open until closing says « d’ici la fermeture »');
            const statuses = await texts(page, '[data-morning-product] .pd-morning-name small, [data-morning-open] small');
            eq(statuses.filter(line => line.includes('14:00') || /avant\s*$/.test(line)), [], 'No status ends at the start of the last window: ' + statuses.join(' | '));
            ok((await text(page, '.pd-morning-hint')).endsWith('Éclair chocolat : il en manquera encore d’ici la fermeture.'), 'The footer says it too: ' + await text(page, '.pd-morning-hint'));
            eq(errors, []);
            await page.close();
        }

        // ---------- Phone: « Suivant » shows the row to complete clear of the sticky bars ----------
        {
            const { page, errors } = await open(browser, { width: 390, height: 740, many: 24 });
            await page.emulateMedia({ reducedMotion: 'reduce' });
            const all = await ids(page), last = all[all.length - 1];
            const stock = Number(await input(page, last).inputValue().then(v => v.replace(',', '.')));
            await input(page, last).fill(String(stock - 1));
            await page.evaluate(() => window.scrollTo(0, 0));
            await next(page).click({ force: true });
            const shown = await page.evaluate(() => {
                const active = document.activeElement, top = document.querySelector('.app-topbar')?.getBoundingClientRect().bottom || 0;
                const bottom = document.querySelector('.pd-bottom-dock').getBoundingClientRect().top, box = active?.getBoundingClientRect();
                return { reason: active?.dataset.morningReason || '', clear: !!box && box.top >= top - 1 && box.bottom <= bottom + 1 };
            });
            eq(shown, { reason: last + ':expiration', clear: true }, 'The last row’s reason has the focus, clear of the sticky bars');
            await page.waitForTimeout(200);
            await page.screenshot({ path: path.join(fixtureDir, 'production-morning-next-390.png') });
            eq(errors, []);
            await page.close();
        }

        // ---------- Without an employee: the button at the bottom, no second employee list ----------
        {
            const { page, errors } = await open(browser, { shift: false, ready: '.pd-start' });
            eq(await page.locator('#pd-worker-required, #pd-body .tablet-worker-grid, #pd-body [data-shift-action]').count(), 0, 'No employee list on the page: the header drawer is the only one');
            eq(await page.locator('#pd-footer button').evaluateAll(b => b.map(x => x.dataset.shiftAction)), ['login'], 'One button at the bottom, which opens the employee drawer');
            eq(await page.locator('#tabletWorkerStatus [data-shift-action]:visible, .pd-page-heading:visible').count(), 0, 'It replaces the one at the top');
            eq(await page.locator('[data-morning-product] input').count(), 0, 'Nothing to enter before an employee starts');
            eq(errors, []);
            await page.close();
        }

        // ---------- 477 products ----------
        {
            const { page, errors } = await open(browser, { width: 1024, height: 900, many: 471 });
            const count = await page.locator('[data-morning-product]').count();
            ok(count > 400, 'Every product with stock is listed (' + count + ')');
            const time = async selector => page.evaluate(selector => new Promise(resolve => {
                const start = performance.now();
                document.querySelector(selector).click();
                requestAnimationFrame(() => setTimeout(() => resolve(performance.now() - start)));
            }), selector);
            const step = await time('#pd-wizard-next');
            ok(step < 1500, '477 products: « Suivant » draws the trays in ' + Math.round(step) + ' ms');
            await page.locator('[data-opening-field="overnight_quantity"]').first().waitFor();
            const start = Date.now();
            await next(page).click({ force: true });
            await page.locator('[data-morning-product] .pd-morning-bar').first().waitFor();
            ok(Date.now() - start < 4000, '477 products: the production list with gauges opens in ' + (Date.now() - start) + ' ms');
            const listed = await page.locator('[data-morning-product]').count(), folded = Number((await page.locator('.pd-morning-enough strong').innerText().catch(() => '0')).match(/\d+/)?.[0] || 0);
            eq(listed + folded, 477, '477 products: listed or folded with enough for the day (' + listed + ' + ' + folded + ')');
            eq(errors, []);
            await page.close();
        }
        console.log('Production-day morning list: ' + checks + ' checks PASS (list by default, moments, four steps, Suivant to the first row left, gap reason and photo on the row, last night’s trays filled in, Précédent keeps the input, production proposed and − / + by batch, one bar scale, production fold, absence on the row, opening review and its notes, open payload, sales still expected, window until closing, phone focus, no employee list, 2 layouts, 477 products)');
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exit(1); });
