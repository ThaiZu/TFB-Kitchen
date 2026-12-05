const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const root = path.resolve(__dirname, '..');
const fixtureDir = process.env.KITCHEN_DAY_FIXTURE_DIR || path.join(os.tmpdir(), 'kitchen-day-mvp');
const fixture = fs.readFileSync(path.join(fixtureDir, 'kitchen-runtime-day.html'), 'utf8');
const seedPattern = /(<script id="pd-seed"[^>]*>)([\s\S]*?)(<\/script>)/;
const original = JSON.parse(fixture.match(seedPattern)[2]);
const generic = { id: null, numerator: 1, denominator: 4, label: '1/4' };
const configured = { ...generic, id: 417 };
// Journée, « Stock en direct » : what runs short until closing, from the rest of the current window (as the API projects it)
// and the average of each later window. Whole pieces are forecast in whole pieces; products sold in portions keep their decimals.
// [name, sales in each window, short until closing with nothing in the shop window, portions, stock portions]
const cases = [
    ['Whole 1/4', '0.2500', '1', [], [generic]],
    ['Whole below one', '0.7500', '2', [], [generic]],
    ['Whole above one', '1.2500', '3', [], [generic]],
    ['Zero', '0.0000', null, [], [generic]],
    ['Whole integer', '2.0000', '4', [], [generic]],
    ['Configured quarter', '0.2500', '0,5', [configured], [generic]],
    ['Configured half', '0.5000', '1', [configured], [generic]],
    ['Legacy product', '0.7500', '1,5', undefined, [configured]],
    ['Legacy stock fractions only', '0.2500', '1', undefined, [generic]],
    ['No observation', null, null, [], [generic]],
];
const SHORT = 811, WASTE = 812;
// The rows are laid out only near the screen (content-visibility: auto): read their text content.
const caption = row => row.locator('.pd-day-caption').evaluate(node => node.textContent.replace(/\s+/g, ' ').trim());
const ids = page => page.locator('[data-stock-product]').evaluateAll(rows => rows.map(row => Number(row.dataset.stockProduct)));

async function open(browser, values, { early = false } = {}) {
    const page = await browser.newPage({ locale: 'pl-PL', viewport: { width: 1024, height: 768 } });
    const errors = [];
    const observed = {};
    page.on('pageerror', error => errors.push(error.message));
    const products = cases.map(([name, value, , portions, stock_portions], index) => {
        const id_product = 801 + index;
        observed[id_product] = value;
        return {
            ...original.products[0], name, id_product, portions, stock_portions, shelf_life_category: 'MSL', sector_name: 'Piekarnia',
            unit: 'piece', is_piece_based: 1, is_divisible: 0, in_stock: '0.0000', stock_quantity: '0.0000',
            supported: true, is_active: 1, sale_enabled: 1, has_active_availability_period: true,
        };
    });
    products.push(
        { ...products[0], name: 'Expected shortage', id_product: SHORT, in_stock: '3.0000', stock_quantity: '3.0000' },
        { ...products[0], name: 'Short shelf life', id_product: WASTE, shelf_life_category: 'SSL', sector_name: 'Cukiernia', in_stock: '20.0000', stock_quantity: '20.0000' },
    );
    const sheet = {
        ...original, status: 'OPEN', default_view: 'stock', read_only: false, late_closing: false,
        opening_blocker: null, stock_check: null, products,
    };
    // The API projects 3.25 short for the rest of the current window, more than the 4.25 left to sell would say from 3 in stock.
    const windows = [
        { key: 'early', label: '≤ 07:00', current: false, average: observed },
        { key: 'first', label: '07:00–10:00', current: true, average: observed,
            remaining_average: { ...observed, [SHORT]: '4.2500', [WASTE]: '3.0000' }, projected_stock: { [SHORT]: '-3.25' } },
        { key: 'second', label: '10:00–13:00', current: false, average: { ...observed, [SHORT]: '2.0000', [WASTE]: '4.0000' } },
    ];
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.pathname.startsWith('/kitchen/assets/')) {
            const file = path.join(root, 'public', url.pathname.slice('/kitchen/'.length));
            const contentType = file.endsWith('.js') ? 'application/javascript' : 'text/css';
            return route.fulfill({ contentType, body: fs.existsSync(file) ? fs.readFileSync(file) : '' });
        }
        if (url.pathname === '/kitchen/production-day/windows') {
            return route.fulfill({ json: { success: true, data: { status: 'available', windows } } });
        }
        if (url.pathname === '/kitchen/production-day/stock-values') {
            assert.equal(url.searchParams.get('date'), sheet.date);
            if (early) await new Promise(resolve => setTimeout(resolve, 600));
            return values ? route.fulfill({ json: { success: true, data: { date: sheet.date, currency: 'EUR', ...values } } })
                : route.fulfill({ status: 503, json: { success: false } });
        }
        if (url.pathname.startsWith('/kitchen/production-day/')) return route.fulfill({ status: 503, json: { success: false } });
        if (url.pathname.startsWith('/kitchen/ajax/')) {
            return route.fulfill({ json: { success: true, count: 0, total: 0 } });
        }
        return route.fulfill({ contentType: 'text/html', body: fixture
            .replace(/<html lang="[^"]*"/, '<html lang="pl"')
            .replace('data-view="opening"', 'data-view="stock"')
            .replace(seedPattern, (_, before, _seed, after) => before + JSON.stringify(sheet) + after) });
    });
    await page.goto('http://kitchen.test/kitchen/production-day');
    await page.waitForSelector(`[data-stock-product="${SHORT}"]`);
    // Opened before the day's sales arrive: the redraw keeps the fold open and the focus on its button.
    if (early) await page.locator('[data-day-show]').click();
    await page.waitForFunction(() => !document.getElementById('pd-values-status')?.textContent.includes('…'));
    return { page, errors };
}

(async () => {
    const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
    let checks = 0;
    try {
        const { page, errors } = await open(browser, { prices: { 801: 2.5, [WASTE]: 1.4 }, sold: { 801: 3, [WASTE]: 12 } });

        // Nothing in the shop window: what is expected until closing is short now; whole pieces round up the total, portions do not.
        for (const [index, [name, , expected]] of cases.entries()) {
            const row = page.locator(`[data-stock-product="${801 + index}"]`);
            if (expected === null) {
                assert.equal(await row.count(), 0, name + ': nothing to sell and nothing expected, not listed');
                checks++;
                continue;
            }
            assert.equal(await row.getAttribute('data-day-kind'), 'now', name);
            assert.match(await caption(row), new RegExp(': zabraknie ' + expected + ' do zamknięcia$'), name);
            checks += 2;
        }
        assert.match(await caption(page.locator('[data-stock-product="801"]')), /^Sprzedano 3, w witrynie 0:/, 'Sold today, from the stock-values route');
        checks++;

        // The API's projection wins for the rest of the current window: 3.25 short before 10:00, then 2 more until 13:00.
        const short = page.locator(`[data-stock-product="${SHORT}"]`);
        assert.equal(await short.getAttribute('data-day-kind'), 'soon');
        assert.equal(await caption(short), 'Sprzedano 0, w witrynie 3: zabraknie 6 do zamknięcia', 'From 3.25 short: 9 to sell for 3 in stock, 6 short');
        const sections = await page.locator('.pd-day-section h3').allInnerTexts();
        assert.deepEqual(sections.slice(0, 2), ['Brakuje teraz', 'Zabraknie przed 10:00']);
        checks += 3;

        // Enough until closing stays folded; once shown, with what was sold today.
        const waste = page.locator(`[data-stock-product="${WASTE}"]`);
        assert.equal(await waste.count(), 0);
        await page.locator('[data-day-show]').click();
        assert.equal(await caption(waste), 'Sprzedano 12, w witrynie 20: wystarczy do zamknięcia');
        assert.equal(await waste.locator('.pd-day-bake').count(), 0);
        checks += 3;
        assert.deepEqual(errors, []);
        checks++;
        await page.close();

        // Sales unavailable, and arriving late: the gauge shows the shop window and says why; the fold stays open with its focus.
        const down = await open(browser, null, { early: true });
        assert.equal(await down.page.evaluate(() => document.activeElement?.dataset.dayShow), '1');
        assert.equal(await down.page.locator('[data-day-show]').getAttribute('aria-expanded'), 'true');
        assert.ok((await ids(down.page)).includes(WASTE));
        assert.equal(await down.page.locator('#pd-values-status').innerText(), 'Dzisiejsza sprzedaż jest niedostępna: wskaźnik pokazuje tylko to, co jest w witrynie.');
        assert.equal(await caption(down.page.locator(`[data-stock-product="${WASTE}"]`)), 'W witrynie 20: wystarczy do zamknięcia');
        assert.equal(await down.page.locator('.pd-day-legend .pd-day-sold').count(), 0, 'No « sold » in the legend');
        assert.deepEqual(down.errors, []);
        checks += 7;
        console.log(`Production-day live stock forecast: ${checks} checks PASS`);
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
