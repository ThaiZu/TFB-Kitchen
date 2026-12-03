/*
 * Le viseur des photos de contrôle qualité (03/12/2026) — voir docs/photo-viseur.md.
 *
 * Sam : « que la photo se fasse toujours de face, dans le même angle », « visible directement à l'écran avec un
 * voyant rouge ou vert et des signalétiques pour guider ». Décisions du même jour : le rouge ne bloque pas (la photo
 * part, marquée « hors conditions » dans la note), la photo se prend seule quand tout est vert.
 *
 * Ce que fait le viseur :
 *   - l'image de la caméra en plein écran, non coupée, et la photo en 1920 px (l'ancien aperçu coupait à 220 px) ;
 *   - le voyant : vert quand la tablette est sous l'angle du modèle (± la tolérance du viseur), rouge sinon, gris
 *     quand la tablette n'a pas de capteur ; le bord de l'écran prend la même couleur ;
 *   - les signes : le niveau (une ligne qui tourne avec la tablette), la jauge de visée (plus haut, plus bas), la
 *     bulle pour un produit photographié à plat, une consigne en une ligne avec sa flèche ;
 *   - le calque du modèle (la photo modèle en transparence) et son plan (les lignes et zones tracées à l'éditeur) ;
 *   - la photo automatique après 1,2 s de vert immobile, un anneau qui se remplit autour du déclencheur ;
 *   - juste après la photo : floue, trop sombre ou reflet → « Reprendre » ou « Garder quand même ».
 *
 * Le modèle : la photo, l'angle de la tablette au moment de la prise, le plan. TF Buddy le sert sur la tâche
 * (`photo_guide`) quand il aura la route ; en attendant la tablette le garde elle-même (localStorage, par magasin et
 * par tâche). Le plus récent des deux l'emporte.
 *
 * PhotoViseur.ouvrir({ guide, shopId, taskId, taskName, root, t, onPhoto(file, info), onFallback(), onClose() })
 */
(function () {
    'use strict';

    const AUTO_MS = 1200;            // durée de vert immobile avant la photo automatique
    const MAX_COTE = 1920;           // la photo envoyée : 1920 px sur le grand côté
    const MODELE_LOCAL = 1280;       // le modèle gardé dans la tablette : plus petit, la place y est comptée
    const SANS_CAPTEUR_MS = 1500;    // sans mesure d'angle passé ce délai, la tablette n'a pas de capteur
    const SEUILS = { nettete: 200, sombre: 50, reflet: 0.08 };

    /* ── Les mesures ───────────────────────────────────────────────────────────────────────────────────── */

    /**
     * L'angle de la tablette, d'après deviceorientation (β, γ) et la rotation de l'écran.
     * tilt : 0 caméra à l'horizontale, 90 caméra vers le sol (tablette à plat, écran au ciel).
     * roll : la rotation de la tablette dans le plan de l'écran, 0 quand l'image est droite.
     * sx, sy : la verticale vue dans le plan de l'écran (pour la bulle).
     */
    function orientation(beta, gamma, angleEcran) {
        const r = Math.PI / 180, b = beta * r, g = gamma * r, th = (angleEcran || 0) * r;
        const ux = -Math.sin(g) * Math.cos(b), uy = Math.sin(b), uz = Math.cos(g) * Math.cos(b);
        const sx = ux * Math.cos(th) - uy * Math.sin(th), sy = ux * Math.sin(th) + uy * Math.cos(th);
        return { tilt: Math.asin(Math.max(-1, Math.min(1, uz))) / r, roll: Math.atan2(sx, sy) / r, sx, sy };
    }

    const ecart = d => ((d + 540) % 360) - 180;

    /** Luminosité moyenne, part de pixels brûlés, netteté (variance du laplacien ramenée à une luminosité de 110). */
    function mesurerImage(source, sw, sh) {
        const w = 160, h = Math.max(1, Math.round(160 * sh / sw));
        const cv = mesurerImage.cv || (mesurerImage.cv = document.createElement('canvas'));
        cv.width = w; cv.height = h;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(source, 0, 0, w, h);
        const d = ctx.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
        let somme = 0, brules = 0;
        for (let i = 0, j = 0; i < g.length; i++, j += 4) {
            const v = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
            g[i] = v; somme += v; if (v >= 250) brules++;
        }
        const moyenne = somme / g.length;
        let n = 0, m = 0, m2 = 0;
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
            const i = y * w + x, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
            n++; m += l; m2 += l * l;
        }
        const variance = n ? m2 / n - (m / n) * (m / n) : 0;
        return { moyenne, brule: brules / g.length, nettete: variance * Math.pow(110 / Math.max(moyenne, 20), 2) };
    }

    function defautsImage(q) {
        const r = [];
        if (q.nettete < SEUILS.nettete) r.push('floue');
        if (q.moyenne < SEUILS.sombre) r.push('sombre');
        if (q.brule > SEUILS.reflet) r.push('reflet');
        return r;
    }

    /* ── Le modèle gardé par la tablette ───────────────────────────────────────────────────────────────── */

    const cle = (shop, task) => 'kitchen.photoGuide.' + shop + '.' + task;

    function lireLocal(shop, task) {
        try { const v = JSON.parse(localStorage.getItem(cle(shop, task)) || 'null'); return v && v.photo ? v : null; }
        catch (e) { return null; }
    }

    function ecrireLocal(shop, task, modele) {
        try { localStorage.setItem(cle(shop, task), JSON.stringify(modele)); return true; }
        catch (e) { return false; }
    }

    /** Le modèle à suivre : celui du serveur ou celui de la tablette, le plus récent des deux. */
    function choisirModele(guide, shop, task) {
        const s = guide && guide.model ? { photo: guide.model.photo_url, tilt: guide.model.tilt, roll: guide.model.roll, plan: guide.model.plan, updated_at: guide.model.updated_at, source: 'serveur' } : null;
        const l = lireLocal(shop, task);
        if (l) l.source = 'tablette';
        if (s && l) return Date.parse(l.updated_at || 0) > Date.parse(s.updated_at || 0) ? l : s;
        return s || l;
    }

    /* ── Le viseur ─────────────────────────────────────────────────────────────────────────────────────── */

    let ouvert = null;

    function ouvrir(o) {
        if (ouvert) return ouvert;
        const t = o.t || {};
        const guide = o.guide || { type: 'comptoir', tolerance: 3 };
        const tol = Number(guide.tolerance) || 3;
        demanderCapteurs();   // iOS : à demander dans le geste même, avant tout await

        let modele = choisirModele(guide, o.shopId, o.taskId);
        // Toujours la photo de la tâche d'abord : sans modèle, le viseur guide quand même (droit, ou à plat) et propose
        // « Prendre le modèle ».
        let mode = 'photo';
        let calque = true, mesure = null, filtre = null, histoire = [], image = { sombre: false, reflet: false };
        let etat = 'neutre', raisons = [], vertDepuis = null, autoFait = false, occupe = false;
        let flux = null, boucle = 0, minuterie = 0, delaiCapteur = 0, premiereMesure = false, sansCapteur = false;

        const root = document.createElement('div');
        root.className = 'pv';
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-modal', 'true');
        root.innerHTML = `
            <header class="pv-haut">
                <button type="button" class="pv-rond" data-pv="fermer" aria-label="${esc(t.fermer || 'Fermer')}">${ICO.fermer}</button>
                <div class="pv-titre"><b></b><span></span></div>
                <div class="pv-voyant" role="status" aria-live="polite"><i></i><span></span></div>
            </header>
            <div class="pv-scene">
                <video class="pv-video" playsinline autoplay muted></video>
                <div class="pv-cadre">
                    <img class="pv-calque" alt="">
                    <svg class="pv-plan" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"></svg>
                    <div class="pv-defaut"></div>
                </div>
                <div class="pv-niveau" aria-hidden="true"><i class="pv-repere"></i><i class="pv-ligne"></i><i class="pv-repere"></i></div>
                <div class="pv-jauge" aria-hidden="true"><i class="pv-cible"></i><i class="pv-curseur"></i></div>
                <div class="pv-bulle" aria-hidden="true"><i class="pv-tol"></i><i class="pv-goutte"></i></div>
                <div class="pv-message" hidden></div>
                <div class="pv-consigne"><span class="pv-ico"></span><span class="pv-texte"></span></div>
            </div>
            <footer class="pv-bas">
                <div class="pv-cote">
                    <button type="button" class="pv-txt" data-pv="calque" aria-pressed="true">${ICO.calque}<span>${esc(t.calque || 'Calque')}</span></button>
                    <button type="button" class="pv-txt" data-pv="retour-photo" hidden>${ICO.retour}<span>${esc(t.annuler || 'Annuler')}</span></button>
                </div>
                <button type="button" class="pv-declencheur" data-pv="photo" aria-label="${esc(t.declencher || 'Prendre la photo')}">
                    <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="pv-anneau" cx="50" cy="50" r="46" pathLength="100"/></svg>
                </button>
                <div class="pv-cote pv-droite">
                    <button type="button" class="pv-txt" data-pv="modele">${ICO.modele}<span>${esc(t.modele || 'Modèle')}</span></button>
                </div>
            </footer>
            <div class="pv-feuille" hidden>
                <button type="button" data-pv="modifier-plan">${esc(t.modifier_plan || 'Modifier le plan')}</button>
                <button type="button" data-pv="refaire">${esc(t.refaire_modele || 'Refaire le modèle')}</button>
                <button type="button" data-pv="fermer-feuille">${esc(t.annuler || 'Annuler')}</button>
            </div>
            <div class="pv-apres" hidden>
                <img alt="">
                <div class="pv-verdict"><b></b><span></span></div>
                <div class="pv-choix">
                    <button type="button" class="pv-btn pv-primaire" data-pv="reprendre">${esc(t.reprendre || 'Reprendre')}</button>
                    <button type="button" class="pv-btn" data-pv="garder">${esc(t.garder || 'Garder quand même')}</button>
                </div>
            </div>`;
        document.body.append(root);
        document.documentElement.classList.add('pv-ouvert');

        const $ = s => root.querySelector(s);
        const video = $('.pv-video'), scene = $('.pv-scene'), cadre = $('.pv-cadre'), calqueImg = $('.pv-calque'), planSvg = $('.pv-plan');
        const anneau = $('.pv-anneau');

        /* La caméra : la caméra arrière, en 1920 px si elle les a. Refusée ou absente : l'appareil photo natif. */
        (async () => {
            try {
                if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('getUserMedia');
                flux = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } },
                    audio: false,
                });
                if (!ouvert) { flux.getTracks().forEach(tr => tr.stop()); return; }
                video.srcObject = flux;
                video.addEventListener('loadedmetadata', placer);
            } catch (e) {
                fermer();
                o.onFallback && o.onFallback();
            }
        })();

        /* Les capteurs. */
        const surOrientation = ev => {
            if (ev.beta == null || ev.gamma == null) return;
            premiereMesure = true;
            const angleEcran = (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (window.orientation || 0);
            const m = orientation(ev.beta, ev.gamma, angleEcran);
            // Lissage léger : la main tremble, le voyant ne doit pas clignoter.
            filtre = filtre ? { sx: filtre.sx * 0.7 + m.sx * 0.3, sy: filtre.sy * 0.7 + m.sy * 0.3, tilt: filtre.tilt * 0.7 + m.tilt * 0.3 } : m;
            mesure = { tilt: filtre.tilt, roll: Math.atan2(filtre.sx, filtre.sy) * 180 / Math.PI, sx: filtre.sx, sy: filtre.sy };
            const now = performance.now();
            histoire.push([now, mesure.tilt, mesure.roll]);
            while (histoire.length && now - histoire[0][0] > 600) histoire.shift();
        };
        // On écoute toujours : la permission ne sert qu'à débloquer iOS, et un refus ne fait que laisser le voyant gris.
        window.addEventListener('deviceorientation', surOrientation);
        delaiCapteur = setTimeout(() => { if (!premiereMesure) sansCapteur = true; }, SANS_CAPTEUR_MS);

        /* La lumière, quatre fois par seconde, sur l'image en direct. */
        minuterie = setInterval(() => {
            if (!video.videoWidth || occupe) return;
            try {
                const q = mesurerImage(video, video.videoWidth, video.videoHeight);
                image = { sombre: q.moyenne < SEUILS.sombre, reflet: q.brule > SEUILS.reflet };
            } catch (e) { /* image pas encore prête */ }
        }, 250);

        function stable() {
            if (histoire.length < 3) return false;
            const ts = histoire.map(h => h[1]), rs = histoire.map(h => h[2]);
            return Math.max(...ts) - Math.min(...ts) < 1.2 && Math.max(...rs) - Math.min(...rs) < 1.5;
        }

        /** La cible : l'angle du modèle ; à plat pour un produit pris de dessus ; droite seulement sans modèle. */
        function cible() {
            const enModele = mode === 'modele';
            const plat = guide.type === 'produit' && (enModele || modele == null || modele.tilt == null || modele.tilt >= 70);
            if (plat) return { plat: true, tol };
            if (enModele || !modele || modele.tilt == null) return { plat: false, tilt: null, roll: 0, tol: enModele ? Math.min(tol, 2) : tol };
            return { plat: false, tilt: modele.tilt, roll: modele.roll == null ? 0 : modele.roll, tol };
        }

        function evaluer() {
            const c = cible(), r = [];
            if (mesure) {
                if (c.plat) {
                    const d = 90 - mesure.tilt;
                    if (d > c.tol) r.push({ k: 'plat', n: d });
                } else {
                    if (c.tilt != null) {
                        const d = mesure.tilt - c.tilt;
                        if (Math.abs(d) > c.tol) r.push({ k: d > 0 ? 'plus_haut' : 'plus_bas', n: Math.abs(d) });
                    }
                    const dr = ecart(mesure.roll - c.roll);
                    if (Math.abs(dr) > c.tol) r.push({ k: 'redresser', n: Math.abs(dr), sens: dr > 0 ? 1 : -1 });
                }
            }
            if (image.sombre) r.push({ k: 'sombre' });
            raisons = r;
            etat = !mesure && sansCapteur ? 'neutre' : !mesure ? 'attente' : r.length ? 'ko' : 'ok';
            return c;
        }

        function afficher(c) {
            const ok = etat === 'ok';
            root.dataset.etat = etat;
            root.dataset.mode = mode;
            $('.pv-titre b').textContent = mode === 'modele' ? (t.titre_modele || 'Nouveau modèle') : (o.taskName || '');
            $('.pv-titre span').textContent = mode === 'modele' ? (o.taskName || '') : (guide.checklist || '');
            $('.pv-voyant span').textContent = etat === 'ok' ? (t.voyant_ok || 'C\'est bon') : etat === 'ko' ? (t.voyant_ko || 'Pas encore') : etat === 'neutre' ? (t.voyant_neutre || 'Angle non mesuré') : '';

            // La consigne : la première chose à corriger, en une ligne, avec sa flèche.
            let ico = '', txt = '';
            const r0 = raisons[0], deg = r0 && r0.n != null ? Math.round(r0.n) + '°' : '';
            if (r0) {
                ico = r0.k === 'redresser' ? (r0.sens > 0 ? ICO.horaire : ICO.antihoraire) : r0.k === 'plus_haut' ? ICO.haut : r0.k === 'plus_bas' ? ICO.bas : r0.k === 'plat' ? ICO.plat : ICO.lumiere;
                txt = (t[r0.k] || r0.k).replace('{n}', deg);
            } else if (etat === 'neutre') {
                ico = ICO.calque; txt = t.sans_capteur || 'Pas de capteur d\'angle : calez l\'image sur le modèle';
            } else if (etat === 'ok') {
                if (mode === 'modele') { ico = ICO.ok; txt = t.consigne_modele || 'De face, tablette droite'; }
                else if (!stable()) { ico = ICO.main; txt = t.immobile || 'Tenez immobile'; }
                else if (image.reflet) { ico = ICO.lumiere; txt = t.reflet || 'Reflet : décalez-vous un peu'; }
                else { ico = ICO.ok; txt = t.ne_bougez_plus || 'Ne bougez plus'; }
            }
            $('.pv-ico').innerHTML = ico;
            $('.pv-texte').textContent = txt;
            $('.pv-consigne').hidden = !txt;

            // Le niveau : la ligne tourne de l'écart ; alignée, elle rejoint les deux repères fixes.
            const niveau = $('.pv-niveau');
            niveau.hidden = c.plat || !mesure;
            if (mesure && !c.plat) $('.pv-ligne').style.transform = `rotate(${ecart(mesure.roll - c.roll).toFixed(1)}deg)`;

            // La jauge de visée : le curseur sous le repère = viser plus haut.
            const jauge = $('.pv-jauge');
            jauge.hidden = c.plat || c.tilt == null || !mesure;
            if (!jauge.hidden) {
                const d = Math.max(-1, Math.min(1, (mesure.tilt - c.tilt) / (4 * c.tol)));
                $('.pv-curseur').style.top = (50 + d * 45) + '%';
            }

            // La bulle, pour un produit pris de dessus : elle monte du côté haut de la tablette.
            const bulle = $('.pv-bulle');
            bulle.hidden = !c.plat;
            if (c.plat) {
                const R = bulle.clientWidth / 2 || 1, k = (R * 0.32) / Math.sin(c.tol * Math.PI / 180);
                let dx = mesure ? mesure.sx * k : 0, dy = mesure ? -mesure.sy * k : 0;
                const l = Math.hypot(dx, dy), max = R - 14;
                if (l > max) { dx *= max / l; dy *= max / l; }
                $('.pv-goutte').style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
            }

            // La photo automatique : après AUTO_MS de vert immobile, une fois.
            const pret = ok && stable() && mode === 'photo' && !occupe;
            if (pret) {
                vertDepuis = vertDepuis || performance.now();
                const p = Math.min(1, (performance.now() - vertDepuis) / AUTO_MS);
                anneau.style.strokeDasharray = (p * 100).toFixed(1) + ' 100';
                anneau.style.opacity = p > 0 ? '1' : '0';
                if (p >= 1 && !autoFait) { autoFait = true; capturer('auto'); }
            } else {
                vertDepuis = null;
                anneau.style.strokeDasharray = '0 100';
                anneau.style.opacity = '0';   // à 0, le bout rond du trait ferait un point
                if (etat !== 'ok') autoFait = false;
            }
            $('.pv-declencheur').classList.toggle('pret', ok);

            // Les boutons du bas selon le mode.
            $('[data-pv="calque"]').hidden = mode !== 'photo' || !modele;
            $('[data-pv="calque"]').setAttribute('aria-pressed', String(calque));
            $('[data-pv="retour-photo"]').hidden = mode !== 'modele';
            $('[data-pv="modele"]').hidden = mode !== 'photo';
            $('[data-pv="modele"] span').textContent = modele ? (t.modele || 'Modèle') : (t.prendre_modele || 'Prendre le modèle');
            cadre.classList.toggle('sans-calque', !calque || mode !== 'photo');
        }

        function tour() {
            if (!ouvert) return;
            afficher(evaluer());
            boucle = requestAnimationFrame(tour);
        }

        /** Le cadre du modèle posé sur l'image de la caméra (affichée entière, sans recadrage). */
        function placer() {
            const W = scene.clientWidth, H = scene.clientHeight;
            const vw = video.videoWidth || W, vh = video.videoHeight || H;
            const s = Math.min(W / vw, H / vh), w = vw * s, h = vh * s, x = (W - w) / 2, y = (H - h) / 2;
            let cw = w, ch = h;
            const ratio = calqueImg.naturalWidth && mode === 'photo' ? calqueImg.naturalWidth / calqueImg.naturalHeight : null;
            if (ratio) { if (w / h > ratio) cw = h * ratio; else ch = w / ratio; }
            Object.assign(cadre.style, { left: (x + (w - cw) / 2) + 'px', top: (y + (h - ch) / 2) + 'px', width: cw + 'px', height: ch + 'px' });
        }

        function montrerModele() {
            const p = modele && modele.plan && modele.plan.traits ? modele.plan : { v: 1, traits: [] };
            if (modele && modele.photo) { if (calqueImg.getAttribute('src') !== modele.photo) calqueImg.src = modele.photo; }
            else calqueImg.removeAttribute('src');
            window.PhotoPlan && window.PhotoPlan.dessiner(planSvg, mode === 'photo' ? p : { traits: [] });
            // Sans plan : un repère par défaut, des coins pour un comptoir, un cercle pour un produit.
            $('.pv-defaut').className = 'pv-defaut ' + (p.traits.length && mode === 'photo' ? '' : guide.type === 'produit' ? 'pv-rond-cible' : 'pv-coins');
            placer();
        }
        calqueImg.addEventListener('load', placer);

        function message(txt, ton) {
            const m = $('.pv-message');
            m.textContent = txt; m.dataset.ton = ton || ''; m.hidden = false;
            clearTimeout(message.t);
            message.t = setTimeout(() => { m.hidden = true; }, 3200);
        }

        /* La prise. */
        function capturer(origine) {
            const vw = video.videoWidth, vh = video.videoHeight;
            if (!vw || !vh || occupe) return;
            occupe = true;
            const s = Math.min(1, MAX_COTE / Math.max(vw, vh));
            const cv = document.createElement('canvas');
            cv.width = Math.round(vw * s); cv.height = Math.round(vh * s);
            cv.getContext('2d', { alpha: false }).drawImage(video, 0, 0, cv.width, cv.height);
            const angle = raisons.some(r => r.k !== 'sombre');
            const info = {
                mesure: !!mesure, origine,
                tilt: mesure ? Math.round(mesure.tilt * 10) / 10 : null,
                roll: mesure ? Math.round(mesure.roll * 10) / 10 : null,
                raisons: angle ? ['angle'] : [],
            };
            cv.toBlob(blob => {
                if (!blob || !ouvert) { occupe = false; return; }
                if (mode === 'modele') return editerNouveauModele(cv, blob, info);
                let defauts = [];
                try { defauts = defautsImage(mesurerImage(cv, cv.width, cv.height)); } catch (e) { /* pas d'analyse : on garde */ }
                if (defauts.length) return refuser(cv, blob, info, defauts);
                livrer(blob, info);
            }, 'image/jpeg', 0.88);
        }

        function refuser(cv, blob, info, defauts) {
            const a = $('.pv-apres');
            a.querySelector('img').src = cv.toDataURL('image/jpeg', 0.8);
            a.querySelector('b').textContent = t['titre_' + defauts[0]] || defauts[0];
            a.querySelector('.pv-verdict span').textContent = t['aide_' + defauts[0]] || '';
            a.hidden = false;
            a.querySelector('[data-pv="reprendre"]').focus();
            refuser.en_cours = { blob, info: Object.assign(info, { raisons: info.raisons.concat(defauts) }) };
        }

        function livrer(blob, info) {
            const raisonsUniques = [...new Set(info.raisons)];
            const res = Object.assign({}, info, { raisons: raisonsUniques, horsConditions: info.mesure && raisonsUniques.length > 0 });
            if (!info.mesure && raisonsUniques.length) res.horsConditions = true;
            const file = new File([blob], 'task_photo_' + Date.now() + '.jpg', { type: 'image/jpeg' });
            fermer();
            o.onPhoto && o.onPhoto(file, res);
        }

        /* Le modèle : prise, plan, enregistrement. */
        function editerNouveauModele(cv, blob, info) {
            const img = new Image();
            img.onload = () => {
                window.PhotoPlan.editer({
                    image: img, plan: null, titre: o.taskName, t,
                    onSave: plan => enregistrerModele(cv, blob, info, plan),
                    onCancel: () => { occupe = false; },
                });
            };
            img.src = cv.toDataURL('image/jpeg', 0.9);
        }

        async function envoyer(fd) {
            try {
                const res = await fetch((o.root || '') + '/ajax/checklists/tasks/' + encodeURIComponent(o.taskId) + '/photo-guide', { method: 'POST', body: fd, credentials: 'same-origin' });
                return res.ok ? 'serveur' : res.status === 501 ? 'tablette' : 'erreur';
            } catch (e) { return 'erreur'; }
        }

        async function enregistrerModele(cv, blob, info, plan) {
            const fd = new FormData();
            fd.append('photo', new File([blob], 'modele_' + o.taskId + '.jpg', { type: 'image/jpeg' }));
            fd.append('tilt', info.tilt == null ? '' : String(info.tilt));
            fd.append('roll', info.roll == null ? '' : String(info.roll));
            fd.append('plan', JSON.stringify(plan));
            // Le modèle est gardé dans la tablette quoi qu'il arrive : le viseur marche dès maintenant, ici.
            const s = Math.min(1, MODELE_LOCAL / Math.max(cv.width, cv.height));
            const petit = document.createElement('canvas');
            petit.width = Math.round(cv.width * s); petit.height = Math.round(cv.height * s);
            petit.getContext('2d').drawImage(cv, 0, 0, petit.width, petit.height);
            modele = { photo: petit.toDataURL('image/jpeg', 0.8), tilt: info.tilt, roll: info.roll, plan, updated_at: new Date().toISOString(), source: 'tablette' };
            const garde = ecrireLocal(o.shopId, o.taskId, modele);
            mode = 'photo'; calque = true; occupe = false; autoFait = true;
            montrerModele();
            const ou = await envoyer(fd);
            message(ou === 'serveur' ? (t.enregistre || 'Modèle enregistré') : ou === 'tablette' && garde ? (t.enregistre_local || 'Modèle gardé sur cette tablette') : (t.erreur_modele || 'Le modèle n\'a pas pu être enregistré'), ou === 'erreur' ? 'ko' : 'ok');
        }

        function modifierPlan() {
            if (!modele) return;
            occupe = true;
            const img = new Image(), essayer = cors => {
                if (cors && /^https?:/.test(modele.photo)) img.crossOrigin = 'anonymous'; else img.removeAttribute('crossorigin');
                img.src = modele.photo;
            };
            img.onerror = () => { if (img.crossOrigin) { img.onerror = () => { occupe = false; }; essayer(false); } else occupe = false; };
            img.onload = () => window.PhotoPlan.editer({
                image: img, plan: modele.plan, titre: o.taskName, t,
                onSave: async plan => {
                    modele = Object.assign({}, modele, { plan, updated_at: new Date().toISOString() });
                    const garde = ecrireLocal(o.shopId, o.taskId, modele);
                    occupe = false; autoFait = true;
                    montrerModele();
                    const fd = new FormData();
                    fd.append('plan_only', '1');
                    fd.append('plan', JSON.stringify(plan));
                    const ou = await envoyer(fd);
                    message(ou === 'serveur' ? (t.enregistre || 'Modèle enregistré') : ou === 'tablette' && garde ? (t.enregistre_local || 'Modèle gardé sur cette tablette') : (t.erreur_modele || 'Le modèle n\'a pas pu être enregistré'), ou === 'erreur' ? 'ko' : 'ok');
                },
                onCancel: () => { occupe = false; },
            });
            essayer(true);
        }

        /* Les gestes. */
        root.addEventListener('click', ev => {
            const b = ev.target.closest('[data-pv]');
            if (!b) return;
            const a = b.dataset.pv;
            if (a === 'fermer') { fermer(); o.onClose && o.onClose(); }
            if (a === 'photo') capturer('main');
            if (a === 'calque') { calque = !calque; }
            if (a === 'modele') { if (modele) $('.pv-feuille').hidden = false; else { mode = 'modele'; montrerModele(); } }
            if (a === 'fermer-feuille') $('.pv-feuille').hidden = true;
            if (a === 'refaire') { $('.pv-feuille').hidden = true; mode = 'modele'; montrerModele(); }
            if (a === 'modifier-plan') { $('.pv-feuille').hidden = true; modifierPlan(); }
            if (a === 'retour-photo') { mode = 'photo'; montrerModele(); }
            if (a === 'reprendre') { $('.pv-apres').hidden = true; refuser.en_cours = null; occupe = false; autoFait = false; vertDepuis = null; }
            if (a === 'garder' && refuser.en_cours) { const r = refuser.en_cours; refuser.en_cours = null; livrer(r.blob, r.info); }
        });
        const surTouche = ev => {
            if (ev.key !== 'Escape' || document.querySelector('.pp')) return;
            fermer(); o.onClose && o.onClose();
        };
        document.addEventListener('keydown', surTouche);
        window.addEventListener('resize', placer);

        function fermer() {
            if (!ouvert) return;
            ouvert = null;
            cancelAnimationFrame(boucle);
            clearInterval(minuterie);
            clearTimeout(delaiCapteur);
            window.removeEventListener('deviceorientation', surOrientation);
            window.removeEventListener('resize', placer);
            document.removeEventListener('keydown', surTouche);
            if (flux) flux.getTracks().forEach(tr => tr.stop());
            document.documentElement.classList.remove('pv-ouvert');
            root.remove();
        }

        ouvert = { fermer, root };
        montrerModele();
        if (!modele) message(t.sans_modele || 'Pas encore de modèle pour cette photo', '');
        tour();
        return ouvert;
    }

    /** iOS demande la permission des capteurs, dans le geste de l'utilisateur ; les autres la donnent d'office. */
    function demanderCapteurs() {
        const D = window.DeviceOrientationEvent;
        if (D && typeof D.requestPermission === 'function') {
            try { D.requestPermission().catch(() => {}); } catch (e) { /* refus : voyant gris */ }
        }
    }

    function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

    const I = (d, s) => `<svg width="${s || 26}" height="${s || 26}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const ICO = {
        fermer: I('<path d="M6 6l12 12M18 6 6 18"/>', 22),
        haut: I('<path d="M12 20V5M6 11l6-6 6 6"/>'),
        bas: I('<path d="M12 4v15M6 13l6 6 6-6"/>'),
        horaire: I('<path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20 3v5h-5"/>'),
        antihoraire: I('<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 3v5h5"/>'),
        plat: I('<rect x="7" y="3" width="10" height="16" rx="2" transform="rotate(28 12 11)"/><path d="M4 21h16"/>'),
        lumiere: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>'),
        main: I('<path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5"/><circle cx="12" cy="12" r="2"/>'),
        ok: I('<path d="M4 12l5 5L20 6"/>'),
        calque: I('<path d="M12 3 2 8l10 5 10-5-10-5z"/><path d="M2 16l10 5 10-5"/>', 22),
        modele: I('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 15h18M8 5v14"/>', 22),
        retour: I('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>', 22),
    };

    window.PhotoViseur = { ouvrir, orientation, mesurerImage, defautsImage, choisirModele, cle, SEUILS };
})();
