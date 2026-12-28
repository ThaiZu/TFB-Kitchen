const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// Journée, « Corriger » : ce qui n'est plus en caisse d'abord, le nombre exact envoyé au comptage d'inventaire, et ce qui se passe
// quand le réseau tombe, quand une vente arrive entre-temps et quand le service est fini.
const root = path.resolve(__dirname, '..');
const fixture = fs.readFileSync(path.join(process.env.KITCHEN_DAY_FIXTURE_DIR || path.join(os.tmpdir(), 'kitchen-day-mvp'), 'kitchen-runtime-day.html'), 'utf8');
const seedPattern = /(<script id="pd-seed"[^>]*>)([\s\S]*?)(<\/script>)/;
const textPattern = /(<script id="pd-translations"[^>]*>)([\s\S]*?)(<\/script>)/;
const original = JSON.parse(fixture.match(seedPattern)[2]);
const french = { ...JSON.parse(fixture.match(textPattern)[2]), ...JSON.parse(fs.readFileSync(path.join(root, 'src/core/I18n/translations/page/fr/production_day.json'), 'utf8')) };
const CROISSANT = 901, CHAUSSON = 902, TARTE = 903, QUICHE = 904, SOLD_OVER = 905;
let checks = 0;
const check = (ok, text) => { assert.ok(ok, text); checks++; };
const equal = (a, b, text) => { assert.deepEqual(a, b, text); checks++; };

async function open(browser, size = { width: 1024, height: 712 }, answer = () => ({ success: true })) {
    const page = await browser.newPage({ viewport: size, hasTouch: true }), errors = [], writes = [];
    page.on('pageerror', error => errors.push(error.message));
    const products = [[CROISSANT, 'Croissant', '3.0000', 'piece'], [CHAUSSON, 'Chausson aux pommes', '0.0000', 'piece'], [TARTE, 'Tarte au sucre', '0.0000', 'piece'], [QUICHE, 'Quiche lorraine', '1.2000', 'kg'], [SOLD_OVER, 'Baguette', '-2.0000', 'piece']]
        .map(([id_product, name, stock, unit]) => ({ ...original.products[0], id_product, name, in_stock: stock, stock_quantity: stock, unit, is_piece_based: unit === 'kg' ? 0 : 1, is_divisible: unit === 'kg' ? 1 : 0,
            portions: [], stock_portions: [], is_active: 1, sale_enabled: 1, supported: true, has_active_availability_period: true, is_pdm: 0, last_movement_id: '77', inventory_initialized_at: '2026-09-01 00:00:00' }));
    const sheet = { ...structuredClone(original), status: 'OPEN', default_view: 'stock', read_only: false, late_closing: false, opening_blocker: null, stock_check: null, production_issue: null,
        scope_conflict: false, overview_only: false, products, stock_products: [] };
    await page.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.pathname.startsWith('/kitchen/assets/')) {
            const file = path.join(root, 'public', url.pathname.slice('/kitchen/'.length));
            return route.fulfill({ contentType: file.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.existsSync(file) ? fs.readFileSync(file) : '' });
        }
        if (request.method() === 'POST' && url.pathname.startsWith('/kitchen/')) {
            const body = request.postDataJSON(), said = answer(writes.length, sheet);
            writes.push({ path: url.pathname, body });
            if (said === null) return route.abort();
            if (said.success) { const row = products.find(p => p.id_product === body.id_product); row.in_stock = row.stock_quantity = Number(body.in_stock).toFixed(4); }
            return route.fulfill({ status: said.status || 200, json: said });
        }
        if (url.pathname === '/kitchen/production-day/data') return route.fulfill({ json: { success: true, data: sheet } });
        if (url.pathname.startsWith('/kitchen/production-day/') || url.pathname.startsWith('/kitchen/ajax/')) return route.fulfill({ status: 503, json: { success: false } });
        return route.fulfill({ contentType: 'text/html', body: fixture.replace(/<html lang="[^"]*"/, '<html lang="fr"').replace('data-view="opening"', 'data-view="stock"')
            .replace(textPattern, (_, a, _t, b) => a + JSON.stringify(french).replace(/</g, '\\u003c') + b)
            .replace(seedPattern, (_, a, _s, b) => a + JSON.stringify(sheet).replace(/</g, '\\u003c') + b) });
    });
    await page.goto('http://kitchen.test/kitchen/production-day');
    await page.waitForSelector('.pd-day-row');
    return { page, errors, writes, products };
}
const save = page => page.locator('#pd-dialog-save');
const pick = (page, id) => page.locator(`#pd-dialog [data-day-product="${id}"]`).click();

(async () => {
    const browser = await chromium.launch();
    try {
        for (const size of [{ width: 1024, height: 712 }, { width: 390, height: 844 }]) {
            const { page, errors, writes } = await open(browser, size);
            const widths = await page.locator('.pd-day-actions > button').evaluateAll(list => list.map(b => Math.round(b.getBoundingClientRect().width)));
            check(widths.length === 3 && Math.max(...widths) - Math.min(...widths) <= 1, 'Three equal buttons: ' + widths);
            check(await page.locator('.pd-day-actions > button').evaluateAll(list => list.every(b => b.scrollWidth <= b.clientWidth + 1)), 'No label is cut');
            await page.click('#pd-day-fix');
            const tiles = await page.locator('#pd-dialog [data-day-product]').evaluateAll(list => list.map(b => [Number(b.dataset.dayProduct), b.querySelector('small').textContent]));
            equal(new Set(tiles.map(t => t[0])), new Set([CHAUSSON, TARTE, SOLD_OVER]), 'What is gone from the till first');
            check(tiles.every(t => t[1] === 'Plus en caisse'), 'Said in words');
            check(await save(page).isDisabled(), 'Nothing is chosen for the worker');
            await pick(page, CHAUSSON);
            check(await save(page).isDisabled(), 'The same number is not a correction');
            for (let i = 0; i < 6; i++) await page.click('#pd-dialog [data-day-step="1"]');
            const said = await page.locator('#pd-dialog [data-day-result]').innerText();
            if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `fix-${size.width}.png`) });
            check(said.includes('De nouveau en caisse') && said.includes('Stock : 0 → 6'), said);
            await save(page).click();
            await page.waitForFunction(() => !document.getElementById('pd-dialog').open);
            const { idempotency_key, ...body } = writes[0].body;
            equal([writes.length, writes[0].path], [1, '/kitchen/inventory/count'], 'One count');
            equal(body, { date: original.date, id_product: CHAUSSON, in_stock: '6', expected_in_stock: '0.0000', expected_initialized_at: '2026-09-01 00:00:00', expected_movement_id: '77' }, 'The exact stock and what was read');
            check(/^[A-Za-z0-9_-]{16,100}$/.test(idempotency_key), 'A key the server accepts');
            check((await page.locator('[data-day-log="fix"]').innerText()).includes('Chausson aux pommes : stock corrigé, 6'), 'Kept in the list of the day');
            equal(errors, [], 'No page error');
            await page.close();
        }
        { // A stock below zero starts from zero ; a stock can be put to zero ; a weighted product by 0.1 kg.
            const { page, writes } = await open(browser);
            await page.click('#pd-day-fix'); await pick(page, SOLD_OVER);
            equal(await page.locator('#pd-dialog [data-day-quantity]').inputValue(), '0', 'Starts from zero');
            check(await save(page).isEnabled(), 'Below zero, zero is a correction');
            await page.click('#pd-dialog [data-day-other]'); await page.click(`#pd-dialog [data-day-pick="${QUICHE}"]`);
            await page.click('#pd-dialog [data-day-step="-1"]'); await save(page).click();
            await page.waitForFunction(() => !document.getElementById('pd-dialog').open);
            equal([writes[0].body.id_product, writes[0].body.in_stock], [QUICHE, '1.1'], 'Weighted product');
            await page.close();
        }
        { // The network drops: the same request again, with the same key.
            const { page, writes } = await open(browser, undefined, n => n === 0 ? null : { success: true });
            await page.click('#pd-day-fix'); await pick(page, CHAUSSON); await page.click('#pd-dialog [data-day-step="1"]'); await save(page).click();
            await page.waitForSelector('#pd-dialog-save[data-retry]'); await save(page).click();
            await page.waitForFunction(() => !document.getElementById('pd-dialog').open);
            equal(writes[0].body, writes[1].body, 'Sent again as it was');
            await page.close();
        }
        { // A sale meanwhile: the stock is read again, what was typed stays.
            const { page, writes } = await open(browser, undefined, (n, sheet) => { if (n) return { success: true }; const row = sheet.products.find(p => p.id_product === CROISSANT); row.in_stock = row.stock_quantity = '2.0000'; row.last_movement_id = '78'; return { success: false, reason: 'conflict', status: 409 }; });
            await page.click('#pd-day-fix'); await page.click('#pd-dialog [data-day-other]'); await page.click(`#pd-dialog [data-day-pick="${CROISSANT}"]`);
            await page.locator('#pd-dialog [data-day-quantity]').fill('9'); await save(page).click();
            await page.waitForFunction(() => document.querySelector('#pd-dialog [data-day-result]')?.textContent.includes('2 → 9'));
            check((await page.locator('#pd-dialog-error').innerText()).trim() !== '', 'Says that the stock moved');
            await save(page).click(); await page.waitForFunction(() => !document.getElementById('pd-dialog').open);
            equal([writes[1].body.expected_in_stock, writes[1].body.expected_movement_id, writes[1].body.in_stock], ['2.0000', '78', '9'], 'Counts against the new stock');
            check(writes[0].body.idempotency_key !== writes[1].body.idempotency_key, 'A new count, a new key');
            await page.close();
        }
        { // The service is over: the code is asked again, the request is kept.
            const { page } = await open(browser, undefined, () => ({ success: false, reason: 'shift_required', status: 403 }));
            await page.evaluate(() => addEventListener('kitchen:worker-session-expired', () => { window.asked = true; }));
            await page.click('#pd-day-fix'); await pick(page, CHAUSSON); await page.click('#pd-dialog [data-day-step="1"]'); await save(page).click();
            await page.waitForFunction(() => window.asked === true); checks++;
            await page.close();
        }
        console.log('Fix stock: ' + checks + ' checks PASS');
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
