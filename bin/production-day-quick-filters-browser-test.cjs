const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// Stock actuel : filtres rapides « Manque / Va manquer / Assez / Tous » et recuissons proposées, arrondies à la fournée.
const root = path.resolve(__dirname, '..');
const fixtureDir = process.env.KITCHEN_DAY_FIXTURE_DIR || path.join(os.tmpdir(), 'kitchen-day-mvp');
const fixture = fs.readFileSync(path.join(fixtureDir, 'kitchen-runtime-day.html'), 'utf8');
const seedPattern = /(<script id="pd-seed"[^>]*>)([\s\S]*?)(<\/script>)/;
const textPattern = /(<script id="pd-translations"[^>]*>)([\s\S]*?)(<\/script>)/;
const original = JSON.parse(fixture.match(seedPattern)[2]);
const french = { ...JSON.parse(fixture.match(textPattern)[2]), ...JSON.parse(fs.readFileSync(path.join(root, 'src/core/I18n/translations/page/fr/production_day.json'), 'utf8')) };

const CROISSANT = 901, CHAUSSON = 902, BAGUETTE = 903, ECLAIR = 904, QUICHE = 905, PAIN = 906, TARTE = 907, CAKE = 908;
// [id, name, stock, rest of the current window, next window, unit]
const products = [
    [CROISSANT, 'Croissant', '3.0000', '4', '11', 'piece'],
    [CHAUSSON, 'Chausson aux pommes', '0.0000', '2', '3', 'piece'],
    [BAGUETTE, 'Baguette tradition', '8.0000', '5', '28', 'piece'],
    [ECLAIR, 'Éclair chocolat', '1.0000', '1', '6', 'piece'],
    [QUICHE, 'Quiche lorraine', '1.2000', '0.4', '1.5', 'kg'],
    [PAIN, 'Pain gris', '20.0000', '3', '5', 'piece'],
    [TARTE, 'Tarte au sucre', '0.0000', '0', '0', 'piece'],
    [CAKE, 'Cake marbré', '5.0000', null, null, 'piece'],
];
const sizes = { [CROISSANT]: 24, [CHAUSSON]: 12, [BAGUETTE]: 20, [QUICHE]: 2.5, [CAKE]: 1 };

async function open(browser, { batches = 'ok', windows = 'ok' } = {}) {
    const page = await browser.newPage({ locale: 'fr-BE', viewport: { width: 1024, height: 900 } });
    const errors = [], writes = [];
    page.on('pageerror', error => errors.push(error.message));
    const base = original.products[0];
    const rows = products.map(([id_product, name, stock, , , unit]) => ({
        ...base, id_product, name, in_stock: stock, stock_quantity: stock, unit, is_piece_based: unit === 'kg' ? 0 : 1, is_divisible: unit === 'kg' ? 1 : 0,
        portions: [], stock_portions: [], shelf_life_category: 'SSL', sector_id: 1, sector_name: 'Boulangerie', category_id: 1, category_name: 'Viennoiserie',
        is_active: 1, sale_enabled: 1, supported: true, is_pdm: 0, is_mandatory_assortment: 0,
    }));
    const sheet = { ...original, status: 'OPEN', default_view: 'stock', read_only: false, late_closing: false, opening_blocker: null, stock_check: null, products: rows, stock_products: [] };
    const map = index => Object.fromEntries(products.filter(row => row[index] !== null).map(row => [row[0], row[index]]));
    const forecast = [
        { key: 'morning', label: '07:00–11:00', current: false, average: map(3) },
        { key: 'noon', label: '11:00–14:00', current: true, average: map(3), remaining_average: map(3) },
        { key: 'afternoon', label: '14:00–19:00', current: false, average: map(4) },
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
        if (url.pathname === '/kitchen/production-day/windows') {
            return windows === 'ok' ? route.fulfill({ json: { success: true, data: { status: 'available', windows: forecast } } }) : route.fulfill({ status: 503, json: { success: false } });
        }
        if (url.pathname === '/kitchen/production-day/batches') {
            return batches === 'ok' ? route.fulfill({ json: { success: true, data: { sizes } } }) : route.fulfill({ status: 503, json: { success: false, code: 503 } });
        }
        if (url.pathname === '/kitchen/production-day/stock-values') return route.fulfill({ json: { success: true, data: { date: sheet.date, currency: 'EUR', prices: {}, sold: {} } } });
        if (url.pathname.startsWith('/kitchen/ajax/')) return route.fulfill({ json: { success: true, count: 0, total: 0 } });
        return route.fulfill({ contentType: 'text/html', body: fixture
            .replace(/<html lang="[^"]*"/, '<html lang="fr"')
            .replace('data-view="opening"', 'data-view="stock"')
            .replace(textPattern, (_, before, _text, after) => before + JSON.stringify(french).replace(/</g, '\\u003c') + after)
            .replace(seedPattern, (_, before, _seed, after) => before + JSON.stringify(sheet) + after) });
    });
    await page.goto('http://kitchen.test/kitchen/production-day');
    await page.waitForSelector(windows === 'ok' ? '[data-window-tile="noon"]' : '#pd-windows-status');
    // Prices and sales arrive last and redraw the list: wait for them, so a tap does not land on a list being replaced.
    await page.waitForFunction(() => !document.getElementById('pd-values-status'));
    return { page, errors, writes };
}

const tile = (page, key) => page.locator(`[data-quick-filter="${key}"]`);
const shown = page => page.locator('[data-stock-product]').evaluateAll(rows => rows.map(row => Number(row.dataset.stockProduct)));
const rebake = (page, id) => page.locator(`[data-stock-product="${id}"] .pd-stock-increase`);
const squash = text => text.replace(/\s+/g, ' ').trim();

(async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
    let checks = 0;
    try {
        const { page, errors, writes } = await open(browser);

        // Four equal tiles with their counts; the whole list by default.
        assert.deepEqual(await page.locator('.pd-quick-tile').evaluateAll(tiles => tiles.map(t => t.innerText.replace(/\s+/g, ' ').trim())), ['2 Manque', '3 Va manquer', '1 Assez', '8 Tous']);
        assert.equal(await tile(page, 'all').getAttribute('aria-pressed'), 'true');
        assert.equal((await shown(page)).length, 8);
        const widths = await page.locator('.pd-quick-tile').evaluateAll(tiles => tiles.map(t => Math.round(t.getBoundingClientRect().width)));
        assert.ok(Math.max(...widths) - Math.min(...widths) <= 1, 'Equal tiles: ' + widths);
        checks += 4;

        // « Manque »: sold out first, then short before the current window ends; the focus stays on the tile.
        await tile(page, 'short').click();
        assert.equal(await page.evaluate(() => document.activeElement?.dataset.quickFilter), 'short');
        assert.deepEqual(await shown(page), [CHAUSSON, CROISSANT]);
        assert.equal(await page.locator('.pd-stock-section-head h2').innerText(), 'Manque');
        assert.equal(await page.locator('.pd-stock-section-total').innerText(), 'Épuisés ou en rupture avant 14:00. Les plus urgents d’abord.');
        await page.waitForSelector(`[data-stock-product="${CROISSANT}"] [data-stock-rebake="24"]`);
        assert.equal(squash(await rebake(page, CHAUSSON).innerText()), 'Recuire 12 pièces 1 fournée', 'Need 5, one batch of 12');
        assert.equal(squash(await rebake(page, CROISSANT).innerText()), 'Recuire 24 pièces 1 fournée', 'Need 12, one batch of 24');
        checks += 6;

        // « Va manquer »: short in a later window, largest shortfall first; without a declared batch, by the unit; kg by its batch.
        await tile(page, 'soon').click();
        assert.deepEqual(await shown(page), [BAGUETTE, ECLAIR, QUICHE]);
        assert.equal(await page.locator('.pd-stock-section-total').innerText(), 'Rupture prévue avant 19:00. Les plus urgents d’abord.');
        assert.equal(squash(await rebake(page, BAGUETTE).innerText()), 'Recuire 40 pièces 2 fournées', 'Need 25, two batches of 20');
        assert.equal(squash(await rebake(page, ECLAIR).innerText()), 'Recuire 6 pièces à l’unité', 'No batch declared');
        assert.equal(squash(await rebake(page, QUICHE).innerText()), 'Recuire 2,5 kg 1 fournée', 'Need 0,7 kg, one batch of 2,5 kg');
        checks += 5;

        // « Assez » keeps the usual add button; « Tous » lists the products without forecast too.
        await tile(page, 'ok').click();
        assert.deepEqual(await shown(page), [PAIN]);
        assert.equal(squash(await rebake(page, PAIN).innerText()), 'Ajouter la production');
        await tile(page, 'all').click();
        assert.equal(await page.locator('[data-stock-rebake]').count(), 0, 'No proposal outside « Manque » and « Va manquer »');
        assert.equal(await page.locator(`[data-stock-product="${CAKE}"] .pd-gauge-note`).innerText(), 'Pas de prévision pour ce produit.');
        checks += 4;

        // The search narrows the counts too.
        await page.locator('[data-filter-search="stock"]').fill('ba');
        assert.deepEqual(await page.locator('.pd-quick-tile strong').allInnerTexts(), ['0', '1', '0', '1'], 'Only the baguette matches « ba »');
        await page.locator('[data-filter-search="stock"]').fill('');
        checks++;

        // The rebake drawer: proposal, ± one batch, and what is left after it, until the chosen window ends.
        await tile(page, 'soon').click();
        await rebake(page, BAGUETTE).click();
        const dialog = page.locator('#pd-dialog');
        await dialog.locator('[data-rebake]').waitFor();
        assert.equal(await page.locator('#pd-dialog-title').innerText(), 'Recuisson');
        assert.equal(await dialog.locator('.pd-modal-quantity input').inputValue(), '40');
        assert.equal(await dialog.locator('.pd-rebake-proposal').innerText(), 'Proposé : 40 pièces, soit 2 fournées de 20 pièces.');
        assert.equal(await dialog.locator('.pd-rebake-need').innerText(), 'Manque prévu d’ici 19:00 : 25 pièces.');
        assert.equal(await dialog.locator('[data-rebake-after]').innerText(), 'Après la recuisson : assez jusqu’à 19:00');
        assert.match(await page.locator('#pd-dialog-save').innerText(), /40 pièces/);
        checks += 6;
        await dialog.locator('[data-rebake-step="-1"]').click();
        assert.equal(await dialog.locator('.pd-modal-quantity input').inputValue(), '20');
        assert.equal(await page.evaluate(() => document.activeElement?.dataset.rebakeStep), '-1', 'The focus stays on the batch button');
        assert.equal(await dialog.locator('[data-rebake-after]').innerText(), 'Après la recuisson : il manque encore 5 pièces d’ici 19:00');
        assert.equal(await dialog.locator('[data-rebake-step="-1"]').isDisabled(), true, 'Never below one batch');
        await dialog.locator('[data-rebake-step="1"]').click();
        await dialog.locator('[data-rebake-step="1"]').click();
        assert.equal(await dialog.locator('.pd-modal-quantity input').inputValue(), '60');
        checks += 5;
        await page.locator('#pd-dialog-save').click();
        await page.waitForFunction(() => document.getElementById('pd-dialog-error')?.textContent.trim() || document.getElementById('pd-feedback')?.textContent.trim());
        assert.equal(writes.length, 1);
        assert.equal(writes[0].path, '/kitchen/production-day/adjust', 'Saved like any production added');
        const [line] = writes[0].body.lines;
        assert.equal(line.id_product, BAGUETTE);
        assert.equal(line.mode, 'produce');
        assert.equal(line.quantity, '60');
        checks += 5;
        assert.deepEqual(errors, []);
        checks++;
        await page.close();

        // Without batch sizes, every proposal goes by the unit.
        {
            const { page, errors } = await open(browser, { batches: 'down' });
            await tile(page, 'short').click();
            await page.waitForFunction(() => document.querySelector('[data-stock-product="901"] .pd-stock-increase')?.innerText.includes('unité'));
            assert.equal(squash(await rebake(page, CROISSANT).innerText()), 'Recuire 12 pièces à l’unité');
            await rebake(page, CROISSANT).click();
            assert.equal(await page.locator('#pd-dialog .pd-rebake-proposal').innerText(), 'Proposé : 12 pièces, à l’unité. Pas de taille de fournée déclarée pour ce produit.');
            assert.equal(await page.locator('#pd-dialog [data-rebake-step]').count(), 0);
            assert.deepEqual(errors, []);
            checks += 4;
            await page.close();
        }

        // Without a forecast, no quick filters: the whole list, as before.
        {
            const { page, errors } = await open(browser, { windows: 'down' });
            assert.equal(await page.locator('.pd-quick-tile').count(), 0);
            assert.equal((await shown(page)).length, 8);
            assert.deepEqual(errors, []);
            checks += 3;
            await page.close();
        }
        console.log(`Production-day quick filters and rebakes: ${checks} checks PASS`);
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
