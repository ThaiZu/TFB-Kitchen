/*
 * Le viseur des photos de contrôle qualité, dans un vrai navigateur (docs/photo-viseur.md).
 * Caméra simulée par Chromium (une image nette, puis une image sombre), capteurs d'angle simulés par des
 * événements deviceorientation. Les pages sont celles que rend bin/photo-viseur-test.php (lancer celui-ci avant).
 *
 *   CHECKLIST_FIXTURE_DIR=/tmp/pv php bin/photo-viseur-test.php && CHECKLIST_FIXTURE_DIR=/tmp/pv node bin/photo-viseur-browser-test.cjs
 */
const { chromium } = require('playwright'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const dir = process.env.CHECKLIST_FIXTURE_DIR || path.join(require('node:os').tmpdir(), 'kitchen-photo-viseur'), root = path.resolve(__dirname, '..');
const URL_QC = 'https://kitchen.test/kitchen/checklists?date=2026-12-03&checklist_id=4&wizard=1';
const URL_PRODUIT = 'https://kitchen.test/kitchen/checklists?date=2026-12-03&checklist_id=5&wizard=1';
const URL_AUTRE = 'https://kitchen.test/kitchen/checklists?date=2026-12-03&checklist_id=1&wizard=1';
let checks = 0;
const ok = (v, why) => { checks++; assert.ok(v, why); };

/** Une vidéo YUV4MPEG2 de 640 × 480 : `dessin(x, y)` donne la luminance (16 à 235). */
function y4m(file, dessin) {
    const w = 640, h = 480, Y = Buffer.alloc(w * h), UV = Buffer.alloc(w * h / 2, 128);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) Y[y * w + x] = dessin(x, y);
    const frame = Buffer.concat([Buffer.from('FRAME\n'), Y, UV]);
    fs.writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F30:1 Ip A1:1 C420jpeg\n`), frame, frame]));
    return file;
}
// Un « comptoir » : deux étagères sombres, un plateau clair, des produits en damier — net, bien éclairé.
const NET = y4m(path.join(dir, 'camera-nette.y4m'), (x, y) => {
    if (Math.abs(y - 150) < 4 || Math.abs(y - 360) < 4) return 40;
    if (y > 280 && y < 300) return 215;
    if (y > 170 && y < 270 && x > 60 && x < 580) return ((x >> 3) + (y >> 3)) % 2 ? 170 : 70;
    return 120;
});
const SOMBRE = y4m(path.join(dir, 'camera-sombre.y4m'), () => 30);

/** Les angles β, γ que donnerait une tablette inclinée de `tilt` et tournée de `roll` (écran en position 0). */
function angles(tilt, roll) {
    const r = Math.PI / 180, t = tilt * r, o = roll * r;
    const ux = Math.sin(o) * Math.cos(t), uy = Math.cos(o) * Math.cos(t), uz = Math.sin(t);
    return { beta: Math.asin(uy) / r, gamma: Math.atan2(-ux, uz) / r };
}
const capteur = (page, tilt, roll) => page.evaluate(({ beta, gamma }) => {
    clearInterval(window.__capteur);
    window.__capteur = setInterval(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta, gamma, absolute: false })), 40);
}, angles(tilt, roll));
const champ = (buf, nom) => {
    const m = buf.toString('latin1').match(new RegExp('name="' + nom + '"(?:; filename="[^"]*")?(?:\\r\\nContent-Type: [^\\r]*)?\\r\\n\\r\\n([\\s\\S]*?)\\r\\n--'));
    return m ? Buffer.from(m[1], 'latin1').toString('utf8') : null;
};

async function navigateur(camera) {
    const browser = await chromium.launch({
        headless: true, executablePath: process.env.CHROMIUM_PATH || undefined,
        args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + camera],
    });
    const ctx = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true, permissions: ['camera'] });
    const echanges = { guides: [], reponses: [], taches: [], erreurs: [] };
    await ctx.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url()), p = url.pathname;
        if (p.includes('/assets/')) {
            const f = path.join(root, 'public', p.slice(p.indexOf('/assets/') + 1));
            return route.fulfill({ contentType: f.endsWith('.js') ? 'application/javascript' : f.endsWith('.css') ? 'text/css' : 'application/octet-stream', body: fs.existsSync(f) ? fs.readFileSync(f) : '' });
        }
        if (req.method() === 'POST' && p.endsWith('/photo-guide')) {
            echanges.guides.push(req.postDataBuffer());
            return route.fulfill(echanges.reponses.shift() || { status: 501, json: { success: false, message: 'not_served' } });
        }
        if (req.method() === 'POST' && /\/checklists\/tasks\/\d+\/complete$/.test(p)) {
            echanges.taches.push(req.postDataBuffer());
            return route.fulfill({ json: { success: true } });
        }
        if (p.includes('/ajax/')) return route.fulfill({ json: { success: true } });
        if (p.endsWith('/checklists')) {
            const f = { 4: 'qc-comptoir.html', 5: 'qc-produit.html', 1: 'qc-aucun.html' }[url.searchParams.get('checklist_id')];
            return route.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(dir, f)) });
        }
        return route.fulfill({ contentType: 'text/plain', body: '' });
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => echanges.erreurs.push(e.message));
    return { browser, ctx, page, echanges };
}

const ouvrir = async page => {
    await page.locator('#modalOpenCameraBtn').click();
    await page.waitForSelector('.pv');
    await page.waitForFunction(() => document.querySelector('.pv-video')?.videoWidth > 0);
};
const etat = (page, e) => page.waitForFunction(v => document.querySelector('.pv')?.dataset.etat === v, e, { timeout: 6000 });
const texte = (page, s) => page.locator(s).innerText();
const confirmer = async (page, echanges) => {
    const avant = echanges.taches.length;
    // Une tâche enregistrée recharge la page (la vérité est celle du serveur).
    await Promise.all([page.waitForEvent('load'), page.locator('#modalConfirmBtn').click()]);
    await page.waitForSelector('#modalOpenCameraBtn:visible');
    ok(echanges.taches.length === avant + 1, 'La tâche part');
    return echanges.taches.at(-1);
};

(async () => {
    /* ── Caméra nette ──────────────────────────────────────────────────────────────────────────────── */
    let { browser, ctx, page, echanges } = await navigateur(NET);
    try {
        await page.goto(URL_QC);
        await page.waitForSelector('#modalOpenCameraBtn:visible');

        // Les mesures : l'angle relu depuis β, γ ; l'écran tourné (paysage) ne change ni l'inclinaison ni le droit.
        for (const [t, r] of [[10, 0], [12, 8], [30, -5], [85, 0]]) {
            const { beta, gamma } = angles(t, r);
            const m = await page.evaluate(([b, g]) => window.PhotoViseur.orientation(b, g, 0), [beta, gamma]);
            ok(Math.abs(m.tilt - t) < 0.01 && Math.abs(m.roll - r) < 0.01, `Angle relu : ${t}°, ${r}°`);
        }
        const paysage = await page.evaluate(() => window.PhotoViseur.orientation(0, -80, 90));
        ok(Math.abs(paysage.tilt - 10) < 0.01 && Math.abs(paysage.roll) < 0.01, 'Paysage : visée à 10°, image droite');

        // Sans capteur : voyant gris, la consigne le dit, pas de photo automatique ; pas de modèle : il le dit aussi.
        await ouvrir(page);
        ok(await page.locator('.pv-message').isVisible() && (await texte(page, '.pv-message')).includes('Pas encore de modèle'), 'Pas de modèle : dit à l\'ouverture');
        await etat(page, 'neutre');
        ok((await texte(page, '.pv-voyant')).includes('Angle non mesuré') && (await texte(page, '.pv-consigne')).includes('Pas de capteur'), 'Sans capteur : voyant gris et consigne');
        ok(await page.locator('.pv-defaut.pv-coins').count() === 1, 'Sans plan : les coins du cadre');
        const plein = await page.evaluate(() => { const v = document.querySelector('.pv-video'), s = getComputedStyle(v); return s.objectFit === 'contain' && v.getBoundingClientRect().height > 600; });
        ok(plein, 'L\'image de la caméra : plein écran, non coupée');
        await page.locator('[data-pv="fermer"]').click();
        ok(await page.locator('.pv').count() === 0, 'Fermer referme le viseur');

        // Tablette tournée de 8° : rouge, « Redressez », la photo part quand même et la note le dit.
        await ouvrir(page);
        await capteur(page, 10, 8);
        await etat(page, 'ko');
        await page.waitForFunction(() => /Redressez la tablette · [78]°/.test(document.querySelector('.pv-texte').textContent));
        ok((await texte(page, '.pv-voyant')).includes('Pas encore'), 'Voyant rouge : « Pas encore »');
        // Le bord passe au rouge en 0,2 s (transition).
        await page.waitForFunction(() => getComputedStyle(document.querySelector('.pv-scene'), '::after').borderTopColor === 'rgb(255, 90, 74)', null, { timeout: 2000 });
        ok(true, 'Le bord de l\'image est rouge');
        ok(await page.locator('.pv-niveau').isVisible() && !(await page.locator('.pv-jauge').isVisible()), 'Le niveau ; pas de jauge de visée sans modèle');
        await page.waitForTimeout(1600);
        ok(await page.locator('.pv').count() === 1, 'Rouge : pas de photo automatique');
        await page.locator('[data-pv="photo"]').click();
        await page.waitForSelector('.pv', { state: 'detached' });
        ok(await page.locator('#modalPhotoPreview').isVisible(), 'Rouge non bloquant : la photo est prise');
        let corps = await confirmer(page, echanges);
        ok(champ(corps, 'note') === 'Photo hors conditions du viseur (angle)', 'La note marque la photo hors conditions');
        ok(/filename="task_photo_\d+\.jpg"/.test(corps.toString('latin1')), 'La photo part avec la tâche');

        // Tout est vert : l'anneau se remplit et la photo part seule, en pleine définition.
        await ouvrir(page);
        await capteur(page, 10, 0);
        await etat(page, 'ok');
        ok((await texte(page, '.pv-voyant')).includes('C’est bon'), 'Voyant vert');
        await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('.pv-anneau')).strokeDasharray) > 10);
        await page.waitForSelector('.pv', { state: 'detached', timeout: 5000 });
        const photo = await page.evaluate(async () => { const f = document.getElementById('modalPhotoInput').files[0]; const b = await createImageBitmap(f); return { w: b.width, h: b.height, type: f.type }; });
        ok(photo.w === 640 && photo.h === 480 && photo.type === 'image/jpeg', 'Photo automatique, à la définition de la caméra');
        corps = await confirmer(page, echanges);
        ok(!champ(corps, 'note').includes('hors conditions'), 'Photo dans les conditions : la note n\'ajoute rien');

        // Le modèle : prise, éditeur (propositions, zone, ligne aimantée, retour, vue Plan), enregistrement.
        await page.evaluate(() => localStorage.clear());
        await ouvrir(page);
        await page.waitForFunction(() => /Prendre le modèle/.test(document.querySelector('[data-pv="modele"]').textContent));
        await page.locator('[data-pv="modele"]').click();
        await page.waitForSelector('.pv[data-mode="modele"]');
        ok((await texte(page, '.pv-titre b')) === 'Nouveau modèle' && await page.locator('[data-pv="retour-photo"]').isVisible(), 'Mode modèle');
        await capteur(page, 12, 0);
        await etat(page, 'ok');
        await page.waitForTimeout(1500);
        ok(await page.locator('.pp').count() === 0, 'Le modèle ne se prend jamais seul');
        await page.locator('[data-pv="photo"]').click();
        await page.waitForSelector('.pp');
        const nProps = await page.locator('.pp-prop').count();
        ok(nProps >= 2, 'Le générateur propose les lignes droites de la photo');
        ok(new RegExp(`Garder les ${nProps} lignes`).test(await texte(page, '[data-pp="garder"]')), 'Garder les lignes proposées');
        await page.locator('[data-pp="vue"]').click();
        const vuePlan = await page.locator('.pp-fond').getAttribute('src');
        await page.locator('[data-pp="vue"]').click();
        ok(vuePlan.startsWith('data:image/jpeg') && vuePlan !== await page.locator('.pp-fond').getAttribute('src'), 'Vue Plan : les contours de la photo');
        await page.locator('[data-pp="garder"]').click();
        ok(await page.locator('.pp-prop').count() === 0 && await page.locator('.pp-svg .pp-ligne').count() === nProps, 'Propositions gardées');
        const c = await page.locator('.pp-cadre').boundingBox();
        const tirer = async (x1, y1, x2, y2) => {
            await page.mouse.move(c.x + c.width * x1, c.y + c.height * y1); await page.mouse.down();
            await page.mouse.move(c.x + c.width * (x1 + x2) / 2, c.y + c.height * (y1 + y2) / 2, { steps: 4 });
            await page.mouse.move(c.x + c.width * x2, c.y + c.height * y2, { steps: 4 }); await page.mouse.up();
        };
        await page.locator('[data-outil="zone"]').click();
        await tirer(0.3, 0.42, 0.6, 0.52);
        ok(await page.locator('.pp-svg .pp-zone').count() === 1, 'Une zone tracée');
        await page.locator('[data-outil="ligne"]').click();
        await tirer(0.12, 0.88, 0.85, 0.9);
        await tirer(0.2, 0.1, 0.25, 0.3);
        ok(await page.locator('.pp-svg .pp-ligne').count() === nProps + 2, 'Deux lignes tracées');
        await page.locator('[data-pp="retour"]').click();
        ok(await page.locator('.pp-svg .pp-ligne').count() === nProps + 1, 'Retour : la dernière ligne s\'en va');
        await page.locator('[data-pp="enregistrer"]').click();
        await page.waitForSelector('.pp', { state: 'detached' });
        await page.waitForFunction(() => /gardé sur cette tablette/.test(document.querySelector('.pv-message')?.textContent || ''));
        const envoi = echanges.guides.at(-1), plan = JSON.parse(champ(envoi, 'plan'));
        ok(/filename="modele_401\.jpg"/.test(envoi.toString('latin1')) && Math.abs(parseFloat(champ(envoi, 'tilt')) - 12) < 0.6, 'Le modèle part avec sa photo et l\'angle de la tablette');
        ok(plan.traits.length === nProps + 2 && plan.traits.filter(t => t.t === 'zone').length === 1, 'Le plan part entier');
        const aimantee = plan.traits.filter(t => t.t === 'ligne').at(-1);
        ok(aimantee.p[0][1] === aimantee.p[1][1], 'Une ligne presque horizontale devient horizontale');
        const local = await page.evaluate(() => JSON.parse(localStorage.getItem('kitchen.photoGuide.2.401')));
        ok(local && local.photo.startsWith('data:image/jpeg') && local.plan.traits.length === nProps + 2, 'TF Buddy sans la route : la tablette garde le modèle');
        ok(await page.locator('.pv[data-mode="photo"]').count() === 1 && (await page.locator('.pv-calque').getAttribute('src')).startsWith('data:'), 'Retour au viseur, calque du modèle');
        ok(await page.locator('.pv-plan .pp-ligne').count() === nProps + 1 && await page.locator('.pv-plan .pp-zone').count() === 1, 'Le plan sur l\'image en direct');
        ok(await page.locator('.pv-jauge').isVisible(), 'La jauge de visée, à l\'angle du modèle');
        await page.waitForTimeout(1600);
        ok(await page.locator('.pv').count() === 1, 'Pas de photo de tâche sitôt le modèle pris');
        await page.locator('[data-pv="calque"]').click();
        await page.waitForSelector('.pv-cadre.sans-calque', { state: 'attached', timeout: 2000 });
        ok(await page.locator('.pv-calque').isHidden(), 'Calque masqué');
        await page.locator('[data-pv="calque"]').click();
        await page.waitForSelector('.pv-cadre:not(.sans-calque)', { state: 'attached', timeout: 2000 });

        // Viser trop bas que le modèle : « Visez plus haut », le curseur sous le repère.
        await capteur(page, 30, 0);
        await etat(page, 'ko');
        await page.waitForFunction(() => /Visez plus haut · 1[78]°/.test(document.querySelector('.pv-texte').textContent));
        ok(await page.evaluate(() => parseFloat(document.querySelector('.pv-curseur').style.top) > 60), 'Le curseur de la jauge descend');

        // Retoucher le plan : effacer un trait, enregistrer sans photo.
        echanges.reponses.push({ json: { success: true } });
        await page.locator('[data-pv="modele"]').click();
        await page.locator('[data-pv="modifier-plan"]').click();
        await page.waitForSelector('.pp');
        ok(await page.locator('.pp-svg .pp-ligne').count() === nProps + 1, 'L\'éditeur reprend le plan du modèle');
        await page.locator('[data-outil="effacer"]').click();
        // Toucher le trait au doigt : au milieu de la ligne (la bande touchable est invisible).
        const pts = (await page.locator('.pp-touche[data-trait="0"]').getAttribute('points')).split(' ').map(q => q.split(',').map(Number));
        const cc = await page.locator('.pp-cadre').boundingBox();
        await page.mouse.click(cc.x + cc.width * (pts[0][0] + pts[1][0]) / 2, cc.y + cc.height * (pts[0][1] + pts[1][1]) / 2 + 6);
        ok(await page.locator('.pp-svg .pp-ligne').count() === nProps, 'Effacer un trait');
        await page.locator('[data-pp="enregistrer"]').click();
        await page.waitForFunction(() => /Modèle enregistré/.test(document.querySelector('.pv-message')?.textContent || ''));
        const retouche = echanges.guides.at(-1);
        ok(champ(retouche, 'plan_only') === '1' && champ(retouche, 'photo') === null && JSON.parse(champ(retouche, 'plan')).traits.length === nProps + 1, 'Plan seul, sans photo');
        await page.locator('[data-pv="fermer"]').click();
        await ouvrir(page);
        ok(!(await page.locator('.pv-message').isVisible()) && await page.locator('.pv-plan .pp-ligne').count() === nProps, 'À la réouverture, le modèle de la tablette');
        await page.locator('[data-pv="fermer"]').click();

        // Le plus récent l'emporte : le modèle de TF Buddy ou celui de la tablette.
        const choix = await page.evaluate(() => {
            const g = d => ({ model: { photo_url: '/m.jpg', tilt: 10, roll: 0, plan: { v: 1, traits: [] }, updated_at: d } });
            return [window.PhotoViseur.choisirModele(g('2030-01-01T00:00:00Z'), 2, 401).source, window.PhotoViseur.choisirModele(g('2020-01-01T00:00:00Z'), 2, 401).source, window.PhotoViseur.choisirModele(g(null), 2, 999).source];
        });
        ok(choix.join() === 'serveur,tablette,serveur', 'Modèle du serveur ou de la tablette : le plus récent');

        // Produit à plat : la bulle, puis la photo automatique une fois à plat.
        await page.goto(URL_PRODUIT);
        await page.waitForSelector('#modalOpenCameraBtn:visible');
        await ouvrir(page);
        await capteur(page, 80, 0);
        await etat(page, 'ko');
        await page.waitForFunction(() => /Tenez la tablette à plat · (9|10)°/.test(document.querySelector('.pv-texte').textContent));
        ok(await page.locator('.pv-bulle').isVisible() && !(await page.locator('.pv-niveau').isVisible()) && await page.locator('.pv-rond-cible').count() === 1, 'Produit : bulle et cercle, pas de niveau');
        ok(await page.evaluate(() => !/translate\(0(\.0)?px, 0(\.0)?px\)/.test(document.querySelector('.pv-goutte').style.transform)), 'La bulle s\'écarte du centre');
        await capteur(page, 90, 0);
        await etat(page, 'ok');
        await page.waitForSelector('.pv', { state: 'detached', timeout: 5000 });
        ok(await page.locator('#modalPhotoPreview').isVisible(), 'À plat : photo automatique');

        // Hors contrôle qualité : la caméra simple, en 1920 px demandés, sans viseur.
        await page.goto(URL_AUTRE);
        await page.waitForSelector('#modalOpenCameraBtn:visible');
        await page.locator('#modalOpenCameraBtn').click();
        await page.waitForFunction(() => document.getElementById('modalCameraVideo').videoWidth > 0);
        ok(await page.locator('.pv').count() === 0 && await page.locator('#modalCameraWrap').isVisible(), 'Hors contrôle qualité : pas de viseur');
        await page.locator('#modalTakePhotoBtn').click();
        await page.waitForSelector('#modalPhotoPreview:not(.d-none)');

        // Caméra refusée : l'appareil photo de la tablette, comme avant.
        await page.goto(URL_QC);
        await page.waitForSelector('#modalOpenCameraBtn:visible');
        await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('refus', 'NotAllowedError')); });
        const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.locator('#modalOpenCameraBtn').click()]);
        ok(!!chooser && await page.locator('.pv').count() === 0, 'Caméra refusée : appareil photo natif');

        assert.deepEqual(echanges.erreurs, []); checks++;
    } finally { await browser.close(); }

    /* ── Caméra sombre : le contrôle juste après la photo ──────────────────────────────────────────── */
    ({ browser, ctx, page, echanges } = await navigateur(SOMBRE));
    try {
        await page.goto(URL_QC);
        await page.waitForSelector('#modalOpenCameraBtn:visible');
        await ouvrir(page);
        await capteur(page, 10, 0);
        await etat(page, 'ko');
        await page.waitForFunction(() => /Trop sombre/.test(document.querySelector('.pv-texte').textContent));
        await page.waitForTimeout(1600);
        ok(await page.locator('.pv-apres').isHidden(), 'Trop sombre : rouge, pas de photo automatique');
        await page.locator('[data-pv="photo"]').click();
        await page.waitForSelector('.pv-apres:not([hidden])');
        ok((await texte(page, '.pv-verdict b')) === 'Photo floue', 'Juste après la photo : floue');
        await page.locator('[data-pv="reprendre"]').click();
        ok(await page.locator('.pv-apres').isHidden() && await page.locator('.pv').count() === 1, 'Reprendre : retour au viseur');
        await page.locator('[data-pv="photo"]').click();
        await page.waitForSelector('.pv-apres:not([hidden])');
        await page.locator('[data-pv="garder"]').click();
        await page.waitForSelector('.pv', { state: 'detached' });
        const corps = await confirmer(page, echanges);
        ok(champ(corps, 'note') === 'Photo hors conditions du viseur (floue, sombre)', 'Gardée quand même : marquée floue et sombre');
        assert.deepEqual(echanges.erreurs, []); checks++;
    } finally { await browser.close(); }

    console.log(`Viseur photo (navigateur) : ${checks} vérifications PASS (mesures, voyant, consignes, photo auto, modèle et éditeur, plan seul, produit à plat, refus, caméra refusée).`);
})().catch(e => { console.error(e); process.exit(1); });
