/*
 * Le plan d'un modèle photo : le générateur et l'éditeur (03/12/2026).
 *
 * Sam : « un générateur de modèle de blueprint à base de la photo, je mettrai les lignes et frontières avec
 * l'éditeur ». À partir de la photo modèle :
 *   - le générateur en tire une vue « Plan » (les contours, blanc sur bleu) et propose les lignes droites les plus
 *     nettes (bords du comptoir, du plateau, de la vitre) — transformée de Hough sur les contours ;
 *   - l'éditeur laisse tracer des lignes et des zones (les frontières), garder ou non les propositions, déplacer un
 *     point, effacer, revenir en arrière. Une ligne presque horizontale ou verticale s'y aimante.
 *
 * Le plan se garde en coordonnées relatives à la photo (0 à 1) : { v: 1, traits: [{ t: 'ligne'|'zone', p: [[x, y], …] }] }.
 * Le viseur (photo-viseur.js) le dessine ensuite sur l'image en direct. Le serveur le borne (PhotoGuideService::plan).
 *
 * PhotoPlan.generer(image)            → { plan: dataURL de la vue Plan, propositions: [[[x,y],[x,y]], …] }
 * PhotoPlan.editer({ image, plan, titre, t, onSave(plan), onCancel() })
 * PhotoPlan.dessiner(svg, plan, couleur) → trace un plan dans un <svg viewBox="0 0 1 1">
 */
(function () {
    'use strict';

    const NS = 'http://www.w3.org/2000/svg';
    const AIMANT = 4;          // degrés : en dessous, une ligne devient horizontale ou verticale
    const PRISE = 26;          // px : distance à laquelle on attrape un point existant

    /* ── Le générateur ─────────────────────────────────────────────────────────────────────────────────── */

    /** Niveaux de gris, flou léger, gradient de Sobel ; renvoie la norme du gradient et les dimensions. */
    const dims = image => [image.naturalWidth || image.videoWidth || image.width, image.naturalHeight || image.videoHeight || image.height];

    function gradients(image, largeur) {
        const [iw, ih] = dims(image);
        const w = largeur, h = Math.max(1, Math.round(largeur * ih / iw));
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(image, 0, 0, w, h);
        const d = ctx.getImageData(0, 0, w, h).data;
        let g = new Float32Array(w * h);
        for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
        // Deux passes de flou boîte 3 × 3 : assez pour éteindre le grain des croissants, pas les bords du comptoir.
        for (let pass = 0; pass < 2; pass++) {
            const o = new Float32Array(w * h);
            for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
                let s = 0;
                for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += g[(y + dy) * w + x + dx];
                o[y * w + x] = s / 9;
            }
            g = o;
        }
        const m = new Float32Array(w * h);
        for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
            const i = y * w + x;
            const gx = g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1];
            const gy = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1];
            m[i] = Math.hypot(gx, gy);
        }
        return { m, w, h };
    }

    function centile(valeurs, p) {
        const echantillon = [];
        for (let i = 0; i < valeurs.length; i += 7) if (valeurs[i] > 0) echantillon.push(valeurs[i]);
        echantillon.sort((a, b) => a - b);
        return echantillon.length ? echantillon[Math.min(echantillon.length - 1, Math.floor(echantillon.length * p))] : 1;
    }

    /** Les segments droits les plus longs du contour (Hough, puis le plus long tronçon continu de chaque droite). */
    function segments(bord, w, h) {
        const diag = Math.ceil(Math.hypot(w, h)), nr = 2 * diag + 1, nt = 180;
        const cos = new Float32Array(nt), sin = new Float32Array(nt);
        for (let t = 0; t < nt; t++) { cos[t] = Math.cos(t * Math.PI / nt); sin[t] = Math.sin(t * Math.PI / nt); }
        const acc = new Uint32Array(nt * nr);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            if (!bord[y * w + x]) continue;
            for (let t = 0; t < nt; t++) acc[t * nr + Math.round(x * cos[t] + y * sin[t]) + diag]++;
        }
        const court = Math.min(w, h), droites = [];
        for (let k = 0; k < 14; k++) {
            let best = 0, bi = -1;
            for (let i = 0; i < acc.length; i++) if (acc[i] > best) { best = acc[i]; bi = i; }
            if (bi < 0 || best < court * 0.22) break;
            const t = Math.floor(bi / nr), r = bi % nr - diag;
            droites.push({ t, r });
            // On éteint le voisinage : une droite vue deux fois ne doit pas être proposée deux fois.
            for (let dt = -7; dt <= 7; dt++) for (let dr = -14; dr <= 14; dr++) {
                const tt = (t + dt + nt) % nt, rr = (dt + t < 0 || dt + t >= nt ? -r : r) + dr + diag;
                if (rr >= 0 && rr < nr) acc[tt * nr + rr] = 0;
            }
        }
        const proche = (x, y) => {
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                const xx = x + dx, yy = y + dy;
                if (xx >= 0 && yy >= 0 && xx < w && yy < h && bord[yy * w + xx]) return true;
            }
            return false;
        };
        const sortie = [];
        for (const { t, r } of droites) {
            const c = cos[t], s = sin[t];
            // Un point de la droite et sa direction ; on la parcourt d'un bord de l'image à l'autre.
            const x0 = r * c, y0 = r * s, dx = -s, dy = c;
            let debut = null, dernier = null, trou = 0, meilleur = null;
            for (let u = -diag; u <= diag; u++) {
                const x = Math.round(x0 + u * dx), y = Math.round(y0 + u * dy);
                if (x < 0 || y < 0 || x >= w || y >= h) continue;
                if (proche(x, y)) {
                    if (!debut) debut = [x, y];
                    dernier = [x, y]; trou = 0;
                } else if (debut && ++trou > 10) {
                    if (!meilleur || Math.hypot(dernier[0] - debut[0], dernier[1] - debut[1]) > meilleur.l) meilleur = { a: debut, b: dernier, l: Math.hypot(dernier[0] - debut[0], dernier[1] - debut[1]) };
                    debut = null; trou = 0;
                }
            }
            if (debut && (!meilleur || Math.hypot(dernier[0] - debut[0], dernier[1] - debut[1]) > meilleur.l)) meilleur = { a: debut, b: dernier, l: Math.hypot(dernier[0] - debut[0], dernier[1] - debut[1]) };
            if (meilleur && meilleur.l >= court * 0.2) sortie.push(meilleur);
        }
        sortie.sort((a, b) => b.l - a.l);
        // Le bord de la photo n'est pas un repère : une ligne collée au bord (bandes noires, coin redressé) est écartée.
        const colle = (s, k, n) => (s.a[k] < n * 0.03 && s.b[k] < n * 0.03) || (s.a[k] > n * 0.97 && s.b[k] > n * 0.97);
        return sortie.filter(s => !colle(s, 0, w) && !colle(s, 1, h)).slice(0, 8)
            .map(s => [[s.a[0] / w, s.a[1] / h], [s.b[0] / w, s.b[1] / h]].map(p => p.map(v => Math.round(v * 1e4) / 1e4)));
    }

    function generer(image) {
        const { m, w, h } = gradients(image, 480);
        const seuil = centile(m, 0.88);
        const bord = new Uint8Array(w * h);
        for (let i = 0; i < m.length; i++) bord[i] = m[i] >= seuil ? 1 : 0;
        // La vue Plan : fond bleu, contours blancs d'autant plus francs que le bord est net.
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        const ctx = cv.getContext('2d');
        const img = ctx.createImageData(w, h), px = img.data, haut = centile(m, 0.985) || 1;
        for (let i = 0, j = 0; i < m.length; i++, j += 4) {
            const a = Math.min(1, Math.max(0, (m[i] - seuil * 0.6) / (haut - seuil * 0.6)));
            px[j] = 18 + (255 - 18) * a; px[j + 1] = 58 + (255 - 58) * a; px[j + 2] = 92 + (255 - 92) * a; px[j + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
        // Le quadrillage léger d'un plan, pour que la vue se lise comme telle.
        ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 1;
        for (let x = 0; x <= w; x += w / 12) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
        for (let y = 0; y <= h; y += w / 12) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
        return { plan: cv.toDataURL('image/jpeg', 0.85), propositions: segments(bord, w, h) };
    }

    /* ── Le dessin d'un plan (partagé avec le viseur) ──────────────────────────────────────────────────── */

    function el(nom, attrs) {
        const e = document.createElementNS(NS, nom);
        for (const k in attrs) e.setAttribute(k, attrs[k]);
        return e;
    }

    function dessiner(svg, plan, couleur) {
        svg.querySelectorAll('[data-trait]').forEach(n => n.remove());
        ((plan && plan.traits) || []).forEach((tr, i) => {
            const pts = tr.p.map(p => p.join(',')).join(' ');
            const ombre = el(tr.t === 'ligne' ? 'polyline' : 'polygon', { points: pts, class: 'pp-ombre', 'data-trait': i });
            const trait = el(tr.t === 'ligne' ? 'polyline' : 'polygon', { points: pts, class: tr.t === 'ligne' ? 'pp-ligne' : 'pp-zone', 'data-trait': i });
            if (couleur) trait.style.stroke = couleur;
            svg.append(ombre, trait);
        });
    }

    /* ── L'éditeur ─────────────────────────────────────────────────────────────────────────────────────── */

    function editer(o) {
        const t = o.t || {};
        const image = o.image;
        // Une photo servie d'un autre domaine sans CORS ne se lit pas pixel à pixel : l'éditeur reste utilisable,
        // sans vue Plan ni propositions.
        let gen;
        try { gen = generer(image); } catch (e) { gen = { plan: null, propositions: [] }; }
        let plan = JSON.parse(JSON.stringify(o.plan && o.plan.traits ? o.plan : { v: 1, traits: [] }));
        let propositions = gen.propositions.filter(p => !plan.traits.some(tr => tr.t === 'ligne' && memeLigne(tr.p, p)));
        let outil = 'ligne', vue = 'photo', geste = null;
        const pile = [];

        const root = document.createElement('div');
        root.className = 'pp';
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-modal', 'true');
        root.innerHTML = `
            <header class="pp-haut">
                <button type="button" class="pp-btn pp-annuler" data-pp="annuler">${esc(t.annuler || 'Annuler')}</button>
                <div class="pp-titre"><b>${esc(t.plan_titre || 'Plan du modèle')}</b><span>${esc(o.titre || '')}</span></div>
                <button type="button" class="pp-btn pp-primaire" data-pp="enregistrer">${esc(t.enregistrer || 'Enregistrer')}</button>
            </header>
            <p class="pp-aide">${esc(t.aide_editeur || '')}</p>
            <div class="pp-scene"><div class="pp-cadre">
                <img class="pp-fond" alt="">
                <svg class="pp-svg" viewBox="0 0 1 1" preserveAspectRatio="none"></svg>
            </div></div>
            <footer class="pp-bas">
                <div class="pp-groupe" role="group">
                    <button type="button" class="pp-outil" data-outil="ligne">${ICO.ligne}<span>${esc(t.outil_ligne || 'Ligne')}</span></button>
                    <button type="button" class="pp-outil" data-outil="zone">${ICO.zone}<span>${esc(t.outil_zone || 'Zone')}</span></button>
                    <button type="button" class="pp-outil" data-outil="effacer">${ICO.effacer}<span>${esc(t.outil_effacer || 'Effacer')}</span></button>
                    <button type="button" class="pp-outil" data-pp="retour">${ICO.retour}<span>${esc(t.outil_annuler || 'Retour')}</span></button>
                </div>
                <div class="pp-groupe">
                    <button type="button" class="pp-outil" data-pp="garder">${ICO.garder}<span class="pp-nb"></span></button>
                    <button type="button" class="pp-outil" data-pp="vue">${ICO.vue}<span class="pp-vue"></span></button>
                </div>
            </footer>`;
        document.body.append(root);
        document.documentElement.classList.add('pp-ouvert');

        const fond = root.querySelector('.pp-fond'), svg = root.querySelector('.pp-svg'), cadre = root.querySelector('.pp-cadre'), scene = root.querySelector('.pp-scene');
        const photoUrl = image.src;
        const [iw, ih] = dims(image);

        function placer() {
            const W = scene.clientWidth, H = scene.clientHeight, s = Math.min(W / iw, H / ih);
            const w = iw * s, h = ih * s;
            Object.assign(cadre.style, { width: w + 'px', height: h + 'px', left: (W - w) / 2 + 'px', top: (H - h) / 2 + 'px' });
        }

        function rendre() {
            const voulu = vue === 'plan' && gen.plan ? gen.plan : photoUrl;
            if (fond.getAttribute('src') !== voulu) fond.src = voulu;
            root.querySelector('.pp-vue').textContent = vue === 'plan' ? (t.vue_photo || 'Photo') : (t.vue_plan || 'Plan');
            root.querySelector('[data-pp="vue"]').hidden = !gen.plan;
            root.querySelectorAll('[data-outil]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.outil === outil)));
            const nb = root.querySelector('.pp-nb');
            nb.textContent = (t.garder_propositions || 'Garder les {n} lignes proposées').replace('{n}', propositions.length);
            nb.closest('button').hidden = propositions.length === 0;
            dessiner(svg, plan);
            svg.querySelectorAll('[data-prop],[data-poignee]').forEach(n => n.remove());
            const pts = p => p.map(q => q.join(',')).join(' ');
            // Une ligne fine ne se touche pas au doigt : chaque trait touchable a sous lui une bande invisible large.
            if (outil === 'effacer') plan.traits.forEach((tr, i) => svg.append(el(tr.t === 'ligne' ? 'polyline' : 'polygon', { points: pts(tr.p), class: 'pp-touche' + (tr.t === 'zone' ? ' pp-touche-zone' : ''), 'data-trait': i })));
            propositions.forEach((p, i) => svg.append(el('polyline', { points: pts(p), class: 'pp-prop', 'data-prop': i }), el('polyline', { points: pts(p), class: 'pp-touche', 'data-prop': i })));
            // Les poignées : un trait de longueur nulle à bout rond reste un rond, même dans un repère étiré.
            if (outil !== 'effacer') plan.traits.forEach((tr, i) => tr.p.forEach((p, j) => svg.append(el('line', { x1: p[0], y1: p[1], x2: p[0], y2: p[1], class: 'pp-poignee', 'data-poignee': i + ':' + j }))));
        }

        function memoriser() { pile.push(JSON.stringify({ plan, propositions })); if (pile.length > 60) pile.shift(); }

        function point(ev) {
            const r = cadre.getBoundingClientRect();
            return [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))];
        }

        function aimanter(a, b) {
            const r = cadre.getBoundingClientRect();
            const dx = (b[0] - a[0]) * r.width, dy = (b[1] - a[1]) * r.height;
            const ang = Math.abs(Math.atan2(dy, dx) * 180 / Math.PI);
            if (ang < AIMANT || ang > 180 - AIMANT) return [b[0], a[1]];
            if (Math.abs(ang - 90) < AIMANT) return [a[0], b[1]];
            return b;
        }

        function poigneeSous(ev) {
            const r = cadre.getBoundingClientRect();
            let best = null, bd = PRISE;
            plan.traits.forEach((tr, i) => tr.p.forEach((p, j) => {
                const d = Math.hypot(p[0] * r.width + r.left - ev.clientX, p[1] * r.height + r.top - ev.clientY);
                if (d < bd) { bd = d; best = [i, j]; }
            }));
            return best;
        }

        svg.addEventListener('pointerdown', ev => {
            ev.preventDefault();
            const prop = ev.target.closest('[data-prop]');
            if (prop) {
                memoriser();
                const p = propositions.splice(+prop.dataset.prop, 1)[0];
                plan.traits.push({ t: 'ligne', p });
                rendre();
                return;
            }
            if (outil === 'effacer') {
                const tr = ev.target.closest('[data-trait]');
                if (tr) { memoriser(); plan.traits.splice(+tr.dataset.trait, 1); rendre(); }
                return;
            }
            svg.setPointerCapture(ev.pointerId);
            const prise = poigneeSous(ev);
            memoriser();
            if (prise) { geste = { type: 'deplacer', i: prise[0], j: prise[1] }; return; }
            const a = point(ev);
            if (outil === 'ligne') { plan.traits.push({ t: 'ligne', p: [a, a.slice()] }); geste = { type: 'ligne', i: plan.traits.length - 1, a }; }
            else { plan.traits.push({ t: 'zone', p: [a, a.slice(), a.slice(), a.slice()] }); geste = { type: 'zone', i: plan.traits.length - 1, a }; }
            rendre();
        });
        svg.addEventListener('pointermove', ev => {
            if (!geste) return;
            const b = point(ev), tr = plan.traits[geste.i];
            if (geste.type === 'deplacer') {
                const autre = tr.t === 'ligne' ? tr.p[1 - geste.j] : null;
                tr.p[geste.j] = autre ? aimanter(autre, b) : b;
            } else if (geste.type === 'ligne') {
                tr.p[1] = aimanter(geste.a, b);
            } else {
                const a = geste.a;
                tr.p = [a, [b[0], a[1]], b, [a[0], b[1]]];
            }
            rendre();
        });
        const finir = () => {
            if (!geste) return;
            const tr = plan.traits[geste.i];
            // Un toucher sans glisser ne trace rien : on retire le trait vide plutôt que de garder un point.
            if (geste.type !== 'deplacer') {
                const xs = tr.p.map(p => p[0]), ys = tr.p.map(p => p[1]);
                if (Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys) < 0.02) { plan.traits.splice(geste.i, 1); pile.pop(); }
            }
            geste = null;
            rendre();
        };
        svg.addEventListener('pointerup', finir);
        svg.addEventListener('pointercancel', finir);

        root.addEventListener('click', ev => {
            const b = ev.target.closest('button');
            if (!b) return;
            if (b.dataset.outil) { outil = b.dataset.outil; rendre(); return; }
            const a = b.dataset.pp;
            if (a === 'retour' && pile.length) { const s = JSON.parse(pile.pop()); plan = s.plan; propositions = s.propositions; rendre(); }
            if (a === 'garder') { memoriser(); propositions.forEach(p => plan.traits.push({ t: 'ligne', p })); propositions = []; rendre(); }
            if (a === 'vue') { vue = vue === 'plan' ? 'photo' : 'plan'; rendre(); }
            if (a === 'annuler') { fermer(); o.onCancel && o.onCancel(); }
            if (a === 'enregistrer') { fermer(); o.onSave && o.onSave({ v: 1, traits: plan.traits }); }
        });

        function fermer() {
            window.removeEventListener('resize', placer);
            document.documentElement.classList.remove('pp-ouvert');
            root.remove();
        }

        window.addEventListener('resize', placer);
        placer();
        rendre();
        return { fermer, root };
    }

    function memeLigne(a, b) {
        const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
        return Math.min(d(a[0], b[0]) + d(a[1], b[1]), d(a[0], b[1]) + d(a[1], b[0])) < 0.03;
    }

    function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

    const I = d => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const ICO = {
        ligne: I('<path d="M4 20 20 4"/><circle cx="4" cy="20" r="2"/><circle cx="20" cy="4" r="2"/>'),
        zone: I('<path d="M4 6h16v12H4z" stroke-dasharray="3 3"/>'),
        effacer: I('<path d="M20 20H9l-5-5 10-10 7 7-6 6"/><path d="M9 20l-5-5"/>'),
        retour: I('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'),
        garder: I('<path d="M4 12l5 5L20 6"/>'),
        vue: I('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 3v18"/>'),
    };

    window.PhotoPlan = { generer, editer, dessiner };
})();
