const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const reviewCarry = require('./helpers/carry-review.cjs');

// Fin de l'étape « Stock de la veille » : seule la quantité vendable de cette étape est contrôlée.
// Une production prévue mal formée ne bloque plus le passage aux étapes 2 et 3 ; elle se corrige à l'étape 3.
const root = path.resolve(__dirname, '..');
const fixtureDir = process.env.KITCHEN_DAY_FIXTURE_DIR || path.join(os.tmpdir(), 'kitchen-day-mvp');
const fixture = fs.readFileSync(path.join(fixtureDir, 'kitchen-runtime-day.html'), 'utf8').replace('id="production-day"', 'id="production-day" data-walk-mode="card"')/* the morning walked as product cards */;
const seedPattern = /(<script id="pd-seed"[^>]*>)([\s\S]*?)(<\/script>)/;
const original = JSON.parse(fixture.match(seedPattern)[2]);
const HALF = 701, PADDED = 702, PLAIN = 703;

async function open(browser, plans) {
    const page = await browser.newPage({ locale: 'fr-BE', viewport: { width: 1024, height: 900 } });
    const errors = [], writes = [];
    page.on('pageerror', error => errors.push(error.message));
    const base = original.products[0];
    const product = (id, name, stock) => ({
        ...base, id_product: id, name, in_stock: stock, stock_quantity: stock, planned_production_quantity: plans[id],
        stock_portions: [], portions: [], unit: 'piece', is_piece_based: 1, is_divisible: 0, is_pdm: 0, is_mandatory_assortment: 0,
        is_active: 1, sale_enabled: 1, supported: true, default_opening: true, sector_id: 1, sector_name: 'Boulangerie',
        category_id: 1, category_name: 'Pain',
    });
    const sheet = {
        ...original, wizard_version: 2, status: 'NOT_OPEN', default_view: 'opening', read_only: false, late_closing: false,
        opening_blocker: null, stock_check: null, production_issue: null, preparation_revision: 0, can_prepare: true,
        prepared_for_today: { lines: [] },
        products: [product(HALF, 'Plan demi-pièce', '5.0000'), product(PADDED, 'Plan six décimales', '3.0000'), product(PLAIN, 'Plan entier', '4.0000')],
    };
    await page.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.pathname.startsWith('/kitchen/assets/')) {
            const file = path.join(root, 'public', url.pathname.slice('/kitchen/'.length));
            return route.fulfill({ contentType: file.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.existsSync(file) ? fs.readFileSync(file) : '' });
        }
        if (request.method() === 'POST' && url.pathname.startsWith('/kitchen/production-day')) {
            writes.push(url.pathname);
            return route.fulfill({ status: 500, json: { success: false } });
        }
        if (url.pathname.startsWith('/kitchen/production-day/')) return route.fulfill({ json: { success: true, data: { status: 'not_configured', windows: [] } } });
        if (url.pathname.startsWith('/kitchen/ajax/')) return route.fulfill({ json: { success: true, count: 0, total: 0 } });
        return route.fulfill({ contentType: 'text/html', body: fixture.replace(seedPattern, (_, before, _seed, after) => before + JSON.stringify(sheet) + after) });
    });
    await page.goto('http://kitchen.test/kitchen/production-day');
    await page.locator('[data-carry-card]').waitFor();
    return { page, errors, writes };
}

const view = page => page.locator('#production-day').getAttribute('data-wizard-view');
const total = page => page.locator('[data-add-total="opening"] strong').innerText();
const step = (page, n) => page.locator(`[data-wizard-step="${n}"]`);

(async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
    let checks = 0;
    try {
        // A half piece planned for a piece product, and a plan sent with six decimals.
        const { page, errors, writes } = await open(browser, { [HALF]: '2.5', [PADDED]: '12.000000', [PLAIN]: 0 });
        await reviewCarry(page);
        assert.equal(await page.locator('#pd-feedback').innerText(), '', 'No error when every carried quantity is valid');
        assert.equal(await view(page), 'night', 'Step 1 hands over to step 2');
        assert.equal(await step(page, 1).getAttribute('aria-current'), 'step');
        assert.equal(await step(page, 0).isDisabled(), false, 'Step 1 stays reachable');
        assert.equal(await step(page, 1).isDisabled(), false, 'Step 2 is unlocked');
        checks += 5;

        await page.locator('#pd-wizard-next').click();
        assert.equal(await view(page), 'production', 'Step 2 hands over to step 3');
        assert.equal(await step(page, 2).isDisabled(), false, 'Step 3 is unlocked');
        checks += 2;

        // « Afficher les manquants » leads to the product whose planned quantity is invalid.
        await page.locator(`[data-production-jump="${PLAIN}"]`).click();
        await page.locator('#pd-wizard-missing').click();
        assert.equal(await page.locator(`[data-opening-product="${HALF}"][data-opening-field="production_quantity"]`).count(), 1, 'The guide opens the invalid product');
        assert.equal(await page.evaluate(() => document.activeElement?.dataset.openingField), 'production_quantity', 'Its quantity has the focus');
        checks += 2;

        // The six-decimal plan is read as 12; the half piece is shown on its product, to be corrected there.
        await page.locator(`[data-production-jump="${PADDED}"]`).click();
        const padded = page.locator(`[data-opening-product="${PADDED}"][data-opening-field="production_quantity"]`);
        assert.equal(await padded.inputValue(), '12');
        assert.match(await total(page), /^15\D/, 'Carried 3 + planned 12');
        await page.locator(`[data-production-jump="${HALF}"]`).click();
        const half = page.locator(`[data-opening-product="${HALF}"][data-opening-field="production_quantity"]`);
        assert.equal(await total(page), '—', 'The half piece is flagged on its own product');
        assert.equal(await page.locator('#pd-wizard-next').isDisabled(), true, 'The day cannot open with a half piece');
        checks += 4;

        await half.fill('3');
        assert.match(await total(page), /^8\D/, 'Corrected: carried 5 + 3');
        checks++;
        assert.deepEqual(writes, [], 'Nothing is saved before the day is opened');
        assert.deepEqual(errors, []);
        checks += 2;
        await page.close();
        console.log(`Production-day carry review with plan quantities: ${checks} checks PASS`);
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
