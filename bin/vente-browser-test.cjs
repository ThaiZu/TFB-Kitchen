/* Parcours complet du module Vente contre le bouchon tools/mock-api/vente.php.
   Lance ses propres serveurs : node bin/vente-browser-test.cjs [dossier des captures] */
const {chromium} = require('playwright'), {spawn} = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), state = path.join(os.tmpdir(), `vente-${process.pid}.json`), shots = process.argv[2];
const API = 18081, APP = 18000, B = `http://127.0.0.1:${APP}/kitchen`;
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

    /* choix du module */
    assert.equal(await text('.app-brand-module'), 'Production');
    await click('#appHamburger'); await click('#ventePickButton');
    assert.deepEqual((await p.locator('#ventePop > *').allInnerTexts()).map(s => s.trim()), ['Production', 'Vente']);
    await p.keyboard.press('Escape');
    assert(await p.locator('#ventePop').isHidden() && await p.locator('#appNavSheet.is-open').count(), 'Échap ferme la liste, pas le menu');
    await go('/dashboard'); await pick('vente');
    assert(p.url().endsWith('/vente/pickup')); assert.equal(await text('.app-brand-module'), 'Vente');
    await go('/dashboard'); assert(p.url().endsWith('/vente/pickup'), 'la tablette retient Vente');

    /* à retirer */
    assert.equal(await p.locator('.vt-orow').count(), 2, 'aujourd’hui, à remettre'); await shot('retirer');
    await click('[data-order="501"]'); assert.equal(await p.locator('#pGive').count(), 0, 'remise réservée aux commandes TEST'); assert(/pas encore active/.test(await text('.vt-draw footer'))); await p.keyboard.press('Escape');
    await click('[data-order="502"]'); assert(/1 × 1\/2/.test(await text('.vt-draw')), 'demi-quiche'); assert(/Paiement à vérifier/.test(await text('.vt-draw'))); await shot('retirer-detail'); await fits('tiroir');
    await click('#pGive'); assert.equal(posts(/client-orders/).length, 0, 'une touche ne suffit pas');
    await click('#pGive'); await p.waitForSelector('#pMsg:visible'); assert(/qui travaille/.test(await text('#pMsg')), 'sans personne au service, refus'); assert.equal(posts(/client-orders/).length, 0);
    const start = await p.evaluate(async b => (await fetch(b + '/ajax/tablet-worker/start', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: 'employee_id=41&pin=1234'})).status, B); assert.equal(start, 200);
    await go('/vente/pickup'); await click('[data-order="502"]'); await click('#pGive'); await click('#pGive'); await p.waitForFunction(() => !document.querySelector('.vt-draw'));
    assert.deepEqual(posts(/client-orders\/502/).map(x => x[2].id_order_status), [3]);
    const other = await p.evaluate(async b => (await fetch(b + '/ajax/vente/orders/505/handover', {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest'}, body: '{}'})).status, B); assert.equal(other, 404, 'commande d’un autre magasin');
    fail('orders'); await go('/vente/pickup'); assert(/pas une liste vide/.test(await text('#venteBody')));
    fail('none'); await go('/vente/pickup'); assert(/Aucune commande/.test(await text('#venteBody'))); fail('');

    /* allergènes : jamais « sans » */
    await go('/vente/allergens'); await click('[data-a="milk"]');
    const seg = await text('#aSeg'); assert(/Contient \(2\)/.test(seg) && /Pas signalé \(2\)/.test(seg) && /Pas rempli \(2\)/.test(seg) && !/Sans/.test(seg), seg);
    await shot('allergenes'); await click('#aSeg [data-k=check]'); assert(/demande au responsable/.test(await text('#aHelp'))); await fits('allergènes');
    assert.equal(await p.locator('#aPick button svg').count(), await p.locator('#aPick button').count(), 'un dessin par allergène'); assert(await p.locator('.vt-tab--allergens svg').count() === 1);
    assert(!(await p.content()).includes('SECRET-COST'), 'aucun coût dans la page');
    fail('catalog'); await go('/vente/allergens'); assert(/Ne rien affirmer/.test(await text('#venteBody'))); fail('');

    /* commande au comptoir */
    const find = async (q, id) => { await p.fill('#nFind', q); await click(`[data-p="${id}"] .vt-add`); }, day = async n => { await click('[data-day=other]'); await p.fill('#nDay', new Date(Date.now() + 864e5 * n).toISOString().slice(0, 10)); };
    await go('/vente/order'); await shot('commande-client'); await p.fill('#nWho', '0470 00 00 01'); await p.waitForSelector('[data-client]'); await shot('commande-trouve'); await click('[data-client]');
    await p.waitForSelector('.vt-shelf'); await shot('commande-rayons'); await fits('commande-rayons'); await click('.vt-shelf[data-cat="Viennoiserie"]'); await click('[data-p="1"] .vt-add'); await click('[data-p="1"] .vt-add'); await click('[data-p="1"] .vt-step [data-d="1"]'); await click('[data-l="1"] [data-d="-1"]');
    assert.equal(await text('[data-p="1"] .vt-step b'), '2', 'la tuile suit la commande'); await click('#nShelves'); assert(await p.locator('.vt-shelf').count() > 1);
    await p.fill('#nFind', ''); await p.fill('#nFind', 'e'); assert.equal(await p.locator('[data-p="6"], [data-p="5"]').count(), 0, 'pas vendu dans ce magasin'); await click('[data-p="4"] .vt-add'); await shot('commande');
    assert(/Pas remplis pour/.test(await text('#nTicket')) && !/sans /i.test(await text('#nTicket')), 'allergènes de la commande');
    assert(/22,70/.test(await text('#nTot'))); await click('#nNext');
    await click('#nDays button:nth-child(3)'); await click('[data-h="10:00"]'); assert(/10:00/.test(await text('.vt-twho'))); await shot('commande-retrait'); await fits('commande');
    await click('#nNext'); await p.waitForSelector('#nAgain'); await shot('commande-ok');
    const sent = posts(/^\/client-orders$/); assert.equal(sent.length, 1); assert.equal(sent[0][2].id_client, 71); assert.equal(sent[0][2].products[0].total_gross_value_after_discount, 4.2);
    /* fiche produit */
    await go('/knowledge/products'); assert(p.url().endsWith('/vente/products'), p.url());
    { await p.waitForFunction(() => /4\+1/.test(document.querySelector('#lList').innerText)); const x = await text('#lList'); await shot('produits'); await fits('produits');
      assert(/Croissant\s+Viennoiserie\s+Toute l’année\s+Fin de journée\s+Petit-déjeuner\s+Menu\s+2,10/.test(x), x);
      assert.deepEqual(await p.$$eval('.vt-prow', L => L.map(a => +a.href.split('/').pop())), [1, 3, 2], 'vendu dans ce magasin : épuisé oui, hors période et pas ouvert non'); assert.equal(await p.locator('.or-seg').count(), 0);
      fail('till'); await go('/vente/products'); assert.deepEqual(await p.$$eval('.vt-prow', L => L.map(a => +a.href.split('/').pop())), [1, 3, 5, 2, 4], 'sans la caisse : jamais vide'); fail(''); await go('/vente/products');
      await p.fill('#lFind', 'croissants'); assert.equal(await p.locator('.vt-prow').count(), 1, 'pluriel'); }
    await Promise.all([p.waitForNavigation({waitUntil: 'load'}), click('.vt-prow')]); assert(p.url().endsWith('/vente/products/1'), p.url());
    { const s = await text('#venteBody'); for (const w of ['Croissant', '2,10', 'cuit chaque matin', 'Crème pâtissière', 'Lait, Œufs, Sucre (Blanc)', 'Décor 2,5CM', 'Gluten']) assert(s.includes(w), 'fiche : ' + w); assert(!/Ingrédients:|SECRET|roomboter/.test(s)); }
    assert.equal(await p.locator('.vt-comp li').count(), 4); assert(await p.locator('.vt-face img').evaluate(i => i.complete && i.naturalWidth > 0)); await shot('fiche'); await fits('fiche');
    await click('#pBack'); await p.waitForURL('**/vente/products?q=croissants'); assert.equal(await p.inputValue('#lFind'), 'croissants', 'la recherche reste');
    fail('promo'); await go('/vente/products'); assert(await p.locator('.vt-prow').count() > 0); assert(!/TF Buddy/.test(await text('#venteBody'))); fail('webshop'); await go('/vente/products'); assert.equal(await p.locator('.vt-prow').count(), 3, 'liste simple en secours'); await go('/vente/products/1'); assert(/Gluten\s+Lait\s+Œufs/.test(await text('.vt-has')) && /Crème pâtissière/.test(await text('.vt-comp'))); fail('catalog'); await go('/vente/products'); assert(/n’ont pas pu être chargés/.test(await text('#venteBody'))); fail('');
    await go('/vente/products/4'); { const s = await text('#venteBody'); assert(/Allergènes pas remplis/.test(s) && /Composition pas remplie/.test(s) && !/aucun allergène/i.test(s)); } await shot('fiche-vide');
    { const deals = async () => { await p.waitForFunction(() => !/Recherche|zoeken/.test(document.querySelector('#oDeals').innerText)); return text('.vt-sheet'); };
      await go('/vente/products/1'); let x = await deals(); await shot('fiche-offres'); await fits('fiche-offres');
      assert(/En vente toute l’année/.test(x) && /Fin de journée/.test(x) && /20\s?% de moins\s+Seulement/.test(x) && /de 17:00 à 19:00/.test(x), x);
      assert(/Bundle : Petit-déjeuner\s+Tout ensemble : 3,90\s€\s+Seulement\s+à partir de 10,00\s€ d’achat\s+Tu dis\s+«\sProfitez-en\s: le tout pour 3,90\s€ au lieu de 4,50\s€\s!\s»\s+Tu donnes\s+1 × Croissant\s+1 × Pain au chocolat\s+Le client paie\s+3,90\s€\s+au lieu de 4,50\s€/.test(x), x);
      assert.equal(await p.locator('.vt-steps > div').count(), 4); const s = await text('.vt-steps'); assert(/Croissant pur beurre/.test(s) && /Je vous le fais en menu/.test(s) && !/roomboter/.test(s), s);
      await go('/vente/products/2'); x = await deals(); assert(/Promotion : Pains au chocolat 4\+1\s+5 pour le prix de 4\s+Tu dis\s+«\sOn vous en offre 1\s: prenez-en 5, vous n’en payez que 4\s!\s»\s+Tu donnes\s+5 × Pain au chocolat\s+Le client paie\s+9,60\s€\s+au lieu de 12,00\s€/.test(x), x); assert(await p.locator('.vt-face img').evaluate(i => i.naturalWidth > 0), 'photo du webshop'); await shot('fiche-promo'); await fits('fiche-promo');
      assert(/Je vous en mets 5, pour en profiter\s\?/.test(await text('#sClose')), 'la conclusion reprend l’offre'); assert.deepEqual(await p.locator('.vt-withs strong').allInnerTexts(), ['Croissant'], 'à proposer avec'); assert.equal(await p.locator('.vt-steps > div').count(), 3, 'pas d’avantage inventé');
      await go('/vente/products/4'); x = await deals(); assert(/jusqu’au 15 janvier/.test(x) && /Pains au chocolat 4\+1/.test(x) && !/12,00/.test(x) && /Bundle : à vérifier/.test(x) && !/Promotion : à vérifier/.test(x), 'pas sur le webshop : oui ou à vérifier ' + x);
      await go('/vente/products/5'); x = await deals(); assert(!/Promotion/.test(x) && /est un bundle/.test(x), x); assert(!/menu/i.test(await text('.vt-steps')), 'un bundle ne se propose pas en menu');
      fail('promo'); await go('/vente/products/6'); x = await deals(); assert(/Période pas remplie/.test(x) && /Promotion : à vérifier, Bundle : à vérifier/.test(x), x); assert(!/TF Buddy|caisse/.test(x), x); fail(''); }
    await go('/vente/products/999'); assert(/pas dans la liste/.test(await text('#venteBody'))); fail('catalog'); await go('/vente/products/1'); assert(/Ne rien affirmer/.test(await text('#venteBody'))); fail('');
    await go('/vente/allergens'); await click('[data-p="1"]'); await Promise.all([p.waitForNavigation({waitUntil: 'load'}), click('.vt-draw footer a')]); assert(/Retour aux allergènes/.test(await text('#pBack')));

    // brouillon : la langue change, la commande reste
    await go('/vente/order'); await p.fill('#nWho', 'zoe'); await click('[data-client*="Zoë"]'); await find('chocolat', 2);
    for (const l of ['nl', 'fr']) { await Promise.all([p.waitForNavigation({waitUntil: 'load'}), click(`.vt-lang--top [data-vente-lang=${l}]`)]); assert.equal(await text('[data-l="2"] .vt-step b'), '1', 'brouillon gardé'); }
    const last = async () => { await click('#nNext'); await day(9); await click('[data-h="10:00"]'); await click('#nNext'); };
    fail('order'); await last(); await p.waitForSelector('#nMsg a'); await click('#nSteps [data-k="1"]'); await click('#nNext'); assert(await p.locator('#nNext').isDisabled() && await p.locator('#nMsg a').isVisible(), 'résultat inconnu : pas de second envoi');
    await go('/vente/order'); assert(await p.locator('#nMsg a').isVisible() && await p.locator('#nNext').isDisabled(), 'toujours inconnu après un retour'); await Promise.all([p.waitForNavigation({waitUntil: 'load'}), click('#nAgain')]); assert(await p.locator('#nWho').count(), 'brouillon vidé'); await p.fill('#nWho', '0470'); await p.waitForSelector('[data-client]'); await p.fill('#nWho', 'zoe'); await click('[data-client*="Zoë"]'); await find('chocolat', 2); fail('order-lost'); await last(); await p.waitForSelector('#nAgain'); assert(/778/.test(await text('#venteBody')), 'commande retrouvée'); fail('');
    { const many = posts(/^\/client-orders$/).length; await go('/vente/order'); await p.fill('#nWho', 'zoe'); await click('[data-client*="Zoë"]'); await find('chocolat', 2); await last(); await p.waitForSelector('#nMsg:visible'); assert(/identique/.test(await text('#nMsg'))); assert.equal(posts(/^\/client-orders$/).length, many, 'doublon arrêté'); await click('#nNext'); await p.waitForSelector('#nAgain'); assert.equal(posts(/^\/client-orders$/).length, many + 1); }
    await go('/vente/order'); await p.fill('#nWho', 'Lou Exemplaire'); await p.waitForSelector('#nNew'); assert.deepEqual([await p.inputValue('[name=first]'), await p.inputValue('[name=last]')], ['Lou', 'Exemplaire'], 'formulaire prérempli'); await shot('commande-nouveau');
    await p.fill('#nWho', '0479 99 88 77'); await p.waitForFunction(() => document.querySelector('[name=phone]')?.value === '0479 99 88 77'); await p.fill('#nWho', ''); await click('#nAdd'); await p.fill('[name=last]', 'Exemple'); await p.fill('[name=phone]', '0470000001'); await click('#nNew [type=submit]'); await p.waitForSelector('#nFind'); assert.equal(posts(/shops.*clients$/).length, 0, 'client connu : pas de doublon');
    await click('#nSteps [data-k="0"]'); await click('#nChange'); await click('#nAdd'); await p.fill('[name=last]', 'Nouveau'); await p.fill('[name=phone]', '0470999999'); await click('#nNew [type=submit]'); await p.waitForSelector('#nFind'); assert.equal(posts(/shops.*clients$/).length, 1);

    /* poubelle : une photo par article */
    await go('/vente/waste'); await p.waitForSelector('#wRows');
    await click('[data-w="1"] [data-d="1"]'); await click('[data-w="1"] [data-d="1"]'); await click('[data-w="1"] [data-r=expiration]'); await click('[data-w="2"] [data-d="1"]'); await click('[data-w="2"] [data-r=other_waste]');
    assert(await p.locator('#wSave').isDisabled()); await p.fill('[data-w="2"] [data-note]', 'Tombé');
    for (const id of [1, 2]) { await p.locator(`[data-w="${id}"] [data-shot]`).first().setInputFiles({name: 'a.png', mimeType: 'image/png', buffer: PNG}); await p.waitForSelector(`[data-w="${id}"] .vt-shot`); if (id === 1) { assert(await p.locator('#wSave').isDisabled(), 'une photo manque'); await shot('poubelle'); await fits('poubelle'); } }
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
    await click('[data-w="1"] [data-d="1"]'); await go('/vente/end'); assert(/Croissant/.test(await text('.or-notice-err'))); await go('/vente/waste'); await p.waitForSelector('#wRows'); assert.equal(await text('[data-w="1"] .vt-step b'), '1'); await click('[data-w="1"] [data-d="-1"]');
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
    assert.deepEqual(errors, []); await browser.close(); console.log('Vente : parcours complet OK');
})().then(() => 0, async e => { console.error(e, global.page && await page.evaluate(() => document.querySelector('#vente')?.innerText.slice(0, 600))); return 1; }).then(code => { servers.forEach(s => { try { process.kill(-s.pid); } catch (_) { /* déjà arrêté */ } }); fs.rmSync(state, {force: true}); process.exit(code); });
