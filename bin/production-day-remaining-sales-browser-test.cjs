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
// [name, remaining sales in the current window, expected forecast, portions, stock portions]
const cases = [
    ['Whole 1/4', '0.2500', '1', [], [generic]],
    ['Whole below one', '0.7500', '1', [], [generic]],
    ['Whole above one', '1.2500', '2', [], [generic]],
    ['Zero', '0.0000', '0', [], [generic]],
    ['Whole integer', '2.0000', '2', [], [generic]],
    ['Configured quarter', '0.2500', '0,25', [configured], [generic]],
    ['Configured half', '0.5000', '0,5', [configured], [generic]],
    ['Legacy product', '0.7500', '0,75', undefined, [configured]],
    ['Legacy stock fractions only', '0.2500', '1', undefined, [generic]],
    ['No observation', null, null, [], [generic]],
];
const SHORT = 811, WASTE = 812;
const caption = row => row.locator('.pd-gauge-caption').innerText();

async function open(browser, values, typed = '') {
    const page = await browser.newPage({ locale: 'pl-PL', viewport: { width: 1024, height: 768 } });
    const errors = [];
    const observed = {};
    page.on('pageerror', error => errors.push(error.message));
    const products = cases.map(([name, value, , portions, stock_portions], index) => {
        const id_product = 801 + index;
        observed[id_product] = value;
        return {
            ...original.products[0], name, id_product, portions, stock_portions, shelf_life_category: 'MSL', sector_name: 'Piekarnia',
            unit: 'piece', is_piece_based: 1, is_divisible: 0, in_stock: '5.7500', stock_quantity: '5.7500',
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
    const windows = [
        { key: 'early', label: '≤ 07:00', current: false, average: observed },
        { key: 'first', label: '07:00–10:00', current: true, average: observed,
            remaining_average: { ...observed, [SHORT]: '4.2500', [WASTE]: '3.0000' }, projected_stock: { [SHORT]: '-1.25' } },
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
            if (typed) await new Promise(resolve => setTimeout(resolve, 600));
            return values ? route.fulfill({ json: { success: true, data: { date: sheet.date, currency: 'EUR', ...values } } })
                : route.fulfill({ status: 503, json: { success: false } });
        }
        if (url.pathname.startsWith('/kitchen/ajax/')) {
            return route.fulfill({ json: { success: true, count: 0, total: 0 } });
        }
        return route.fulfill({ contentType: 'text/html', body: fixture
            .replace(/<html lang="[^"]*"/, '<html lang="pl"')
            .replace('data-view="opening"', 'data-view="stock"')
            .replace(seedPattern, (_, before, _seed, after) => before + JSON.stringify(sheet) + after) });
    });
    await page.goto('http://kitchen.test/kitchen/production-day');
    await page.waitForSelector('[data-window-tile="first"]');
    if (typed) await page.locator('[data-filter-search="stock"]').pressSequentially(typed);
    await page.waitForFunction(() => !document.getElementById('pd-values-status')?.textContent.includes('…'));
    return { page, errors };
}

(async () => {
    const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
    let checks = 0;
    try {
        const { page, errors } = await open(browser, { prices: { 801: 2.5, [WASTE]: 1.4 }, sold: { 801: 3, [WASTE]: 12 } });

        // Window tiles: the past window is done and cannot be chosen; the forecast runs to the last window by default.
        assert.equal(await page.locator('[data-window-tile="early"]').isDisabled(), true);
        assert.equal(await page.locator('[data-window-tile="second"]').getAttribute('aria-pressed'), 'true');
        assert.match(await page.locator('[data-window-tile="first"]').innerText(), /Okno 2[\s\S]*07:00–10:00[\s\S]*Trwa/);
        assert.match(await page.locator('.pd-gauge-legend').innerText(), /Koniec bieżącego okna · 10:00/);
        checks += 4;

        // Until the current window ends, whole pieces are forecast in whole pieces; portions keep their decimals.
        await page.locator('[data-window-tile="first"]').click();
        assert.equal(await page.evaluate(() => document.activeElement?.dataset.windowTile), 'first');
        assert.equal(await page.locator('.pd-gauge-tick').count(), 0);
        checks += 2;
        for (const [index, [name, , expected]] of cases.entries()) {
            const row = page.locator(`[data-stock-product="${801 + index}"]`);
            if (expected === null) {
                assert.match(await caption(row), /Stan 5,75/, name);
                assert.equal(await row.locator('.pd-gauge-note').innerText(), 'Brak prognozy dla tego produktu.', name);
                checks += 2;
                continue;
            }
            assert.match(await caption(row), new RegExp('Prognoza ' + expected + '(\\s|$)'), name);
            checks++;
        }

        // The API's projected stock wins for the current window: a shortage before it ends.
        const short = page.locator(`[data-stock-product="${SHORT}"]`);
        assert.match(await caption(short), /Prognoza 5[\s\S]*Brak 2/);
        assert.equal(await short.locator('.pd-gauge-status-short').innerText(), 'Prognozowany brak przed 10:00');
        // Solid gauge: 3 in stock for 5 expected is 40 % short, the darker red; the bar of the expected sales is drawn once.
        assert.equal(await short.locator('.pd-gauge').getAttribute('data-gauge-level'), '4');
        assert.equal(await short.locator('.pd-gauge-marker').count(), 1);
        checks += 4;

        // Until closing: later windows add their average sales; the tick marks the end of the current window.
        await page.locator('[data-window-tile="second"]').click();
        const whole = page.locator('[data-stock-product="805"]');
        assert.match(await caption(whole), /Prognoza 4[\s\S]*Zostanie 1,75/);
        assert.equal(await whole.locator('.pd-gauge-tick').count(), 1);
        assert.match(await short.locator('.pd-gauge-status-short').innerText(), /przed 10:00/);
        checks += 3;

        // Short shelf life left at closing is waste, with its value; sold quantities and values come from the stock-values route.
        const waste = page.locator(`[data-stock-product="${WASTE}"]`);
        assert.match(await caption(waste), /Sprzedano 12[\s\S]*Prognoza 7[\s\S]*Zostanie 13/);
        assert.match(await waste.locator('.pd-gauge-status-waste').innerText(), /Prognozowane niesprzedane o 13:00: 13 szt\. · 18,20\s€/);
        // 13 left over 7 expected, with a short shelf life, at closing: far past 50 %, black.
        assert.equal(await waste.locator('.pd-gauge').getAttribute('data-gauge-level'), '5');
        assert.match(await waste.locator('h3 + p').innerText(), /1,40\s€$/);
        assert.match(await waste.locator('[data-stock-sold]').innerText(), /12 szt\.[\s\S]*16,80\s€/);
        assert.match(await page.locator('.pd-stock-section-total').first().innerText(), /Stan 28,00\s€ · sprzedaż 16,80\s€|Stan 14,38\s€ · sprzedaż 7,50\s€/);
        const first = page.locator('[data-stock-product="801"]');
        assert.match(await first.locator('.pd-stock-numbers').innerText(), /5,75 szt\.[\s\S]*14,38\s€[\s\S]*3 szt\.[\s\S]*7,50\s€/);
        assert.match(await page.locator('.pd-stock-section-total').filter({ hasText: '14,38' }).innerText(), /Stan 14,38\s€ · sprzedaż 7,50\s€/);
        checks += 8;
        assert.deepEqual(errors, []);
        await page.close();

        // Prices and sales unavailable: the gauge keeps the forecast and says why values are missing.
        // They arrive late, while someone types a search: the redraw keeps the field, its text and the focus.
        const down = await open(browser, null, 'Whole');
        assert.equal(await down.page.evaluate(() => document.activeElement?.dataset.filterSearch), 'stock');
        assert.equal(await down.page.locator('[data-filter-search="stock"]').inputValue(), 'Whole');
        assert.equal(await down.page.locator('.pd-stock-row').count(), 4);
        checks += 3;
        assert.equal(await down.page.locator('#pd-values-status').innerText(), 'Ceny i dzisiejsza sprzedaż są niedostępne.');
        assert.match(await down.page.locator('[data-stock-product="801"] [data-stock-sold]').innerText(), /—/);
        assert.doesNotMatch(await caption(down.page.locator('[data-stock-product="801"]')), /Sprzedano/);
        assert.equal(await down.page.locator('.pd-stock-section-total').count(), 0);
        checks += 4;
        assert.deepEqual(down.errors, []);
        console.log(`Production-day stock gauge browser: ${checks} checks PASS`);
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
