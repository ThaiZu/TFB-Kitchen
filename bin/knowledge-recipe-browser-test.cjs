// Product sheet recipe: « Nombre de pièces » brings every quantity along, the elements of the sub-recipes too.
// Fixture written by bin/knowledge-recipe-test.php (fictitious recipe).
const { chromium } = require('playwright'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..'), dir = process.env.KITCHEN_DAY_FIXTURE_DIR || path.join(require('node:os').tmpdir(), 'kitchen-day-mvp');
(async () => {
    const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
    let checks = 0;
    const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
    try {
        for (const width of [1024, 390]) {
            const page = await browser.newPage({ locale: 'fr-BE', viewport: { width, height: 900 }, hasTouch: width < 1000 }), errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.route('**/*', route => {
                const p = new URL(route.request().url()).pathname;
                if (p.includes('/assets/')) { const file = path.join(root, 'public', p.slice(p.indexOf('/assets/') + 1)); return route.fulfill({ contentType: p.endsWith('.js') ? 'application/javascript' : p.endsWith('.css') ? 'text/css' : 'application/octet-stream', body: fs.existsSync(file) ? fs.readFileSync(file) : '' }); }
                if (p.includes('/ajax/')) return route.fulfill({ json: { success: true, count: 0, total: 0, items: [] } });
                return route.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(dir, 'kitchen-recipe.html')) });
            });
            await page.goto('http://kitchen.test/kitchen/knowledge/products/501');
            const amounts = () => page.locator('.kux-recipe-sub, #ficheGeneralPanel .fiche-info-row').evaluateAll(rows => Object.fromEntries(rows.map(r => [r.querySelector('.fiche-info-label').textContent.replace(/^↳\s*/, '').replace(/\s+/g, ' ').trim().replace(/(nuts|milk)$/, '').trim(), r.querySelector('.fiche-info-value').textContent.replace(/\s+/g, ' ').trim()])));
            await page.locator('#ficheRecipePieces').waitFor();
            const one = await amounts();
            eq([one['Enrobage noisette'], one['Noisettes concassées'], one['Praliné maison'], one['Sucre'], one['Ganache montée'], one['Crème 35 %'], one['Pâte d’amande']],
                ['150 g', '34,6 g', '11,5 g', '5,769 g', '50 g', '38,5 g', '30 g'], width + ' px: for one piece, a sub-recipe’s elements are what the piece needs');
            for (let i = 0; i < 6; i++) await page.locator('[data-kux-step="1"]').click();
            eq(await page.locator('#ficheRecipePieces').inputValue(), '7');
            const seven = await amounts();
            eq([seven['Insert praliné'], seven['Enrobage noisette'], seven['Noisettes concassées'], seven['Chocolat noir'], seven['Praliné maison'], seven['Sucre'], seven['Ganache montée'], seven['Chocolat blanc'], seven['Crème 35 %'], seven['Décor'], seven['Pâte d’amande']],
                ['7 pcs', '1 050 g', '242 g', '303 g', '80,8 g', '40,4 g', '350 g', '80,8 g', '269 g', '7 pcs', '30 g'], width + ' px: 7 pieces bring every quantity along, the sub-recipes’ elements too');
            await page.locator('#ficheRecipePieces').fill('14');
            eq((await amounts())['Crème 35 %'], '538 g', 'Typing the count works too');
            eq(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, width + ' px: nothing wider than the screen');
            if (width === 1024) await page.locator('#ficheGeneralPanel').screenshot({ path: path.join(dir, 'recipe-7-pieces.png') });
            eq(errors, []);
            await page.close();
        }
        console.log('Knowledge recipe browser: ' + checks + ' checks PASS (sub-recipe elements follow the piece count, nested sub-recipe, missing yield, unknown batch, 1024/390 px)');
    } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
