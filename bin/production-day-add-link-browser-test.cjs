const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// « Ajouter en production » depuis l'accueil : /production-day?view=stock&add=1 ouvre une fois le tiroir « Cuisson ».
const root = path.resolve(__dirname, '..');
const fixtureDir = process.env.KITCHEN_DAY_FIXTURE_DIR || path.join(os.tmpdir(), 'kitchen-day-mvp');
const fixture = fs.readFileSync(path.join(fixtureDir, 'kitchen-runtime-day.html'), 'utf8');
const seedPattern = /(<script id="pd-seed"[^>]*>)([\s\S]*?)(<\/script>)/;
const original = JSON.parse(fixture.match(seedPattern)[2]);

async function open(browser, query, readOnly = false) {
    const page = await browser.newPage({ locale: 'fr-BE', viewport: { width: 615, height: 855 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const sheet = { ...original, status: 'OPEN', default_view: 'stock', read_only: readOnly, late_closing: false, opening_blocker: null, stock_check: null };
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.pathname.startsWith('/kitchen/assets/')) {
            const file = path.join(root, 'public', url.pathname.slice('/kitchen/'.length));
            return route.fulfill({ contentType: file.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.existsSync(file) ? fs.readFileSync(file) : '' });
        }
        if (url.pathname.startsWith('/kitchen/production-day/')) return route.fulfill({ status: 503, json: { success: false } });
        if (url.pathname.startsWith('/kitchen/ajax/')) return route.fulfill({ json: { success: true, count: 0, total: 0 } });
        return route.fulfill({ contentType: 'text/html', body: fixture
            .replace('data-view="opening"', 'data-view="stock"')
            .replace(seedPattern, (_, before, _seed, after) => before + JSON.stringify(sheet) + after) });
    });
    await page.goto('http://kitchen.test/kitchen/production-day' + query);
    await page.waitForSelector('#pd-day-bake');
    return { page, errors };
}

(async () => {
    const browser = await chromium.launch({ executablePath: fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined, args: ['--no-sandbox'] });
    let checks = 0;
    try {
        const linked = await open(browser, '?view=stock&add=1');
        assert.equal(await linked.page.evaluate(() => document.getElementById('pd-dialog').open), true);
        assert.equal(await linked.page.evaluate(() => document.getElementById('pd-dialog').classList.contains('pd-day-drawer')), true);
        assert.equal(await linked.page.locator('#pd-dialog-title').innerText(), 'Wypiek', 'The bake drawer (the fixture is in Polish)');
        // Without the day's forecast nothing is urgent: the drawer starts from the product list.
        await linked.page.locator('#pd-dialog [data-day-picker-search]').waitFor();
        assert.equal(new URL(linked.page.url()).searchParams.has('add'), false, 'the link opens the drawer once, not again on reload');
        assert.equal(new URL(linked.page.url()).searchParams.get('view'), 'stock');
        assert.deepEqual(linked.errors, []);
        checks += 7;
        await linked.page.close();

        const plain = await open(browser, '?view=stock');
        assert.equal(await plain.page.evaluate(() => document.getElementById('pd-dialog').open), false);
        checks++;
        await plain.page.close();

        const locked = await open(browser, '?view=stock&add=1', true);
        assert.equal(await locked.page.evaluate(() => document.getElementById('pd-dialog').open), false, 'read-only day: no drawer');
        assert.deepEqual(locked.errors, []);
        checks += 2;
        console.log(`Production-day add link browser: ${checks} checks PASS`);
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
