{
const I = (n, s) => `<svg class="i" viewBox="0 0 24 24" ${s ? `style="width:${s}px;height:${s}px"` : ''} aria-hidden="true">${ICONS[n] || ICONS['circle-alert']}</svg>`;
const IMG = '../../../public/assets/webshop-product-images/';
const LOGO = '../../../public/assets/brand/logo.png';
const screen = new URLSearchParams(location.search).get('s') || 'accueil';

const top = () => `<header class="top"><div class="top-in">
  <a class="brand"><img src="${LOGO}" alt="L'Atelier"><span>Cuisine</span></a>
  <button class="ctl tab-only"><span class="k">Atelier</span> Tous ${I('chevron-down', 18)}</button>
  <button class="ctl" aria-label="Employé : Nathan Colin"><span class="ini">NC</span><span class="tab-only">Nathan Colin</span>${I('chevron-down', 18)}</button>
  <button class="iconbtn" aria-label="Menu">${I('menu')}</button>
</div></header>`;

const TABS_T = [['home', 'Accueil', 'accueil'], ['list-checks', 'Journée', 'journee'], ['notebook', 'Fiches', 'fiches'], ['clipboard-check', 'Checklists', 'checklists'], ['receipt', 'Commandes', 'commandes', 4], ['package', 'Livraisons', 'livraisons']];
const TABS_M = [['home', 'Accueil', 'accueil'], ['list-checks', 'Journée', 'journee'], ['clipboard-check', 'Checklists', 'checklists'], ['receipt', 'Commandes', 'commandes', 4], ['menu', 'Plus', 'plus']];
const tabs = (active) => {
  const mk = (list, cls) => `<nav class="tabs ${cls}" aria-label="Navigation"><div class="tabs-in">${list.map(([ic, l, k, n]) =>
    `<a class="tab ${k === active ? 'on' : ''}"><span class="ic">${I(ic)}${n ? `<span class="cnt">${n}</span>` : ''}</span><span>${l}</span></a>`).join('')}</div></nav>`;
  return mk(TABS_T, 'tab-only') + mk(TABS_M, 'mob');
};
const page = (active, body, extra = '') => `<div class="app">${top()}<main>${body}</main>${extra}${tabs(active)}</div>`;

/* ── 1. Accueil ───────────────────────────────────────── */
/* Aucune nouvelle API (voir audit/api-m.md) : nom du poste (cookie signé), magasin (GET /devices/me, name), journée (GET /shops/{id}/production-day : status, products),
   ouverture (GET /public/shops : opening_hours), checklists (GET /consultant/shops/{id}/checklists : name, execution_time, tasks_done, tasks_total),
   commandes (GET /ajax/orders/pending-count et GET /shops/{id}/client-orders?pending_only=1 : pick_up_datetime, client), fiches (GET /shops/{id}/products/available). */
const SHOP_M = 'L’Atelier — Bruxelles Centre';
const accueil = (act = 'accueil') => page(act, `
<div class="head"><div class="grow"><h1>Bonjour Nathan Colin</h1><p>Jeudi 3 décembre, ${SHOP_M}</p></div></div>
<div class="g2 m1 home">
  ${[
    ['list-checks', 'Journée de production', '<span class="tag warn">' + I('clock') + 'À ouvrir</span>', '7 produits à confirmer avant l’ouverture de 06:30.', 'Ouvrir la journée', 'p'],
    ['clipboard-check', 'Checklists', '<span class="tag late">' + I('alert-triangle') + '1 en retard</span>', 'Ouverture du magasin, prévue à 06:00 : 1 tâche faite sur 5.', 'Reprendre la checklist', 's'],
    ['receipt', 'Commandes clients', '<span class="tag info">4 en attente</span>', 'Prochaine commande à 09:30 : Claire Dubois.', 'Voir les commandes', 's'],
    ['notebook', 'Fiches de production', '<span class="tag">12 produits</span>', 'Recettes, conservation, réchauffe et étiquettes.', 'Consulter les fiches', 's'],
  ].map(([ic, t, tag, txt, cta, k]) => `<section class="card pad tile">
     <div class="tile-h"><span class="tile-ic">${I(ic, 24)}</span><h2 class="h2">${t}</h2></div>
     <div>${tag}</div><p class="sub tile-t">${txt}</p><button class="btn ${k} w">${cta}</button></section>`).join('')}
</div>
<h2 class="h2 sec">Autres outils</h2>
<div class="g4 tools">${[['package', 'Livraisons'], ['tag', 'Étiquettes'], ['calendar-days', 'Plan de production'], ['layers', 'Inventaire'], ].map(([ic, l]) =>
  `<a class="card tool">${I(ic, 24)}<span>${l}</span></a>`).join('')}</div>`);

/* ── 2. Journée de production ─────────────────────────── */
const PRODUCTS = [
  ['Viennoiserie', [['Croissant au beurre', 'SSL', 14, 'ok'], ['Pain au chocolat', 'SSL', 9, 'ok'], ['Chausson aux pommes', 'SSL', 3, ''], ['Pâte feuilletée', 'MSL', '2,4 kg', '']]],
  ['Pâtisserie', [['Cookie noisette', 'LSL', 18, 'cur'], ['Macaron pistache', 'LSL', 24, ''], ['Tarte citron meringuée', 'MSL', 2, '']]],
];
const LIFE = { SSL: 'Courte', MSL: 'Moyenne', LSL: 'Longue' };
const STEPS = ['Veille', 'Nuit', 'Jour', 'Stock', 'Demain', 'Clôture'];
const journee = () => page('journee', `
<div class="head"><div class="grow"><h1>Journée de production</h1><p>Jeudi 3 décembre, tous les ateliers</p></div>
  <div class="seg modnav tab-only"><a class="on">Journée</a><a>Plan</a><a>Étiquettes</a></div></div>
<ol class="steps g6" aria-label="Étapes de la journée">${STEPS.map((s, i) => `<li class="${i === 0 ? 'on' : ''}"><b>${i + 1}</b><span>${s}</span></li>`).join('')}</ol>
<p class="steptxt"><b>Étape 1 sur 6 : stock de la veille.</b> Confirmez pour chaque produit ce qui reste vendable ce matin.</p>
<div class="split">
  <aside class="card list tab-only">
    <div class="list-h"><span><b>2 sur 7</b> confirmés</span><div class="bar"><i style="width:28.6%"></i></div></div>
    ${PRODUCTS.map(([sec, items]) => `<p class="grp">${sec}</p>` + items.map(([n, l, q, st]) => `<a class="row ${st}">
      <span class="row-n">${n}<small>${LIFE[l]} conservation</small></span><span class="row-q">${typeof q === 'number' ? q + ' pièces' : q}</span>
      <span class="row-s">${st === 'ok' ? I('check-circle') : st === 'cur' ? I('chevron-right') : ''}</span></a>`).join('')).join('')}
  </aside>
  <section class="card prod">
    <div class="prod-h"><div><p class="small mob">Produit 5 sur 7</p><h2 class="pname">Cookie noisette</h2>
      <div class="tags"><span class="tag">Pâtisserie</span><span class="tag">Biscuits</span><span class="tag">Longue conservation</span></div></div>
      <button class="btn mob listbtn">${I('list-checks')}Liste</button></div>
    <div class="qlbl"><label class="lbl" for="q">Vendable aujourd’hui</label><span class="small">Stock avant ouverture : <b>18 pièces</b></span></div>
    <div class="qty"><input id="q" value="18" inputmode="numeric"><span>pièces</span></div>
    <div class="g6 steppers">${['−10', '−5', '−1', '+1', '+5', '+10'].map(v => `<button class="btn">${v}</button>`).join('')}</div>
    <div class="g2 quick"><button class="btn">Tout vendable (18)</button><button class="btn">Rien de vendable (0)</button></div>
  </section>
</div>`, `<div class="dock"><div class="dock-in"><button class="btn">${I('chevron-left')}<span class="tab-only">Produit précédent</span><span class="mob">Précédent</span></button><button class="btn p"><span class="tab-only">Confirmer et continuer</span><span class="mob">Confirmer</span></button></div></div>`);

/* ── 3. Checklists ────────────────────────────────────── */
const CL = [['Ouverture du magasin', '06:00', 1, 5, 'late'], ['Contrôles HACCP', '11:00', 0, 3, 'soon'], ['Fermeture', '19:00', 0, 4, '']];
const checklists = () => page('checklists', `
<div class="head"><div class="grow"><h1>Checklists</h1><p>3 à faire aujourd’hui</p></div>
  <button class="ctl">${I('calendar')}Aujourd’hui, jeudi 3 déc.${I('chevron-down', 18)}</button></div>
<div class="g3 m1 cls">${CL.map(([n, h, d, t, st]) => `<section class="card pad cl">
   <div class="cl-h"><h2 class="h2">${n}</h2>${st === 'late' ? `<span class="tag late">${I('alert-triangle')}En retard</span>` : st === 'soon' ? `<span class="tag warn">${I('clock')}Dans 3 h</span>` : `<span class="tag">${I('clock')}Ce soir</span>`}</div>
   <p class="sub">Prévue à ${h}</p>
   <div class="cl-p"><span><b>${d} sur ${t}</b> tâches faites</span><div class="bar"><i style="width:${d / t * 100}%"></i></div></div>
   <button class="btn ${st === 'late' ? 'p' : 's'} w">${d ? 'Reprendre' : 'Commencer'}</button></section>`).join('')}</div>
<details class="card pad done"><summary><span class="h2">Terminées aujourd’hui</span><span class="sub">Aucune pour l’instant</span>${I('chevron-down')}</summary></details>`);

/* ── 4. Tâche de checklist ────────────────────────────── */
const TASKS = [['Relevé température chambre froide', '06:00', 'ok', '3 °C, conforme'], ['Nettoyage du plan de travail', '06:15', 'cur'], ['Contrôle des dates limites en vitrine', '06:30', 'ko', 'Vitrine en réparation'], ['Lavage du sol du laboratoire', '06:45', ''], ['Relevé température four', '07:00', '']];
const tache = () => page('checklists', `
<div class="head"><div class="grow"><p class="small back">${I('chevron-left', 18)} Checklists</p><h1>Ouverture du magasin</h1><p>Prévue à 06:00, en retard de 1 h 12</p></div></div>
<div class="split">
  <aside class="card list tab-only">
    <div class="list-h"><span><b>1 faite, 1 non faite</b> sur 5</span><div class="bar"><i style="width:40%"></i></div></div>
    ${TASKS.map(([n, h, st, note], i) => `<a class="row ${st}"><span class="num">${st === 'ok' ? I('check', 18) : st === 'ko' ? I('x', 18) : i + 1}</span>
      <span class="row-n">${n}<small>${note || 'Prévue à ' + h}</small></span></a>`).join('')}
  </aside>
  <section class="card task">
    <p class="small">Tâche 2 sur 5</p>
    <h2 class="pname">Nettoyage du plan de travail</h2>
    <div class="tags"><span class="tag">${I('clock')}Prévue à 06:15</span><span class="tag">${I('camera')}Photo facultative</span></div>
    <p class="lbl q">La tâche a-t-elle été faite ?</p>
    <div class="g2 choice"><button class="pick">${I('check-circle', 28)}<b>Faite</b></button><button class="pick">${I('circle-x', 28)}<b>Pas faite</b></button></div>
    <label class="lbl" for="note">Note</label>
    <textarea id="note" class="area" placeholder="Facultative si la tâche est faite. Sinon, indiquez la raison."></textarea>
    <div class="photo"><button class="btn w">${I('camera')}Prendre une photo</button><p class="small">Photographiez ce que vous venez de constater.</p></div>
  </section>
</div>`, `<div class="dock"><div class="dock-in"><button class="btn">${I('chevron-left')}<span class="tab-only">Tâche précédente</span><span class="mob">Précédente</span></button><button class="btn p"><span class="tab-only">Enregistrer et continuer</span><span class="mob">Enregistrer</span></button></div></div>`);

/* ── 5. Commandes ─────────────────────────────────────────
   Aucune nouvelle API : GET /shops/{id}/client-orders (date_from, date_to, client_name, pending_only) pour la liste :
   id, pick_up_datetime, client (name, surname, company_name, phone, is_b2b), total_value, order_status, accepting_employee_display_name.
   Le mode de remise (retrait ou livraison) n'est pas servi par l'API (docs/ENDPOINTS_COMMANDES_WEB.md) : il n'apparaît pas ici. */
const ORD = [['1042', '09:30', 'Claire Dubois', '+32 470 00 00 01', 'user', 'Particulier', 'Nathan Colin', '38,40 €', 'Nouvelle', 'info'],
  ['1043', '11:00', 'Cabinet Lemaire', '+32 2 000 00 09', 'briefcase', 'Entreprise', 'Nathan Colin', '212,00 €', 'En production', 'warn'],
  ['1044', '12:15', 'Youssef Amrani', '+32 470 00 00 02', 'user', 'Particulier', 'Marek Kowalski', '17,90 €', 'Nouvelle', 'info'],
  ['1045', '16:45', 'Sofia Marchetti', '+32 470 00 00 03', 'user', 'Particulier', 'Nathan Colin', '54,00 €', 'En production', 'warn']];
const commandes = () => page('commandes', `
<div class="head"><div class="grow"><h1>Commandes clients</h1><p>À retirer le jeudi 3 décembre</p></div>
  <button class="btn p tab-only">${I('plus')}Nouvelle commande</button></div>
<div class="g3 m1 ofilters"><div class="field">${I('calendar')}<span class="grow">Retrait <b>aujourd’hui</b>, jeu. 3 déc.</span>${I('chevron-down', 18)}</div>
  <div class="field">${I('search')}<span class="grow">Nom du client</span></div>
  <label class="field chk"><span class="box">${I('check', 16)}</span><span class="grow"><b>En attente uniquement</b></span></label></div>
<div class="seg oseg"><a class="on">Toutes <span class="n">4</span></a><a>Nouvelles <span class="n">2</span></a><a>En production <span class="n">2</span></a></div>
<div class="olist">${ORD.map(([no, h, n, ph, ic, type, by, tot, st, k]) => `<a class="card orow">
  <span class="ot"><b>${h}</b><small>n° ${no}</small></span>
  <span class="oc"><b>${n}</b><small>${I('phone', 16)}${ph}</small></span>
  <span class="om">${I(ic, 20)}${type}<small>Acceptée par ${by}</small></span>
  <span class="oa">${tot}</span><span class="os"><span class="tag ${k}">${st}</span></span><span class="og">${I('chevron-right')}</span></a>`).join('')}</div>
<button class="btn p w mob newo">${I('plus')}Nouvelle commande</button>`);

/* ── 6. Fiches de production ──────────────────────────── */
const PR = [['Cougnou au sucre', '', 'Brioches', 'SSL'], ['Croissant au beurre', '1610006.37be333b2fcf.webp', 'Viennoiseries', 'SSL'], ['Pain au chocolat', '1610004.933356632df2.webp', 'Viennoiseries', 'SSL'], ['Chausson aux pommes', '1610007.bc2c93057019.webp', 'Viennoiseries', 'SSL'], ['Pain suisse', '1610008.64b0da8e5ef8.webp', 'Viennoiseries', 'SSL'], ['Baguette tradition', '1300003.c7932374e1d0.webp', 'Pains', 'SSL'], ['Pain de campagne', '1200005.729519829021.webp', 'Pains', 'MSL'], ['Tarte aux fraises', '1121001.df6a99fac0bd.png', 'Tartes', 'MSL'],
  ['Tarte aux fruits', '1121003.9e3843c7b87b.png', 'Tartes', 'MSL'], ['Cheesecake spéculoos', '1110203.8013ea680a3a.webp', 'Entremets', 'MSL'], ['Éclair chocolat', '', 'Choux', 'MSL'], ['Macaron pistache', '', 'Biscuits', 'LSL']];
const fiches = () => page('fiches', `
<div class="head"><div class="grow"><h1>Fiches de production</h1><p>Recettes, conservation et réchauffe</p></div></div>
<div class="field fsearch">${I('search')}<span class="grow">Rechercher un produit</span></div>
<div class="seg fseg"><a class="on">Tous <span class="n">12</span></a><a>Courte <span class="n">6</span></a><a>Moyenne <span class="n">5</span></a><a>Longue <span class="n">1</span></a></div>
<button class="field mob ffilt">${I('layers')}<span class="grow">Filtres <b>Atelier, catégorie</b></span>${I('chevron-down', 18)}</button>
<div class="g3 m1 fsel tab-only">${[['Atelier', 'Tous'], ['Catégorie', 'Toutes'], ['Sous-catégorie', 'Toutes']].map(([k, v]) => `<div class="field"><span class="grow">${k} <b>${v}</b></span>${I('chevron-down', 18)}</div>`).join('')}</div>
<p class="sub fcount"><b>12 produits</b>, triés par atelier</p>
<div class="g4 fgrid">${PR.map(([n, f, c, l]) => `<a class="card fcard">${f ? `<img src="${IMG + f}" alt="">` : `<span class="noimg">${I('camera', 28)}<small>Photo à ajouter</small></span>`}
  <span class="fb"><b>${n}</b><small>${c}</small><span class="life ${l}" aria-label="Conservation ${LIFE[l].toLowerCase()}">${I('clock', 16)}<span aria-hidden="true"><span class="tab-only">Conservation </span><span class="w">${LIFE[l].toLowerCase()}</span></span></span></span></a>`).join('')}</div>`);

/* ── 6 bis. Fiche produit : Cougnou au sucre (données de démonstration) ──
   Aucune nouvelle API : GET /products/{id}/technical-sheet/raw (object, recipe, preparation, package, competences, photos),
   GET /products/{id}/webshop-image, GET /shops/{id}/products/{id}/baking-parameters (stages, instructions, local).
   Champs lus par ProductModel, RecipeModel, PreparationModel, PackageModel, CompetenceModel et knowledge/product/_baking.twig. */
const ING = [['Farine de froment T45', '2 000 g', 'Gluten'], ['Lait entier', '800 g', 'Lait'], ['Œufs entiers', '400 g', 'Œufs'], ['Beurre doux', '400 g', 'Lait'],
  ['Sucre semoule', '200 g'], ['Levure fraîche', '80 g'], ['Sel fin', '30 g'], ['Sucre perlé', '300 g']];
const DORURE = [['Œufs entiers', '100 g', 'Œufs'], ['Lait entier', '20 g', 'Lait']];
/* preparation.types : nom et durée (duration_second) ; preparation.steps : numéro et consigne seulement (pas de titre ni de durée par étape) */
const PREP_T = [['Pétrissage', '19 min'], ['Pousse', '2 h 15'], ['Cuisson', '22 min']];
const STEPS_P = ['Pétrir farine, lait, œufs, sucre, levure et sel : 5 min en 1re vitesse, puis 8 min en 2e.',
  'Incorporer le beurre mou en 2e vitesse jusqu’au décollement, puis le sucre perlé en 1re vitesse.',
  'Laisser pointer 45 min, pâte couverte, à température ambiante.',
  'Diviser en pâtons de 400 g et façonner : un corps allongé et deux petites boules pour la tête.',
  'Laisser pousser 1 h 30 en étuve à 28 °C.',
  'Dorer à l’œuf et parsemer de sucre perlé juste avant d’enfourner.'];
const ingRow = ([n, q, a], cls = '') => `<div class="ing ${cls}"><span>${n}${a ? `<small>Allergène : ${a.toLowerCase()}</small>` : ''}</span><span class="q">${q}</span></div>`;
const kv = rows => rows.map(([k, v]) => `<div class="kv"><span class="k">${k}</span><span>${v}</span></div>`).join('');
const SECS = [['recette', 'Recette'], ['cuisson', 'Cuisson'], ['photos', 'Photos'], ['vente', 'Vente']];
/* Barre de sections : un toucher fait défiler jusqu'à la section, sous les barres fixes, et y place le focus ; la section en cours reste surlignée. */
const produit = (cur = 'recette') => page('fiches', `
<div class="head"><div class="grow"><p class="small back">${I('chevron-left', 18)} Fiches de production</p><h1>Cougnou au sucre</h1><p>Brioches, atelier Viennoiserie</p></div></div>
<div class="split pf">
  <div class="pf-side">
    <div class="card ph"><span class="noimg">${I('camera', 28)}<small>Photo à ajouter</small></span></div>
    <section class="card facts" aria-label="À retenir"><div class="g2">${[
      ['clock', 'Conservation', '24 h', 'Ambiant'], ['package', 'Poids', '350 g', 'Par pièce'],
      ['flame', 'Cuisson', '170 °C', '22 minutes'], ['tag', 'Prix conseillé', '6,90 €', 'TVA 6 %']].map(([ic, k, v, s]) =>
      `<div class="fact"><span class="k">${I(ic, 18)}${k}</span><b>${v}</b><small>${s}</small></div>`).join('')}</div></section>
    <section class="card pad alg"><h2 class="h2">${I('alert-triangle', 20)}Allergènes</h2>
      <p><b>Contient : gluten, lait, œufs.</b></p><p class="small">Liste tirée de la recette. En cas de doute, vérifiez l’étiquette des ingrédients.</p></section>
  </div>
  <div class="pmain">
    <nav class="secnav" aria-label="Sections de la fiche" ${cur !== 'recette' ? `data-start="${cur}"` : ''}><div class="seg">${SECS.map(([id, l]) =>
      `<a href="#${id}" class="${id === cur ? 'on' : ''}" ${id === cur ? 'aria-current="true"' : ''}>${l}</a>`).join('')}</div></nav>
    <section class="pgrp" id="recette" tabindex="-1" aria-label="Recette">
      <div class="card">
        <div class="sec-h"><h2 class="h2">Ingrédients</h2>
          <div class="pf-qty"><button class="pf-qb" aria-label="Une pièce de moins">${I('minus')}</button><span><b>10</b> pièces</span><button class="pf-qb" aria-label="Une pièce de plus">${I('plus')}</button></div></div>
        ${ING.map(r => ingRow(r)).join('')}
        <div class="ing-g">${I('layers', 18)}Dorure, préparée à part</div>
        ${DORURE.map(r => ingRow(r, 'subr')).join('')}
        <p class="pf-yield">${I('circle-alert', 18)}<span>Quantités pour 10 pièces, le rendement de la recette. Le nombre de pièces les recalcule.</span></p>
      </div>
      <div class="card">
        <div class="sec-h"><h2 class="h2">Étapes</h2><span class="sub">2 h 56 au total</span></div>
        <div class="g3 bk pf-types">${PREP_T.map(([k, v]) => `<div class="fact"><span class="k">${I('timer', 18)}${k}</span><b>${v}</b></div>`).join('')}</div>
        <ol class="pf-steps">${STEPS_P.map((d, i) => `<li class="pf-step"><span class="n">${i + 1}</span><p class="pf-d">${d}</p></li>`).join('')}</ol>
      </div>
      <div class="card pad comp"><span class="tile-ic">${I('user-check', 24)}</span><span><b>Compétence requise</b><small>Façonnage des pâtes levées : diviser, bouler et façonner les brioches.</small></span></div>
    </section>
    <section class="pgrp" id="cuisson" tabindex="-1" aria-label="Cuisson"><div class="card">
      <div class="sec-h"><h2 class="h2">Cuisson</h2><span class="sub">Four ventilé, programme 4</span></div>
      <div class="g2 bk">${[['Température', '170 °C', 'Mode convection'], ['Préchauffage', '180 °C', 'Ventilation normale'], ['Durée', '22 min', 'Refroidir 30 min'], ['Par plaque', '6 pièces', '5 plaques par four, 30 par lot']].map(([k, v, s]) =>
        `<div class="fact"><span class="k">${k}</span><b>${v}</b><small>${s}</small></div>`).join('')}</div>
      ${kv([['Consigne', 'Cuire jusqu’à ce que la croûte soit bien dorée.'], ['Programme 4', 'Ouvrir le clapet les 5 dernières minutes.'],
        ['Avant cuisson', 'Dorer à l’œuf et parsemer de sucre perlé.'], ['Chargement', 'Plaques au centre du four.'], ['Vérifier la cuisson', 'Croûte dorée, le dessous sonne creux.'],
        ['Après cuisson', 'Refroidir sur grille avant ensachage.'], ['Remarque', 'Laisser 4 cm entre les pièces.']])}
    </div></section>
    <section class="pgrp" id="photos" tabindex="-1" aria-label="Photos"><div class="card">
      <div class="sec-h"><h2 class="h2">Photos</h2><span class="sub">Aucune pour l’instant</span></div>
      <div class="g3 ptiles">${['Produit', 'Cuisson', 'Exemples'].map(l => `<div class="ptile"><span class="noimg">${I('camera', 24)}</span><b>${l}</b></div>`).join('')}</div>
    </div></section>
    <section class="pgrp" id="vente" tabindex="-1" aria-label="Vente"><div class="card">
      <div class="sec-h"><h2 class="h2">Vente</h2><span class="sub">Préparé à l’avance</span></div>
      ${kv([['Conservation', '24 h, stockage ambiant à 20 °C, en sachet fermé.'], ['Emplacement', 'Vitrine brioches, étagère du milieu.'], ['Emballage', 'Sachet cougnou, 1 pièce par sachet.'],
        ['Matériel', '1 sachet cougnou 20x35 et 1 étiquette 58x40.'], ['Étiquette', 'Format 58 × 40, 1 pièce par étiquette.'], ['Régime', 'Végétarien.']])}
    </div></section>
  </div>
</div>`);

/* ── Tiroir latéral générique : s'ouvre à droite, depuis les commandes de la barre du haut ── */
const drawer = (label, title, body, foot = '') => `<div class="veil"></div><aside class="drawer" role="dialog" aria-modal="true" aria-label="${label}">
  <div class="dr-h"><h2 class="h2">${title}</h2><button class="iconbtn" aria-label="Fermer">${I('x')}</button></div>
  ${body}${foot ? `<div class="dr-f">${foot}</div>` : ''}
</aside>`;
const radio = on => `<span class="radio" aria-hidden="true">${on ? I('check') : ''}</span>`;

/* ── 7. Menu ─────────────────────────────────────────── */
const DR = [
  [null, [['home', 'Accueil', '', 1]]],
  ['Production', [['list-checks', 'Journée', '<span class="tag warn">À ouvrir</span>'], ['calendar-days', 'Plan'], ['tag', 'Étiquettes'], ['notebook', 'Fiches'], ['layers', 'Inventaire'], ['package', 'Livraisons']]],
  ['Magasin', [['clipboard-check', 'Checklists', '<span class="tag late">1 en retard</span>'], ['receipt', 'Commandes', '<span class="tag info">4 en attente</span>'], ['circle-alert', 'Réclamations']]],
];
const plus = () => accueil(innerWidth <= 600 ? 'plus' : 'accueil') + drawer('Menu', 'Menu',
  `<nav class="dr-nav"><button class="dr-ctx mob"><span class="grow"><small>Atelier</small><b>Tous les ateliers</b></span>${I('chevron-right')}</button>${DR.map(([g, items]) => (g ? `<p class="grp">${g}</p>` : '') + items.map(([ic, l, t, on]) =>
    `<a class="dr-i ${on ? 'on' : ''}" ${on ? 'aria-current="page"' : ''}>${I(ic)}<span>${l}</span>${t || ''}</a>`).join('')).join('')}</nav>`,
  `<div class="g2"><a class="btn">${I('user')}Mon profil</a><a class="btn">${I('log-out')}Déconnexion</a></div>`);

/* ── 8. Qui utilise la tablette ─────────────────────────
   Aucune nouvelle API : GET /ajax/tablet-worker/roster (planning du jour : identifiant, nom, initiales ; fonction tirée des positions
   de GET /shops/{id}/employees?include=positions), POST /ajax/tablet-worker/start avec employee_id et pin. Les horaires du planning ne sont pas lus. */
const employe = () => accueil() + drawer('Qui utilise la tablette ?', 'Qui utilise la tablette ?', `<div class="dr-b">
  <p class="sub">Choisissez votre nom dans le planning d’aujourd’hui, puis tapez votre code PIN.</p>
  <div class="opts" role="radiogroup" aria-label="Personne">${[['NC', 'Nathan Colin', 'Boulanger', 1], ['MK', 'Marek Kowalski', 'Pâtissier'], ['A', 'Ali', 'Vendeur']].map(([i, n, h, on]) =>
    `<button class="opt ${on ? 'on' : ''}" role="radio" aria-checked="${on ? 'true' : 'false'}"><span class="ini">${i}</span><span class="grow"><b>${n}</b><small>${h}</small></span>${radio(on)}</button>`).join('')}</div>
  <p class="lbl pinl">Code PIN de Nathan Colin</p>
  <div class="g4 pin">${[1, 1, 0, 0].map(v => `<span class="pinbox ${v ? 'f' : ''}">${v ? '<i class="pd" aria-hidden="true"></i>' : ''}</span>`).join('')}</div>
  <div class="g3 keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Effacer', '0', 'Corriger'].map(k => `<button class="btn key ${k.length > 1 ? 'wk' : ''}">${k}</button>`).join('')}</div>
</div>`, `<button class="btn p w m-start">Commencer le service</button>`);

/* ── 9. Atelier de la tablette ──────────────────────────
   Aucune nouvelle API : GET /ajax/production-sector (id, name des ateliers), POST /ajax/production-sector avec sector_id ;
   le nombre de produits par atelier se compte sur GET /shops/{id}/products/available (sector_id de chaque produit). */
const atelier = () => accueil(innerWidth <= 600 ? 'plus' : 'accueil') + drawer('Atelier de la tablette', 'Atelier', `<div class="dr-b">
  <p class="sub">Chaque atelier a sa journée de production. Les produits sans atelier partagent leur stock.</p>
  <div class="opts" role="radiogroup" aria-label="Atelier">${[['Tous les ateliers', '12 produits', 1], ['Viennoiserie', '7 produits'], ['Pâtisserie', '5 produits']].map(([n, c, on]) =>
    `<button class="opt ${on ? 'on' : ''}" role="radio" aria-checked="${on ? 'true' : 'false'}"><span class="grow"><b>${n}</b><small>${c}</small></span>${radio(on)}</button>`).join('')}</div>
</div>`);

const SCREENS = { accueil, journee, checklists, tache, commandes, fiches, produit, 'produit-cuisson': () => produit('cuisson'), plus, employe, atelier };
window.K = { I, IMG, LOGO, page, top, tabs, drawer, radio, kv, SCREENS, screen, LIFE, accueil, journee };
window.renderMock = () => {
document.body.innerHTML = (SCREENS[screen] || accueil)();
document.body.dataset.s = screen;
// Barre de sections : défilement jusqu'à la section, focus, section en cours surlignée
const secnav = document.querySelector('.secnav');
if (secnav) {
  const links = [...secnav.querySelectorAll('a')];
  const mark = id => links.forEach(a => { const on = a.getAttribute('href') === '#' + id; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); });
  const go = (id, how) => { const t = document.getElementById(id); t.scrollIntoView({ behavior: how, block: 'start' }); t.focus({ preventScroll: true }); mark(id); history.replaceState(null, '', '#' + id); };
  links.forEach(a => a.addEventListener('click', ev => { ev.preventDefault(); go(a.getAttribute('href').slice(1), matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'); }));
  const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && mark(e.target.id)), { rootMargin: '-35% 0px -60% 0px' });
  document.querySelectorAll('.pgrp').forEach(g => io.observe(g));
  const start = secnav.dataset.start || location.hash.slice(1);
  if (start && document.getElementById(start)) go(start, 'auto');
}
if (document.querySelector('.veil')) { // fond inerte sous le tiroir
  document.querySelectorAll('.app > header, .app > main, .app > nav').forEach(e => e.inert = true);
}
};
}
