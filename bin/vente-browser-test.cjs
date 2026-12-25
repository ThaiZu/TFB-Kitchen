/* Parcours complet du module Vente contre le bouchon tools/mock-api/vente.php.
   Lance ses propres serveurs : node bin/vente-browser-test.cjs [dossier des captures]
   Les deux moitiés tournent en même temps, chacune avec ses serveurs et ses données ; TEST_PART=1 ou 2 n'en lance qu'une. */
const {chromium} = require('playwright'), {spawn} = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), state = path.join(os.tmpdir(), `vente-${process.pid}.json`), shots = process.argv[2];
const PART = +process.env.TEST_PART;
if (!PART) {
    const kids = [1, 2].map(n => spawn(process.execPath, [__filename, ...process.argv.slice(2)], {env: {...process.env, TEST_PART: n}, stdio: 'inherit'}));
    for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => kids.forEach(k => k.kill(s)));
    Promise.all(kids.map(k => new Promise(ok => k.on('exit', code => ok(code))))).then(codes => process.exit(codes.some(c => c !== 0) ? 1 : 0));
    return;
}
const API = (+process.env.TEST_API_PORT || 18081) + PART * 10, APP = (+process.env.TEST_APP_PORT || 18000) + PART * 10, B = `http://127.0.0.1:${APP}/kitchen`;
const env = {...process.env, JWT_SECRET: 'x', JWT_ISSUER: 'x', JWT_ACCESS_TOKEN_EXPIRY: '1', JWT_REFRESH_TOKEN_EXPIRY: '1', DEFAULT_COUNTRY: 'BE', CURRENCY: 'EUR', CURRENCY_SYMBOL: '€', APP_NAME: 'Kitchen', APP_DESC: 'x',
    KITCHEN_API_BASE: `http://127.0.0.1:${API}`, VENTE_MOCK_STATE: state, PHP_CLI_SERVER_WORKERS: '4'};
const serve = (...a) => spawn('php', ['-d', 'variables_order=EGPCS', '-S', ...a], {cwd: root, env, stdio: 'ignore', detached: true});
const servers = [serve(`127.0.0.1:${API}`, 'tools/mock-api/vente.php'), serve(`127.0.0.1:${APP}`, '-t', 'public', 'tools/serve.php')];
const db = () => fs.existsSync(state) ? JSON.parse(fs.readFileSync(state)) : {rev: 3, stock: [], orders: [], clients: [], photos: [], done: {}, posts: [], fail: ''};
const fail = v => fs.writeFileSync(state, JSON.stringify({...db(), fail: v}));
const posts = re => (db().posts || []).filter(p => re.test(p[1]));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

(async () => {
    await new Promise(r => setTimeout(r, 1500));
    const browser = await chromium.launch(), ctx = await browser.newContext({viewport: {width: 1180, height: 820}, deviceScaleFactor: shots ? 2 : 1, locale: 'fr-BE'}), p = await ctx.newPage(), errors = []; p.setDefaultTimeout(4000); global.page = p;
    p.on('pageerror', e => errors.push(e.message)); let dialog = d => d.accept(); p.on('dialog', d => dialog(d));
    p.on('console', m => { if (m.type() === 'error' && !/status of (4|5)\d\d/.test(m.text())) errors.push(m.text()); });
    const go = u => p.goto(B + u, {waitUntil: 'load'}), text = s => p.locator(s).innerText(), click = s => p.click(s);
    const shot = async n => { if (shots) { fs.mkdirSync(shots, {recursive: true}); await p.waitForTimeout(250); await p.screenshot({path: `${shots}/${n}.png`}); } };
    const fits = async n => { const o = await p.evaluate(() => { const w = document.documentElement.clientWidth; return {over: document.documentElement.scrollWidth - w,
        cut: [...document.querySelectorAll('.vt *,.vt-lang *,.vt-pop *,.app-topbar *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > w + 1 || r.left < -1) && !e.closest('.app-nav-sheet:not(.is-open)'); }).length}; }); assert(o.over <= 0 && !o.cut, `${n}: débordement ${JSON.stringify(o)}`); };
    const pick = async m => { await click('#appHamburger'); await click('#ventePickButton'); await shot('menu-' + m); await fits('menu'); await Promise.all([p.waitForNavigation({waitUntil: 'load'}), click(`[data-vente-module=${m}]`)]); };

    await go('/auth'); await p.selectOption('#shop', {index: 1});
    await p.fill('[name=login],#login', 'x'); await p.fill('[type=password]', 'x');
    await Promise.all([p.waitForNavigation({waitUntil: 'load'}), click('form [type=submit]')]);

    // aucun mot coupé, aucun texte hors de sa case, aux largeurs de tablette et de téléphone
    const tidy = async (where, sizes = [1180, 1024, 992, 962, 800, 767, 744, 601, 390, 360]) => { for (const w of sizes) { await p.setViewportSize({width: w, height: w > 900 ? 820 : 1100}); await p.waitForTimeout(60);
        const bad = await p.evaluate(() => [...document.querySelectorAll('#vente :is(strong,h2:not(.vt-sr),.vt-buy b,.vt-qty b,.vt-days>*)')].filter(e => e.offsetWidth).flatMap(e => { const box = (e.closest('.vt-prod,.vt-shelf,.vt-row,.vt-days>*') || e).getBoundingClientRect(), walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), out = []; for (let n; n = walk.nextNode();) for (const m of n.data.matchAll(/[^\s-]+/g)) { const g = document.createRange(); g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length); const R = [...g.getClientRects()].filter(x => x.width > .5); if (new Set(R.map(x => Math.round(x.top))).size > 1) out.push('coupé : ' + m[0]); else if (R.some(x => x.right > box.right + 1 || x.left < box.left - 1)) out.push('dépasse : ' + m[0]); } return out; }));
        assert.deepEqual(bad, [], `${where} à ${w} : ${bad.join(', ')}`); } await p.setViewportSize({width: 1180, height: 820}); };
    const find = async (q, id) => { await p.fill('#nFind', q); await click(`[data-p="${id}"] .vt-add`); }, iso = n => new Date(Date.now() + 864e5 * n).toISOString().slice(0, 10), day = n => p.fill('#nDay', iso(n)), line = async (k, d) => { if (await p.getAttribute(`[data-l="${k}"] [data-open]`, 'aria-expanded') === 'false') await click(`[data-l="${k}"] [data-open]`); if (d) await click(`[data-l="${k}"] [data-d="${d}"]`); };
    const worker = () => p.evaluate(async b => (await fetch(b + '/ajax/tablet-worker/start', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: 'employee_id=41&pin=1234'})).status, B);

    if (PART === 1) {
    /* choix du module */
    assert.equal(await text('.app-brand-module'), 'Production');
    await click('#appHamburger'); await click('#ventePickButton');
    assert.deepEqual((await p.locator('#ventePop > *').allInnerTexts()).map(s => s.trim()), ['Production', 'Vente']);
    await p.keyboard.press('Escape');
    assert(await p.locator('#ventePop').isHidden() && await p.locator('#appNavSheet.is-open').count(), 'Échap ferme la liste, pas le menu');
    await go('/dashboard'); await pick('vente');
    /* la coque : six pages qui marchent, cinq onglets, l'équipe tutoyée */
    { await p.waitForFunction(() => getComputedStyle(document.getElementById('appNavSheet')).visibility === 'hidden'); const names = async q => (await p.locator(q).allTextContents()).map(s => s.replace(/\s*\d*\s*$/, '').trim());
      await click('#appHamburger'); await p.waitForTimeout(300); assert.deepEqual(await names('.app-menu a'), ['Commandes', 'À retirer', 'Produits', 'Allergènes', 'Poubelle', 'Commande']); assert.equal(await text('.app-nav-foot > a'), 'Terminer le service'); await click('#appNavClose');
      assert.deepEqual(await names('.app-tabbar-bar .app-tab'), ['Commandes', 'À retirer', 'Produits', 'Allergènes', 'Poubelle']); assert.equal(await p.locator('a[href*="/vente/day"],a[href*="/vente/sales"],a[href*="/vente/team"],a[href*="/vente/goals"]').count(), 0, 'une page vide n’a pas de lien');
      await p.evaluate(() => dispatchEvent(new CustomEvent('kitchen:worker-session-expired'))); await p.waitForSelector('#tabletWorkerModal.show [data-tablet-worker-id]'); assert.equal(await text('#tabletWorkerError'), 'Ta session est terminée.');
      assert(!/ez\b|\bvous\b/i.test(await p.evaluate(() => document.getElementById('tabletWorkerModal').dataset.texts)), 'le tiroir dit « tu »'); await shot('session'); await fits('session'); await click('#tabletWorkerModal .btn-close'); await p.waitForSelector('#tabletWorkerModal', {state: 'hidden'}); }
    assert(p.url().endsWith('/vente/pickup')); assert.equal(await text('.app-brand-module'), 'Vente');
    await go('/dashboard'); assert(p.url().endsWith('/vente/pickup'), 'la tablette retient Vente');

    /* à retirer */
    assert.equal(await p.locator('.vt-orow').count(), 2, 'aujourd’hui, à remettre'); await shot('retirer');
    await click('[data-order="501"]'); assert.equal(await p.locator('#pGive').count(), 0, 'remise réservée aux commandes TEST'); assert(/pas encore active/.test(await text('.vt-draw footer'))); await p.keyboard.press('Escape');
    await click('[data-order="502"]'); assert(/1 × 1\/2/.test(await text('.vt-draw')), 'demi-quiche'); assert(/Paiement à vérifier/.test(await text('.vt-draw'))); await shot('retirer-detail'); await fits('tiroir');
    await p.dblclick('#pGive'); await p.waitForTimeout(750); assert.equal(posts(/client-orders/).length, 0, 'un double appui ne suffit pas');
    await click('#pGive'); await p.waitForSelector('#pMsg:visible'); assert(/qui travaille/.test(await text('#pMsg')), 'sans personne au service, refus'); assert.equal(posts(/client-orders/).length, 0);
    assert.equal(await worker(), 200);
    await go('/vente/pickup'); await click('[data-order="502"]'); await click('#pGive'); await p.waitForTimeout(750); await click('#pGive'); await p.waitForFunction(() => !document.querySelector('.vt-draw'));
    assert.deepEqual(posts(/client-orders\/502/).map(x => x[2].id_order_status), [3]);
    const other = await p.evaluate(async b => (await fetch(b + '/ajax/vente/orders/505/handover', {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest'}, body: '{}'})).status, B); assert.equal(other, 404, 'commande d’un autre magasin');
    await go('/vente/pickup'); assert.equal(await p.locator('.vt-orow').count(), 1); await click('#pView [data-k=done]'); assert.equal(await p.locator('.vt-orow').count(), 2, 'remises'); await click('#pView [data-k=today]');
    await p.fill('#pFind', '504'); assert.equal(await p.locator('.vt-orow').count(), 1, 'une commande de demain se retrouve'); assert.equal(await p.locator('.vt-day').count(), 1, 'avec son jour'); await click('#pView [data-k=tomorrow]'); assert.equal(await p.inputValue('#pFind'), ''); assert.equal(await p.locator('.vt-orow').count(), 1);
    fail('orders'); await go('/vente/pickup'); assert(/pas une liste vide/.test(await text('#venteBody')));
    fail('none'); await go('/vente/pickup'); assert(/Aucune commande/.test(await text('#venteBody'))); fail('');

    /* allergènes : jamais « sans » */
    await go('/vente/allergens'); await click('[data-a="milk"]');
    const seg = await text('#aSeg'); assert(/Contient 2/.test(seg) && /Pas signalé 2/.test(seg) && /Pas rempli 2/.test(seg) && !/Sans/.test(seg), seg);
    assert(/demande au responsable\. Traces toujours possibles/.test(await text('.vt-warn >> nth=0')));
    await shot('allergenes'); await click('#aList [data-p="1"]'); assert(/Contient\s+Gluten\s+Lait/.test(await text('.vt-body')) && !/n’est pas noté/.test(await text('.vt-body')) && /Fiche parfois incomplète/.test(await text('.vt-body')), 'pas de phrase contraire à la liste'); await p.keyboard.press('Escape'); await click('#aSeg [data-k=check]'); await click('#aList [data-p]'); assert(/n’est pas noté.*demande au responsable/.test(await text('.vt-body'))); await p.keyboard.press('Escape'); assert(/demande au responsable/.test(await text('#aHelp'))); await fits('allergènes');
    // un bundle dépend du choix du client, dans la liste et dans le tiroir
    assert(/Menu du midi\s+Menus · menu : selon le choix/.test(await text('#aList'))); await click('#aList [data-p="5"]'); assert(/Menu : cela dépend du choix du client/.test(await text('.vt-body'))); await p.keyboard.press('Escape');
    for (const a of ['cereals_gluten', 'eggs']) await click(`[data-a="${a}"]`); await click('#aSeg [data-k=with]'); await tidy('allergènes choisis'); for (const a of ['cereals_gluten', 'eggs', 'milk']) await click(`[data-a="${a}"]`); await tidy('tous les allergènes'); await click('[data-a="milk"]');
    // une recherche montre chaque produit avec son état, où qu'il soit rangé
    for (const [q, say] of [['fraises', /Pas rempli, demande au responsable/], ['granola', /Pas signalé, demande au responsable/], ['croissant', /Contient\s+Lait/]]) { await p.fill('#aFind', q); const x = await text('#aList'); assert(say.test(x) && !/Aucun résultat|sans /i.test(x), x); assert.equal(await p.locator('#aList [data-p]').count(), 1); }
    await shot('allergenes-recherche'); await p.fill('#aFind', 'zzz'); assert(/Aucun résultat/.test(await text('#aList'))); await p.fill('#aFind', '');
    assert.equal(await p.locator('#aPick button svg').count(), await p.locator('#aPick button').count(), 'un dessin par allergène'); assert(await p.locator('.app-tab--allergens svg').count() === 1);
    assert(!(await p.content()).includes('SECRET-COST'), 'aucun coût dans la page');
    fail('catalog'); await go('/vente/allergens'); assert(/Ne rien affirmer/.test(await text('#venteBody'))); fail('');

    /* commande au comptoir */
    await go('/vente/order'); await shot('commande-client'); await p.fill('#nWho', '0470 00 00 01'); await p.waitForSelector('[data-client]'); await shot('commande-trouve'); await click('[data-client]');
    await p.waitForSelector('.vt-shelf'); assert(await p.locator('.vt-ticket').isHidden(), 'rien à montrer tant que la commande est vide'); await shot('commande-rayons'); await fits('commande-rayons'); await click('.vt-shelf[data-cat="Viennoiserie"]'); await click('[data-p="1"] .vt-add'); await click('[data-p="1"] .vt-add'); await click('[data-p="1"] .vt-step [data-d="1"]'); await line('1', '-1');
    assert.equal(await text('[data-p="1"] .vt-step b'), '2', 'la tuile suit la commande'); await click('#nShelves'); assert(await p.locator('.vt-shelf').count() > 1);
    await p.fill('#nFind', ''); await p.fill('#nFind', 'e'); assert.equal(await p.locator('[data-p="6"], [data-p="5"]').count(), 0, 'pas vendu dans ce magasin'); await click('[data-p="4"] .vt-add'); await shot('commande');
    assert(/Pas rempli : Tarte aux fraises/.test(await text('#nAl')) && /Fiche parfois incomplète/.test(await text('#nAl')) && !/sans /i.test(await text('#nTicket')), 'allergènes de la commande');
    await click('#nAl'); assert(/Tarte aux fraises\s+Pas rempli, demande au responsable/.test(await text('.vt-draw')) && /Croissant[^]*En menu, les autres produits peuvent ajouter des allergènes/.test(await text('.vt-draw')), await text('.vt-draw')); await shot('commande-allergenes'); await fits('allergènes de la commande'); await p.keyboard.press('Escape');
    assert(/22,70/.test(await text('#nTot'))); await click('#nNext');
    assert(await p.locator('#nNext').isDisabled(), 'il faut une heure'); await click('#nDays button:nth-child(3)'); await click('[data-h="10:00"]'); assert.equal(await p.getAttribute('[data-h="10:00"]', 'aria-pressed'), 'true');
    // un autre jour, une autre heure : ce qu'on voit est ce qui part ; une heure passée est refusée tout de suite
    await day(12); assert.equal(await p.locator('#nDays [aria-pressed=true]').count(), 0); assert(await p.locator('#nDays label.on').count()); await p.fill('#nDay', '2020-01-01'); assert(await p.locator('#nDays label.on').count(), 'une date passée ne change rien');
    await click('#nDays button:nth-child(1)'); await p.fill('#nTime', '00:00'); assert(/heure à venir/.test(await text('#nMsg'))); assert(await p.locator('#nNext').isDisabled(), 'heure passée'); await click('#nDays button:nth-child(3)'); await p.fill('#nTime', '10:15'); assert(/10:15/.test(await text('#nHours label.on')) && await p.locator('#nMsg').isHidden()); await click('[data-h="10:00"]'); await shot('commande-retrait'); await fits('commande');
    await click('#nSteps [data-k="1"]'); await p.dblclick('#nNext'); await p.waitForTimeout(800); assert(await p.locator('#nDays').count(), 'un double appui sur « Continuer » n’enregistre pas'); assert.equal(posts(/^\/client-orders$/).length, 0); await tidy('retrait');
    await click('#nNext'); await p.waitForSelector('#nAgain'); await shot('commande-ok');
    const sent = posts(/^\/client-orders$/); assert.equal(sent.length, 1); assert.equal(sent[0][2].id_client, 71); assert.equal(sent[0][2].products[0].total_gross_value_after_discount, 4.2); assert.equal(sent[0][2].pick_up_datetime.slice(0, 16).replace('T', ' '), `${await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 2); return d.toLocaleDateString('sv'); })} 10:00`, 'le jour choisi');
    /* promotions : la jauge, l'offert, le rappel, le prix envoyé */
    { const settled = () => p.waitForFunction(() => !document.querySelector('#nTot[aria-busy]')), tab = k => click(`#nKind [data-k=${k}]`), start = async (cat = 'Viennoiserie', wait = '.vt-gauge') => { await go('/vente/allergens'); await p.evaluate(() => sessionStorage.clear()); await go('/vente/order'); await p.fill('#nWho', 'zoe'); await click('[data-client*="Zoë"]'); await click(`.vt-shelf[data-cat="${cat}"]`); await p.waitForSelector(wait, {state: 'attached'}); };
      const add = async (k, n) => { for (let i = 0; i < n; i++) await click(`[data-p="${k}"] [data-d="1"]`); await settled(); }, filled = () => p.locator('.vt-jauge .f').count();
      const send = async (n = 9) => { await click('#nNext'); await day(n); await click('[data-h="11:00"]'); await settled(); await click('#nNext'); await p.waitForSelector('.vt-soon #nAgain'); return posts(/^\/client-orders$/).pop()[2]; };
      await start(); assert(/5 pour le prix de 4/.test(await text('.vt-gauge')) && await filled() === 0 && await p.locator('.vt-jauge i').count() === 5 && /4\+1/.test(await text('[data-tile="2"]')) && !/4\+1/.test(await text('[data-tile="1"]')), 'la jauge avant de commencer');
      await add('2', 3); assert.equal(await filled(), 3); assert.equal(await p.locator('.vt-prod.gift').count(), 0); await add('2', 1); assert(/Le 5e est offert/.test(await text('.vt-gauge'))); assert.deepEqual(await p.$$eval('.vt-prod.gift', L => L.map(x => x.dataset.tile)), ['2'], 'seulement les produits de la promotion'); assert.equal(await p.locator('[data-tile="2"] .vt-step .gold').count(), 1); assert(/9,60/.test(await text('#nTot'))); await shot('promo-offert'); await fits('promo-offert');
      await tidy('produits d’un rayon'); await click('#nShelves'); await tidy('rayons'); assert(/1\s+Article offert\s+Choisir/.test(await text('.vt-tfoot')), 'rappel hors du rayon'); assert(/Viennoiserie\s+4\+1/.test(await text('.vt-shelf >> nth=0')), 'le rayon en promotion d’abord'); await click('[data-gift]'); assert.equal(await text('.vt-shelfbar h2'), 'Viennoiserie');
      await add('2', 1); assert.equal(await filled(), 5); assert(/9,60/.test(await text('#nTot')) && /Le client gagne 2,40/.test(await text('.vt-tfoot')) && /Dont 1 offert/.test(await text('[data-l="2"]'))); assert(await p.evaluate(() => { const e = document.querySelector('#nNext'); e.focus(); return e.matches(':focus-visible') || getComputedStyle(e).outlineStyle === 'none'; }), 'pas de cadre noir au toucher'); await shot('promo-pleine'); await fits('promo-pleine');
      await p.reload(); await p.waitForSelector('.vt-win'); await settled(); assert(/9,60/.test(await text('#nTot')), 'après un rechargement');
      let o = await send(); assert.deepEqual([o.products.length, o.products[0].quantity, o.products[0].item_discount_value, o.products[0].total_gross_value_after_discount], [1, 5, 2.4, 9.6], 'le prix de la promotion part avec la commande');
      // un goût qui n'est pas sur le webshop : la règle suffit ; un article plus cher n'est pas annoncé offert
      await start(); await add('2', 4); await click('#nShelves'); await click('.vt-shelf[data-cat="Pâtisserie"]'); assert(/16,10/.test(await text('[data-tile="4"] .vt-buy')), await text('[data-tile="4"]')); await add('4', 1); assert(/25,70/.test(await text('#nTot')), await text('#nTot'));
      fail('pos'); await add('4', 0); o = await send(8); assert.deepEqual(o.products.map(x => x.item_discount_value), [2.4, 0], 'calcul de la caisse'); fail('');
      // quarts : une ligne à part, avec sa portion
      fail('parts'); await start('Épicerie'); await shot('promo-quart'); assert(/Quart\s+Entière/.test(await text('#nKind')) && /1,90/.test(await text('[data-p="3:31"]')), await text('#nStep')); await add('3:31', 5); await tab('whole'); assert(/6,90/.test(await text('[data-p="3"]'))); await add('3', 1); assert.equal(await p.locator('.vt-tline').count(), 2, 'un quart et une entière : deux lignes'); assert(/14,50/.test(await text('#nTot')), await text('#nTot')); await fits('promo-quart');
      o = await send(7); assert.deepEqual(o.products.map(x => [x.id_product, x.id_product_portion ?? null, x.quantity, x.total_gross_value_after_discount, x.weight]), [[3, 31, 5, 7.6, 20], [3, null, 1, 6.9, 80]]); fail('');
      // les promotions arrivent rayon ouvert, après un rechargement ou après une panne : le choix apparaît, et une case ne devient pas un quart toute seule
      { const whole = async why => { await p.waitForSelector('#nKind'); assert.deepEqual([await p.getAttribute('[data-tile="3"]', 'data-p'), await p.getAttribute('#nKind [data-k=whole]', 'aria-pressed')], ['3', 'true'], why); assert(/6,90/.test(await text('[data-tile="3"]')) || await p.locator('[data-l="3"]').count(), why); };
        let free; const wait = () => { const hold = new Promise(ok => { free = ok; }); return p.route('**/ajax/vente/promotions', async x => { await hold; await x.continue(); }); };
        fail('parts'); await wait(); await start('Épicerie', '[data-tile="3"]'); assert.equal(await p.locator('#nKind').count(), 0); free(); await whole('promotions en retard'); await click('#nKind button:first-child'); assert.equal(await p.getAttribute('[data-tile="3"]', 'data-p'), '3:31');
        await p.unroute('**/ajax/vente/promotions'); await wait(); await p.reload(); await p.waitForSelector('[data-tile="3"]'); free(); await whole('après un rechargement'); await p.unroute('**/ajax/vente/promotions');
        fail('promo'); await start('Épicerie', '[data-tile="3"]'); await add('3', 1); fail('parts'); await click('#nPrice'); await whole('après une panne'); fail('promo'); await start('Épicerie', '[data-tile="3"]'); await p.waitForTimeout(400); assert.equal(await p.locator('#nKind').count(), 0); fail('parts'); await click('#nShelves'); await click('.vt-shelf[data-cat="Épicerie"]'); await p.waitForSelector('#nKind'); fail(''); }
      // un rayon n'annonce plus une promotion dont la commande n'atteint plus le minimum
      fail('min'); await start(undefined, '#nGauge'); await add('1', 1); await click('#nShelves'); await line('1', '1'); await settled(); await click('.vt-shelf[data-cat="Viennoiserie"]'); await add('1', 6); await click('#nShelves'); assert(/4\+1/.test(await text('.vt-shelf[data-cat="Viennoiserie"]'))); for (let i = 0; i < 6; i++) await line('1', '-1'); await settled(); assert(!/4\+1/.test(await text('.vt-shelf[data-cat="Viennoiserie"]')), 'étiquette du rayon'); fail('');
      // un bundle : ses allergènes dépendent du choix du client
      fail('till'); await start('Menus', '[data-tile="5"]'); await add('5', 1); assert(/Menu : cela dépend du choix du client/.test(await text('#nAl'))); await click('#nAl'); assert(/Menu : cela dépend du choix du client/.test(await text('.vt-draw'))); await p.keyboard.press('Escape'); fail('');
      // un prix faux envoyé par le navigateur est refusé
      const bad = await p.evaluate(async b => (await fetch(b + '/ajax/vente/orders', {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest'}, body: JSON.stringify({client: 72, date: '2035-01-01', time: '10:00', total: 1, lines: [{id: 2, q: 5}]})})).json(), B); assert.equal(bad.reason, 'price_changed');
      // TF Buddy en panne : plein prix, et on le dit
      fail('promo'); await go('/vente/allergens'); await p.evaluate(() => sessionStorage.clear()); await go('/vente/order'); await p.fill('#nWho', 'zoe'); await click('[data-client*="Zoë"]'); await find('chocolat', 2); await settled(); assert(/n’a pas pu être calculé/.test(await text('.vt-tfoot')) && /2,40/.test(await text('#nTot'))); assert.equal(await p.locator('.vt-gauge,.vt-prod.gift,.vt-prod em').count(), 0, 'rien de promis sans prix sûr'); fail(''); await click('#nPrice'); await p.waitForFunction(() => !document.querySelector('#nPrice')); await p.waitForSelector('.vt-gauge');
      // achat minimum : toute la commande compte
      fail('min'); await start(undefined, '#nGauge'); await add('1', 4); await add('2', 5); assert.equal(await filled(), 5); assert(/18,00/.test(await text('#nTot')), await text('#nTot')); o = await send(6); assert.equal(o.products.reduce((a, x) => a + x.item_discount_value, 0), 2.4); fail('');
      // changer de client garde la commande
      await start(); await add('2', 4); await click('#nSteps [data-k="0"]'); assert(/Zoë/.test(await text('#nFound')), 'le client choisi reste proposé'); assert.equal(await p.locator('[data-gift]').count(), 0); await p.fill('#nWho', 'emma'); await click('[data-client*="Emma"]'); assert(/Emma/.test(await text('#nSteps'))); assert.equal(await text('[data-l="2"] [data-open] b'), '4');
      // tout enlever au retrait ramène aux produits
      await click('#nNext'); for (let i = 0; i < 4; i++) await line('2', '-1'); assert(await p.locator('#nFind').count(), 'plus rien à retirer');
      // le prix arrive pendant l'appui : l'appui compte, et le clavier garde sa place
      await start(); await add('2', 1); await line('2', '1'); const at = await p.locator('[data-l="2"] [data-d="1"]').boundingBox(); await p.mouse.move(at.x + 20, at.y + 20); await p.mouse.down(); await p.waitForTimeout(900); await p.mouse.up(); assert.equal(await text('[data-l="2"] .vt-qty b'), '3'); await settled(); assert.equal(await p.evaluate(() => document.activeElement.dataset.d), '1', 'le clavier garde sa place');
      // deux promotions sur le même produit ; une promotion qui finit aujourd'hui
      await p.route('**/ajax/vente/promotions', async r => { const a = await r.fetch(), j = await a.json(), one = j.rules[0]; j.rules = [{...one, buy: ['2'], get: ['2'], name: 'Pains 4+1', to: await p.evaluate(() => new Date().toLocaleDateString('sv'))}, {...one, id: 99, x: 2, buy: ['1', '2'], get: ['1', '2']}]; await r.fulfill({response: a, json: j}); });
      await start(); const order = () => p.locator('[data-tile]').evaluateAll(L => L.map(x => x.dataset.tile).join()), was = await order(); assert(/Pour un retrait jusqu’au/.test(await text('.vt-gauge')) || await add('2', 3) || /Pour un retrait jusqu’au/.test(await text('.vt-gauge')));
      await add('2', 5 - (+await p.locator('[data-l="2"] .vt-qty b').innerText().catch(() => 0))); assert.equal(await order(), was, 'les cases ne changent pas de place'); assert(!/Offert/.test(await text('[data-tile="1"]')) && !/est offert/.test(await text('#nGauge')), 'un article ne sert qu’une fois');
      await click('#nNext'); await click('#nDays button:nth-child(4)'); await settled(); assert(/Pains 4\+1 : pour un retrait jusqu’au/.test(await text('.vt-tfoot')), await text('.vt-tfoot')); await p.unroute('**/ajax/vente/promotions'); await p.evaluate(() => sessionStorage.clear()); await go('/vente/allergens'); await p.evaluate(() => sessionStorage.clear()); }
    } else {
    await go('/dashboard'); await pick('vente'); assert.equal(await worker(), 200);
    /* fiche produit */
    await go('/knowledge/products'); assert(p.url().endsWith('/vente/products'), p.url());
    { await p.waitForFunction(() => /4\+1/.test(document.querySelector('#lList').innerText)); const x = await text('#lList'); await shot('produits'); await fits('produits');
      assert(/Croissant\s+Viennoiserie · menu · Fin de journée · Petit-déjeuner\s+2,10/.test(x), x);
      assert.deepEqual(await p.$$eval('.vt-prow', L => L.map(a => +a.href.split('/').pop())), [1, 3, 2], 'vendu dans ce magasin : épuisé oui, hors période et pas ouvert non');
      fail('promo'); await go('/vente/products'); await click('#lPromo [data-k=promo]'); await p.waitForFunction(() => /n’ont pas pu être chargées/.test(document.querySelector('#lList').innerText)); fail(''); await go('/vente/products'); await click('#lPromo [data-k=promo]'); await p.waitForFunction(() => document.querySelectorAll('.vt-prow').length === 3); await click('#lPromo [data-k=all]');
      fail('hours'); await p.evaluate(() => sessionStorage.clear()); await go('/vente/products?promo=1'); await p.waitForSelector('.vt-warn'); assert.equal(await p.locator('.vt-prow').count(), 2); assert(/Certaines promotions/.test(await text('.vt-warn')), 'une promotion manque : on le dit'); fail('');
      await go('/vente/products?promo=1'); await p.waitForFunction(() => document.querySelectorAll('.vt-prow').length === 3); await p.route('**/ajax/vente/offers', () => {}); await p.reload(); assert.equal(await p.locator('.vt-prow').count(), 3, 'la liste est là tout de suite en revenant'); assert(/Recherche des promotions/.test(await text('#lList')), 'et dit qu’elle cherche encore'); await p.unroute('**/ajax/vente/offers');
      await p.route('**/ajax/vente/offers', x => x.fulfill({status: 502, contentType: 'application/json', body: '{"success":false}'})); await go('/vente/products'); await p.waitForTimeout(300); assert(!/4\+1|Fin de journée/.test(await text('#lList')), 'panne : pas de promotion ancienne'); await p.unroute('**/ajax/vente/offers'); await go('/vente/products'); await p.waitForFunction(() => /4\+1/.test(document.querySelector('#lList').innerText)); await tidy('liste des produits');
      fail('till'); await go('/vente/products'); assert.deepEqual(await p.$$eval('.vt-prow', L => L.map(a => +a.href.split('/').pop())), [1, 3, 5, 2, 4], 'sans la caisse : jamais vide, par ordre alphabétique'); fail(''); await go('/vente/products');
      await p.fill('#lFind', 'croissants'); assert.equal(await p.locator('.vt-prow').count(), 1, 'pluriel'); }
    await Promise.all([p.waitForNavigation({waitUntil: 'load'}), click('.vt-prow')]); assert(p.url().endsWith('/vente/products/1'), p.url());
    { const s = await text('#venteBody'); for (const w of ['Croissant', '2,10', 'cuit chaque matin', 'Crème pâtissière', 'Lait, Œufs, Sucre (Blanc)', 'Décor 2,5CM', 'Gluten']) assert(s.includes(w), 'fiche : ' + w); assert(!/Ingrédients:|SECRET|roomboter/.test(s)); }
    assert.equal(await p.locator('.vt-comp li').count(), 4); assert(await p.locator('.vt-face img').evaluate(i => i.complete && i.naturalWidth > 0)); await shot('fiche'); await fits('fiche');
    await click('#pBack'); await p.waitForURL('**/vente/products?q=croissants'); assert.equal(await p.inputValue('#lFind'), 'croissants', 'la recherche reste');
    fail('promo'); await go('/vente/products'); assert(await p.locator('.vt-prow').count() > 0); assert(!/TF Buddy/.test(await text('#venteBody'))); fail('webshop'); await go('/vente/products'); assert.equal(await p.locator('.vt-prow').count(), 3, 'liste simple en secours'); await go('/vente/products/1'); assert(/Gluten\s+Lait\s+Œufs/.test(await text('#pAl')) && /Crème pâtissière/.test(await text('.vt-comp'))); fail('catalog'); await go('/vente/products'); assert(/n’ont pas pu être chargés/.test(await text('#venteBody'))); fail('');
    await go('/vente/products/4'); { const s = await text('#venteBody'); assert(/Allergènes pas remplis/.test(s) && /Composition pas remplie/.test(s) && !/aucun allergène/i.test(s)); } await shot('fiche-vide');
    { const deals = async () => { await p.waitForFunction(() => !/Recherche|zoeken/.test(document.querySelector('#oDeals').innerText)); return text('.vt-sheet'); };
      await go('/vente/products/1'); let x = await deals(); await shot('fiche-offres'); await fits('fiche-offres');
      assert(!/toute l’année/.test(x) && /20\s?% de moins\s+Fin de journée · de 17:00 à 19:00/.test(x), x);
      assert(/Tout ensemble : 3,90\s€\s+4,50\s€\s*3,90\s€\s+Petit-déjeuner · 1 × Croissant \+ 1 × Pain au chocolat · à partir de 10,00\s€ d’achat/.test(x), x);
      const s = await text('.vt-steps'); assert(/Question\s+«.*Avantage\s+«\s?Croissant pur beurre.*Promotion\s+«\s?Profitez-en\s: le tout pour 3,90\s€ au lieu de 4,50\s€\s!.*Je vous le fais en menu.*Conclure/s.test(s) && !/roomboter/.test(s), s); assert.equal(await p.locator('.vt-steps > div').count(), 5);
      await go('/vente/products/2'); x = await deals(); assert(/5 pour le prix de 4\s+12,00\s€\s*9,60\s€/.test(x) && /Prenez-en 5, vous n’en payez que 4\s!/.test(x), x); assert.equal(await p.locator('.vt-gauge.o_promo .vt-jauge i').count(), 5); assert(await p.locator('.vt-face img').evaluate(i => i.naturalWidth > 0), 'photo du webshop'); await shot('fiche-promo'); await fits('fiche-promo');
      assert(/Je vous en mets 5, pour en profiter\s\?/.test(await text('.vt-steps > div:last-child')), 'la conclusion reprend l’offre'); assert.deepEqual(await p.locator('.vt-withs strong').allInnerTexts(), ['Croissant'], 'à proposer avec'); assert(!/Avantage/.test(await text('.vt-steps')), 'pas d’avantage inventé');
      await click('#pOrder'); await p.waitForURL('**/vente/order'); await p.fill('#nWho', 'zoe'); await click('[data-client*="Zoë"]'); assert.equal(await text('.vt-shelfbar h2'), 'Viennoiserie'); assert.equal(await text('[data-l="2"] [data-open] b'), '1', 'la fiche ajoute à la commande'); await p.reload(); assert.equal(await text('[data-l="2"] [data-open] b'), '1', 'une seule fois'); await p.evaluate(() => sessionStorage.clear()); await go('/vente/allergens'); await p.evaluate(() => sessionStorage.clear());
      await go('/vente/products/4'); x = await deals(); assert(/jusqu’au 15 janvier/.test(await text('.vt-ptop')) && /Pains au chocolat 4\+1/.test(x) && !/12,00/.test(x) && /Bundle\s: à vérifier/.test(x) && !/Promotion\s: à vérifier/.test(x), 'pas sur le webshop : oui ou à vérifier ' + x);
      await go('/vente/products/5'); x = await deals(); assert(!/Promotion/.test(x) && /est un bundle/.test(x) && /menu|Menu/.test(await text('#pAl')), x); assert(!/menu/i.test(await text('.vt-steps')), 'un bundle ne se propose pas en menu'); assert.equal(await p.locator('#pOrder').count(), 0, 'pas vendu ici : pas de bouton'); await go('/vente/order?product=5'); assert(/ne se vend pas dans ce magasin/.test(await text('#nMsg')));
      fail('promo'); await go('/vente/products/6'); x = await deals(); assert(/Période pas remplie/.test(await text('.vt-ptop')) && /Promotion\s: à vérifier, Bundle\s: à vérifier/.test(x), x); assert(!/TF Buddy|caisse/.test(x), x); fail(''); }
    await go('/vente/products/999'); assert(/pas dans la liste/.test(await text('#venteBody'))); fail('catalog'); await go('/vente/products/1'); assert(/Ne rien affirmer/.test(await text('#venteBody'))); fail('');
    await go('/vente/allergens'); await click('[data-p="1"]'); await Promise.all([p.waitForNavigation({waitUntil: 'load'}), click('.vt-draw footer a')]); assert(/Retour aux allergènes/.test(await p.getAttribute('#pBack', 'aria-label')));

    // brouillon : la langue change, la commande reste
    await go('/vente/order'); await p.fill('#nWho', 'zoe'); await click('[data-client*="Zoë"]'); await find('chocolat', 2);
    for (const l of ['nl', 'fr']) { await Promise.all([p.waitForNavigation({waitUntil: 'load'}), click(`.vt-lang--top [data-vente-lang=${l}]`)]); assert.equal(await text('[data-l="2"] [data-open] b'), '1', 'brouillon gardé'); }
    const settle = () => p.waitForTimeout(500); // une réponse arriverait avant
    const last = async () => { await click('#nNext'); await day(9); await click('[data-h="10:00"]'); await p.waitForFunction(() => !document.querySelector('#nTot[aria-busy]')); await click('#nNext'); };
    fail('order'); await last(); await p.waitForSelector('#nMsg a'); await click('#nSteps [data-k="0"]'); assert.equal(await p.locator('#nWho,#nNew,#nAdd').count(), 0, 'le client d’une commande sans réponse ne change plus'); assert(/Zoë/.test(await text('.vt-solo'))); await click('#nSteps [data-k="1"]'); await click('#nNext'); assert(await p.locator('#nNext').isDisabled() && await p.locator('#nMsg a').isVisible(), 'résultat inconnu : pas de second envoi');
    await go('/vente/order'); assert(await p.locator('#nMsg a').isVisible() && await p.locator('#nNext').isDisabled(), 'toujours inconnu après un retour'); await go('/vente/order?product=1'); assert(await p.locator('#nMsg a').isVisible()); await Promise.all([p.waitForNavigation({waitUntil: 'load'}), click('#nAgain')]); assert(await p.locator('#nWho').count(), 'brouillon vidé'); { const d = await p.evaluate(() => Object.entries(sessionStorage).find(([k]) => k.includes('draft:order'))?.[1] || ''); assert(/\[\["1",1\]\]/.test(d), 'le produit demandé est dans la commande suivante : ' + d); } await go('/vente/allergens'); await p.evaluate(() => sessionStorage.clear()); await go('/vente/order'); await p.fill('#nWho', '0470'); await p.waitForSelector('[data-client]'); await p.fill('#nWho', 'zoe'); await click('[data-client*="Zoë"]'); await find('chocolat', 2); fail('order-lost'); await last(); await p.waitForSelector('#nAgain'); assert(/778/.test(await text('#venteBody')), 'commande retrouvée'); fail('');
    { const many = posts(/^\/client-orders$/).length; await go('/vente/order'); await p.fill('#nWho', 'zoe'); await click('[data-client*="Zoë"]'); await find('chocolat', 2); await last(); await p.waitForSelector('#nMsg:visible'); assert(/identique/.test(await text('#nMsg'))); assert.equal(posts(/^\/client-orders$/).length, many, 'doublon arrêté'); for (let i = 0; i < 4; i++) { await click('#nNext'); await p.waitForTimeout(250); } await p.waitForTimeout(500); assert.equal(posts(/^\/client-orders$/).length, many, 'des appuis répétés sur « Enregistrer » ne font pas de doublon'); await click('#nNext'); await settle(); assert.equal(posts(/^\/client-orders$/).length, many); await shot('commande-identique'); await fits('commande-identique'); await click('[data-h="11:00"]'); assert(await p.locator('#nMsg').isHidden(), 'la commande change : le message part'); await click('[data-h="10:00"]'); await click('#nNext'); await p.waitForSelector('#nTwice'); await click('#nTwice'); assert.equal(posts(/^\/client-orders$/).length, many); await p.waitForTimeout(1000); await click('#nTwice'); await settle(); assert.equal(posts(/^\/client-orders$/).length, many, 'ni un appui par seconde'); await p.waitForTimeout(800); await click('#nTwice'); await p.waitForSelector('.vt-soon #nAgain'); assert.equal(posts(/^\/client-orders$/).length, many + 1); }
    await go('/vente/order'); await p.fill('#nWho', 'Lou Exemplaire'); await p.waitForSelector('#nNew'); assert.deepEqual([await p.inputValue('[name=first]'), await p.inputValue('[name=last]')], ['Lou', 'Exemplaire'], 'formulaire prérempli'); await shot('commande-nouveau');
    await p.fill('#nWho', '0479 99 88 77'); await p.waitForFunction(() => document.querySelector('[name=phone]')?.value === '0479 99 88 77'); await p.fill('#nWho', ''); await click('#nAdd'); await p.fill('[name=last]', 'Exemple'); await p.fill('[name=phone]', '0470000001'); await click('#nNew [type=submit]'); await p.waitForSelector('#nFind'); assert.equal(posts(/shops.*clients$/).length, 0, 'client connu : pas de doublon');
    await click('#nSteps [data-k="0"]'); await click('#nAdd'); await p.fill('[name=last]', 'Nouveau'); await p.fill('[name=phone]', '0470999999'); await click('#nNew [type=submit]'); await p.waitForSelector('#nFind'); assert.equal(posts(/shops.*clients$/).length, 1);
    // ce qui est tapé reste en passant par une autre étape ; un enregistrement raté se voit
    await click('#nSteps [data-k="0"]'); await click('#nAdd'); await p.fill('[name=last]', 'Exemplaire'); await p.fill('[name=phone]', '0470888888'); await click('#nSteps [data-k="1"]'); await click('#nSteps [data-k="0"]'); assert.deepEqual([await p.inputValue('[name=last]'), await p.inputValue('[name=phone]')], ['Exemplaire', '0470888888'], 'formulaire gardé');
    await p.fill('#nWho', 'zzz'); await p.waitForFunction(() => /Personne/.test(document.querySelector('#nFound').innerText)); assert.equal(await p.inputValue('[name=last]'), 'Exemplaire', 'une recherche ne l’efface pas');
    await p.route('**/ajax/vente/clients', async x => { await new Promise(ok => setTimeout(ok, 600)); await x.fulfill({status: 502, contentType: 'application/json', body: '{"success":false,"reason":"client_failed"}'}); });
    await click('#nNew [type=submit]'); assert(/Enregistrement en cours/.test(await text('#nNew [type=submit]')) && await p.locator('#nForm').evaluate(x => x.inert)); await p.locator('#nSteps [data-k="1"]').dispatchEvent('click'); await p.waitForSelector('#nErr:visible'); assert(/Ajouter ce client/.test(await text('#nNew [type=submit]')) && !await p.locator('#nForm').evaluate(x => x.inert)); await p.unroute('**/ajax/vente/clients');
    { const many = posts(/^\/client-orders$/).length; await click('#nSteps [data-k="1"]'); await find('chocolat', 2); await click('#nNext'); await day(9); await click('[data-h="16:00"]'); await p.waitForFunction(() => !document.querySelector('#nTot[aria-busy]')); await click('#nNext'); await p.waitForSelector('#nNew'); assert(/pas encore ajouté/.test(await text('#nMsg')) && await p.inputValue('[name=last]') === 'Exemplaire' && await p.locator('#nFound [data-client]').count() === 1, 'on ajoute, ou on garde le client'); assert.equal(posts(/^\/client-orders$/).length, many, 'pas de commande au nom d’un autre client'); await shot('client-pas-ajoute'); await fits('client-pas-ajoute');
      for (const l of ['nl', 'fr']) { await Promise.all([p.waitForNavigation({waitUntil: 'load'}), click(`.vt-lang--top [data-vente-lang=${l}]`)]); assert.deepEqual([await p.inputValue('[name=last]'), await p.inputValue('[name=phone]')], ['Exemplaire', '0470888888'], 'formulaire gardé en changeant de langue'); }
      await go('/vente/allergens'); await p.evaluate(() => sessionStorage.clear()); await go('/vente/order'); await click('#nAdd'); await p.fill('[name=last]', 'Exemplaire'); await click('#nSteps [data-k="1"]'); assert(/pas encore ajouté/.test(await text('#nMsg'))); await p.reload(); assert.equal(await p.inputValue('[name=last]'), 'Exemplaire', 'gardé même sans produit'); }
    await p.fill('#nWho', 'zoe'); await click('[data-client*="Zoë"]'); await p.waitForSelector('#nFind');

    /* poubelle : une photo par article */
    await go('/vente/waste'); await p.waitForSelector('#wRows');
    await click('[data-w="1"] [data-d="1"]'); await click('[data-w="1"] [data-d="1"]'); await click('[data-w="1"] [data-r=expiration]'); await click('[data-w="2"] [data-d="1"]'); await click('[data-w="2"] [data-r=other_waste]');
    assert(/Photo : Croissant/.test(await text('#wNext')) && !await p.locator('#wSave').count(), 'le bouton dit ce qui manque'); await p.fill('[data-w="2"] [data-note]', 'Tombé');
    for (const id of [1, 2]) { await p.locator(`[data-w="${id}"] [data-shot]`).first().setInputFiles({name: 'a.png', mimeType: 'image/png', buffer: PNG}); await p.waitForSelector(`[data-w="${id}"] .vt-shot`); if (id === 1) { assert(/Photo : Pain au chocolat/.test(await text('#wNext')) && !await p.locator('#wSave').count(), 'une photo manque'); await shot('poubelle'); await fits('poubelle'); } }
    await click('#wSave'); await p.waitForSelector('.vt-card'); await shot('poubelle-encode');
    const thrown = posts(/adjust/); assert.equal(thrown.length, 2); assert(thrown.every(x => x[2].lines.length === 1 && x[2].lines[0].photo_ids.length === 1 && x[2].lines[0].mode === 'waste')); assert.deepEqual(thrown.map(x => x[2].expected_revision), [3, 4]);
    assert.equal(await p.locator('.vt-card').count(), 2);
    const bare = await p.evaluate(async b => (await fetch(b + '/ajax/vente/waste', {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest'}, body: JSON.stringify({date: '2026-01-01', expected_revision: 5, request_id: '0'.repeat(36), line: {id_product: 1, quantity: '1', reason: 'damage', expected_stock: '1', expected_movement_id: '1'}})})).status, B); assert.equal(bare, 422, 'sans photo : refusé par le serveur');
    // réponse perdue : le second envoi est identique, le stock ne baisse qu'une fois
    fail('lost'); await go('/vente/waste'); await p.waitForSelector('#wRows'); await click('[data-w="3"] [data-d="1"]'); await click('[data-w="3"] [data-r=damage]'); await p.locator('[data-w="3"] [data-shot]').first().setInputFiles({name: 'a.png', mimeType: 'image/png', buffer: PNG}); await p.waitForSelector('[data-w="3"] .vt-shot'); await click('#wSave');
    await p.waitForSelector('#wRetry'); await go('/vente/waste'); await click('#wRetry'); await p.waitForFunction(() => !document.getElementById('wRetry') && document.getElementById('wRows'));
    const twice = posts(/adjust/).slice(2); assert.equal(twice.length, 2); assert.deepEqual(twice[0], twice[1]); assert.equal(db().stock[3], 5);
    // plus en stock entre-temps : on le dit, rien n'est annoncé comme enregistré
    fail('gone'); await go('/vente/waste'); await p.waitForSelector('#wRows'); await click('[data-w="4"] [data-d="1"]'); await click('[data-w="4"] [data-r=damage]'); assert(/uid/.test(await p.evaluate(() => Object.entries(sessionStorage).map(String).join())), 'brouillon gardé tout de suite'); await p.locator('[data-w="4"] [data-shot]').first().setInputFiles({name: 'a.png', mimeType: 'image/png', buffer: PNG}); await p.waitForSelector('[data-w="4"] .vt-shot');
    await go('/vente/waste'); await p.waitForSelector('[data-w="4"] .vt-shot'); await click('#wSave'); await p.waitForSelector('.or-notice-err'); assert(/pas enregistré : Tarte/.test(await text('.or-notice-err'))); assert(await p.locator('#wRows').count());
    // Fin de service : ce qui n'est pas encodé est dit, et reste
    await click('[data-w="1"] [data-d="1"]'); await go('/vente/end'); assert(/Croissant/.test(await text('.or-notice-err'))); await go('/vente/waste'); await p.waitForSelector('#wRows'); assert.equal(await text('[data-w="1"] .vt-step b'), '1'); assert(/Motif : Croissant/.test(await text('#wNext'))); await click('[data-w="1"] [data-d="-1"]');
    // langue refusée pendant un formulaire commencé dans une page commune
    await go('/orders/new'); await p.locator('main input:visible, .app-main input:visible, form input:visible').first().pressSequentially('abc'); { let asked = ''; dialog = d => { asked = d.message(); d.dismiss(); }; await click('.vt-lang--top [data-vente-lang=nl]'); await p.waitForTimeout(300); dialog = d => d.accept(); assert(/efface/.test(asked), 'confirmation avant de perdre le formulaire'); assert.equal(await p.getAttribute('html', 'lang'), 'fr'); }
    fail('closed'); await go('/vente/waste'); await p.waitForSelector('.vt-soon'); assert(/clôturée/.test(await text('.vt-soon'))); fail('');

    /* en construction, pages communes */
    for (const s of ['day', 'sales', 'team', 'goals']) { await go('/vente/' + s); assert(/En construction\s+Cette page arrivera plus tard/.test(await text('.vt-soon'))); }
    for (const s of ['/orders', '/orders/new', '/vente/products', '/me']) { await go(s); assert.equal(await text('.app-brand-module'), 'Vente'); assert(await p.locator('.vt-tabs').isVisible()); }

    /* néerlandais */
    const words = async () => (await p.evaluate(() => document.body.innerText)).split('\n').map(s => s.trim()).filter(Boolean), french = {};
    { const c = await p.evaluate(async b => (await (await fetch(b + '/vente/products/1')).text()), B); assert(c.includes('cuit chaque matin')); }
    const PAGES = ['/vente/pickup', '/vente/order', '/vente/allergens', '/vente/waste', '/vente/end', '/vente/products/1', '/vente/day', '/orders', '/orders/new', '/vente/products', '/me'];
    for (const u of PAGES) { await go(u); await p.waitForTimeout(150); french[u] = new Set(await words()); }
    await go('/vente/pickup'); await Promise.all([p.waitForNavigation({waitUntil: 'load'}), click('.vt-lang--top [data-vente-lang=nl]')]);
    assert.equal(await p.getAttribute('html', 'lang'), 'nl'); assert.equal(await text('.app-brand-module'), 'Verkoop');
    const same = {}; for (const u of PAGES) { await go(u); await p.waitForTimeout(150); const s = (await words()).filter(x => french[u].has(x) && /\p{L}{3}/u.test(x)); if (s.length) same[u] = [...new Set(s)]; await shot('nl' + u.replace(/\//g, '-')); await fits('nl ' + u); }
    console.log('Textes identiques en FR et NL :', JSON.stringify(same, null, 1));
    await pick('production'); assert(p.url().endsWith('/dashboard')); assert.equal(await text('.app-brand-module'), 'Productie'); await shot('nl-production');

    /* la barre du haut reste sur une ligne, avec une personne au service */
    const oneRow = async m => { for (const w of [1180, 1024, 901, 900, 820, 768, 700, 601, 600, 390, 360]) { if (w > 600 && w < (m === 'production' ? 768 : 700)) continue; /* deux lignes, comme avant le module */  await p.setViewportSize({width: w, height: 844}); const h = await p.evaluate(() => document.querySelector('.app-topbar').offsetHeight); assert(h < 75, `${m} ${w}px : barre de ${h}px`); await fits(`${m} ${w}`); } };
    await oneRow('production');
    /* téléphone */
    await p.setViewportSize({width: 390, height: 844});
    await pick('vente'); await oneRow('vente'); await p.setViewportSize({width: 390, height: 844}); for (const u of PAGES) { await go(u); await p.waitForTimeout(150); if (u.startsWith('/vente')) await fits('390 ' + u); await shot('390' + u.replace(/\//g, '-')); }
    await click('#appHamburger'); await p.waitForTimeout(300); await shot('390-menu'); assert(await p.locator('.vt-lang--menu').isVisible() && await p.locator('.vt-lang--top').isHidden());

    /* fin de service */
    await p.setViewportSize({width: 1180, height: 820}); await go('/vente/end'); await shot('fin'); await Promise.all([p.waitForNavigation({waitUntil: 'load'}), click('#eEnd')]);
    await go('/vente/end'); assert(await p.locator('#eLogin').count());
    // la recherche reste atteignable en descendant, avec la barre du haut sur une ou deux lignes
    for (const w of [640, 744, 1180]) { await p.setViewportSize({width: w, height: 460}); await go('/vente/allergens'); await p.evaluate(() => scrollTo(0, 9999)); await p.waitForTimeout(150); assert(await p.evaluate(() => { const b = document.getElementById('aFind').getBoundingClientRect(); return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.id === 'aFind'; }), 'recherche cachée à ' + w); }
    }
    assert.deepEqual(errors, []); await browser.close(); console.log(`Vente : parcours complet, partie ${PART} sur 2 OK`);
})().then(() => 0, async e => { console.error(e, global.page && await page.evaluate(() => document.querySelector('#vente')?.innerText.slice(0, 600))); return 1; }).then(finish);
function finish(code) { servers.forEach(s => { try { process.kill(-s.pid); } catch (_) { /* déjà arrêté */ } }); fs.rmSync(state, {force: true}); process.exit(code); }
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => finish(1));
