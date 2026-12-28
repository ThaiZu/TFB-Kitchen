const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// Le planning sur tablette et au téléphone : changer, retirer, ajouter, et les refus. Pages écrites par bin/planning-test.php.
const root = path.resolve(__dirname, '..');
const dir = process.env.KITCHEN_PLANNING_FIXTURE_DIR || path.join(os.tmpdir(), 'kitchen-planning');
const html = name => fs.readFileSync(path.join(dir, name + '.html'), 'utf8');
const TYPES = { '.js': 'application/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png' };
let checks = 0;
const check = (ok, text) => { assert.ok(ok, text); checks++; };
const equal = (a, b, text) => { assert.deepEqual(a, b, text); checks++; };

async function open(browser, { size = { width: 1024, height: 712 }, file = 'fr', answer = () => ({ success: true }), query = '' } = {}) {
    const page = await browser.newPage({ viewport: size, hasTouch: true, locale: 'fr-BE' }), errors = [], writes = [], reads = [];
    page.on('pageerror', error => errors.push(error.message));
    const body = html(file), data = JSON.parse(body.match(/<script id="pnData"[^>]*>([\s\S]*?)<\/script>/)[1]);
    await page.route('**/*', route => {
        const request = route.request(), url = new URL(request.url()), local = url.pathname.replace(/^\/kitchen/, '');
        if (local.startsWith('/assets/')) {
            const asset = path.join(root, 'public', local);
            return fs.existsSync(asset) ? route.fulfill({ contentType: TYPES[path.extname(asset)] || 'application/octet-stream', body: fs.readFileSync(asset) }) : route.fulfill({ status: 404, body: '' });
        }
        if (local === '/planning/week') {
            reads.push(url.searchParams.get('week'));
            const from = url.searchParams.get('week');
            // La fiche de l'équipe refusée : le serveur ne redonne les personnes que si la page le demande.
            if (data.recent) return route.fulfill({ json: { success: true, data: { ...data, people: url.searchParams.has('team') ? data.people : null, recent: url.searchParams.has('team') } } });
            if (data.days.some(d => d.date === from)) return route.fulfill({ json: { success: true, data } });
            const other = structuredClone(data), start = new Date(from + 'T12:00:00Z');
            start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
            other.days = other.days.map((d, i) => ({ date: new Date(+start + i * 864e5).toISOString().slice(0, 10), open: true, shifts: [] }));
            other.week = other.days[0].date;
            return route.fulfill({ json: { success: true, data: other } });
        }
        if (request.method() === 'POST' && local.startsWith('/planning/')) {
            const sent = request.postDataJSON(), said = answer(writes.length, data);
            writes.push([local.slice(10), sent]);
            if (said === null) return route.abort();
            const day = data.days.find(d => d.date === sent.date);
            if (said.success) {
                if (local.endsWith('add')) day.shifts.push({ id: 99, employee: sent.employee, name: data.people.find(p => p.id === sent.employee).name, start: sent.start, end: sent.end, night: false });
                if (local.endsWith('change')) Object.assign(day.shifts.find(s => s.id === sent.id), { start: sent.start, end: sent.end });
                if (local.endsWith('remove')) day.shifts = day.shifts.filter(s => s.id !== sent.id);
            }
            return route.fulfill({ status: said.status || 200, json: said });
        }
        if (local === '/planning') return route.fulfill({ contentType: 'text/html', body });
        return route.fulfill({ status: 503, json: { success: false } });
    });
    await page.goto('http://kitchen.test/kitchen/planning' + query);
    await page.waitForSelector('[data-pn-day]');
    return { page, errors, writes, reads, data };
}
const texts = (page, selector) => page.locator(selector).allInnerTexts();
// Le tiroir est fermé et la semaine relue.
const gone = page => page.waitForFunction(() => !document.getElementById('pnDrawer') && !document.getElementById('pnMessage').hidden);
const shot = async (page, name) => { if (process.env.SHOTS) { await page.waitForTimeout(300); await page.screenshot({ path: path.join(process.env.SHOTS, name + '.png') }); } };

(async () => {
    const browser = await chromium.launch();
    try {
        for (const [name, size] of [['tablet', { width: 1024, height: 712 }], ['portrait', { width: 768, height: 1024 }], ['phone', { width: 390, height: 844 }]]) {
            const { page, errors, writes } = await open(browser, { size });
            const boxes = await page.locator('[data-pn-day]').evaluateAll(list => list.map(b => [Math.round(b.getBoundingClientRect().width), b.scrollWidth <= b.clientWidth + 1]));
            check(boxes.length === 7 && Math.max(...boxes.map(b => b[0])) - Math.min(...boxes.map(b => b[0])) <= 1 && boxes.every(b => b[1]), name + ' seven equal days ' + JSON.stringify(boxes));
            equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, name + ' no sideways scroll');
            equal(await texts(page, '.pn-hours'), ['06:30 – 14:30', '12:00 – 19:00', '16:00 – 24:00', '22:00 – 02:00'], 'The day, by hour');
            equal(await page.locator('button.pn-hours').count(), 3, 'A night is read, not changed');
            equal(await page.locator('#pnWeek').innerText(), '28 déc. – 3 janv.', 'The week');
            await shot(page, name + '-day');
            // La case du menu : allumée ici, et tout le menu tient sans défiler.
            await page.click(name === 'phone' ? '#appTabMore' : '#appHamburger'); await page.waitForTimeout(250);
            equal(await page.locator('.app-menu [aria-current=page]').evaluateAll(list => list.map(a => [new URL(a.href).pathname, a.textContent.trim()])), [['/kitchen/planning', 'Planning']], 'Its tile in the menu');
            check(await page.locator('.app-nav-body').evaluate(n => n.scrollHeight <= n.clientHeight + 1), name + ' the menu does not scroll');
            await shot(page, name + '-menu');
            await page.keyboard.press('Escape'); await page.waitForTimeout(250);
            await page.click('[data-pn-shift="11"]');
            equal(await page.locator('#pnDrawer h2').innerText(), 'Sofia, lundi 28 décembre', 'Who and when');
            check(await page.locator('#pnSave').isDisabled(), 'Nothing changed yet');
            await page.click('[data-pn-step="start+"]'); await page.click('[data-pn-step="start+"]');
            equal((await page.locator('.pn-result').innerText()).replace(/\s+/g, ' '), '7 h 30 de travail Avant : 06:30 – 14:30', 'The new length and the old hours');
            await shot(page, name + '-edit');
            await page.click('#pnSave'); await gone(page);
            equal(writes, [['change', { date: '2026-12-28', id: 11, was_start: '06:30', was_end: '14:30', start: '07:00', end: '14:30' }]], 'What was seen and what is wanted');
            equal((await texts(page, '.pn-hours'))[0], '07:00 – 14:30', 'Read again');
            await page.click('#pnAdd');
            equal(await page.locator('.pn-pair').count(), 0, 'First who');
            equal((await texts(page, '.pn-tile strong')).length, 4, 'Three people and « Autre personne »');
            await page.click('.pn-tile:last-child'); await page.fill('#pnDrawer input[type=search]', 'LUC');
            equal(await texts(page, '.pn-found strong'), ['Lucas'], 'Found by name');
            await page.click('.pn-found .pn-tile');
            check(await page.locator('.pn-tile[aria-pressed=true] strong').innerText() === 'Lucas', 'Lucas is chosen');
            await page.locator('[data-pn-time=start]').fill('12'); await page.locator('[data-pn-time=end]').fill('1900');
            await shot(page, name + '-add');
            await page.click('#pnSave'); await gone(page);
            equal(writes[1], ['add', { date: '2026-12-28', employee: 2, start: '12:00', end: '19:00' }], 'Lucas is added');
            await page.click('[data-pn-shift="99"]'); await page.click('#pnRemove');
            equal(writes.length, 2, 'Asked before');
            await shot(page, name + '-remove');
            await page.click('#pnRemoveYes'); await gone(page);
            equal(writes[2], ['remove', { date: '2026-12-28', id: 99, was_start: '12:00', was_end: '19:00' }], 'Lucas is removed');
            equal(errors, [], name + ' no page error');
            await page.close();
        }
        { // Les jours et les semaines ; recharger la page garde le jour.
            const { page, reads } = await open(browser, { query: '?week=2026-12-29' });
            equal(await page.locator('[data-pn-day][aria-pressed=true]').getAttribute('data-pn-day'), '2026-12-29', 'The day of the address');
            await page.click('[data-pn-day="2026-12-30"]');
            equal(await texts(page, '.pn-list'), ['Personne au planning ce jour-là.'], 'An empty day');
            await page.click('[data-pn-go=next]'); await page.waitForSelector('[data-pn-day="2027-01-04"]');
            equal([reads, await page.locator('#pnWeek').innerText()], [['2027-01-04'], '4 – 10 janv.'], 'Next week');
            check(page.url().endsWith('?week=2027-01-04'), page.url());
            await page.close();
        }
        { // Le même horaire deux fois, une fin avant le début : le bouton reste fermé.
            const { page, writes } = await open(browser);
            await page.click('#pnAdd'); await page.click('.pn-tile:last-child'); await page.fill('#pnDrawer input[type=search]', 'karim'); await page.click('.pn-found .pn-tile');
            check((await page.locator('.pn-result').innerText()).includes('Karim travaille déjà de 12:00 à 19:00'), 'Says who is busy');
            check(await page.locator('#pnSave').isDisabled(), 'Not twice at the same time');
            await page.locator('[data-pn-time=start]').fill('19:00'); await page.locator('[data-pn-time=end]').fill('18:00');
            check(await page.locator('#pnSave').isDisabled() && (await page.locator('.pn-result').innerText()).includes('pas acceptées'), 'The end after the start');
            await page.locator('[data-pn-time=end]').fill('00:00'); await page.click('#pnSave'); await gone(page);
            equal([writes[0][1].start, writes[0][1].end], ['19:00', '24:00'], 'Midnight is the end of the day');
            await page.close();
        }
        { // Une heure se tape comme on l'écrit.
            const { page } = await open(browser);
            await page.click('[data-pn-shift="11"]');
            for (const [typed, shown] of [['7', '07:00'], ['730', '07:30'], ['0730', '07:30'], ['7h45', '07:45'], ['07:50', '07:50']]) {
                await page.locator('[data-pn-time=start]').fill(typed); check(await page.locator('#pnSave').isEnabled(), 'Accepts ' + typed);
                await page.locator('[data-pn-time=start]').blur(); equal(await page.locator('[data-pn-time=start]').inputValue(), shown, typed);
            }
            await page.click('[data-pn-step="start+"]'); equal(await page.locator('[data-pn-time=start]').inputValue(), '08:00', 'On to the quarter');
            for (const bad of ['', '7:7', '761', '25', '733', 'abc']) { await page.locator('[data-pn-time=start]').fill(bad); check(await page.locator('#pnSave').isDisabled(), 'Refuses ' + bad); }
            await page.close();
        }
        { // Changé par quelqu'un d'autre entre-temps : relu, et ce qui était choisi reste.
            const { page, writes } = await open(browser, { answer: (n, data) => { if (n) return { success: true }; data.days[0].shifts[0].end = '15:00'; return { success: false, reason: 'changed', status: 409 }; } });
            await page.click('[data-pn-shift="11"]'); await page.click('[data-pn-step="start+"]'); await page.click('#pnSave');
            await page.waitForFunction(() => document.querySelector('.pn-error')?.textContent.includes('entre-temps'));
            check((await page.locator('.pn-result').innerText()).includes('Avant : 06:30 – 15:00'), 'Shows the hours of now');
            await page.click('#pnSave'); await gone(page);
            equal([writes[1][1].was_end, writes[1][1].start], ['15:00', '06:45'], 'Sent against the hours of now');
            await page.close();
        }
        { // Retiré par quelqu'un d'autre.
            const { page } = await open(browser, { answer: (n, data) => { data.days[0].shifts.shift(); return { success: false, reason: 'changed', status: 409 }; } });
            await page.click('[data-pn-shift="11"]'); await page.click('[data-pn-step="start+"]'); await page.click('#pnSave'); await gone(page);
            check((await page.locator('#pnMessage').innerText()).includes('entre-temps'), 'Says so on the page');
            await page.close();
        }
        for (const [said, text] of [[null, 'la connexion a échoué'], [{ success: false, reason: 'refused', status: 403 }, "n'a pas le droit"], [{ success: false, reason: 'unavailable', status: 503 }, 'la connexion a échoué']]) {
            const { page, writes } = await open(browser, { answer: n => n ? { success: true } : said });
            await page.click('[data-pn-shift="11"]'); await page.click('[data-pn-step="start+"]'); await page.click('#pnSave');
            await page.waitForFunction(t => document.querySelector('.pn-error')?.textContent.includes(t), text); checks++;
            await page.click('#pnSave'); await gone(page);
            equal(writes[0], writes[1], 'Tried again as it was');
            await page.close();
        }
        { // Le service est fini : le tiroir s'écarte pour le code, puis revient tel quel.
            const { page } = await open(browser, { answer: () => ({ success: false, reason: 'shift_required', status: 403 }) });
            await page.evaluate(() => addEventListener('kitchen:worker-session-expired', () => { window.asked = true; }));
            await page.click('[data-pn-shift="11"]'); await page.click('[data-pn-step="start+"]'); await page.click('#pnSave');
            await page.waitForFunction(() => window.asked === true && !document.getElementById('pnDrawer')); checks++;
            await page.evaluate(() => document.getElementById('tabletWorkerModal').dispatchEvent(new CustomEvent('hidden.bs.modal')));
            equal(await page.locator('[data-pn-time=start]').inputValue(), '06:45', 'What was chosen is still there');
            await page.close();
        }
        { // L'équipe est refusée à la tablette : on choisit parmi les personnes des quatre dernières semaines, même après un ajout.
            const { page, writes, errors } = await open(browser, { file: 'recent' });
            for (const round of [0, 1]) {
                await page.click('#pnAdd'); await page.click('.pn-tile:last-child');
                equal([await page.locator('.pn-recent').innerText(), (await texts(page, '.pn-found strong')).length], ['Au planning ces 4 dernières semaines', 5], 'Says where the names come from');
                if (!round) await shot(page, 'recent');
                await page.fill('#pnDrawer input[type=search]', 'lucas'); await page.click('.pn-found .pn-tile');
                await page.locator('[data-pn-time=start]').fill(round ? '20' : '12'); await page.locator('[data-pn-time=end]').fill(round ? '21' : '19');
                await page.click('#pnSave'); await gone(page);
            }
            equal([writes.map(w => w[1].employee), errors], [[2, 2], []], 'Both are added');
            await page.close();
        }
        { // Sans code : on lit, rien ne se change.
            const { page } = await open(browser, { file: 'closed' });
            equal([await page.locator('button.pn-hours').count(), await page.locator('#pnAdd').count(), await page.locator('.pn-foot [data-shift-action=login]').count()], [0, 0, 1], 'Read only, and sign in');
            await page.close();
        }
        for (const lang of ['nl', 'en', 'it', 'pl']) {
            const { page, errors } = await open(browser, { file: lang, size: { width: 390, height: 844 } });
            await page.click('[data-pn-shift="11"]'); await shot(page, lang + '-edit');
            equal(await page.locator('#pnDrawer').evaluate(d => [...d.querySelectorAll('button,h2,h3,p')].filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.textContent)), [], 'Nothing cut in ' + lang);
            equal(errors, [], lang + ' no page error');
            await page.close();
        }
        console.log('Planning screen: ' + checks + ' checks PASS');
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
