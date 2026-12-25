const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const dir = process.env.KITCHEN_DAY_FIXTURE_DIR;
const root = path.resolve(__dirname, '..');
const fixture = fs.readFileSync(path.join(dir, 'kitchen-runtime-day.html'), 'utf8').replace('id="production-day"', 'id="production-day" data-walk-mode="card"')/* the morning walked as product cards */;
const seedPattern = /(<script id="pd-seed"[^>]*>)([\s\S]*?)(<\/script>)/;
const sheet = JSON.parse(fixture.match(seedPattern)[2]);
const base = sheet.products[0];
const targetId = 150;
const url = 'http://kitchen.test/kitchen/production-day';

Object.assign(sheet, {
    wizard_version: 2, status: 'OPEN', default_view: 'stock', read_only: false,
    late_closing: false, scope_conflict: false, opening_blocker: null, stock_check: null,
    production_issue: null, overview_only: false, preparation_products: [], sector_id: 4, revision: 12
});
sheet.products = Array.from({length: 51}, (_, index) => ({
    ...base, id_product: 100 + index, name: index === 50 ? 'Tarta cytrynowa' : 'Produkt ' + index,
    category_id: 1, category_name: 'Tarty', shelf_life_category: 'SSL', has_active_availability_period: true,
    is_active: 1, sale_enabled: 1, supported: true, stock_quantity: index === 50 ? '12' : '1',
    in_stock: index === 50 ? '12' : '1', last_movement_id: '100', unit: 'piece', is_piece_based: 1,
    is_divisible: 0, portions: [], stock_portions: []
}));
const target = sheet.products.find(product => product.id_product === targetId);
const writes = [], appliedRequests = new Set();
let rejectNext = false, loseNext = false;

async function endpoint(route) {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (pathname.includes('/assets/')) {
        const asset = path.join(root, 'public', pathname.slice(pathname.indexOf('/assets/') + 1));
        return route.fulfill({
            contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/css',
            body: fs.existsSync(asset) ? fs.readFileSync(asset) : ''
        });
    }
    if (request.method() === 'POST' && pathname.endsWith('/adjust')) {
        const input = request.postDataJSON();
        writes.push(input);
        const [line] = input.lines;
        assert.equal(input.date, sheet.date);
        assert.equal(input.sector_id, sheet.sector_id ?? null);
        assert.equal(line.id_product, targetId);
        assert.equal(line.mode, 'produce');
        if (appliedRequests.has(input.request_id)) return route.fulfill({json: {success: true, replayed: true}});
        if (rejectNext) {
            rejectNext = false;
            return route.fulfill({status: 422, json: {success: false, description: 'KITCHEN_DAY_INVALID_INPUT'}});
        }
        if (input.expected_revision !== sheet.revision || Number(line.expected_stock) !== Number(target.in_stock)
            || line.expected_movement_id !== target.last_movement_id) {
            return route.fulfill({status: 409, json: {success: false, description: 'KITCHEN_DAY_CHANGED'}});
        }
        target.stock_quantity = target.in_stock = String(Number(target.in_stock) + Number(line.quantity));
        target.last_movement_id = String(Number(target.last_movement_id) + 1);
        sheet.revision++;
        appliedRequests.add(input.request_id);
        if (loseNext) {
            loseNext = false;
            return route.abort('failed');
        }
        return route.fulfill({json: {success: true, data: sheet}});
    }
    if (pathname.endsWith('/production-day/data')) return route.fulfill({json: {success: true, data: sheet}});
    if (pathname.endsWith('/production-day/windows')) {
        return route.fulfill({json: {success: true, data: {status: 'not_configured', windows: []}}});
    }
    if (pathname.includes('/production-day/')) return route.fulfill({status: 503, json: {success: false}});
    if (pathname.includes('/ajax/')) return route.fulfill({json: {success: true, items: [], count: 0, total: 0}});
    return route.fulfill({
        contentType: 'text/html',
        body: fixture.replace('data-view="opening"', 'data-view="stock"')
            .replace(seedPattern, (_, open, _json, close) => open + JSON.stringify(sheet) + close)
    });
}

// Journée: « + Cuisson » without a forecast starts from the list; the search finds the tart, a tap opens its form.
async function chooseExisting(page) {
    await page.locator('#pd-day-bake').click();
    const dialog = page.locator('#pd-dialog');
    const search = dialog.locator('[data-day-picker-search]');
    await search.fill('cytrynowa');
    assert.equal(await dialog.locator('[data-day-pick]').count(), 1);
    const tile = dialog.locator('[data-day-pick="150"]');
    assert.match(await tile.innerText(), /: \d+$/);
    await tile.click();
    return dialog.locator('[data-day-quantity="produce"]');
}
const shelf = page => page.locator('#pd-dialog [data-day-product="150"] small').innerText();
const after = page => page.locator('#pd-dialog [data-day-result] span').innerText();

(async () => {
    const browser = await chromium.launch({
        headless: true, executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox']
    });
    try {
        const options = {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true};
        const first = await browser.newPage(options);
        const second = await browser.newPage(options);
        for (const page of [first, second]) {
            await page.route('**/*', endpoint);
            await page.goto(url);
        }
        assert.equal(await first.locator('[data-stock-product]').count(), 51);
        const firstQuantity = await chooseExisting(first);
        const secondQuantity = await chooseExisting(second);
        assert.match(await shelf(first), /: 12$/);
        await firstQuantity.fill('0.5');
        assert.equal(await first.locator('#pd-dialog-save').isDisabled(), true);
        assert.equal(writes.length, 0);
        await firstQuantity.fill('5');
        await secondQuantity.fill('3');
        assert.match(await after(first), /: 17$/);
        await first.screenshot({path: path.join(dir, 'stock-increment-mobile.png')});

        rejectNext = true;
        await first.locator('#pd-dialog-save').click();
        await first.waitForFunction(() => !!document.querySelector('#pd-dialog-error')?.textContent);
        assert.equal(await firstQuantity.inputValue(), '5');
        assert.equal(target.in_stock, '12');
        await first.locator('#pd-modal-form').evaluate(form => {
            form.requestSubmit();
            form.requestSubmit();
        });
        await first.locator('#pd-dialog[open]').waitFor({state: 'hidden'});
        assert.equal(writes.length, 2, 'A double submit sends one increment');
        assert.equal(writes[1].lines[0].quantity, '5');
        await first.reload();
        const row = first.locator('[data-stock-product="150"]');
        assert.equal(await row.count(), 1);
        assert.match(await row.locator('.pd-day-line').evaluate(node => node.textContent), / 17$/);

        await second.locator('#pd-dialog-save').click();
        // The conflict reads the day again: the drawer stays open on the tart with its new stock and the same quantity.
        await second.waitForFunction(() => /: 17$/.test(document.querySelector('#pd-dialog [data-day-product="150"] small')?.textContent || ''));
        assert.ok((await second.locator('#pd-dialog-error').innerText()).trim());
        assert.equal(await secondQuantity.inputValue(), '3');
        assert.match(await after(second), /: 20$/);
        await second.locator('#pd-dialog-save').click();
        await second.locator('#pd-dialog[open]').waitFor({state: 'hidden'});
        assert.equal(writes.length, 4);
        assert.equal(writes[3].lines[0].quantity, '3');
        assert.equal(target.in_stock, '20');

        const cancelQuantity = await chooseExisting(second);
        await cancelQuantity.fill('4');
        await second.locator('#pd-dialog-cancel').click();
        assert.equal(writes.length, 4);
        assert.equal(target.in_stock, '20');
        const retryQuantity = await chooseExisting(second);
        await retryQuantity.fill('2');
        loseNext = true;
        await second.locator('#pd-dialog-save').click();
        const retry = second.locator('#pd-dialog-save[data-retry]');
        await retry.waitFor();
        assert.equal(await retryQuantity.inputValue(), '2');
        assert.equal(await second.locator('#pd-dialog-error .k-msg.is-error').count(), 1, 'One line says it was not saved');
        assert.equal(await second.locator('#pd-dialog-body button:enabled, #pd-dialog-body input:enabled').count(), 0, 'Nothing can change what will be sent again');
        await retry.click();
        await second.locator('#pd-dialog[open]').waitFor({state: 'hidden'});
        assert.equal(writes.length, 6);
        assert.equal(writes[4].request_id, writes[5].request_id);
        assert.equal(target.in_stock, '22');
        console.log('Mobile bake drawer PASS (search, existing row, live preview, validation, save error, double submit, conflict, reload, cancel and lost-response retry)');
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exit(1);
});
