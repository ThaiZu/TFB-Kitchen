// Production cards, « Sous-recettes » tab: two equal tabs (one page each), the list searched without accents, each tile opening its
// technical sheet; the sheet is the product sheet's page without baking and sales, and a sub-recipe inside it opens its own sheet.
// Fixtures written by bin/knowledge-subrecipe-test.php (fictitious). KITCHEN_SHOTS=<dir> also saves screenshots.
const { chromium } = require('playwright'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..'), dir = process.env.KITCHEN_DAY_FIXTURE_DIR || path.join(require('node:os').tmpdir(), 'kitchen-day-mvp');
const shots = process.env.KITCHEN_SHOTS || '';
const photo = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#e9dfd3"/><ellipse cx="150" cy="120" rx="90" ry="34" fill="#7a4a2a"/></svg>';
(async () => {
    const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
    let checks = 0;
    const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
    try {
        for (const width of [1024, 390]) {
            const page = await browser.newPage({ locale: 'fr-BE', viewport: { width, height: width < 1000 ? 844 : 900 }, hasTouch: width < 1000 }), errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.route('**/*', route => {
                const url = new URL(route.request().url()), p = url.pathname;
                if (!['kitchen.test', 'localhost'].includes(url.hostname) || /\.(jpe?g|png|webp)$/.test(p)) return route.fulfill({ contentType: 'image/svg+xml', body: photo });
                if (p.includes('/assets/')) { const file = path.join(root, 'public', p.slice(p.indexOf('/assets/') + 1)); return route.fulfill({ contentType: p.endsWith('.js') ? 'application/javascript' : p.endsWith('.css') ? 'text/css' : 'application/octet-stream', body: fs.existsSync(file) ? fs.readFileSync(file) : '' }); }
                if (p.includes('/ajax/')) return route.fulfill({ json: { success: true, count: 0, total: 0, items: [] } });
                const file = /\/knowledge\/recipes\/\d+$/.test(p) ? 'kitchen-subrecipe-sheet.html' : 'kitchen-subrecipes.html';
                return route.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(dir, file)) });
            });
            const noOverflow = async m => eq(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width} px: ${m}: nothing wider than the screen`);

            // ---- The list.
            await page.goto('http://kitchen.test/kitchen/knowledge/recipes');
            await page.locator('#subrecipeSearch').waitFor();
            const tabs = await page.locator('.kn-tabs a').evaluateAll(list => list.map(a => { const r = a.getBoundingClientRect(), s = getComputedStyle(a); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), radius: parseFloat(s.borderTopLeftRadius), current: a.getAttribute('aria-current'), left: s.borderLeftColor, right: s.borderRightColor }; }));
            eq(tabs.length, 2);
            eq(Math.abs(tabs[0].w - tabs[1].w) <= 1 && tabs[0].top === tabs[1].top && tabs[0].h >= 44, true, `${width} px: two equal tabs side by side, tall enough to tap`);
            eq(tabs.every(t => t.radius > 0 && t.radius < 16), true, `${width} px: rounded rectangles, not pills`);
            eq([tabs[0].current, tabs[1].current, tabs[1].left === tabs[1].right], ['false', 'page', true], `${width} px: « Sous-recettes » open, a full border (no edge stripe)`);
            eq(await page.locator('.ksr-card').count(), 3);
            const tiles = await page.locator('.ksr-card').evaluateAll(list => list.map(a => Math.round(a.getBoundingClientRect().width)));
            eq(Math.max(...tiles) - Math.min(...tiles) <= 1, true, `${width} px: tiles of equal width`);
            await noOverflow('list');
            if (shots) await page.screenshot({ path: path.join(shots, `subrecipes-${width}.png`), fullPage: true });
            // Search without accents or case.
            await page.locator('#subrecipeSearch').fill('CREME');
            eq([await page.locator('#subrecipesGrid li:not([hidden])').count(), (await page.locator('#subrecipeCount').textContent()).trim(), await page.locator('#subrecipeNoResults').isHidden()], [1, '1 sous-recette', true], `${width} px: « CREME » finds « Crème pâtissière »`);
            await page.locator('#subrecipeSearch').fill('zzz');
            eq([await page.locator('#subrecipesGrid li:not([hidden])').count(), await page.locator('#subrecipeNoResults').isVisible()], [0, true], `${width} px: no match says so`);
            await page.locator('#subrecipeSearch').fill('');
            eq(await page.locator('#subrecipesGrid li:not([hidden])').count(), 3, `${width} px: clearing shows them all`);
            eq(await page.locator('.kn-tabs a[data-knowledge-tab="products"]').getAttribute('href'), 'http://localhost/kitchen/knowledge/products', `${width} px: « Produits » leads to the products list`);

            // ---- A tile opens the sheet.
            await page.locator('.ksr-card', { hasText: 'Enrobage noisette' }).click();
            await page.waitForURL(/\/knowledge\/recipes\/702$/);
            await page.locator('h1.fiche-product-name').waitFor();
            eq([(await page.locator('h1.fiche-product-name').textContent()).trim(), (await page.locator('.fiche-category-label').textContent()).trim()], ['Enrobage noisette', 'Sous-recette']);
            eq([await page.locator('#ficheBakingPanel').count(), await page.locator('#ficheSales').count(), await page.locator('#ficheRecipePieces').count()], [0, 0, 0], `${width} px: no baking, no sales, no piece count`);
            eq(await page.locator('.fiche-section-nav a').allTextContents(), ['Recette', 'Photos'], `${width} px: the section bar`);
            await noOverflow('sheet');
            // The section bar still scrolls to its section and puts the focus there.
            await page.locator('.fiche-section-nav a[href="#ficheGallery"]').click();
            await page.waitForFunction(() => document.activeElement?.id === 'ficheGalleryTitle');
            eq(await page.evaluate(() => document.activeElement.id), 'ficheGalleryTitle', `${width} px: the section link focuses its section`);
            // The praliné card: « Mise en œuvre », then its own sheet.
            await page.locator('#kuxWorkTabSteps1').click();
            const link = page.locator('[data-kux-work="1"] a[data-subrecipe-sheet="703"]');
            eq([await link.isVisible(), (await link.textContent()).replace(/\s+/g, ' ').trim()], [true, 'Fiche technique de la sous-recette'], `${width} px: the link to the praliné's own sheet`);
            const box = await link.boundingBox(), card = await page.locator('[data-kux-work="1"]').boundingBox();
            eq(box.height >= 44 && box.x >= card.x && box.x + box.width <= card.x + card.width + 0.5, true, `${width} px: the link fits in its card, tall enough to tap`);
            if (shots) { await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: path.join(shots, `subrecipe-sheet-${width}.png`), fullPage: true }); }
            eq(await page.locator('a.fiche-back').getAttribute('href'), 'http://localhost/kitchen/knowledge/recipes', `${width} px: back to the sub-recipe list`);
            eq(errors, [], `${width} px: no script error`);
            await page.close();
        }
    } finally { await browser.close(); }
    console.log(`Knowledge sub-recipe browser: ${checks} checks PASS (equal tabs, search, sheet without baking/sales, section focus, link to nested sheet, 1024/390 px)`);
})().catch(error => { console.error(error); process.exit(1); });
