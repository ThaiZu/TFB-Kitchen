const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// Soir, quatre écrans sur les commandes que Kitchen envoie déjà : « Restes » (le stock calculé, compté), « Poubelle » (la courte
// conservation jetée en entier avec sa photo, le reste gardé pour demain), « Plaques » (enregistrées avec « prepare ») et « Fermeture »
// (un « close_draft » par produit puis « close »). Produits fictifs.
const root = path.resolve(__dirname, '..');
const fixtureDir = process.env.KITCHEN_DAY_FIXTURE_DIR || path.join(os.tmpdir(), 'kitchen-day-mvp');
const fixture = fs.readFileSync(path.join(fixtureDir, 'kitchen-runtime-day.html'), 'utf8');
const seedPattern = /(<script id="pd-seed"[^>]*>)([\s\S]*?)(<\/script>)/;
const textPattern = /(<script id="pd-translations"[^>]*>)([\s\S]*?)(<\/script>)/;
const original = JSON.parse(fixture.match(seedPattern)[2]);
const french = { ...JSON.parse(fixture.match(textPattern)[2]), ...JSON.parse(fs.readFileSync(path.join(root, 'src/core/I18n/translations/page/fr/production_day.json'), 'utf8')) };

const CROISSANT = 1, CHOCOLAT = 2, COUQUE = 7, RAISINS = 9, ECLAIR = 5, TARTE = 6, BAGUETTE = 3;
// [id, name, category, shelf life, stock tonight, trays for tomorrow (is_prepared_before_sales), this morning's trays]
const catalogue = [
    [CROISSANT, 'Croissant', 'Viennoiserie', 'MSL', 8, 1, 24],
    [CHOCOLAT, 'Pain au chocolat', 'Viennoiserie', 'MSL', 2, 1, 0],
    [COUQUE, 'Couque au beurre', 'Viennoiserie', 'MSL', 3, 0, 0],
    [RAISINS, 'Pain aux raisins', 'Viennoiserie', 'MSL', 4, 1, 12],
    [ECLAIR, 'Éclair chocolat', 'Pâtisserie', 'SSL', 3, 1, 0],
    [TARTE, 'Tarte au sucre', 'Pâtisserie', 'SSL', 2, 0, 0],
    [BAGUETTE, 'Baguette tradition', 'Pains', 'MSL', 0, 1, 30],
];
const sizes = { [CROISSANT]: 24, [CHOCOLAT]: 18, [RAISINS]: 12, [ECLAIR]: 12, [BAGUETTE]: 30 };
const reasons = [
    { key: 'expiration', label: 'Périmé' }, { key: 'damage', label: 'Abîmé' }, { key: 'quality', label: 'Qualité' },
    { key: 'tasting', label: 'Dégustation' }, { key: 'other_waste', label: 'Autre' },
];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');
const ALLOWED = ['photos', 'prepare', 'close_draft', 'close'];

function day(extra = {}) {
    const base = original.products[0], categories = { Viennoiserie: 1, 'Pâtisserie': 2, Pains: 3 };
    return {
        ...structuredClone(original), wizard_version: 2, closing_wizard_version: 1, status: 'OPEN', revision: 4, read_only: false,
        default_view: 'stock', opening_blocker: null, stock_check: null, production_issue: null, late_closing: false, scope_conflict: false,
        overview_only: false, preparation_revision: 0, can_prepare: true, can_confirm_empty_close: false, closing_blocked: false,
        closing_drafts: [], preparation: { lines: [] }, waste_reasons: reasons, absence_reasons: ['missing_ingredients', 'other'],
        products: catalogue.map(([id_product, name, category, life, stock, trays]) => ({
            ...base, id_product, name, in_stock: stock + '.0000', stock_quantity: stock + '.0000', unit: 'piece', is_piece_based: 1, is_divisible: 0,
            portions: [], stock_portions: [], shelf_life_category: life, sector_id: categories[category], sector_name: category, category_id: categories[category],
            category_name: category, category_groups: [], is_active: 1, sale_enabled: 1, supported: true, is_pdm: 0, is_prepared_before_sales: trays,
            default_opening: true, planned_production_quantity: '0', has_active_availability_period: true,
        })),
        opening: { lines: catalogue.map(([id_product, , , , , , morning]) => ({ id_product, opening_details: { overnight_quantity: String(morning) } })) },
        ...extra,
    };
}

async function open(browser, sheet, { width = 1024, height = 900, storage = null, shift = true, lose = null, answer = null, down = () => false } = {}) {
    const context = await browser.newContext({ locale: 'fr-BE', viewport: { width, height }, isMobile: width < 1000, hasTouch: width < 1000 });
    const page = await context.newPage();
    const errors = [], writes = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) errors.push(message.text()); });
    if (storage) await page.addInitScript(entries => { if (!sessionStorage.getItem('seeded')) { for (const [key, value] of entries) localStorage.setItem(key, value); sessionStorage.setItem('seeded', '1'); } }, storage);
    await page.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (url.pathname.startsWith('/kitchen/assets/')) {
            const file = path.join(root, 'public', url.pathname.slice('/kitchen/'.length));
            return route.fulfill({ contentType: file.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.existsSync(file) ? fs.readFileSync(file) : '' });
        }
        if (request.method() === 'POST') {
            const body = request.postDataJSON(), operation = url.pathname.split('/').pop();
            writes.push({ operation, path: url.pathname, body });
            const planned = answer?.(operation, body, writes);
            if (planned) return route.fulfill(planned);
            // The server has done it, but its answer never comes back; asked again, it does nothing more.
            const again = writes.filter(write => write.body.request_id && write.body.request_id === body.request_id).length > 1;
            if (again) return route.fulfill({ json: { success: true, data: {} } });
            if (operation === 'photos') return route.fulfill({ json: { success: true, data: { id: body.upload_id } } });
            if (operation === 'prepare') { sheet.preparation = { lines: body.lines.map(line => ({ id_product: line.id_product, quantity: line.quantity })) }; sheet.preparation_revision++; }
            else if (operation === 'close_draft') {
                for (const line of body.lines) {
                    const previous = sheet.closing_drafts.find(draft => draft.id_product === line.id_product);
                    sheet.closing_drafts = sheet.closing_drafts.filter(draft => draft.id_product !== line.id_product);
                    sheet.closing_drafts.push({ id_product: line.id_product, draft_revision: (previous?.draft_revision || 0) + 1, line: { ...line } });
                }
            } else if (operation === 'close') sheet.status = 'CLOSED';
            else return route.fulfill({ status: 500, json: { success: false } });
            sheet.revision++;
            if (operation === lose && writes.filter(write => write.operation === operation).length === 2) return route.abort('connectionreset');
            return route.fulfill({ json: { success: true, data: {} } });
        }
        if (url.pathname === '/kitchen/production-day/data' && down()) return route.abort('internetdisconnected');
        if (url.pathname === '/kitchen/production-day/data') return route.fulfill({ json: { success: true, data: sheet } });
        if (url.pathname === '/kitchen/production-day/batches') return route.fulfill({ json: { success: true, data: { sizes } } });
        if (url.pathname === '/kitchen/production-day/stock-values') return route.fulfill({ json: { success: true, data: { date: sheet.date, currency: 'EUR', prices: { [ECLAIR]: '2.50', [TARTE]: '3.00', [CROISSANT]: '1.20', [COUQUE]: '1.10' }, sold: {} } } });
        if (url.pathname.startsWith('/kitchen/production-day/') || url.pathname.startsWith('/kitchen/ajax/')) return route.fulfill({ json: { success: true, count: 0, total: 0, data: { status: 'unavailable', windows: [] } } });
        if (url.pathname !== '/kitchen/production-day') return route.fulfill({ status: 404, body: '' });
        return route.fulfill({
            contentType: 'text/html',
            body: fixture.replace(/<html lang="[^"]*"/, '<html lang="fr"').replace(/data-view="[^"]*"/, 'data-view="' + (sheet.status === 'CLOSED' ? 'closing' : 'stock') + '"').replace(/data-shift="[^"]*"/, 'data-shift="' + (shift ? 1 : 0) + '"')
                .replace(textPattern, (_, a, _t, c) => a + JSON.stringify(french).replace(/</g, '\\u003c') + c)
                .replace(seedPattern, (_, a, _s, c) => a + JSON.stringify(sheet).replace(/</g, '\\u003c') + c),
        });
    });
    await page.goto('http://kitchen.test/kitchen/production-day');
    await page.locator('[data-wizard-moment="evening"]').waitFor();
    return { page, context, errors, writes };
}
const text = (page, selector) => page.locator(selector).evaluate(node => node.textContent.replace(/\s+/g, ' ').trim());
const next = async page => { await page.locator('#pd-wizard-next').click({ force: true }); await page.waitForTimeout(250); };
const photo = (page, id) => page.locator(`[data-evening-product="${id}"] [data-waste-photo-input]`).setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png });

(async () => {
    const browser = await chromium.launch();
    let checks = 0;
    try {
        // 1. Restes: the calculated stock is filled in; a smaller count is named, a bigger one refused.
        {
            const sheet = day();
            const { page, context, errors, writes } = await open(browser, sheet);
            await page.locator('[data-wizard-moment="evening"]').click();
            await page.locator('[data-evening-count]').first().waitFor();
            assert.equal(await page.locator('.pd-moment-steps > button:not([hidden])').count(), 4, 'Four steps in the evening');
            assert.deepEqual(await page.locator('.pd-moment-steps > button:not([hidden]) .pd-wizard-label').allTextContents(), ['Restes', 'Poubelle', 'Plaques', 'Fermeture']);
            assert.equal(await text(page, '.pd-moment-steps > [aria-current="step"]'), 'Restes', 'The step bar says where you are, no « Étape 1 sur 4 »');
            assert.equal(await page.evaluate(() => document.querySelector('.pd-morning-head h2').getBoundingClientRect().bottom <= document.querySelector('.pd-moment-steps').getBoundingClientRect().top), true, 'The step bars stand under the title');
            assert.equal(await page.locator('.pd-module-nav').isVisible(), false, 'The page tabs are hidden on the moments');
            assert.equal(await page.locator('[data-evening-count]').count(), 6, 'Only what is in stock is counted');
            assert.equal(await page.locator(`[data-evening-count="${CROISSANT}"]`).inputValue(), '8');
            assert.deepEqual(await page.locator('.pd-moment-band h3').allTextContents(), ['Pâtisserie', 'Viennoiserie'], 'One band per workshop');
            assert.deepEqual(await page.locator('.pd-moment-band span').allTextContents(), ['2 produits', '4 produits']);
            await page.locator(`[data-evening-count="${CROISSANT}"]`).fill('6');
            assert.equal(await page.locator(`[data-evening-product="${CROISSANT}"]`).evaluate(node => node.classList.contains('is-gap')), true);
            assert.match(await text(page, `[data-evening-product="${CROISSANT}"] .pd-morning-name small`), /^Calculé\s:\s8\. Compté 2 de moins\s:\sl’écart sera enregistré\.$/);
            assert.equal(await text(page, '.pd-morning-hint'), '1 corrigé');
            await page.locator(`[data-evening-count="${COUQUE}"]`).fill('5');
            assert.match(await text(page, `[data-evening-product="${COUQUE}"] .pd-morning-name small`), /Plus que calculé/);
            assert.equal(await page.locator('#pd-wizard-next').getAttribute('aria-disabled'), 'true', 'A count above the calculated stock waits');
            await next(page);
            assert.equal(await page.evaluate(() => document.activeElement?.dataset.eveningCount), String(COUQUE), 'Suivant goes to the row to correct');
            await page.locator(`[data-evening-count="${COUQUE}"]`).fill('3');
            await page.screenshot({ path: path.join(fixtureDir, 'evening-rest-1024.png') });
            checks += 14;

            // 2. Poubelle: short shelf life thrown entirely with a photo; any waste (the counted gap too) needs its reason and photo.
            await next(page);
            await page.locator('.pd-evening-row').first().waitFor();
            assert.equal(await text(page, '.pd-moment-steps > [aria-current="step"]'), 'Poubelle');
            assert.deepEqual(await page.locator('.pd-moment-band h3').allTextContents(), ['Courte conservation, à jeter', 'Gardé pour demain']);
            assert.equal(await text(page, `[data-evening-product="${ECLAIR}"] .pd-evening-fixed`), '3');
            assert.equal(await text(page, `[data-evening-product="${ECLAIR}"] .pd-photo-tile`), 'Photo');
            assert.equal(await page.locator(`[data-evening-product="${ECLAIR}"] [data-evening-reason]`).count(), 0, 'Short shelf life is thrown as expired');
            assert.equal(await page.locator(`[data-evening-product="${COUQUE}"] .pd-morning-fix`).isVisible(), false, 'Nothing thrown: nothing to answer');
            assert.match(await text(page, `[data-evening-product="${CROISSANT}"] .pd-morning-name small`), /2 manquants au comptage/);
            await page.locator(`[data-evening-step="${COUQUE}:1"]`).click();
            await page.locator(`[data-evening-step="${COUQUE}:1"]`).click();
            await page.locator(`[data-evening-step="${COUQUE}:1"]`).click();
            assert.equal(await page.locator(`[data-evening-thrown="${COUQUE}"]`).inputValue(), '3');
            assert.equal(await page.locator(`[data-evening-step="${COUQUE}:1"]`).isDisabled(), true, 'Never more than what is left');
            await page.locator(`[data-evening-step="${COUQUE}:-1"]`).click();
            await page.locator(`[data-evening-step="${COUQUE}:-1"]`).click();
            assert.match(await text(page, `[data-evening-product="${COUQUE}"] .pd-morning-name small`), /^Reste 3$/);
            assert.equal(await page.locator(`[data-evening-product="${COUQUE}"] .pd-morning-reasons > button`).count(), 5);
            await page.locator(`[data-evening-reason="${COUQUE}:quality"]`).click();
            assert.equal(await page.evaluate(() => !!document.activeElement?.closest('.pd-photo-tile')), true, 'The photo follows the reason');
            assert.equal(await text(page, '#pd-wizard-next'), '1 motif à choisir', 'The button says what is missing');
            await next(page);
            assert.equal(await page.evaluate(() => document.activeElement?.dataset.eveningReason?.split(':')[0]), String(CROISSANT), 'And goes there');
            for (const id of [ECLAIR, TARTE, COUQUE, CROISSANT]) await photo(page, id);
            await page.locator(`[data-evening-reason="${CROISSANT}:damage"]`).click();
            await page.waitForTimeout(300);
            assert.equal(await text(page, '#pd-wizard-next .k-long'), 'Suivant : plaques pour demain');
            assert.equal(await text(page, `[data-evening-product="${TARTE}"] .pd-photo-tile`), 'Photo prise');
            assert.match(await text(page, '.pd-morning-hint'), /^8 pièces à la poubelle \(17,00\s€\), 14 pièces gardées pour demain\.$/);
            await page.screenshot({ path: path.join(fixtureDir, 'evening-waste-1024.png') });
            checks += 15;

            // A new read keeps the evening on the tablet.
            await page.reload();
            await page.locator('.pd-evening-row').first().waitFor();
            assert.equal(await page.locator(`[data-evening-thrown="${COUQUE}"]`).inputValue(), '1', 'Kept on the tablet after a reload');
            assert.equal(await page.locator(`[data-evening-reason="${COUQUE}:quality"]`).getAttribute('aria-pressed'), 'true');
            checks += 2;

            // 3. Plaques: this morning's trays rounded to the batch, − / + by batch, saved with « prepare ».
            await next(page);
            await page.locator('.pd-evening-tray').first().waitFor();
            assert.equal(await page.locator(`[data-evening-tray="${CROISSANT}"]`).inputValue(), '24');
            assert.equal(await text(page, `[data-evening-product="${CROISSANT}"] .pd-morning-qty-note`), '1 fournée de 24');
            assert.match(await text(page, `[data-evening-product="${BAGUETTE}"] .pd-morning-name small:first-of-type`), /Ce matin\s:\s30/);
            assert.equal(await page.locator(`[data-evening-tray="${CHOCOLAT}"]`).count(), 0, 'Products without trays are folded');
            await page.locator('[data-evening-show]').click();
            await page.locator(`[data-evening-tray-step="${CHOCOLAT}:1"]`).click();
            assert.equal(await page.locator(`[data-evening-tray="${CHOCOLAT}"]`).inputValue(), '18');
            assert.equal(await page.locator(`[data-evening-product="${CHOCOLAT}"] .pd-evening-added`).isVisible(), true);
            assert.equal(await text(page, '.pd-morning-hint'), '84 pièces sur plaques pour 4 produits');
            await page.screenshot({ path: path.join(fixtureDir, 'evening-trays-1024.png') });
            await next(page);
            await page.locator('.pd-moment-tiles').waitFor();
            const prepare = writes.filter(write => write.operation === 'prepare');
            assert.equal(prepare.length, 1);
            assert.deepEqual(Object.fromEntries(prepare[0].body.lines.map(line => [line.id_product, Number(line.quantity)])), { [CROISSANT]: 24, [CHOCOLAT]: 18, [RAISINS]: 12, [ECLAIR]: 0, [BAGUETTE]: 30 });
            assert.equal(prepare[0].body.expected_preparation_revision, 0);
            assert.deepEqual(sheet.products.map(p => p.stock_quantity), catalogue.map(row => row[4] + '.0000'), 'The trays do not change today\'s stock');
            checks += 11;

            // 4. Fermeture: three tiles and the points to note, then one « close_draft » per product and « close ».
            assert.equal(await text(page, '.pd-moment-steps > [aria-current="step"]'), 'Fermeture');
            assert.deepEqual(await page.locator('.pd-moment-tile span').allTextContents(), ['Jeté', 'Gardé', 'Plaques pour demain']);
            assert.deepEqual(await page.locator('.pd-moment-tile strong').allInnerTexts().then(all => all.map(value => value.replace(/\s/g, ' '))), ['8 pièces', '14 pièces', '84 pièces']);
            assert.equal(await page.locator('.pd-moment-note').count(), 3);
            await page.screenshot({ path: path.join(fixtureDir, 'evening-close-1024.png') });
            await page.locator('#pd-wizard-next').click();
            await page.waitForFunction(() => document.getElementById('pd-status')?.textContent === 'Journée clôturée');
            const drafts = writes.filter(write => write.operation === 'close_draft'), close = writes.filter(write => write.operation === 'close');
            assert.equal(drafts.length, 6, 'One saved count per product in stock');
            assert.equal(close.length, 1);
            assert.equal(close[0].body.closing_draft_version, 1);
            const lines = Object.fromEntries(close[0].body.lines.map(line => [line.id_product, line]));
            assert.equal(Number(lines[ECLAIR].quantity), 3);
            assert.equal(lines[ECLAIR].reason, 'expiration');
            assert.equal(lines[ECLAIR].photo_ids.length, 1);
            assert.equal(Number(lines[CROISSANT].quantity), 2, 'The counted gap is recorded as waste');
            assert.equal(lines[CROISSANT].reason, 'damage');
            assert.equal(Number(lines[COUQUE].quantity), 1);
            assert.equal(lines[COUQUE].reason, 'quality');
            assert.equal(Number(lines[RAISINS].quantity), 0);
            assert.equal(lines[RAISINS].reason, null);
            assert.ok(close[0].body.lines.every(line => line.discard_confirmed === true), 'Every line confirmed, as the older closing sends it');
            assert.ok(drafts.every(write => write.body.lines.length === 1 && Number.isInteger(write.body.lines[0].draft_revision)), 'Each saved count carries its draft revision');
            assert.ok(writes.every(write => ALLOWED.includes(write.operation)), 'Only the existing Kitchen routes');
            assert.equal(await page.evaluate(() => Object.keys(localStorage).some(key => key.endsWith(':evening'))), false, 'The tablet forgets the evening once closed');
            assert.deepEqual(errors, []);
            checks += 19;
            await context.close();
        }

        // 5. A day left open: no trays for tomorrow, Poubelle then Fermeture.
        {
            const sheet = day({ late_closing: true, date: '2020-01-01' });
            const { page, context, errors } = await open(browser, sheet);
            await page.locator('[data-evening-count]').first().waitFor();
            assert.equal(await page.locator('[data-wizard-step="5"]').isDisabled(), true);
            await next(page);
            await page.locator('.pd-evening-row').first().waitFor();
            assert.equal(await text(page, '#pd-wizard-next'), '2 photos à prendre');
            assert.equal(await page.locator('.pd-moment-steps > button:not([hidden])').count(), 3, 'A late day has no trays to prepare');
            assert.match(await text(page, '.pd-morning-head h2'), /^Clôture du .*2020$/, 'The title names the late day');
            assert.equal(await text(page, '.pd-morning-head .k-state.is-late'), 'En retard');
            for (const id of [ECLAIR, TARTE]) await photo(page, id);
            await page.locator('.pd-photo-tile.is-done').nth(1).waitFor();
            assert.equal(await text(page, '#pd-wizard-next .k-long'), 'Suivant : fermeture');
            await next(page);
            assert.match(await text(page, '#pd-wizard-next'), /^Fermer /, 'The last button names the day it closes');
            assert.deepEqual(await page.locator('.pd-moment-tile span').allTextContents(), ['Jeté', 'Gardé']);
            assert.deepEqual(errors, []);
            checks += 9;
            await context.close();
        }

        // 6. Phone and portrait tablet: nothing overflows, the rows stack.
        for (const [width, height] of [[390, 844], [768, 1024]]) {
            const sheet = day();
            const { page, context, errors } = await open(browser, sheet, { width, height });
            await page.locator('[data-wizard-moment="evening"]').click();
            await page.locator('[data-evening-count]').first().waitFor();
            await page.locator(`[data-evening-count="${CROISSANT}"]`).fill('6');
            await next(page);
            await page.locator('.pd-evening-row').first().waitFor();
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'No horizontal scroll at ' + width);
            const photoBox = await page.locator(`[data-evening-product="${ECLAIR}"] .pd-photo-tile`).boundingBox();
            assert.ok(photoBox.height >= 48, 'A photo tile big enough to touch');
            await page.screenshot({ path: path.join(fixtureDir, `evening-waste-${width}.png`) });
            assert.deepEqual(errors, []);
            checks += 3;
            await context.close();
        }

        // 6 bis. The answer to the second saved count is lost: « Réessayer » asks the same thing again, then the closing already asked for goes on.
        {
            const sheet = day();
            sheet.products = sheet.products.filter(p => p.shelf_life_category !== 'SSL');
            const { page, context, errors, writes } = await open(browser, sheet, { lose: 'close_draft' });
            await page.locator('[data-wizard-moment="evening"]').click();
            for (let step = 0; step < 3; step++) await next(page);
            await page.locator('.pd-moment-tiles').waitFor();
            await page.locator('#pd-wizard-next').click();
            await page.locator('#pd-footer [data-retry]').waitFor();
            assert.equal(sheet.status, 'OPEN');
            assert.equal(await page.locator('#pd-footer button').count(), 1);
            await page.locator('#pd-footer [data-retry]').click();
            await page.waitForFunction(() => document.getElementById('pd-status')?.textContent === 'Journée clôturée');
            const drafts = writes.filter(write => write.operation === 'close_draft');
            assert.deepEqual(drafts[2].body, drafts[1].body, 'Exactly the same request, with the same number');
            assert.equal(new Set(drafts.map(write => write.body.request_id)).size, sheet.products.filter(p => Number(p.stock_quantity) > 0).length, 'Each product is saved once');
            assert.equal(writes.filter(write => write.operation === 'close').length, 1);
            assert.deepEqual(errors, []);
            checks += 6;
            await context.close();
        }

        // 7. The closed day: two totals, then one table with a band per workshop; a zero is a quiet dash; tomorrow's trays stay one tap away.
        for (const width of [1024, 360]) {
            const line = (id, waste, kept) => ({ id_product: id, name: catalogue.find(row => row[0] === id)[1], waste_quantity: waste, carryover_quantity: kept });
            const sheet = day({ status: 'CLOSED', read_only: true, default_view: 'closing', closing: { lines: [line(CROISSANT, '4.0000', '0.0000'), line(RAISINS, '0.0000', '4.0000'), line(ECLAIR, '1.0000', '3.1250')] } });
            const { page, context, errors, writes } = await open(browser, sheet, { width });
            await page.locator('.pd-closed').waitFor();
            assert.equal(await text(page, '.pd-morning-head h2'), 'Journée clôturée');
            assert.deepEqual(await page.locator('.pd-moment-tile').evaluateAll(tiles => tiles.map(tile => [...tile.children].map(node => node.textContent.replace(/\s/g, ' ')))), [['Jeté', '5 pièces'], ['Gardé', '7,125 pièces']]);
            assert.equal(await page.locator('table').count(), 1);
            assert.deepEqual(await page.locator('.pd-closed th[scope=rowgroup]').allTextContents(), ['Viennoiserie', 'Pâtisserie']);
            assert.deepEqual(await page.locator('.pd-closed tr:has(td)').evaluateAll(rows => rows.map(row => [...row.children].map(cell => cell.textContent))), [['Croissant', '4', '–'], ['Pain aux raisins', '–', '4'], ['Éclair chocolat', '1', '3,125']], 'An eighth kept is never rounded');
            assert.deepEqual(await page.locator('.pd-closed .is-zero').evaluateAll(cells => cells.map(cell => cell.getAttribute('aria-label'))), ['0', '0'], 'The dash is read as zero');
            assert.equal(await page.locator('[data-wizard-step]:visible, #pd-footer button:visible').count(), 0, 'Nothing left to do: no step, no button at the bottom');
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
            assert.equal(await page.locator('#pd-closed-trays').isEnabled(), true);
            assert.equal(writes.length, 0);
            assert.deepEqual(errors, []);
            checks += 11;
            await context.close();
        }

        // 8. Nobody on duty: the day can be read, its only button starts the shift, and the one at the top gives way to it.
        for (const width of [1024, 390]) {
            const { page, context, errors } = await open(browser, day(), { width, shift: false });
            await page.locator('.pd-day-list').waitFor();
            assert.deepEqual(await page.locator('#pd-footer button').evaluateAll(buttons => buttons.map(button => button.dataset.shiftAction)), ['login']);
            assert.equal(await page.locator('#tabletWorkerStatus').isVisible(), false);
            assert.equal(await page.locator('[data-day-bake]:visible, #pd-optional-stock-count').count(), 0, 'No button that could not be used');
            assert.deepEqual(errors, []);
            checks += 4;
            await context.close();
        }

        // 9. Photos: one tile each with its cross, « Ajouter une photo » until ten.
        {
            const { page, context, errors } = await open(browser, day());
            await page.locator('#pd-day-remove').click();
            await page.locator('#pd-dialog [data-day-pick]').first().click();
            const tiles = page.locator('#pd-dialog .pd-photo:not(.is-add)'), add = page.locator('#pd-dialog .pd-photo.is-add'), input = page.locator('#pd-dialog [data-waste-photo-input]');
            assert.equal(await add.innerText(), 'Prendre une photo');
            const files = n => Array.from({ length: n }, (_, i) => ({ name: `p${i}.png`, mimeType: 'image/png', buffer: png }));
            await input.setInputFiles(files(2));
            await page.locator('#pd-dialog .pd-photo.is-done').nth(1).waitFor();
            assert.deepEqual(await tiles.locator('span').allTextContents(), ['Photo 1', 'Photo 2']);
            assert.equal(await add.innerText(), 'Ajouter une photo');
            await tiles.first().locator('.pd-photo-remove').click();
            assert.deepEqual(await tiles.locator('span').allTextContents(), ['Photo 1'], 'The photo left takes the first number');
            await input.setInputFiles(files(10));
            assert.equal(await tiles.count(), 1, 'Eleven photos: none of the ten is taken');
            assert.ok(await page.locator('#pd-dialog').evaluate((node, words) => node.innerText.includes(words), french.day_photo_limit));
            await input.setInputFiles(files(9));
            await page.locator('#pd-dialog .pd-photo.is-done').nth(9).waitFor();
            assert.equal(await add.count(), 0, 'Ten photos: nothing more to add');
            assert.deepEqual(errors, []);
            checks += 8;
            await context.close();
        }

        // 10. A failed photo next to a sent one holds nothing back; alone, it says what to do. The service that ends on « Enregistrer » closes
        //     the drawer for « Qui utilise la tablette ? », then gives it back as it was: the same request goes out again.
        for (const width of [1024, 390]) {
            let photos = 0;
            const refused = { status: 403, json: { success: false, description: 'KITCHEN_SHIFT_EXPIRED' } };
            const { page, context, errors, writes } = await open(browser, day(), { width, answer: (operation, body, all) => {
                if (operation === 'photos') return photos++ === 0 ? { status: 500, json: { success: false } } : null;
                return all.filter(write => write.operation === operation).length < 3 ? refused : { json: { success: true, data: {} } };
            } });
            await page.locator('#pd-day-remove').click();
            await page.locator('#pd-dialog [data-day-pick]').first().click();
            await page.locator('#pd-dialog [data-day-reason="damage"]').click();
            const input = page.locator('#pd-dialog [data-waste-photo-input]'), save = page.locator('#pd-dialog-save'), panel = page.locator('#pd-dialog');
            const picture = { name: 'p.png', mimeType: 'image/png', buffer: png };
            await input.setInputFiles(picture);
            await page.locator('#pd-dialog .pd-photo.is-error').waitFor();
            assert.equal(await save.isDisabled(), true);
            assert.ok((await panel.innerText()).includes(french.day_photo_retry_or_remove), 'A failed photo alone says what to do');
            const room = await page.locator('#pd-dialog .pd-photo.is-error').evaluate(node => { const box = node.getBoundingClientRect(), again = node.querySelector('button:not(.pd-photo-remove)').getBoundingClientRect(), cross = node.querySelector('.pd-photo-remove').getBoundingClientRect(); return [again.right <= cross.left + 1, again.left >= box.left, cross.right <= box.right, cross.width >= 44 && cross.height >= 44, node.querySelector('button:not(.pd-photo-remove)').scrollWidth <= node.querySelector('button:not(.pd-photo-remove)').clientWidth]; });
            assert.deepEqual(room, [true, true, true, true, true], 'The word « Réessayer » and the cross both fit');
            await input.setInputFiles(picture);
            await page.locator('#pd-dialog .pd-photo.is-done').waitFor();
            assert.equal(await save.isDisabled(), false, 'One photo sent is enough');
            const before = await panel.locator('.pd-day-qty input').inputValue();
            const worker = page.locator('#tabletWorkerModal'), leave = () => page.evaluate(() => new Promise(done => { const node = document.getElementById('tabletWorkerModal'); node.addEventListener('hidden.bs.modal', done, { once: true }); bootstrap.Modal.getInstance(node).hide(); }));
            for (const restored of [false, true]) {
                await save.click();
                await worker.filter({ visible: true }).waitFor();
                await page.waitForTimeout(400);
                assert.equal(await panel.evaluate(node => node.open), false, 'Nothing stands in front of the code');
                await leave();
                if (restored) await page.evaluate(() => dispatchEvent(new CustomEvent('kitchen:worker-session-restored')));
                await panel.filter({ visible: true }).waitFor();
                assert.equal(await panel.locator('.pd-day-qty input').inputValue(), before, 'The drawer comes back as it was');
            }
            await save.click();
            await page.waitForFunction(() => !document.getElementById('pd-dialog').open);
            const sent = writes.filter(write => write.operation !== 'photos');
            assert.equal(sent.length, 3);
            assert.equal(new Set(sent.map(write => JSON.stringify(write.body))).size, 1, 'Exactly the same request, with the same number');
            assert.deepEqual(errors, []);
            checks += 12;
            await context.close();
        }

        // 11. Two quick taps of a finger on « Suivant » make one step; a step later, the button answers again.
        {
            const { page, context, errors } = await open(browser, day(), { width: 390, height: 844 });
            await page.locator('[data-wizard-moment="evening"]').click();
            const button = page.locator('#pd-wizard-next'), here = () => text(page, '.pd-moment-steps > [aria-current="step"]');
            await button.waitFor();
            const box = await button.boundingBox(), tap = () => page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
            const first = await here();
            await tap();
            await tap();
            await page.waitForTimeout(450);
            const second = await here();
            assert.notEqual(second, first);
            assert.equal(second, 'Poubelle', 'One step, not two');
            assert.deepEqual(errors, []);
            checks += 3;
            await context.close();
        }

        // 12. The stock cannot be read again while closing: the page says that the day is still open, and « Fermer la journée » reads it, then closes.
        {
            const sheet = day();
            sheet.products = sheet.products.filter(p => p.shelf_life_category !== 'SSL');
            let cut = true, saved = false;
            const { page, context, errors, writes } = await open(browser, sheet, { answer: operation => { if (operation === 'close_draft') saved = true; return null; }, down: () => cut && saved });
            await page.locator('[data-wizard-moment="evening"]').click();
            for (let step = 0; step < 3; step++) await next(page);
            await page.locator('.pd-moment-tiles').waitFor();
            const close = page.locator('#pd-wizard-next');
            await close.click();
            await page.locator('#pd-reload').waitFor();
            assert.equal(sheet.status, 'OPEN');
            assert.ok((await page.locator('#production-day').innerText()).includes(french.day_evening_not_closed), 'The day is not closed, and the page says so');
            assert.equal(await close.isEnabled(), true);
            await close.click();
            await page.waitForTimeout(300);
            assert.ok((await page.locator('#production-day').innerText()).includes(french.day_evening_not_closed), 'Still cut: the same words');
            cut = false;
            await close.click();
            await page.waitForFunction(() => document.getElementById('pd-status')?.textContent === 'Journée clôturée');
            assert.equal(writes.filter(write => write.operation === 'close').length, 1, 'Closed once');
            assert.deepEqual(errors, []);
            checks += 6;
            await context.close();
        }
        console.log(`Production-day evening: ${checks} checks PASS`);
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
