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
    ['No observation', null, '—', [], [generic]],
];

(async () => {
    const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
    try {
        const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1024, height: 768 } });
        const errors = [];
        const observed = {};
        page.on('pageerror', error => errors.push(error.message));
        const products = cases.map(([name, value, , portions, stock_portions], index) => {
            const id_product = 801 + index;
            observed[id_product] = value;
            return {
                ...original.products[0], name, id_product, portions, stock_portions,
                unit: 'piece', is_piece_based: 1, is_divisible: 0, in_stock: '5.7500', stock_quantity: '5.7500',
            };
        });
        const sheet = {
            ...original, status: 'OPEN', default_view: 'stock', read_only: false, late_closing: false,
            opening_blocker: null, stock_check: null, products,
        };
        const windows = [
            { key: 'first', label: '≤ 10:00', current: true, average: observed, remaining_average: observed, projected_stock: {801: '-1.25'} },
            { key: 'second', label: '10:00–13:00', current: false, average: observed },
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
            if (url.pathname.startsWith('/kitchen/ajax/')) {
                return route.fulfill({ json: { success: true, count: 0, total: 0 } });
            }
            return route.fulfill({ contentType: 'text/html', body: fixture
                .replace(/<html lang="[^"]*"/, '<html lang="pl"')
                .replace('data-view="opening"', 'data-view="stock"')
                .replace(seedPattern, (_, before, _seed, after) => before + JSON.stringify(sheet) + after) });
        });

        await page.goto('http://kitchen.test/kitchen/production-day');
        for (const [index, [name, value, expected]] of cases.entries()) {
            const row = page.locator(`[data-stock-product="${801 + index}"]`);
            const distance = row.locator('[data-bake-window="first"] .pd-window-detail');
            await distance.waitFor();
            assert.equal((await distance.innerText()).split(' · ').at(-1).trim(), expected, name);
            await row.locator('.pd-stock-forecast summary').click();
            assert.equal((await row.locator('[data-bake-window="second"]').innerText()).split(' · ').at(-1),value===null?'—':Number(value).toLocaleString('pl',{maximumFractionDigits:4}));
        }
        const whole = page.locator('[data-stock-product="801"]');
        assert.match(await whole.locator('[data-bake-window="first"]').innerText(), /Prognozowany brak/);
        assert.match(await whole.locator('[data-bake-window="first"] strong').innerText(), /−1[,.]25/);
        assert.deepEqual(errors, []);
        console.log('Production-day remaining sales browser: 23 checks PASS');
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
