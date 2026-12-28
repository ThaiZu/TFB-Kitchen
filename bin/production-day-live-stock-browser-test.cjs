const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// Journée, « Stock en direct » : ce qui manque d'abord (maintenant, puis avant chaque fin de tranche), la quantité à cuire arrondie
// à la fournée, les produits qui tiennent jusqu'à la fermeture repliés, ce que la tablette a fait aujourd'hui, et les deux tiroirs
// « Cuisson » et « Sortie pour problème », enregistrés comme une ligne « adjust » (produce / waste).
const root = path.resolve(__dirname, '..');
const fixtureDir = process.env.KITCHEN_DAY_FIXTURE_DIR || path.join(os.tmpdir(), 'kitchen-day-mvp');
const fixture = fs.readFileSync(path.join(fixtureDir, 'kitchen-runtime-day.html'), 'utf8');
const seedPattern = /(<script id="pd-seed"[^>]*>)([\s\S]*?)(<\/script>)/;
const textPattern = /(<script id="pd-translations"[^>]*>)([\s\S]*?)(<\/script>)/;
const original = JSON.parse(fixture.match(seedPattern)[2]);
const french = { ...JSON.parse(fixture.match(textPattern)[2]), ...JSON.parse(fs.readFileSync(path.join(root, 'src/core/I18n/translations/page/fr/production_day.json'), 'utf8')) };

const CROISSANT = 901, CHAUSSON = 902, BAGUETTE = 903, ECLAIR = 904, QUICHE = 905, PAIN = 906, TARTE = 907, CAKE = 908;
// [id, name, stock, rest of the current window, next window, unit, sold today]
const products = [
    [CROISSANT, 'Croissant', '3.0000', '4', '11', 'piece', 9],
    [CHAUSSON, 'Chausson aux pommes', '0.0000', '2', '3', 'piece', 7],
    [BAGUETTE, 'Baguette tradition', '8.0000', '5', '28', 'piece', 12],
    [ECLAIR, 'Éclair chocolat', '1.0000', '1', '6', 'piece', 0],
    [QUICHE, 'Quiche lorraine', '1.2000', '0.4', '1.5', 'kg', 0.6],
    [PAIN, 'Pain gris', '20.0000', '3', '5', 'piece', 4],
    [TARTE, 'Tarte au sucre', '0.0000', '0', '0', 'piece', 0],
    [CAKE, 'Cake marbré', '5.0000', null, null, 'piece', 1],
];
const sizes = { [CROISSANT]: 24, [CHAUSSON]: 12, [BAGUETTE]: 20, [QUICHE]: 2.5, [CAKE]: 1 };
const reasons = [
    { key: 'other_waste', label: 'Autre' }, { key: 'tasting', label: 'Dégustation' }, { key: 'quality', label: 'Qualité' },
    { key: 'damage', label: 'Abîmé' }, { key: 'expiration', label: 'Périmé' },
];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');

async function open(browser, { windows = 'ok', values = 'ok', log = [], clock = false } = {}) {
    const page = await browser.newPage({ locale: 'fr-BE', viewport: { width: 1024, height: 900 } });
    const errors = [], writes = [], reads = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) errors.push(message.text()); });
    const base = original.products[0];
    const rows = products.map(([id_product, name, stock, , , unit]) => ({
        ...base, id_product, name, in_stock: stock, stock_quantity: stock, unit, is_piece_based: unit === 'kg' ? 0 : 1, is_divisible: unit === 'kg' ? 1 : 0,
        portions: [], stock_portions: [], shelf_life_category: id_product === PAIN ? 'MSL' : 'SSL', sector_id: 1, sector_name: 'Boulangerie',
        category_id: 1, category_name: 'Viennoiserie', category_groups: [], is_active: 1, sale_enabled: 1, supported: true,
        has_active_availability_period: true, is_pdm: 0, is_mandatory_assortment: 0,
    }));
    const sheet = { ...structuredClone(original), status: 'OPEN', default_view: 'stock', read_only: false, late_closing: false, opening_blocker: null,
        stock_check: null, production_issue: null, scope_conflict: false, overview_only: false, waste_reasons: reasons, products: rows, stock_products: [] };
    const map = index => Object.fromEntries(products.filter(row => row[index] !== null).map(row => [row[0], row[index]]));
    const forecast = [
        { key: 'morning', label: '07:00–11:00', current: false, average: map(3) },
        { key: 'noon', label: '11:00–14:00', current: true, average: map(3), remaining_average: map(3) },
        { key: 'afternoon', label: '14:00–19:00', current: false, average: map(4) },
    ];
    if (clock) await page.clock.install();
    await page.addInitScript(({ key, log }) => {
        const at = ([h, m]) => { const day = new Date(); day.setHours(h, m, 0, 0); return day.getTime(); };
        if (log.length) localStorage.setItem(key, JSON.stringify(log.map(entry => ({ ...entry, at: at(entry.at) }))));
        // An older day's list goes away at the next save.
        localStorage.setItem('kitchen-production-day:1:2000-01-01:0:done', '[]');
    }, { key: `kitchen-production-day:${sheet.shop_id}:${sheet.date}:${sheet.sector_id ?? 0}:done`, log });
    await page.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.pathname.startsWith('/kitchen/assets/')) {
            const file = path.join(root, 'public', url.pathname.slice('/kitchen/'.length));
            return route.fulfill({ contentType: file.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.existsSync(file) ? fs.readFileSync(file) : '' });
        }
        if (request.method() === 'POST' && url.pathname === '/kitchen/production-day/photos') {
            return route.fulfill({ json: { success: true, data: { id: request.postDataJSON().upload_id } } });
        }
        if (request.method() === 'POST' && url.pathname.startsWith('/kitchen/production-day/')) {
            const body = request.postDataJSON();
            writes.push({ path: url.pathname, body });
            if (url.pathname !== '/kitchen/production-day/adjust') return route.fulfill({ status: 500, json: { success: false } });
            for (const line of body.lines) {
                const row = sheet.products.find(item => item.id_product === line.id_product);
                const next = Number(row.stock_quantity) + (line.mode === 'waste' ? -1 : 1) * Number(line.quantity);
                row.stock_quantity = row.in_stock = next.toFixed(4);
            }
            sheet.revision = (sheet.revision || 0) + 1;
            return route.fulfill({ json: { success: true, data: {} } });
        }
        if (url.pathname === '/kitchen/production-day/data') { reads.push(Date.now()); return route.fulfill({ json: { success: true, data: sheet } }); }
        if (url.pathname === '/kitchen/production-day/windows') {
            return windows === 'ok' ? route.fulfill({ json: { success: true, data: { status: 'available', windows: forecast } } }) : route.fulfill({ status: 503, json: { success: false } });
        }
        if (url.pathname === '/kitchen/production-day/batches') return route.fulfill({ json: { success: true, data: { sizes } } });
        if (url.pathname === '/kitchen/production-day/stock-values') {
            return values === 'ok'
                ? route.fulfill({ json: { success: true, data: { date: sheet.date, currency: 'EUR', prices: {}, sold: map(6) } } })
                : route.fulfill({ status: 503, json: { success: false } });
        }
        if (url.pathname.startsWith('/kitchen/ajax/')) return route.fulfill({ json: { success: true, count: 0, total: 0 } });
        return route.fulfill({ contentType: 'text/html', body: fixture
            .replace(/<html lang="[^"]*"/, '<html lang="fr"')
            .replace('data-view="opening"', 'data-view="stock"')
            .replace(textPattern, (_, before, _text, after) => before + JSON.stringify(french).replace(/</g, '\\u003c') + after)
            .replace(seedPattern, (_, before, _seed, after) => before + JSON.stringify(sheet).replace(/</g, '\\u003c') + after) });
    });
    await page.goto('http://kitchen.test/kitchen/production-day');
    await page.waitForSelector('.pd-day-row');
    // Sales and batch sizes arrive last and redraw the list: wait for them, so a tap does not land on a list being replaced.
    await page.waitForFunction(() => !document.getElementById('pd-values-status') || document.getElementById('pd-values-status').textContent.includes('indisponibles'));
    if (windows === 'ok') await page.waitForSelector(`[data-stock-product="${CROISSANT}"] [data-stock-rebake="24"]`);
    return { page, errors, writes, reads, sheet };
}

const squash = text => text.replace(/\s+/g, ' ').trim();
const shown = page => page.locator('[data-stock-product]').evaluateAll(rows => rows.map(row => Number(row.dataset.stockProduct)));
const texts = locator => locator.evaluateAll(nodes => nodes.map(node => node.innerText.replace(/\s+/g, ' ').trim()));
// The rows are laid out only near the screen (content-visibility: auto): inside a row, read the text content.
const plain = locator => locator.evaluateAll(nodes => nodes.map(node => node.textContent.replace(/\s+/g, ' ').trim()));
const caption = (page, id) => page.locator(`[data-stock-product="${id}"] .pd-day-line`).evaluate(node => [...node.children].map(child => child.textContent).join(' | ').replace(/\s+/g, ' ').trim());
const sub = (page, id) => page.locator(`[data-stock-product="${id}"] .pd-day-name`).evaluate(node => [...node.children].map(child => child.textContent).join(' | '));
const focused = page => page.evaluate(() => {
    const node = document.activeElement;
    if (!node) return '';
    if (node.id === 'pd-dialog-save') return node.id;
    return Object.entries(node.dataset).filter(([key]) => key !== 'baseDisabled').map(([key, value]) => `${key}=${value}`).join(',') || node.id || node.tagName;
});

(async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
    let checks = 0;
    try {
        const { page, errors, writes } = await open(browser, { log: [
            { at: [9, 40], mode: 'produce', name: 'Croissant', quantity: '24 pièces', reason: '', photos: 0 },
            { at: [9, 5], mode: 'waste', name: 'Pain gris', quantity: '1 pièce', reason: 'Abîmé', photos: 1 },
        ] });

        // The head: the title and the time of the last read.
        assert.equal(await page.locator('.pd-morning-head h2').innerText(), 'Stock en direct');
        assert.match(await page.locator('[data-day-read-at]').innerText(), /^Mis à jour à \d{2}:\d{2}$/);
        checks += 2;

        // What is short now, then what runs short before each window ends, most short first; then what this tablet did today.
        assert.deepEqual(await texts(page.locator('.pd-day-name small')), ['Vitrine vide', 'Avant 14:00', 'Avant 19:00', 'Avant 19:00', 'Avant 19:00'], 'Each row says when it runs short, no band above');
        assert.deepEqual(await texts(page.locator('.pd-day-section :is(h3, span)')), ['Fait aujourd’hui sur cette tablette', '2 actions']);
        assert.deepEqual(await shown(page), [CHAUSSON, CROISSANT, BAGUETTE, ECLAIR, QUICHE]);
        assert.deepEqual(await page.locator('[data-stock-product]').evaluateAll(rows => rows.map(row => row.dataset.dayKind)), ['now', 'soon', 'soon', 'soon', 'soon']);
        checks += 4;

        // The quantity to bake, rounded up to whole batches; by the unit when no batch is declared; kg by its batch.
        assert.deepEqual(await plain(page.locator('.pd-day-bake')), ['Cuire 12', 'Cuire 24', 'Cuire 40', 'Cuire 6', 'Cuire 2,5 kg']);
        assert.equal(await page.locator(`[data-stock-product="${BAGUETTE}"] .pd-day-bake`).getAttribute('aria-label'), 'Cuire 40 pièces — Baguette tradition');
        checks += 2;

        // Each row: the name, an empty shop window or the batch size, and the gauge: sold, in the shop window, short until closing.
        assert.equal(await sub(page, CHAUSSON), 'Chausson aux pommes | Vitrine vide');
        assert.equal(await sub(page, CROISSANT), 'Croissant | Avant 14:00');
        assert.equal(await sub(page, ECLAIR), 'Éclair chocolat | Avant 19:00');
        assert.equal(await caption(page, CHAUSSON), 'Vendu 7 · vitrine 0 | Manque 5');
        assert.equal(await caption(page, QUICHE), 'Vendu 0,6 kg · vitrine 1,2 kg | Manque 0,7 kg');
        assert.deepEqual(await page.locator(`[data-stock-product="${CROISSANT}"] .pd-day-bar i`).evaluateAll(parts => parts.map(part => part.className + ':' + part.style.flexGrow)),
            ['pd-day-sold:9', 'pd-day-shelf:3', 'pd-day-missing:12']);
        assert.equal(await page.locator('.pd-day-legend').count(), 0, 'The words are on each row, no legend to learn');
        checks += 7;

        // The products that last until closing, and those without a forecast, stay folded on one line. Nothing sold out without sales
        // to come is listed.
        assert.equal(squash(await page.locator('.pd-day-enough').innerText()), '1 produit a assez jusqu’à la fermeture 1 produit sans prévision de ventes Afficher');
        assert.equal(await page.locator(`[data-stock-product="${TARTE}"]`).count(), 0);
        await page.locator('[data-day-show]').click();
        assert.equal(await page.locator('[data-day-show]').getAttribute('aria-expanded'), 'true');
        assert.deepEqual(await shown(page), [CHAUSSON, CROISSANT, BAGUETTE, ECLAIR, QUICHE, PAIN, CAKE]);
        assert.equal(await caption(page, PAIN), 'Vendu 4 · vitrine 20');
        assert.equal(await caption(page, CAKE), 'Vendu 1 · vitrine 5');
        assert.equal(await page.locator(`[data-stock-product="${PAIN}"] .pd-day-bake, [data-stock-product="${CAKE}"] .pd-day-bake`).count(), 0, 'Nothing to bake for them');
        await page.locator('[data-day-show]').click();
        assert.equal(await page.locator(`[data-stock-product="${PAIN}"]`).count(), 0);
        checks += 9;

        // What this tablet saved today, newest first.
        assert.deepEqual(await texts(page.locator('.pd-day-log-row')), ['09:40 Cuisson : Croissant, 24 pièces', '09:05 Jeté : Pain gris, 1 pièce, abîmé, photo jointe']);
        checks++;

        // Three actions at the bottom, the same width; the bake is the main one.
        assert.deepEqual(await texts(page.locator('.pd-footer-actions button')), ['Jeter', 'Corriger', '+ Cuisson']);
        assert.equal(await page.locator('#pd-day-remove svg').count(), 1, 'The bin says it without words');
        const widths = await page.locator('.pd-footer-actions button').evaluateAll(buttons => buttons.map(button => Math.round(button.getBoundingClientRect().width)));
        assert.ok(Math.max(...widths) - Math.min(...widths) <= 1, 'Equal buttons: ' + widths);
        assert.equal(await page.locator('#pd-day-bake').evaluate(button => button.classList.contains('pd-primary')), true);
        checks += 3;

        // « Cuire 40 » opens the bake drawer on that product with its proposal, among the three most urgent products.
        const dialog = page.locator('#pd-dialog');
        await page.locator(`[data-day-bake="${BAGUETTE}"]`).click();
        await dialog.locator('.pd-day-qty').waitFor();
        assert.equal(await page.locator('#pd-dialog-title').innerText(), 'Cuisson');
        assert.equal(await page.locator('#pd-dialog-description').innerText(), 'Ajoute au stock en vitrine');
        assert.equal(await dialog.evaluate(node => node.classList.contains('pd-day-drawer')), true);
        assert.deepEqual(await texts(dialog.locator('.pd-day-pick button')),
            ['Chausson aux pommes Vitrine vide', 'Croissant Avant 14:00', 'Baguette tradition Avant 19:00', 'Autre produit Rechercher']);
        assert.deepEqual(await dialog.locator('.pd-day-pick [data-day-product]').evaluateAll(tiles => tiles.map(tile => tile.getAttribute('aria-pressed'))), ['false', 'false', 'true']);
        const tiles = await dialog.locator('.pd-day-pick button').evaluateAll(buttons => buttons.map(button => Math.round(button.getBoundingClientRect().width)));
        assert.ok(Math.max(...tiles) - Math.min(...tiles) <= 1, 'Equal tiles: ' + tiles);
        assert.equal(await dialog.locator('[data-day-quantity="produce"]').inputValue(), '40');
        assert.equal(squash(await dialog.locator('.pd-day-qty-value').innerText()), '2 fournées de 20');
        assert.equal(squash(await dialog.locator('[data-day-result]').innerText()), 'Après cuisson : assez jusqu’à la fermeture En vitrine : 48');
        assert.equal(await focused(page), 'dayQuantity=produce', 'The quantity takes the focus');
        assert.equal(await page.locator('#pd-dialog-save').innerText(), 'Enregistrer');
        assert.deepEqual(await texts(dialog.locator('footer button:visible')), ['Enregistrer'], 'One button; the cross closes');
        assert.equal(await dialog.locator('#pd-dialog-cancel').getAttribute('aria-label'), 'Zamknij', 'The page of the test is in Polish, its texts in French');
        checks += 12;

        // ± one batch, never below one; what is left short after the bake.
        await dialog.locator('[data-day-step="1"]').click();
        assert.equal(await dialog.locator('[data-day-quantity="produce"]').inputValue(), '60');
        assert.equal(await focused(page), 'dayStep=1', 'The focus stays on the batch button');
        await dialog.locator('[data-day-step="-1"]').click();
        await dialog.locator('[data-day-step="-1"]').click();
        assert.equal(await dialog.locator('[data-day-quantity="produce"]').inputValue(), '20');
        await page.waitForTimeout(100);
        assert.equal(await focused(page), 'dayStep=1', 'At one batch, « − » turns off and the focus moves to « + »');
        assert.equal(squash(await dialog.locator('[data-day-result]').innerText()), 'Après cuisson : il manque encore 5 d’ici la fermeture En vitrine : 28');
        assert.equal(await dialog.locator('[data-day-result]').evaluate(node => node.classList.contains('is-short')), true);
        assert.equal(await dialog.locator('[data-day-step="-1"]').isDisabled(), true, 'Never below one batch');
        await dialog.locator('[data-day-step="1"]').click();
        await dialog.locator('[data-day-step="1"]').click();
        assert.equal(await dialog.locator('[data-day-quantity="produce"]').inputValue(), '60');
        assert.equal(squash(await dialog.locator('.pd-day-qty-value').innerText()), '3 fournées de 20');
        checks += 9;

        // Typed by hand: off the batch, the unit is shown; empty, nothing to validate.
        await dialog.locator('[data-day-quantity="produce"]').fill('25');
        assert.equal(squash(await dialog.locator('.pd-day-qty-value').innerText()), 'pièces');
        assert.equal(await page.locator('#pd-dialog-save').isDisabled(), false);
        await dialog.locator('[data-day-quantity="produce"]').fill('');
        assert.equal(await page.locator('#pd-dialog-save').isDisabled(), true);
        await dialog.locator('[data-day-quantity="produce"]').fill('60');
        checks += 2;

        // Saved like any production added, then the drawer closes and the list and the log follow.
        await page.locator('#pd-dialog-save').click();
        await page.waitForFunction(() => !document.getElementById('pd-dialog').open);
        assert.equal(writes.length, 1);
        assert.equal(writes[0].path, '/kitchen/production-day/adjust');
        const [bake] = writes[0].body.lines;
        assert.deepEqual([bake.id_product, bake.mode, bake.quantity, bake.reason, bake.photo_ids, bake.discard_confirmed], [BAGUETTE, 'produce', '60', null, [], false]);
        await page.waitForFunction(() => document.querySelectorAll('.pd-day-log-row').length === 3);
        assert.match(squash(await page.locator('.pd-day-log-row').first().innerText()), /^\d{2}:\d{2} Cuisson : Baguette tradition, 60 pièces$/);
        assert.equal(await page.locator(`[data-day-bake="${BAGUETTE}"]`).count(), 0, 'Enough baguettes now');
        assert.equal(await page.evaluate(() => localStorage.getItem('kitchen-production-day:1:2000-01-01:0:done')), null, 'An older day’s list is cleared');
        checks += 6;

        // « + Cuisson » preselects the most urgent product; « Autre produit » opens the search in the drawer.
        await page.locator('#pd-day-bake').click();
        await dialog.locator('.pd-day-qty').waitFor();
        assert.equal(await dialog.locator('[data-day-product][aria-pressed="true"]').getAttribute('data-day-product'), String(CHAUSSON));
        assert.equal(await dialog.locator('[data-day-quantity="produce"]').inputValue(), '12');
        assert.equal(squash(await dialog.locator('.pd-day-qty-value').innerText()), '1 fournée de 12');
        await dialog.locator('[data-day-other]').click();
        await dialog.locator('.pd-day-picker-list').waitFor();
        assert.equal(await focused(page), 'dayPickerSearch=', 'The search takes the focus');
        assert.deepEqual(await texts(dialog.locator('[data-day-picker-life]')), ['Tous', 'Courte', 'Moyenne']);
        assert.equal(await page.locator('#pd-dialog-save').isHidden(), true);
        assert.equal(await page.locator('#pd-dialog-back').isVisible(), true);
        await dialog.locator('[data-day-picker-life="MSL"]').click();
        assert.deepEqual(await texts(dialog.locator('.pd-day-picker-item')), ['Pain gris En vitrine : 20']);
        await dialog.locator('[data-day-picker-life=""]').click();
        await dialog.locator('[data-day-picker-search]').fill('ecla');
        assert.deepEqual(await texts(dialog.locator('.pd-day-picker-item')), ['Éclair chocolat En vitrine : 1']);
        await dialog.locator(`[data-day-pick="${ECLAIR}"]`).click();
        await dialog.locator('.pd-day-qty').waitFor();
        assert.equal(await dialog.locator('[data-day-product][aria-pressed="true"]').getAttribute('data-day-product'), String(ECLAIR));
        assert.equal(await dialog.locator('[data-day-quantity="produce"]').inputValue(), '6');
        assert.equal(squash(await dialog.locator('.pd-day-qty-value').innerText()), 'pièces');
        await dialog.locator('[data-day-step="-1"]').click();
        assert.equal(await dialog.locator('[data-day-quantity="produce"]').inputValue(), '5', 'Without a batch, one piece at a time');
        await dialog.locator('#pd-dialog-cancel').click();
        await page.waitForFunction(() => !document.getElementById('pd-dialog').open);
        assert.equal(writes.length, 1, 'Cancelled: nothing saved');
        checks += 12;

        // « Jeter » opens « Poubelle »: the product first, among those in the shop window.
        await page.locator('#pd-day-remove').click();
        await dialog.locator('.pd-day-picker-list').waitFor();
        assert.equal(await page.locator('#pd-dialog-title').innerText(), 'Poubelle');
        assert.equal(await page.locator('#pd-dialog-description').isVisible(), false, 'The title is enough');
        assert.deepEqual(await dialog.locator('[data-day-pick]').evaluateAll(items => items.map(item => Number(item.dataset.dayPick))), [BAGUETTE, CAKE, CROISSANT, ECLAIR, PAIN, QUICHE]);
        assert.equal(await page.locator('#pd-dialog-back').isHidden(), true, 'Nothing to go back to');
        await dialog.locator(`[data-day-pick="${CROISSANT}"]`).click();
        await dialog.locator('.pd-day-reasons').waitFor();
        assert.equal(squash(await dialog.locator('[data-day-chosen]').innerText()), 'Croissant En vitrine : 3');
        assert.equal(await dialog.locator('[data-day-quantity="waste"]').inputValue(), '1');
        assert.equal(squash(await dialog.locator('[data-day-result]').innerText()), 'Reste en vitrine : 2 Manquera avant 14:00');
        assert.deepEqual(await texts(dialog.locator('[data-day-reason]')), ['Périmé', 'Abîmé', 'Qualité', 'Dégustation', 'Autre']);
        assert.equal(await page.locator('#pd-dialog-save').innerText(), 'Jeter 1 pièce');
        assert.equal(await page.locator('#pd-dialog-save').isDisabled(), true);
        assert.equal(await dialog.locator('.pd-day-hint').innerText(), 'Choisissez un motif.');
        checks += 11;

        // Never more than what is in the shop window; all of it empties the shop window.
        await dialog.locator('[data-day-step="1"]').click();
        await dialog.locator('[data-day-step="1"]').click();
        assert.equal(await dialog.locator('[data-day-quantity="waste"]').inputValue(), '3');
        assert.equal(await dialog.locator('[data-day-step="1"]').isDisabled(), true);
        assert.equal(squash(await dialog.locator('[data-day-result]').innerText()), 'Reste en vitrine : 0 Vitrine vide');
        await dialog.locator('[data-day-step="-1"]').click();
        checks += 3;

        // The reason sends the focus on to the photo; the photo, once there, to the validation.
        await dialog.locator('[data-day-reason="damage"]').click();
        assert.equal(await dialog.locator('[data-day-reason="damage"]').getAttribute('aria-pressed'), 'true');
        assert.equal(await page.evaluate(() => !!document.activeElement?.closest('.pd-day-step-photo')), true, 'The focus goes to the photo');
        assert.equal(await dialog.locator('.pd-day-hint').innerText(), 'Ajoutez une photo du produit.');
        await dialog.locator('[data-waste-photo-input="gallery"]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png });
        await page.waitForFunction(() => !document.getElementById('pd-dialog-save').disabled);
        assert.equal(await focused(page), 'pd-dialog-save', 'The focus goes to the validation');
        assert.equal(await dialog.locator('.pd-day-hint').isHidden(), true);
        checks += 5;

        // « Changer » goes back to the list and keeps the form when the product stays.
        await dialog.locator('[data-day-change]').click();
        await dialog.locator('.pd-day-picker-list').waitFor();
        assert.equal(await page.locator('#pd-dialog-back').isVisible(), true);
        await page.locator('#pd-dialog-back').click();
        await dialog.locator('.pd-day-reasons').waitFor();
        assert.equal(await dialog.locator('[data-day-quantity="waste"]').inputValue(), '2');
        assert.equal(await dialog.locator('[data-day-reason="damage"]').getAttribute('aria-pressed'), 'true');
        checks += 3;

        await page.locator('#pd-dialog-save').click();
        await page.waitForFunction(() => !document.getElementById('pd-dialog').open);
        assert.equal(writes.length, 2);
        const [waste] = writes[1].body.lines;
        assert.deepEqual([waste.id_product, waste.mode, waste.quantity, waste.reason, waste.photo_ids.length, waste.discard_confirmed], [CROISSANT, 'waste', '2', 'damage', 1, true]);
        await page.waitForFunction(() => document.querySelectorAll('.pd-day-log-row').length === 4);
        assert.match(squash(await page.locator('.pd-day-log-row').first().innerText()), /^\d{2}:\d{2} Jeté : Croissant, 2 pièces, abîmé, photo jointe$/);
        assert.equal(await caption(page, CROISSANT), 'Vendu 9 · vitrine 1 | Manque 14');
        checks += 4;

        assert.deepEqual(errors, []);
        checks++;
        await page.close();

        // Without the day's forecast: what is in the shop window, without proposals and without fold.
        {
            const { page, errors } = await open(browser, { windows: 'down' });
            assert.equal(await page.locator('.pd-day-section').count(), 0, 'Nothing done today: no empty log');
            assert.equal(await page.locator('.pd-day-bar').count(), 0, 'Nothing to compare: the numbers alone');
            assert.deepEqual(await shown(page), [BAGUETTE, CAKE, CROISSANT, ECLAIR, PAIN, QUICHE]);
            assert.equal(await page.locator('.pd-day-bake').count(), 0);
            assert.equal(await page.locator('.pd-day-enough').count(), 0);
            assert.equal(await caption(page, CROISSANT), 'Vendu 9 · vitrine 3');
            // Without the forecast, « + Cuisson » starts from the list.
            await page.locator('#pd-day-bake').click();
            await page.locator('#pd-dialog .pd-day-picker-list').waitFor();
            assert.equal(await page.locator('#pd-dialog-back').isHidden(), true);
            assert.deepEqual(errors, []);
            checks += 8;
            await page.close();
        }

        // Without the day's sales: the gauge shows what is in the shop window, and says why.
        {
            const { page, errors } = await open(browser, { values: 'down' });
            assert.equal(await page.locator('#pd-values-status').innerText(), 'Les ventes du jour sont indisponibles : la jauge montre seulement ce qui est en vitrine.');
            assert.equal(await caption(page, CROISSANT), 'Vitrine 3 | Manque 12');
            assert.deepEqual(errors, []);
            checks += 4;
            await page.close();
        }

        // The page reads the day again every five minutes, while nothing is open.
        {
            const { page, errors, reads } = await open(browser, { clock: true });
            const before = reads.length;
            await page.clock.fastForward('05:01');
            await page.waitForTimeout(300);
            assert.equal(reads.length, before + 1, 'One read after five minutes');
            await page.locator('#pd-day-bake').click();
            await page.locator('#pd-dialog .pd-day-qty').waitFor();
            await page.clock.fastForward('05:01');
            await page.waitForTimeout(300);
            assert.equal(reads.length, before + 1, 'Not while a drawer is open');
            assert.deepEqual(errors, []);
            checks += 3;
            await page.close();
        }
        console.log(`Production-day live stock: ${checks} checks PASS`);
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
