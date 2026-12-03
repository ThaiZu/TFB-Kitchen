/* Écrans du groupe a : ajouter chaque écran à K.SCREENS. */
{
const { I, IMG, page, drawer, radio, kv, SCREENS } = K;

/* Page dont l'onglet actif diffère selon l'appareil : sur tablette, Plan et Étiquettes sont des vues de «&nbsp;Journée&nbsp;» (sous-navigation
   en tête) ; sur mobile, on les atteint par le menu, onglet «&nbsp;Plus&nbsp;». */
const pg = (tAct, mAct, body, extra = '') => {
  const h = page(mAct, body, extra), i = h.indexOf('<nav class="tabs tab-only"'), j = h.indexOf('</nav>', i);
  const LBL = { accueil: 'Accueil', journee: 'Journée', fiches: 'Fiches', checklists: 'Checklists', commandes: 'Commandes', livraisons: 'Livraisons' };
  const nav = h.slice(i, j).replace(/<a class="tab ">((?:(?!<\/a>)[\s\S])*?<span>([^<]+)<\/span>)<\/a>/g,
    (m, inner, l) => l === LBL[tAct] ? `<a class="tab on" aria-current="page">${inner}</a>` : m);
  return h.slice(0, i) + nav + h.slice(j);
};
const modnav = cur => `<nav class="seg modnav tab-only" aria-label="Production">${[['journee', 'Journée'], ['plan', 'Plan'], ['etiquettes', 'Étiquettes']].map(([k, l]) =>
  `<a class="${k === cur ? 'on' : ''}" ${k === cur ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
const secnav = (label, secs, cur, first) => `<nav class="secnav" aria-label="${label}" ${cur !== first ? `data-start="${cur}"` : ''}><div class="seg">${secs.map(([id, l, n]) =>
  `<a href="#${id}" class="${id === cur ? 'on' : ''}" ${id === cur ? 'aria-current="true"' : ''}>${l}${n !== undefined ? ` <span class="n">${n}</span>` : ''}</a>`).join('')}</div></nav>`;
const nb = v => String(v).replace('.', ',');

/* ── 1. Plan de production : par atelier, trois moments de la journée ───────────────── */
const CYC = [['Matin', '05:00 à 07:30'], ['Midi', '10:30 à 12:00'], ['Après-midi', '14:30 à 16:00']];
const LIFE_W = { SSL: 'conservation courte', MSL: 'conservation moyenne', LSL: 'conservation longue' };
const PLAN = [
  ['viennoiserie', 'Viennoiserie', [['Croissant au beurre', 'Viennoiseries', 'SSL', 48, [30, 12, 6]], ['Pain au chocolat', 'Viennoiseries', 'SSL', 36, [24, 12, 0]],
    ['Pain aux raisins', 'Viennoiseries', 'SSL', 12, [12, 0, 0]], ['Chausson aux pommes', 'Viennoiseries', 'SSL', 16, [8, 8, 0]]]],
  ['patisserie', 'Pâtisserie', [['Éclair chocolat', 'Choux', 'MSL', 18, [0, 12, 6]], ['Tarte citron meringuée', 'Tartes', 'MSL', 6, [0, 6, 0]],
    ['Macaron pistache', 'Biscuits', 'LSL', 30, [0, 30, 0]], ['Cookie noisette', 'Biscuits', 'LSL', 24, null]]],
];
const planRow = ([n, cat, life, q, cy]) => `<div class="a-pr ${cy ? '' : 'a-pr-x'}">
  <span class="a-pn"><b>${n}</b><small>${cat}, ${LIFE_W[life]}</small></span>
  <span class="a-pt"><b>${q}</b><small class="mob">pièces</small></span>
  ${cy ? `<span class="a-cy">${cy.map((v, i) => `<span class="a-pc ${v ? '' : 'z'}"><small class="mob">${CYC[i][0]}</small><b>${v}</b></span>`).join('')}</span>`
    : `<span class="a-pc-x"><span class="tag warn">${I('alert-triangle')}Moment à définir</span><small>Pas de répartition entre matin, midi et après-midi pour ce produit : prévenez votre responsable.</small></span>`}
</div>`;
const plan = (cur = 'viennoiserie') => pg('journee', 'plus', `
<div class="head"><div class="grow"><h1>Plan de production</h1><p>Jeudi 3 décembre, tous les ateliers</p></div>${modnav('plan')}</div>
<nav class="seg a-days" aria-label="Jour du plan">${[['Aujourd’hui', 'jeudi 3 décembre', 'jeudi 3', 1], ['Demain', 'vendredi 4 décembre', 'vendredi 4'], ['Après-demain', 'samedi 5 décembre', 'samedi 5']].map(([d, l, s, on]) =>
  `<a class="${on ? 'on' : ''}" ${on ? 'aria-current="date"' : ''}><b>${d}</b><span class="tab-only">${l}</span><span class="mob">${s}</span></a>`).join('')}</nav>
<section class="card facts a-sum" aria-label="Total du jour"><div class="g4">${[['layers', 'À produire', '190 pièces', '8 produits'], ['clock', 'Matin', '74 pièces', '05:00 à 07:30'],
  ['clock', 'Midi', '80 pièces', '10:30 à 12:00'], ['clock', 'Après-midi', '12 pièces', '14:30 à 16:00']].map(([ic, k, v, s]) =>
  `<div class="fact"><span class="k">${I(ic, 18)}${k}</span><b>${v}</b><small>${s}</small></div>`).join('')}</div></section>
<div class="a-stack">${secnav('Ateliers', [['viennoiserie', 'Viennoiserie', 4], ['patisserie', 'Pâtisserie', 4]], cur, 'viennoiserie')}
${PLAN.map(([id, l, rows]) => `<section class="pgrp" id="${id}" tabindex="-1" aria-label="${l}"><div class="card a-plan">
  <div class="sec-h"><h2 class="h2">${l}</h2><span class="sub">${rows.reduce((s, r) => s + r[3], 0)} pièces, ${rows.length} produits</span></div>
  <div class="a-pr a-ph tab-only" aria-hidden="true"><span class="a-ph-n">Produit</span><span>À produire</span>${CYC.map(([c, h]) => `<span>${c}<small>${h}</small></span>`).join('')}</div>
  ${rows.map(planRow).join('')}
</div></section>`).join('')}</div>`);
SCREENS['plan'] = () => plan();
SCREENS['plan-patisserie'] = () => plan('patisserie');

/* ── 2. Étiquettes produits : choisir, régler, imprimer ; l'historique à part ─────────── */
const CAT = [['Cookie noisette', 'Produit entier', 1], ['Cougnou au sucre', 'Produit entier'], ['Macaron pistache', 'Boîte de 6 ou de 12', 1],
  ['Pain de campagne', 'Produit entier ou demi-pain'], ['Quiche lorraine', 'Produit entier ou part'], ['Tarte citron meringuée', 'Produit entier ou part']];
const stepper = (v, unit, name) => `<div class="a-step"><button class="pf-qb" aria-label="Une ${unit} de moins pour ${name}">${I('minus')}</button>
  <span class="a-sv"><b>${v}</b> ${unit}s</span><button class="pf-qb" aria-label="Une ${unit} de plus pour ${name}">${I('plus')}</button></div>`;
const JOBS = [
  ['Aujourd’hui', [['07:12', 'Cookie noisette', 'info', 'clock', 'En attente', 'L’imprimante va la prendre.'],
    ['06:48', 'Macaron pistache, tarte citron meringuée', 'ok', 'check', 'Transmise', '', 'btn'],
    ['06:41', 'Quiche lorraine', 'late', 'alert-triangle', 'Pas envoyée', 'Rien n’a été envoyé à l’imprimante.', 'btn s']]],
  ['Hier, mercredi 2 décembre', [['16:05', 'Cougnou au sucre', 'warn', 'circle-alert', 'À vérifier', 'Regardez si les étiquettes sont sorties avant de réimprimer.', 'btn'],
    ['15:58', 'Pain de campagne, cookie noisette', 'ok', 'check', 'Transmise', '', 'btn']]],
];
const etiquettes = (cur = 'imprimer') => pg('journee', 'plus', `
<div class="head"><div class="grow"><h1>Étiquettes produits</h1><p>Jeudi 3 décembre, imprimante du magasin</p></div>${modnav('etiquettes')}</div>
<div class="a-stack">${secnav('Sections des étiquettes', [['imprimer', 'À imprimer', 2], ['recentes', '<span class="tab-only">Impressions récentes</span><span class="mob">Historique</span>', 5]], cur, 'imprimer')}
<section class="pgrp" id="imprimer" tabindex="-1" aria-label="À imprimer"><div class="split a-lsplit">
  <aside class="card a-pick" aria-labelledby="a-pick-t">
    <div class="sec-h"><h2 class="h2" id="a-pick-t">Ajouter un produit</h2><span class="sub">6 produits</span></div>
    <div class="a-pick-s"><div class="field">${I('search')}<span class="grow">Rechercher un produit</span></div></div>
    ${CAT.map(([n, f, inl]) => `<div class="a-lp"><span class="grow"><b>${n}</b><small>${f}</small></span>${inl
      ? `<span class="tag ok">${I('check')}Dans la liste</span>` : `<button class="btn s a-add" aria-label="Ajouter ${n}">${I('plus')}Ajouter</button>`}</div>`).join('')}
    <p class="a-pf">${I('circle-alert', 18)}<span>Un produit manque ? Seuls les produits qui ont un format d’étiquette et une durée de conservation apparaissent ici : prévenez votre responsable.</span></p>
  </aside>
  <section class="card a-queue" aria-labelledby="a-queue-t">
    <div class="sec-h"><h2 class="h2" id="a-queue-t">À imprimer</h2><span class="tag ok">${I('check')}Imprimante configurée</span></div>
    <div class="a-ql"><div class="a-qh"><span class="grow"><b>Cookie noisette</b><small>Produit entier</small></span><button class="iconbtn" aria-label="Retirer Cookie noisette">${I('trash')}</button></div>
      ${stepper(24, 'étiquette', 'Cookie noisette')}</div>
    <div class="a-ql"><div class="a-qh"><span class="grow"><b>Macaron pistache</b><small>Format de l’étiquette</small></span><button class="iconbtn" aria-label="Retirer Macaron pistache">${I('trash')}</button></div>
      <div class="seg a-por" role="radiogroup" aria-label="Format pour Macaron pistache">${['Produit entier', 'Boîte de 6', 'Boîte de 12'].map((p, i) =>
        `<a role="radio" aria-checked="${i === 1}" class="${i === 1 ? 'on' : ''}">${i ? p : '<span class="tab-only">Produit entier</span><span class="mob">Entier</span>'}</a>`).join('')}</div>
      ${stepper(6, 'étiquette', 'Macaron pistache')}</div>
    <div class="a-qd"><span class="lbl">Date de préparation</span><div class="field">${I('calendar')}<span class="grow"><b>Aujourd’hui</b><span class="tab-only">, jeudi 3 décembre</span> à 09:40</span>${I('chevron-down', 18)}</div></div>
    <p class="a-qt"><span>Total</span><b>30 étiquettes</b></p>
  </section>
</div></section>
<section class="pgrp" id="recentes" tabindex="-1" aria-label="Impressions récentes"><div class="card a-jobs">
  <div class="sec-h"><h2 class="h2">Impressions récentes</h2><span class="sub tab-only">5 impressions</span><button class="btn mob a-jr" aria-label="Actualiser la liste">${I('refresh-cw')}</button></div>
  ${JOBS.map(([d, rows]) => `<p class="grp">${d}</p>` + rows.map(([h, p, k, ic, st, note, act]) => `<div class="a-job">
    <span class="a-jh"><b>${h}</b></span><span class="a-jp">${p}${note ? `<small>${note}</small>` : ''}</span>
    <span class="a-js"><span class="tag ${k}">${I(ic)}${st}</span></span>
    <span class="a-ja">${act ? `<button class="${act}">${I('refresh-cw')}Réimprimer</button>` : ''}</span></div>`).join('')).join('')}
  <div class="a-jf tab-only"><p>${I('circle-alert', 18)}<span>Une impression n’est pas sortie ? Vérifiez que l’imprimante est allumée et qu’il reste des étiquettes, puis touchez «&nbsp;Réimprimer&nbsp;».</span></p>
    <button class="btn">${I('refresh-cw')}Actualiser la liste</button></div>
</div></section></div>`, `<div class="dock"><div class="dock-in"><button class="btn tab-only">${I('x')}Vider la liste</button><button class="btn p">${I('send')}Imprimer 30 étiquettes</button></div></div>`);
SCREENS['etiquettes'] = () => etiquettes();
SCREENS['etiquettes-recentes'] = () => etiquettes('recentes');

/* ── 3. Inventaire des matières : compter ligne à ligne, par catégorie ───────────────── */
const UNIT = { pcs: 'pièces', kg: 'kg', l: 'litres' };
const MAT = [
  ['emballages', 'Emballages', 'Comptez les pièces une à une, paquets ouverts compris.', [['Barquette à quiche', 60, 'pcs', 60], ['Boîte à macarons, 12 pièces', 45, 'pcs', 42], ['Boîte à macarons, 6 pièces', 120, 'pcs', 120],
    ['Boîte pâtissière 18 cm', 85, 'pcs', null, 1], ['Sac kraft moyen', 400, 'pcs', null], ['Sachet cougnou 20x35', 340, 'pcs', null]]],
  ['etiquettes', 'Étiquettes', 'Comptez les étiquettes à la pièce, paquets ouverts compris.', [['Étiquette 40x30', 850, 'pcs', 850], ['Étiquette 58x40', 2000, 'pcs', null]]],
  ['ingredients', 'Ingrédients', 'Pesez ou mesurez ; une décimale suffit, par exemple 18,5 kg.', [['Beurre doux', 18.5, 'kg', null], ['Chocolat noir 64 %', 6.2, 'kg', null], ['Farine de froment T45', 125, 'kg', null],
    ['Lait entier', 24, 'l', null], ['Sucre semoule', 40, 'kg', null]]],
];
const matRow = ([n, prev, u, got, cur]) => {
  const d = got === null ? null : Math.round((got - prev) * 10) / 10, st = got === null ? '' : d === 0 ? 'ok' : 'gap';
  const note = got === null ? `Prévu : <b>${nb(prev)} ${UNIT[u]}</b>` : d === 0 ? `Compté : ${nb(got)} ${UNIT[u]}, comme prévu` : `Compté : ${nb(got)} ${UNIT[u]}, écart de ${nb(d).replace('-', '−')}`;
  return `<div class="a-mr ${st} ${cur ? 'cur' : ''}">
  <span class="a-mn"><b>${n}</b><small>${note}</small></span>
  <span class="a-mq"><button class="pf-qb" aria-label="Un de moins">${I('minus')}</button>
    <span class="a-mf ${cur ? 'f' : ''}">${got === null ? `<span class="ph">À compter</span>` : `<b>${nb(got)}</b><small>${UNIT[u]}</small>`}</span>
    <button class="pf-qb" aria-label="Un de plus">${I('plus')}</button>
    <button class="btn a-same">Comme prévu</button></span>
  <span class="a-ms">${st === 'ok' ? I('check-circle') : st === 'gap' ? I('circle-alert') : ''}</span></div>`;
};
const modeSeg = scan => `<div class="seg a-mode" role="radiogroup" aria-label="Façon de compter">
  <a role="radio" aria-checked="${!scan}" class="${scan ? '' : 'on'}"><span class="tab-only">${I('square-pen')}</span><span class="tab-only">Compter à la main</span><span class="mob">À la main</span></a>
  <a role="radio" aria-checked="${scan}" class="${scan ? 'on' : ''}"><span class="tab-only">${I('qr-code')}</span><span class="tab-only">Scanner les emballages</span><span class="mob">Au scanner</span></a></div>`;
const inventaire = (cur = 'emballages') => page('plus', `
<div class="head"><div class="grow"><h1>Inventaire des matières</h1><p>Emballages, étiquettes et ingrédients, jeudi 3 décembre</p></div></div>
${modeSeg(false)}
<div class="a-note">${I('circle-alert')}<p><b>L’inventaire remplace le stock de toutes les matières.</b> Comptez chaque ligne, ou touchez «&nbsp;Comme prévu&nbsp;» si le stock affiché est juste.</p></div>
<div class="g2 m1 a-tools"><div class="field">${I('search')}<span class="grow">Chercher une matière</span></div>
  <div class="card a-prog"><span><b>4 sur 13</b> matières comptées</span><div class="bar"><i style="width:30.8%"></i></div></div></div>
<div class="a-stack">${secnav('Catégories', [['emballages', 'Emballages', 6], ['etiquettes', 'Étiquettes', 2], ['ingredients', 'Ingrédients', 5]], cur, 'emballages')}
${MAT.map(([id, l, how, rows]) => `<section class="pgrp" id="${id}" tabindex="-1" aria-label="${l}"><div class="card a-mat">
  <div class="sec-h"><h2 class="h2">${l}</h2><span class="sub">${rows.filter(r => r[3] !== null).length} sur ${rows.length} comptées</span></div>
  <p class="a-how">${how}</p>
  ${rows.map(matRow).join('')}</div></section>`).join('')}</div>
<section class="card a-recap tab-only" aria-labelledby="a-recap-t"><h2 class="h2" id="a-recap-t">Avant d’enregistrer</h2>
  ${kv([['Écart', 'Boîte à macarons, 12 pièces : 42 au lieu de 45'], ['À compter', '9 matières, dont les 5 ingrédients']])}</section>`,
  `<div class="dock"><div class="dock-in"><button class="btn">${I('chevron-right')}<span class="tab-only">Matière suivante à compter</span><span class="mob">Suivante</span></button>
  <button class="btn p">${I('check')}<span class="tab-only">Enregistrer l’inventaire</span><span class="mob">Enregistrer</span></button></div></div>`);
SCREENS['inventaire'] = () => inventaire();

/* Variante : au scanner, chaque code lu est vérifié tout de suite et rangé avec sa matière */
const SCAN = [['Sachet cougnou 20x35', 'Emballage de 50', 2, 100, 'pièces'], ['Boîte à macarons, 6 pièces', 'Emballage de 25', 1, 25, 'pièces'], ['Étiquette 58x40', 'Emballage de 500', 1, 500, 'pièces']];
SCREENS['inventaire-scan'] = () => page('plus', `
<div class="head"><div class="grow"><h1>Inventaire des matières</h1><p>Emballages, étiquettes et ingrédients, jeudi 3 décembre</p></div></div>
${modeSeg(true)}
<section class="card a-scan" aria-labelledby="a-scan-t">
  <h2 class="h2" id="a-scan-t">Scannez chaque emballage</h2>
  <div class="a-sf">${I('qr-code', 26)}<span class="grow">Code de l’emballage</span><span class="tag">${I('check')}Prêt</span></div>
  <p class="small a-sh">Le code est vérifié dès qu’il est lu ; le champ reste prêt pour le suivant.</p>
  <p class="small a-sh">Chaque lecture compte pour un emballage : scannez chaque emballage une seule fois.</p>
</section>
<section class="card a-mat" aria-labelledby="a-scl-t">
  <div class="sec-h"><h2 class="h2" id="a-scl-t">Lus jusqu’ici</h2><span class="sub">4 codes, 3 matières</span></div>
  ${SCAN.map(([n, pk, c, t, u]) => `<div class="a-sr"><span class="a-mn"><b>${n}</b><small>${pk} : ${c} lu${c > 1 ? 's' : ''}</small></span>
    <span class="a-st"><b>${t}</b> ${u}</span><button class="iconbtn" aria-label="Retirer ${n}">${I('trash')}</button></div>`).join('')}
  <p class="a-pf">${I('circle-alert', 18)}<span>Un emballage scanné n’apparaît pas dans la liste ? Son code n’a pas été reconnu : prévenez votre responsable.</span></p>
</section>
<div class="a-note">${I('circle-alert')}<p><b>10 matières n’ont pas été scannées.</b> Elles passeront à 0 à l’enregistrement : scannez-les, ou faites l’inventaire à la main.
  <span class="a-left">Boîte à macarons, 12 pièces ; boîte pâtissière 18 cm ; sac kraft moyen ; barquette à quiche ; étiquette 40x30 ; farine de froment T45 ; beurre doux ; sucre semoule ; lait entier ; chocolat noir 64 %.</span></p></div>`,
  `<div class="dock"><div class="dock-in"><button class="btn tab-only">${I('x')}Vider la liste</button><button class="btn p">${I('check')}<span class="tab-only">Enregistrer l’inventaire scanné</span><span class="mob">Enregistrer l’inventaire</span></button></div></div>`);

/* ── 4. Journée sans personne au poste : lecture seule, et la liste du planning pour ouvrir ── */
const PEOPLE = [['NC', 'Nathan Colin'], ['MK', 'Marek Kowalski'], ['A', 'Ali']];
/* Même tri que production-day.js (atelier par ordre alphabétique) ; seuls les produits d'ouverture avec du stock (carryEntries). */
const VEILLE = [['Pâtisserie', [['Cookie noisette', 'Longue conservation', '18 pièces'], ['Macaron pistache', 'Longue conservation', '24 pièces'], ['Tarte citron meringuée', 'Moyenne conservation', '2 pièces']]],
  ['Viennoiserie', [['Croissant au beurre', 'Courte conservation', '14 pièces'], ['Pain au chocolat', 'Courte conservation', '9 pièces'],
  ['Chausson aux pommes', 'Courte conservation', '3 pièces'], ['Pâte feuilletée', 'Moyenne conservation', '2,4 kg']]]];
const STEPS = ['Veille', 'Nuit', 'Jour', 'Stock', 'Demain', 'Clôture'];
const anonTop = h => h.replace(/<button class="ctl" aria-label="Employé : Nathan Colin">[\s\S]*?<\/button>/,
  `<button class="ctl a-who" aria-label="Personne au poste : prendre mon poste"><span class="ini a-ini0">${I('user', 18)}</span><span class="tab-only">Prendre mon poste</span>${I('chevron-down', 18)}</button>`);
SCREENS['journee-verrou'] = () => anonTop(page('journee', `
<div class="head"><div class="grow"><h1>Journée de production</h1><p>Jeudi 3 décembre, tous les ateliers</p></div>${modnav('journee')}</div>
<ol class="steps g6" aria-label="Étapes de la journée">${STEPS.map((s, i) => `<li class="${i === 0 ? 'on' : ''}"><b>${i + 1}</b><span>${s}</span></li>`).join('')}</ol>
<p class="steptxt"><b>Étape 1 sur 6 : stock de la veille.</b> La journée n’est pas encore ouverte : rien ne peut être confirmé sans personne au poste.</p>
<div class="split a-lock">
  <aside class="card list a-ro" aria-label="Produits à confirmer, en lecture seule">
    <div class="list-h"><span><b>7 produits</b> à confirmer à l’ouverture</span><span class="small a-roh">${I('eye', 18)}Lecture seule, stock avant ouverture</span></div>
    ${VEILLE.map(([sec, items]) => `<p class="grp">${sec}</p>` + items.map(([n, l, q]) => `<div class="row"><span class="row-n">${n}<small>${l}</small></span><span class="row-q">${q}</span></div>`).join('')).join('')}
    <p class="a-rof">${I('clock', 18)}<span>Ces quantités sont le stock avant ouverture : vous les confirmerez une à une après avoir pris votre poste.</span></p>
  </aside>
  <section class="card a-who-card" aria-labelledby="a-who-t">
    <div class="a-who-h"><span class="tile-ic">${I('lock', 24)}</span><div><h2 class="h2" id="a-who-t">Qui ouvre la journée ?</h2>
      <p class="sub">Touchez votre nom, puis tapez votre code PIN. Vous confirmerez ensuite le stock de la veille, produit par produit.</p></div></div>
    <p class="lbl a-who-l" id="a-who-l">Au planning aujourd’hui</p>
    <div class="opts" role="list" aria-labelledby="a-who-l">${PEOPLE.map(([i, n]) =>
      `<button class="opt" role="listitem"><span class="ini">${i}</span><span class="grow"><b>${n}</b></span>${I('chevron-right')}</button>`).join('')}</div>
    <p class="a-who-f">${I('circle-alert', 18)}<span>Votre nom n’apparaît pas ? Seules les personnes au planning d’aujourd’hui peuvent ouvrir la journée : prévenez votre responsable.</span></p>
  </section>
</div>`));
}
