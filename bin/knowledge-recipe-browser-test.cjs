// Product sheet, « Quantités et mise en œuvre »: the piece count brings every card along (sub-recipes and their elements, the
// « pour 7 pièces » texts, the ticket), even closed ones. Each card is a drop-down that one tap on its band opens or closes (the
// focus goes to its chosen tab), with « Recette » and « Mise en œuvre » as one page each. « Imprimer la recette » opens the ticket preview in one tap (focus on its title, Escape,
// « Fermer » or a tap beside it close it and give the focus back). Fixture written by bin/knowledge-recipe-test.php (fictitious).
const { chromium } = require('playwright'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..'), dir = process.env.KITCHEN_DAY_FIXTURE_DIR || path.join(require('node:os').tmpdir(), 'kitchen-day-mvp');
const photo = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#e9dfd3"/><ellipse cx="150" cy="120" rx="90" ry="34" fill="#7a4a2a"/></svg>';
(async () => {
    const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
    let checks = 0;
    const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
    try {
        for (const width of [1024, 390]) {
            const page = await browser.newPage({ locale: 'fr-BE', viewport: { width, height: width < 1000 ? 844 : 900 }, hasTouch: width < 1000 }), errors = [];
            const requests = [];
            let delayedRetry;
            let readiness = 'ready', scope = '2.81.7';
            page.on('pageerror', e => errors.push(e.message));
            await page.route('**/*', route => {
                const url = new URL(route.request().url()), p = url.pathname;
                if (!['kitchen.test', 'localhost'].includes(url.hostname) || /\.(jpe?g|png|webp)$/.test(p)) return route.fulfill({ contentType: 'image/svg+xml', body: photo });
                if (p.includes('/assets/')) { const file = path.join(root, 'public', p.slice(p.indexOf('/assets/') + 1)); return route.fulfill({ contentType: p.endsWith('.js') ? 'application/javascript' : p.endsWith('.css') ? 'text/css' : 'application/octet-stream', body: fs.existsSync(file) ? fs.readFileSync(file) : '' }); }
                if (p.endsWith('/ajax/recipe-print/settings')) return route.fulfill(readiness === 'session'
                    ? {status:403, json:{error:'SESSION_EXPIRED'}} : {json:{state:readiness, scope}});

                if (p.endsWith('/ajax/recipe-print/create')) {
                    eq(route.request().headers()['x-recipe-print-scope'], scope, 'sends current shop, employee and device scope');
                    requests.push(route.request().postDataJSON());
                    if ([1, 4].includes(requests.length)) return route.abort('failed');
                    if (requests.length === 5) {
                        delayedRetry = route;
                        return;
                    }
                    return route.fulfill({ json: { state:'accepted', id:'42' } });
                }
                if (p.includes('/ajax/')) return route.fulfill({ json: { success: true, count: 0, total: 0, items: [] } });
                return route.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(dir, 'kitchen-recipe.html')) });
            });
            await page.goto('http://localhost/kitchen/knowledge/products/501');
            await page.locator('#ficheRecipePieces').waitFor();
            const clean = text => text.replace(/\s+/g, ' ').trim();
            const card = n => page.locator(`[data-kux-work="${n}"]`);
            const amount = async n => clean(await card(n).locator('.kux-work-amount').evaluate(e => [...e.childNodes].filter(c => !(c.tagName === 'SMALL')).map(c => c.textContent).join('')));
            const rows = async n => Object.fromEntries((await card(n).locator('.kux-work-row').evaluateAll(list => list.map(r => [r.querySelector(':scope > span').firstChild.textContent, r.querySelector(':scope > b').textContent]))).map(([k, v]) => [clean(k), clean(v)]));
            eq([await amount(3), (await rows(3))['Noisettes concassées'], await amount(2), (await rows(2))['Sucre'], (await rows(1))['Crème 35 %'], (await rows(4))['Pâte d’amande']],
                ['150 g', '34,6 g', '11,5 g', '5,769 g', '38,5 g', '30 g'], width + ' px: for one piece, each preparation is what the piece needs');
            eq(clean(await card(1).locator('h5').first().textContent()), 'Ingrédients pour 1 pièce', width + ' px: one piece, in the singular');
            for (let i = 0; i < 6; i++) await page.locator('[data-kux-step="1"]').click();
            eq(await page.locator('#ficheRecipePieces').inputValue(), '7');
            eq([await amount(1), await amount(2), await amount(3), (await rows(3))['Noisettes concassées'], (await rows(3))['Praliné maison'], (await rows(2))['Sucre'], (await rows(1))['Crème 35 %'], (await rows(5))['Enrobage noisette'], (await rows(5))['Insert praliné'], (await rows(4))['Pâte d’amande']],
                ['350 g', '80,8 g', '1 050 g', '242 g', '80,8 g', '40,4 g', '269 g', '1 050 g', '7 pcs', '30 g'], width + ' px: 7 pieces bring every card along');
            eq([clean(await card(3).locator('.kux-work-amount small').textContent()), clean(await card(5).locator('.kux-work-amount').innerText()), clean(await page.locator('.kux-work-intro').textContent())],
                ['pour 7 pièces', '7 pièces à produire', '5 préparations, dans l’ordre du travail. Chaque carte montre ses quantités pour 7 pièces, ses temps, ses étapes et ses photos.'], width + ' px: the texts follow the count');
            eq(clean(await card(2).locator('header h4 + small').textContent()), 'Sous-recette de la préparation 3, lot de base 200 g');
            eq(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, width + ' px: nothing wider than the screen');
            // Number, title, amount and arrow never overlap, open or closed; nothing in the band is cut.
            eq(await page.locator('.kux-work-card').evaluateAll(list => list.every(c => {
                const h = c.querySelector('header'), boxes = [h.querySelector('.kux-work-num'), h.querySelector('h4').parentElement, h.querySelector('.kux-work-amount'), h.querySelector('.kux-work-chev')].map(e => e.getBoundingClientRect());
                return boxes.every((a, i) => boxes.every((b, j) => j <= i || a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1)) && h.querySelector('.kux-work-amount').scrollWidth <= h.querySelector('.kux-work-amount').clientWidth + 1;
            })), true, width + ' px: number, title, amount and arrow do not collide');
            eq(await page.locator('.kux-work-card header h4 + small').evaluateAll(list => list.map(e => /\d\s*$/.test(e.innerText.split('\n')[0]))), [false, false, false, false, false], width + ' px: no unit left alone on a line');

            // The drop-downs: the first preparation open on « Recette », the others closed but still summed up.
            const toggles = page.locator('[data-kux-work-toggle]');
            eq(await toggles.evaluateAll(list => list.map(b => b.getAttribute('aria-expanded'))), ['true', 'false', 'false', 'false', 'false'], width + ' px: the first preparation open, the others closed');
            eq([await page.locator('#kuxWorkBody2').isVisible(), clean(await card(2).locator('.kux-work-sum').textContent()), clean(await card(4).locator('.kux-work-sum').textContent())], [false, '2 ingrédients, 3 étapes', '1 ingrédient, pas d’étape'], width + ' px: closed, the band still says what is inside');
            eq(await page.locator('#kuxWorkSteps2 .kux-work-steps p').first().textContent(), 'Torréfier les noisettes 15 min à 150\u00a0°C.', width + ' px: « 150 °C » stays on one line');
            eq(await page.locator('#kuxWorkBody1 [role="tab"]').evaluateAll(list => new Set(list.map(t => Math.round(t.getBoundingClientRect().width))).size), 1, width + ' px: two equal tabs');
            eq([await page.locator('#kuxWorkRecipe1').isVisible(), await page.locator('#kuxWorkSteps1').isVisible()], [true, false], width + ' px: « Recette » shows its page alone');
            // « Mise en œuvre »: its own page (times, steps, photos, competence), the focus stays on the chosen tab.
            await page.locator('#kuxWorkTabSteps1').click();
            eq([await page.locator('#kuxWorkRecipe1').isVisible(), await page.locator('#kuxWorkSteps1').isVisible(), await page.evaluate(() => document.activeElement.id), await page.locator('#kuxWorkTabSteps1').getAttribute('aria-selected')], [false, true, 'kuxWorkTabSteps1', 'true'], width + ' px: « Mise en œuvre » shows its page alone');
            eq([await page.locator('#kuxWorkSteps1 .kux-work-steps li').count(), await page.locator('#kuxWorkSteps1 img').count(), (await page.locator('#kuxWorkSteps1 .kux-work-skill').count()) === 1], [4, 2, true], width + ' px: steps, photos and competence on that page');
            eq(await card(1).locator('.kux-work-times > div').evaluateAll(tiles => new Set(tiles.map(t => Math.round(t.getBoundingClientRect().width))).size), 1, width + ' px: equal time tiles');
            // No word cut in two: every time label fits on its line.
            eq(await page.locator('#kuxWorkSteps1 .kux-work-times span').evaluateAll(list => list.length === 3 && list.every(e => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().height < parseFloat(getComputedStyle(e).fontSize) * 1.8)), true, width + ' px: time labels on one line, no word cut');
            await page.keyboard.press('ArrowLeft');
            eq([await page.evaluate(() => document.activeElement.id), await page.locator('#kuxWorkRecipe1').isVisible()], ['kuxWorkTabRecipe1', true], width + ' px: arrow keys move between the tabs');
            // One tap anywhere on a band opens it, the focus goes to its tab; one more tap closes it, the focus on its arrow.
            await card(2).locator('header h4').click();
            eq([await toggles.nth(1).getAttribute('aria-expanded'), await page.locator('#kuxWorkBody2').isVisible(), await page.evaluate(() => document.activeElement.id)], ['true', true, 'kuxWorkTabRecipe2'], width + ' px: one tap on the band opens it, focus on « Recette »');
            await page.locator('#kuxWorkTabSteps2').click();
            await card(2).locator('.kux-work-amount').click();
            eq([await toggles.nth(1).getAttribute('aria-expanded'), await page.locator('#kuxWorkBody2').isVisible(), await page.evaluate(() => document.activeElement.getAttribute('aria-controls'))], ['false', false, 'kuxWorkBody2'], width + ' px: one more tap closes it, focus on its arrow');
            await card(2).locator('header').click();
            eq([await page.evaluate(() => document.activeElement.id), await page.locator('#kuxWorkSteps2').isVisible()], ['kuxWorkTabSteps2', true], width + ' px: reopened, it remembers the tab');
            await card(2).locator('header').click();
            // From the keyboard: the arrow is a button.
            await toggles.nth(2).focus(); await page.keyboard.press('Enter');
            eq([await toggles.nth(2).getAttribute('aria-expanded'), await page.evaluate(() => document.activeElement.id)], ['true', 'kuxWorkTabRecipe3'], width + ' px: Enter on the arrow opens it');
            await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Space');
            eq(await toggles.nth(2).getAttribute('aria-expanded'), 'false', width + ' px: Space on the arrow closes it');
            // A band low on the screen: opened, its card comes up so that the tabs are in view.
            await page.evaluate(() => { const bar = document.querySelector('.app-tabbar-bar'), h = document.querySelector('[data-kux-work="5"] header'); scrollBy(0, h.getBoundingClientRect().bottom - (innerHeight - (bar && getComputedStyle(bar).position === 'fixed' ? bar.offsetHeight : 0) - 4)); });
            await card(5).locator('header h4').click();
            // The page scrolls smoothly: wait for the tabs to settle in view.
            eq(await page.waitForFunction(() => { const bar = document.querySelector('.app-tabbar-bar'), r = document.querySelector('#kuxWorkBody5 [role="tablist"]').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight - (bar && getComputedStyle(bar).position === 'fixed' ? bar.offsetHeight : 0); }, null, { timeout: 3000 }).then(() => true, () => false), true, width + ' px: the opened card comes into view');
            await card(5).locator('header h4').click();
            // Closed cards follow the piece count too.
            await page.locator('#ficheRecipePieces').fill('14');
            eq([(await rows(3))['Noisettes concassées'], await amount(2)], ['485 g', '162 g'], width + ' px: closed cards follow the count');
            await page.locator('#ficheRecipePieces').fill('7');
            await page.addStyleTag({ content: '.app-tabbar-bar{display:none!important}html{scroll-behavior:auto!important}' });
            await page.evaluate(() => scrollTo(0, 0));
            if (width === 1024) await page.locator('#ficheGeneralPanel').screenshot({ path: path.join(dir, 'recipe-work-1024.png') });
            else await page.locator('#ficheGeneralPanel').screenshot({ path: path.join(dir, 'recipe-work-390.png') });
            // « Mise en œuvre » open: the ganache on the tablet, the praliné on the phone.
            const shown = width < 1000 ? 2 : 1;
            if (shown === 2) await card(2).locator('header h4').click();
            await page.locator('#kuxWorkTabSteps' + shown).click();
            await page.evaluate(() => scrollTo(0, 0));
            await page.locator('#ficheGeneralPanel').screenshot({ path: path.join(dir, `recipe-work-steps-${width}.png`) });
            await page.locator('#kuxWorkTabRecipe' + shown).click();
            if (shown === 2) await card(2).locator('header h4').click();

            // The ticket.
            const open = page.locator('[data-kux-print-open]'), veil = page.locator('#kuxRecipeTicket');
            const waitForState = state => page.waitForFunction(value => {
                const status = document.querySelector('#kuxRecipeTicketStatus');
                return status.textContent === status.dataset[value];
            }, state);
            const pieces = page.locator('#ficheRecipePieces');
            const hint = page.locator('#ficheRecipePiecesHint');
            const send = veil.locator('[data-kux-print-send]');
            const pieceError = 'Saisissez un nombre entier de pièces entre 1 et 1 000 000.';
            for (const invalid of ['2.5', '1.00000000001', '0', '', '1000001']) {
                await pieces.fill('4');
                await pieces.fill(invalid);
                eq(await pieces.getAttribute('aria-invalid'), 'true');
                eq(await hint.isVisible(), true);
                eq(await hint.textContent(), pieceError);
                eq((await rows(1))['Crème 35 %'], '– g');
                eq(await page.evaluate(() => recipeTicketPayload()), null);
                await open.click();
                await waitForState('piecesInvalid');
                eq(await send.isDisabled(), true);
                eq(await veil.locator('[data-kux-ticket]').isVisible(), false);
                eq(await veil.locator('.kux-ticket-facts').isVisible(), false);
                eq(await page.locator('#kuxRecipeTicketStatus').textContent(), pieceError);
                await page.keyboard.press('Tab');
                eq(await veil.locator('[data-kux-print-close]').evaluate(button => button === document.activeElement), true);
                await send.evaluate(button => button.click());
                eq(requests.length, 0);
                eq(await page.evaluate(() => Object.keys(sessionStorage).filter(key => key.startsWith('kitchen.recipe-print.')).length), 0);
                await veil.locator('[data-kux-print-close]').click();
                eq(await pieces.evaluate(field => field === document.activeElement), true);
            }
            await pieces.fill('1000000');
            eq(await pieces.getAttribute('aria-invalid'), 'false');
            eq(await page.evaluate(() => recipeTicketPayload().pieces), 1000000);
            await pieces.fill('7');
            eq(await hint.isVisible(), false);
            eq(await veil.isVisible(), false);
            await open.click();
            eq(await veil.isVisible(), true, width + ' px: one tap opens the ticket');
            eq(await page.evaluate(() => document.activeElement.id), 'kuxRecipeTicketTitle', width + ' px: focus on the ticket title');
            const ticket = clean(await page.locator('[data-kux-ticket]').textContent());
            const ticketRows = (await page.locator('[data-kux-ticket] > *').allTextContents()).map(clean);
            eq(await page.locator('[data-kux-line="preparation"] > span:last-child').evaluateAll(list => list.map(e => getComputedStyle(e).textTransform)), ['none', 'none', 'none', 'none', 'none'], width + ' px: the quantity keeps its unit in lower case');
            for (const text of ['FICHE DE PRODUCTION'.toLowerCase(), 'Bûche praliné 16 cm', '7 pièces', '1 Ganache montée', '269 g', '3 Enrobage noisette', '1 050 g', '5 Montage', 'Chauffe 5 min, Repos au froid 12 h, Foisonnement 4 min', 'Allergènes : nuts, milk', 'Document interne, non fiscal'])
                eq(ticket.toLowerCase().includes(text.toLowerCase()), true, width + ' px: the ticket shows ' + text);
            eq(/\d{2}\/\d{2}\/\d{2,4}/.test(clean(await page.locator('[data-kux-ticket-date]').textContent())), true, width + ' px: dated when opened');
            eq(await page.locator('.kux-ticket-facts strong').allTextContents(), ['7', '5', '14'], width + ' px: pieces, preparations, steps');
            await send.click();
            await page.waitForFunction(() => document.querySelector('#kuxRecipeTicketStatus').textContent === document.querySelector('#kuxRecipeTicketStatus').dataset.retry);
            eq(await send.isEnabled(), true, 'unknown outcome allows retry');
            await page.reload();
            scope = '2.82.7';
            await open.click();
            await page.waitForFunction(() => !document.querySelector('[data-kux-print-send]').disabled);
            eq(await send.textContent(), 'Imprimer sur la caisse', 'a different employee cannot resume the request');
            await page.keyboard.press('Escape');
            scope = '2.81.7';
            await pieces.fill('2.5');
            await open.click();
            await waitForState('retry');
            eq(await veil.locator('.kux-ticket-facts strong').first().textContent(), '7', 'restores original quantity despite reload');
            eq((await veil.locator('.kux-ticket:visible > *').allTextContents()).map(clean), ticketRows, 'restores original paper preview');
            await send.click();
            await page.waitForFunction(() => document.querySelector('#kuxRecipeTicketStatus').textContent === document.querySelector('#kuxRecipeTicketStatus').dataset.accepted);
            eq(requests.length, 2, 'two HTTP attempts');
            eq(requests[0], requests[1], 'same snapshot and request ID after a full reload');
            eq(await send.isDisabled(), true, 'accepted request cannot submit twice');
            const payload = requests[1].payload;
            eq(payload.lines.some(line => line.type === 'step' && line.text === 'Fold the fruit into the dough. '.repeat(8).trim()), true, 'complete 247 character recipe step sent');
            eq(await page.evaluate(() => Object.keys(sessionStorage).filter(key => key.startsWith('kitchen.recipe-print.')).length), 0, 'acknowledged snapshot removed');
            eq([payload.product_id, payload.pieces, payload.paper_width_mm, payload.lines.filter(l => l.type === 'preparation').map(l => l.right)], [501, 7, 80, ['350 g', '80,8 g', '1 050 g', '7 pcs', '7 pièces']], width + ' px: the payload for the till is the ticket as shown');
            eq(payload.lines.filter(l => l.type === 'step').length, 14);
            eq(await page.evaluate(() => { const m = document.querySelector('.kux-ticket-modal').getBoundingClientRect(), b = [...document.querySelectorAll('.kux-ticket-actions button')].map(x => x.getBoundingClientRect()); return m.left >= 0 && m.right <= innerWidth && b.every(r => r.bottom <= innerHeight && r.bottom <= m.bottom + 1 && r.height >= 48) && document.documentElement.scrollWidth <= innerWidth; }), true, width + ' px: the ticket and its buttons fit on screen');
            await page.screenshot({ path: path.join(dir, `recipe-ticket-${width}.png`) });
            await page.keyboard.press('Escape');
            eq([await veil.isVisible(), await pieces.evaluate(field => field === document.activeElement)], [false, true], width + ' px: Escape returns to the invalid field after replay');
            await pieces.fill('1');
            await open.click();
            await page.waitForFunction(() => !document.querySelector('[data-kux-print-send]').disabled);
            eq(await send.textContent(), 'Imprimer un autre exemplaire', 'another print requires a deliberate action');
            await send.click();
            await waitForState('accepted');
            eq(requests[2].request_id !== requests[1].request_id, true, 'another copy has a fresh key');
            await page.locator('[data-kux-print-close]').click();
            eq(await open.evaluate(button => button === document.activeElement), true, 'valid draft returns focus to Print');
            for (const [state, canQueue] of [['offline',true],['unconfigured',true],['unknown',true],['unsupported',false],['unreported',false],['session',false]]) {
                readiness = state;
                await open.click();
                await waitForState(state);
                eq(await send.isEnabled(), canQueue, 'availability: ' + state);
                await page.locator('[data-kux-print-close]').click();
            }
            readiness = 'unassigned';
            await open.click();
            await page.waitForFunction(() => document.querySelector('#kuxRecipeTicketStatus').textContent === document.querySelector('#kuxRecipeTicketStatus').dataset.unassigned);
            eq(await send.isDisabled(), true, 'unassigned till blocks dispatch');
            await page.locator('[data-kux-print-close]').click();
            readiness = 'ready';
            eq(await veil.isVisible(), false, width + ' px: « Fermer » closes');
            await open.click();
            await page.mouse.click(5, 5);
            eq(await veil.isVisible(), width < 1000, width + ' px: a tap beside the ticket closes it (the phone ticket fills the screen)');
            if (await veil.isVisible()) await page.locator('[data-kux-print-close]').click();
            await page.locator('#ficheRecipePieces').fill('1');
            eq(clean(await card(5).locator('.kux-work-amount').innerText()), '1 pièce à produire', width + ' px: back to one piece, singular');
            await page.locator('#ficheRecipePieces').fill('14');
            eq((await rows(1))['Crème 35 %'], '538 g', 'Typing the count works too');
            eq(await page.locator('[data-kux-ticket] [data-kux-line="step"]').count(), 14, width + ' px: the ticket keeps every step, open or closed');
            // Close while the reply is in flight, then reload before reading it.
            await open.click();
            await send.click();
            await waitForState('retry');
            eq(await send.textContent(), 'Renvoyer la demande');
            await Promise.all([page.waitForRequest('**/ajax/recipe-print/create'), send.click()]);
            await waitForState('sending');
            await page.keyboard.press('Escape');
            await delayedRetry.fulfill({ json: { state:'uncertain', id:'43' } });
            await page.waitForFunction(() => Object.keys(sessionStorage).some(key =>
                key.startsWith('kitchen.recipe-print.') && JSON.parse(sessionStorage.getItem(key)).outcome === 'uncertain'));
            await page.reload();
            scope = '2.82.7';
            await open.click();
            await page.waitForFunction(() => !document.querySelector('[data-kux-print-send]').disabled);
            eq(await send.textContent(), 'Imprimer sur la caisse');
            await page.keyboard.press('Escape');
            scope = '2.81.7';
            await open.click();
            await waitForState('uncertain');
            eq(await send.isDisabled(), true, 'late warning blocks a blind additional copy');
            eq(await veil.locator('.kux-ticket-facts strong').first().textContent(), '14');
            eq(requests.length, 5);
            eq(requests[4], requests[3], 'resend preserves original ID and ticket');
            await page.keyboard.press('Escape');
            await open.click();
            await page.waitForFunction(() => !document.querySelector('[data-kux-print-send]').disabled);
            eq(await send.textContent(), 'Imprimer un autre exemplaire');
            await send.click();
            await waitForState('accepted');
            eq(requests[5].request_id !== requests[4].request_id, true);
            eq(errors, []);
            await page.close();
        }
        console.log('Knowledge recipe browser: ' + checks + ' checks PASS (work cards follow the piece count, singular, one-tap drop-downs with Recette / Mise en œuvre tabs, ticket preview opens and closes with focus, payload for the till, 1024/390 px)');
    } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
