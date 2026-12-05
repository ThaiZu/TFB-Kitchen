const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// Le matin en cours (quantités saisies, écrans validés par « Suivant », étape atteinte) survit à un rechargement de la page et à une
// relecture de la journée (par exemple après un refus d'ouverture) : seul un produit dont le stock a changé depuis sa vérification est à revérifier.
const root = path.resolve(__dirname, '..');
const fixtureDir = process.env.KITCHEN_DAY_FIXTURE_DIR || path.join(os.tmpdir(), 'kitchen-day-mvp');
const fixture = fs.readFileSync(path.join(fixtureDir, 'kitchen-runtime-day.html'), 'utf8');
const seedPattern = /(<script id="pd-seed"[^>]*>)([\s\S]*?)(<\/script>)/;
const textPattern = /(<script id="pd-translations"[^>]*>)([\s\S]*?)(<\/script>)/;
const original = JSON.parse(fixture.match(seedPattern)[2]);
const french = { ...Object.fromEntries(Object.entries(JSON.parse(fixture.match(textPattern)[2])).filter(([key]) => !key.endsWith('_closing'))), ...JSON.parse(fs.readFileSync(path.join(root, 'src/core/I18n/translations/page/fr/production_day.json'), 'utf8')) };

const CROISSANT = 1, PAIN_CHOCOLAT = 2, BAGUETTE = 3, QUICHE = 4, TARTE = 5, ECLAIR = 6;
// [id, name, stock, PDM, mandatory, unit]
const catalogue = [
    [CROISSANT, 'Croissant', '10.0000', 1, false, 'piece'],
    [PAIN_CHOCOLAT, 'Pain au chocolat', '6.0000', 0, false, 'piece'],
    [BAGUETTE, 'Baguette tradition', '4.0000', 1, false, 'piece'],
    [QUICHE, 'Quiche lorraine', '1.2000', 0, false, 'kg'],
    [TARTE, 'Tarte au sucre', '0.0000', 0, true, 'piece'],
    [ECLAIR, 'Éclair chocolat', '0.0000', 1, false, 'piece'],
];
const base = original.products[0];
const products = () => catalogue.map(([id_product, name, stock, pdm, mandatory, unit], index) => ({
    ...base, id_product, name, in_stock: stock, stock_quantity: stock, last_movement_id: String(100 + index), unit, is_piece_based: unit === 'kg' ? 0 : 1, is_divisible: unit === 'kg' ? 1 : 0,
    portions: [], stock_portions: [], shelf_life_category: 'SSL', sector_id: 1, sector_name: 'Boulangerie', category_id: 10, category_name: 'Boulangerie', category_groups: [],
    is_active: 1, sale_enabled: 1, supported: true, is_pdm: pdm, is_mandatory_assortment: mandatory, default_opening: true, previous_carryover: null,
}));
const sheetWith = (rows, status = 'NOT_OPEN') => ({
    ...structuredClone(original), wizard_version: 2, status, revision: 0, read_only: false, default_view: 'opening', opening_blocker: null,
    stock_check: null, production_issue: null, late_closing: false, scope_conflict: false, overview_only: false, preparation_revision: 0, can_prepare: true,
    absence_reasons: ['missing_ingredients', 'other'], reconciliation_pilot: true, products: rows, prepared_for_today: { lines: [] },
});

let checks = 0;
const ok = (value, label) => { assert.ok(value, label); checks++; };
const same = (actual, expected, label) => { assert.deepEqual(actual, expected, label); checks++; };

(async () => {
    const browser = await chromium.launch({ headless: true });
    try {
        const context = await browser.newContext({ locale: 'fr-BE', viewport: { width: 1024, height: 900 } });
        const page = await context.newPage(), errors = [], writes = [];
        page.on('pageerror', error => errors.push(error.message));
        // The page serves `served`; the day read after a refused opening serves `reread`; the opening answers from `answers`.
        let served = sheetWith(products()), reread = null;
        const answers = [];
        await page.route('**/*', async route => {
            const request = route.request(), url = new URL(request.url());
            if (url.pathname.startsWith('/kitchen/assets/')) {
                const file = path.join(root, 'public', url.pathname.slice('/kitchen/'.length));
                return route.fulfill({ contentType: file.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.existsSync(file) ? fs.readFileSync(file) : '' });
            }
            if (request.method() === 'POST' && url.pathname.startsWith('/kitchen/production-day/')) {
                writes.push({ path: url.pathname, body: request.postDataJSON() });
                const answer = answers.shift() || { status: 500, json: { success: false } };
                return route.fulfill(answer);
            }
            if (url.pathname === '/kitchen/production-day/data') { if (reread) served = reread; return route.fulfill({ json: { success: true, data: served } }); }
            if (url.pathname === '/kitchen/production-day/windows') return route.fulfill({ json: { success: true, data: { status: 'unavailable', windows: [] } } });
            if (url.pathname.startsWith('/kitchen/production-day/') || url.pathname.startsWith('/kitchen/ajax/')) return route.fulfill({ json: { success: true, count: 0, total: 0 } });
            if (url.pathname !== '/kitchen/production-day') return route.fulfill({ status: 404, json: { success: false } });
            return route.fulfill({ contentType: 'text/html', body: fixture
                .replace(/<html lang="[^"]*"/, '<html lang="fr"')
                .replace(textPattern, (_, before, _text, after) => before + JSON.stringify(french).replace(/</g, '\\u003c') + after)
                .replace(seedPattern, (_, before, _seed, after) => before + JSON.stringify(served).replace(/</g, '\\u003c') + after) });
        });
        const view = () => page.locator('#production-day').getAttribute('data-wizard-view');
        const row = id => page.locator('[data-morning-product="' + id + '"]');
        const step = index => page.locator('[data-wizard-step="' + index + '"]');
        const done = async () => page.locator('[data-wizard-step]:visible').evaluateAll(nodes => nodes.filter(node => node.classList.contains('is-done')).map(node => Number(node.dataset.wizardStep)));
        const goStep = async index => { await step(index).click(); await page.waitForSelector(index === 6 ? '.pd-moment-tiles' : '[data-morning-product]'); };
        // « Suivant » stays pressable while something is left (aria-disabled): it then takes the worker to the row to complete.
        const next = () => page.locator('#pd-wizard-next').click({ force: true });
        const stored = () => page.evaluate(() => Object.keys(localStorage).filter(key => key.endsWith(':morning')));

        await page.goto('http://kitchen.test/kitchen/production-day');
        await page.waitForSelector('[data-morning-product]');
        same(await view(), 'carry', 'The morning starts on the leftovers');
        await next();
        same(await view(), 'night', '« Suivant » confirms the leftovers: the trays of last night');
        await next();
        same(await view(), 'production', '« Suivant » confirms the trays: the production of the day');
        await row(BAGUETTE).locator('input').fill('7');
        await row(TARTE).locator('input').fill('2');

        // 1. The page reloads (worker change, another page and back, a tablet asleep): the morning is where it was.
        await page.reload();
        await page.waitForSelector('[data-morning-product]');
        same(await view(), 'production', 'After a reload the morning stays on the production step');
        same(await row(BAGUETTE).locator('input').inputValue(), '7', 'The production typed in is kept');
        same(await row(TARTE).locator('input').inputValue(), '2', 'Every typed production is kept');
        same(await done(), [0, 1], 'The leftovers and the trays stay confirmed');
        await goStep(0);
        same(await view(), 'carry');
        await goStep(1);
        same(await view(), 'night');
        await goStep(2);
        same(await view(), 'production', 'The production step stays reachable');
        await next();
        same(await view(), 'review', '« Suivant » confirms the production: the opening review');
        await page.reload();
        await page.waitForSelector('.pd-moment-tiles');
        same(await view(), 'review', 'After a reload the morning stays on the opening review');
        same(await done(), [0, 1, 2], 'Every step of the morning stays confirmed');

        // 2. The opening is refused because a pain au chocolat was sold meanwhile: the day is read again. Only that product is to check again.
        const sold = products();
        sold.find(p => p.id_product === PAIN_CHOCOLAT).stock_quantity = '5.0000';
        sold.find(p => p.id_product === PAIN_CHOCOLAT).in_stock = '5.0000';
        sold.find(p => p.id_product === PAIN_CHOCOLAT).last_movement_id = '999';
        reread = sheetWith(sold);
        answers.push({ status: 409, json: { success: false, description: 'KITCHEN_DAY_CHANGED' } });
        await next();
        await page.waitForFunction(() => document.querySelector('#production-day')?.dataset.wizardView === 'carry');
        same(writes.length, 1, 'One opening sent');
        same(await row(PAIN_CHOCOLAT).locator('input').inputValue(), '5', 'Its leftover proposes the new stock');
        same(await page.locator('.pd-morning-moved').innerText(), 'Le stock a changé depuis votre vérification. À vérifier à nouveau : Pain au chocolat.', 'The leftovers name the only product to check again');
        same(await step(1).isDisabled(), true, 'The leftovers are confirmed again before the trays');
        const kept = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.endsWith(':morning')))));
        same(kept.drafts.filter(([, draft]) => !draft.stock_checked).map(([id]) => Number(id)), [PAIN_CHOCOLAT], 'Only the product whose stock changed is to check again');
        await page.screenshot({ path: path.join(fixtureDir, 'production-morning-moved.png') });
        await next();
        same(await view(), 'night', 'Back to the trays');
        await next();
        same(await view(), 'production', 'Back to the production');
        same(await row(BAGUETTE).locator('input').inputValue(), '7', 'The production typed before the refusal is kept');
        await next();
        same(await view(), 'review', 'Back to the opening review');

        // 3. The opening goes through: what was kept is sent, then forgotten.
        answers.push({ status: 200, json: { success: true } });
        reread = sheetWith(sold, 'OPEN');
        await next();
        await page.waitForFunction(() => document.querySelector('#production-day')?.dataset.wizardView !== 'review');
        const sent = Object.fromEntries(writes[1].body.lines.map(line => [line.id_product, line.opening_details]));
        same(sent[BAGUETTE].production_quantity, '7', 'The opening sends the production typed in before the reload');
        same(sent[TARTE].production_quantity, '2', 'The opening sends every kept production');
        same(sent[PAIN_CHOCOLAT].carried_quantity, '5', 'The opening sends the leftover checked again');
        ok(Object.values(sent).every(details => details.stock_checked === true), 'Every line is sent as checked');
        same(await stored(), [], 'Once the day is open the kept morning is forgotten');
        same(errors, [], 'No page error');
        await context.close();

        // 4. A morning kept for another date is not used, and is cleared.
        const later = await browser.newContext({ locale: 'fr-BE', viewport: { width: 1024, height: 900 } });
        const next2 = await later.newPage();
        await next2.route('**/*', async route => {
            const request = route.request(), url = new URL(request.url());
            if (url.pathname.startsWith('/kitchen/assets/')) {
                const file = path.join(root, 'public', url.pathname.slice('/kitchen/'.length));
                return route.fulfill({ contentType: file.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.existsSync(file) ? fs.readFileSync(file) : '' });
            }
            if (url.pathname.startsWith('/kitchen/production-day/') || url.pathname.startsWith('/kitchen/ajax/')) return route.fulfill({ json: { success: true, count: 0, total: 0, data: { status: 'unavailable', windows: [] } } });
            if (url.pathname !== '/kitchen/production-day') return route.fulfill({ status: 404, json: { success: false } });
            return route.fulfill({ contentType: 'text/html', body: fixture
                .replace(/<html lang="[^"]*"/, '<html lang="fr"')
                .replace(textPattern, (_, before, _text, after) => before + JSON.stringify(french).replace(/</g, '\\u003c') + after)
                .replace(seedPattern, (_, before, _seed, after) => before + JSON.stringify(sheetWith(products())).replace(/</g, '\\u003c') + after) });
        });
        const sheet = sheetWith(products());
        const oldKey = 'kitchen-production-day:' + sheet.shop_id + ':2000-01-01:' + (sheet.sector_id ?? 0) + ':morning';
        await next2.goto('http://kitchen.test/kitchen/production-day');
        await next2.waitForSelector('[data-morning-product]');
        await next2.evaluate(key => localStorage.setItem(key, JSON.stringify({ date: '2000-01-01', step: 2, reached: 2, night: [], production: [], drafts: [] })), oldKey);
        await next2.reload();
        await next2.waitForSelector('[data-morning-product]');
        same(await next2.locator('#production-day').getAttribute('data-wizard-view'), 'carry', 'A morning of another date is not used');
        same(await next2.evaluate(key => localStorage.getItem(key), oldKey), null, 'A morning of another date is cleared');
        await later.close();
    } finally {
        await browser.close();
    }
    console.log('Production-day morning resume: ' + checks + ' checks PASS (reload, refused opening re-read, changed stock only, opening sends kept values, old dates cleared)');
})().catch(error => { console.error(error); process.exit(1); });
