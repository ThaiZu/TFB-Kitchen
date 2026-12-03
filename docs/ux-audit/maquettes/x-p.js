/* Écrans du groupe p : la journée de production en détail, état par état (identifiants jp-*).
   Aucune nouvelle API (voir audit/api-p.md) : tout vient de GET /shops/{id}/production-day et GET /shops/{id}/production-day/windows,
   tels que public/assets/js/production-day.js les lit ; écritures existantes : open, adjust, count, stock_count, prepare, prepare_add,
   close_draft, close et photos. « Rajouter » et « retirer » partagent le même tiroir et le même pavé : le signe et la couleur donnent le sens. */
{
const { I, page, drawer, radio, SCREENS } = K;
const nb = v => String(v).replace('.', ',');
const LW = { SSL: 'Courte conservation', MSL: 'Moyenne conservation', LSL: 'Longue conservation' };
const u = (q, un = 'p') => un === 'kg' ? `${nb(q)} kg` : `${nb(q)} ${Math.abs(q) >= 2 ? 'pièces' : 'pièce'}`;
// Produits de la journée ouverte : id, nom, atelier, catégorie, conservation, stock, unité, obligatoire,
// créneau en cours (windows) : ventes moyennes restantes (remaining_average) et stock prévu en fin de créneau (projected_stock).
const P = [
  [1, 'Croissant au beurre', 'Viennoiserie', 'Viennoiseries', 'SSL', 22, 'p', 1, 9.5, 12],
  [2, 'Pain au chocolat', 'Viennoiserie', 'Viennoiseries', 'SSL', 15, 'p', 1, 6, 9],
  [3, 'Pain aux raisins', 'Viennoiserie', 'Viennoiseries', 'SSL', 0, 'p', 0, 2.5, -3],
  [4, 'Chausson aux pommes', 'Viennoiserie', 'Viennoiseries', 'SSL', 3, 'p', 1, 4.2, -1],
  [5, 'Pâte feuilletée', 'Viennoiserie', 'Pâtes', 'MSL', 1.8, 'kg', 0, null, null],
  [6, 'Éclair chocolat', 'Pâtisserie', 'Choux', 'MSL', 12, 'p', 1, 5, 7],
  [7, 'Tarte citron meringuée', 'Pâtisserie', 'Tartes', 'MSL', 2, 'p', 0, 0.6, 1],
  [8, 'Macaron pistache', 'Pâtisserie', 'Biscuits', 'LSL', 20, 'p', 0, 3, 17],
  [9, 'Cookie noisette', 'Pâtisserie', 'Biscuits', 'LSL', 14, 'p', 0, 4, 10],
];
const byId = id => P.find(p => p[0] === id);

/* ── Éléments communs, repris de la maquette « journee » ─────────────── */
const head = sub => `<div class="head"><div class="grow"><h1>Journée de production</h1><p>${sub}</p></div>
  <nav class="seg modnav tab-only" aria-label="Production"><a class="on" aria-current="page">Journée</a><a>Plan</a><a>Étiquettes</a></nav></div>`;
const STEPS = ['Veille', 'Nuit', 'Jour', 'Stock', 'Demain', 'Clôture'];
const steps = cur => `<ol class="steps g6" aria-label="Étapes de la journée">${STEPS.map((s, i) =>
  `<li class="${i === cur ? 'on' : i < cur ? 'p-done' : ''}" ${i === cur ? 'aria-current="step"' : ''}><b>${i < cur ? I('check', 16) : i + 1}</b><span>${s}</span></li>`).join('')}</ol>`;
const stxt = (b, t) => `<p class="steptxt"><b>${b}</b> ${t}</p>`;
const bt = (t, m, cls = '', ic = '') => `<button class="btn ${cls}">${ic ? I(ic) : ''}${m ? `<span class="tab-only">${t}</span><span class="mob">${m}</span>` : t}</button>`;
const dock = (...b) => `<div class="dock p-dk"><div class="dock-in">${b.join('')}</div></div>`;
const secnav = (label, secs, cur) => `<nav class="secnav" aria-label="${label}"><div class="seg">${secs.map(([id, l, n]) =>
  `<a href="#${id}" class="${id === cur ? 'on' : ''}" ${id === cur ? 'aria-current="true"' : ''}>${l} <span class="n">${n}</span></a>`).join('')}</div></nav>`;
// Marge de fin de page : la dernière ligne remonte au-dessus du dock, et rien ne reste sous la barre du haut en fin de défilement.
const end = k => `<div class="p-end p-end-${k}" aria-hidden="true"></div>`;
const grp = (id, label, body) => `<section class="pgrp" id="${id}" tabindex="-1" aria-label="${label}">${body}</section>`;
const fact = (ic, k, v, s) => `<div class="fact"><span class="k">${I(ic, 18)}${k}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`;
const STEP6 = ['−10', '−5', '−1', '+1', '+5', '+10'];
const steppers = (vals = STEP6) => `<div class="g6 steppers">${vals.map(v => `<button class="btn">${v}</button>`).join('')}</div>`;
const listRow = ([n, sub, q, st]) => `<a class="row ${st}" ${st === 'cur' ? 'aria-current="true"' : ''}><span class="row-n">${n}<small>${sub}</small></span><span class="row-q">${q}</span>
  <span class="row-s">${st === 'ok' ? I('check-circle') : st === 'cur' ? I('chevron-right') : ''}</span></a>`;
const listPane = (h, pct, groups) => `<aside class="card list tab-only"><div class="list-h"><span>${h}</span><div class="bar"><i style="width:${pct}%"></i></div></div>
  ${groups.map(([g, rows]) => `<p class="grp">${g}</p>` + rows.map(listRow).join('')).join('')}</aside>`;
const prodHead = (pos, n, info, tag = '') => `<div class="prod-h"><div><p class="small mob">${pos}</p><h2 class="pname">${n}</h2>
  <p class="sub p-m0">${info}</p>${tag}</div><button class="btn mob listbtn">${I('list-checks')}Liste</button></div>`;
const RS = ['Date dépassée', 'Abîmé', 'Dégustation', 'Qualité', 'Autre'];
const reasons = (on, lbl) => `<div><p class="lbl" id="p-rs">${lbl}</p><div class="opts" role="radiogroup" aria-labelledby="p-rs">${RS.map(r =>
  `<button class="opt p-opt ${r === on ? 'on' : ''}" role="radio" aria-checked="${r === on}"><span class="grow"><b>${r}</b></span>${radio(r === on)}</button>`).join('')}</div></div>`;
const photo = (done, what = 'des produits jetés') => `<div class="p-ph"><p class="lbl">Photo ${what} <span class="p-req">obligatoire</span></p>${done ? `<div class="p-photo">
  <span class="p-thumb">${I('camera', 24)}</span><span class="grow"><b>Photo 1 enregistrée</b><small>Jointe à cette perte</small></span>
  <button class="iconbtn" aria-label="Supprimer la photo 1">${I('trash')}</button></div>` : ''}<button class="btn w">${I('camera')}${done ? 'Ajouter une autre photo' : 'Prendre une photo'}</button></div>`;
// Avant / après : toujours au-dessus du bouton qui enregistre.
const ba = (k1, v1, k2, v2, dir) => `<div class="p-ba"><span>${k1}<b>${v1}</b></span><span>${k2}<b class="p-${dir}">${v2}</b></span></div>`;

/* ── Stock actuel : une ligne par produit, « Retirer » et « Rajouter » côte à côte ── */
const fc = p => {
  const [, , , , , st, , , rem, proj] = p;
  if (proj === null) return `<small>Pas de prévision de ventes pour ce produit</small>`;
  if (proj < 0) return st === 0 ? `<span class="tag late">${I('alert-triangle')}Épuisé, il en manquera ${-proj} à 14:00</span>` : `<span class="tag warn">${I('clock')}Il en manquera ${-proj} à 14:00</span>`;
  return `<span class="p-fc">Encore ${Math.round(rem)} vendus d’ici 14:00, en moyenne</span><small>Il en restera ${proj}</small>`;
};
const srow = (p, o = {}) => {
  const [id, n, , cat, life, st, un] = p, pend = o.err && id === 4;
  return `<div class="p-srow ${st === 0 ? 'p-zero' : ''}">
  <span class="p-sn"><b>${n}</b><small>${LW[life]}, ${cat}</small></span>
  <span class="p-sq"><b>${nb(st)}</b><small>${un === 'kg' ? 'kg' : st >= 2 ? 'pièces' : 'pièce'}</small></span>
  <span class="p-sf">${pend ? `<span class="tag warn">${I('clock')}+5 pas encore enregistré</span>` : fc(p)}</span>
  <span class="p-sb"><button class="btn p-minus" ${st === 0 || o.err ? 'disabled' : ''} aria-label="Retirer du stock : ${n}">${I('minus')}Retirer</button>
    <button class="btn p-plus" ${o.err ? 'disabled' : ''} aria-label="Rajouter au stock : ${n}">${I('plus')}Rajouter</button></span></div>`;
};
const SECT = [['p-vien', 'Viennoiserie', '5 produits : 1 épuisé, 2 manques prévus à 14:00'], ['p-pat', 'Pâtisserie', '4 produits : aucun manque prévu']];
const sh = (t, d) => `<div class="sec-h p-sh"><span><h2 class="h2">${t}</h2><span class="sub">${d}</span></span></div>`;
const stockPage = (o = {}) => page('journee', `${head('Jeudi 3 décembre, tous les ateliers')}
${steps(3)}
${stxt('Étape 4 sur 6 : stock actuel.', 'Rajoutez ce qui sort du four, retirez ce qui est jeté. Chaque mouvement est enregistré tout de suite.')}
<section class="card facts p-sum" aria-label="Prévision du créneau en cours"><div class="g2">
  ${fact('clock', 'Créneau en cours', '11:00 à 14:00', 'Prévision d’après les ventes moyennes')}
  ${fact('alert-triangle', 'À surveiller', '2 manques prévus', 'Pain aux raisins, chausson aux pommes')}</div></section>
${secnav('Ateliers', SECT.map(([id, s]) => [id, s, P.filter(p => p[2] === s).length]), 'p-vien')}
${SECT.map(([id, s, d]) => grp(id, s, `<div class="card p-list">${sh(s, d)}${P.filter(p => p[2] === s).map(p => srow(p, o)).join('')}</div>`)).join('')}
<section class="card pad p-other"><div class="grow"><h2 class="h2">Autres produits du magasin</h2>
  <p class="sub">Épicerie fine : 3 produits hors production, à compter quand vous voulez.</p></div>
  <button class="btn" ${o.err ? 'disabled' : ''}>${I('hash')}Compter un autre produit</button></section>${end(o.err ? 'err' : 'stock')}`,
o.err ? `<div class="dock p-errdock"><div class="dock-in" role="alert"><p class="p-errm">${I('alert-triangle')}<span><b>Ajout de 5 chaussons aux pommes non confirmé.</b>
  Vérifiez la connexion puis réessayez ; les autres actions attendent cet enregistrement.</span></p><button class="btn p">${I('refresh-cw')}Réessayer l’enregistrement</button></div></div>`
  : dock(bt('Ajouter un produit', '', '', 'plus'), bt('Passer à la préparation pour demain', 'Préparer demain', 'p')));

// Un seul tiroir pour rajouter et retirer : même pavé, signe et couleur selon le sens.
const moveDrawer = (dir, p, q, o = {}) => {
  const [, n, , cat, life, st, un] = p, plus = dir === 'up', after = Math.round((plus ? st + q : st - q) * 10) / 10;
  return drawer(`${plus ? 'Rajouter au' : 'Retirer du'} stock : ${n}`, n, `<div class="dr-b p-drb p-mv-${dir}">
  <div class="seg p-dir" role="radiogroup" aria-label="Sens du mouvement"><a role="radio" aria-checked="${plus}" class="${plus ? 'on p-on-up' : ''}">${I('plus')}Rajouter</a><a role="radio" aria-checked="${!plus}" class="${plus ? '' : 'on p-on-down'}">${I('minus')}Retirer</a></div>
  <p class="sub p-m0">${LW[life]}, ${cat}. ${plus ? 'Ce qui sort du four ou de la préparation.' : 'Ce qui part à la poubelle : motif et photo obligatoires.'}</p>
  <div><div class="qlbl"><label class="lbl" for="p-q">${plus ? 'Combien en rajouter ?' : 'Combien en retirer ?'}</label>${plus ? '' : `<span class="small">${u(st, un)} au plus</span>`}</div>
  <div class="qty p-q-${dir}"><b class="p-sign" aria-hidden="true">${plus ? '+' : '−'}</b><input id="p-q" value="${q}" inputmode="numeric"><span>${un === 'kg' ? 'kg' : 'pièces'}</span></div></div>
  ${steppers()}
  ${plus ? '' : reasons(o.reason, 'Motif de la perte') + photo(o.photo)}
</div>`, `${ba('Stock maintenant', u(st, un), 'Stock après', u(after, un), dir)}<button class="btn p w">${plus ? 'Rajouter' : 'Retirer'} ${u(q, un)}</button>`);
};

SCREENS['jp-stock'] = () => stockPage();
SCREENS['jp-stock-erreur'] = () => stockPage({ err: 1 });
SCREENS['jp-ajout'] = () => stockPage() + moveDrawer('up', byId(1), 10);
SCREENS['jp-perte'] = () => stockPage() + moveDrawer('down', byId(6), 1, { reason: 'Abîmé', photo: 1 });

// « Ajouter un produit » : une seule liste, cherchable, avec le stock de chacun ; le choix ouvre le tiroir « Rajouter ».
SCREENS['jp-ajout-choix'] = () => stockPage() + drawer('Ajouter un produit', 'Ajouter un produit', `<div class="dr-b p-drl">
  <div class="field" role="search">${I('search')}<span class="grow">Rechercher un produit</span></div>
  <div><p class="lbl">Conservation</p><div class="seg p-life">${['Toutes', 'Courte', 'Moyenne', 'Longue'].map((l, i) => `<a class="${i ? '' : 'on'}" ${i ? '' : 'aria-current="true"'}>${l}</a>`).join('')}</div></div>
  ${['SSL', 'MSL', 'LSL'].map(c => `<div><p class="grp p-g0">${LW[c]}</p><div class="opts">${P.filter(p => p[4] === c).map(([, n, , cat, , st, un]) =>
    `<button class="opt p-opt"><span class="grow"><b>${n}</b><small>${cat}, ${st ? 'en stock : ' + (un === 'kg' ? nb(st) + ' kg' : st) : '<span class="p-st0">épuisé</span>'}</small></span>${I('chevron-right')}</button>`).join('')}</div></div>`).join('')}
</div>`);

// Comptage facultatif d'un produit hors production (stock_products) : même tiroir, même pavé.
SCREENS['jp-compter'] = () => stockPage() + drawer('Compter un autre produit', 'Compter un autre produit', `<div class="dr-b p-drb">
  <p class="sub p-m0">Épicerie fine, hors production. Un comptage corrige le stock ; ce n’est ni un ajout ni une perte.</p>
  <div><p class="lbl" id="p-cp">Produit</p><div class="opts" role="radiogroup" aria-labelledby="p-cp">${[['Sablés au beurre, boîte', 9, 1], ['Confiture d’abricot', 6], ['Granola noisette', 4]].map(([n, s, on]) =>
    `<button class="opt p-opt ${on ? 'on' : ''}" role="radio" aria-checked="${!!on}"><span class="grow"><b>${n}</b><small>Dans le système : ${s} pièces</small></span>${radio(on)}</button>`).join('')}</div></div>
  <div><label class="lbl" for="p-q">Combien en avez-vous compté ?</label><div class="qty"><input id="p-q" value="8" inputmode="numeric"><span>pièces</span></div></div>
  ${steppers()}
</div>`, `${ba('Dans le système', '9 pièces', 'Stock après', '8 pièces', 'down')}<button class="btn p w">Enregistrer le comptage</button>`);

/* ── Ouverture : veille, nuit, jour, avec le détail du total ─────────── */
const OPEN_L = [['Viennoiserie', [['Croissant au beurre', 'Courte conservation', '36 pièces', 'ok'], ['Pain au chocolat', 'Courte conservation', '24 pièces', 'ok'],
  ['Pain aux raisins', 'Courte conservation', '12 pièces', 'ok'], ['Chausson aux pommes', 'Obligatoire, motif à donner', '0 pièce', 'cur'], ['Pâte feuilletée', 'Moyenne conservation', '2,4 kg', 'ok']]],
  ['Pâtisserie', [['Éclair chocolat', 'Moyenne conservation', '22 pièces', 'ok'], ['Tarte citron meringuée', 'Moyenne conservation', '2 pièces', 'ok'],
    ['Macaron pistache', 'Longue conservation', '20 pièces', 'ok'], ['Cookie noisette', 'Longue conservation', '18 pièces', 'ok']]]];
const ABS = ['Ingrédients manquants', 'Panne de matériel', 'Production non terminée', 'Autre motif'];
SCREENS['jp-ouvrir'] = () => page('journee', `${head('Jeudi 3 décembre, tous les ateliers')}
${steps(2)}
${stxt('Étape 3 sur 6 : production du jour.', 'Indiquez ce qui est sorti du four ce matin. Le total à l’ouverture additionne la veille, la nuit et le jour.')}
<div class="split p-split">
  ${listPane('<b>8 sur 9</b> vérifiés', 89, OPEN_L)}
  <section class="card prod">
    ${prodHead('Produit 4 sur 9', 'Chausson aux pommes', 'Viennoiserie, courte conservation', `<p class="p-tag1"><span class="tag warn">${I('alert-triangle')}Produit obligatoire</span></p>`)}
    <div class="g2 p-g2">${fact('layers', 'Reste d’hier', '0 pièce', 'Étape 1')}${fact('clock', 'Cette nuit', '0 pièce', 'Étape 2')}</div>
    <div class="qlbl"><label class="lbl" for="q">Sorti du four ce matin</label><span class="small">Prévu au plan : <b>6 pièces</b></span></div>
    <div class="qty"><input id="q" value="0" inputmode="numeric"><span>pièces</span></div>
    ${steppers()}
    <div class="p-res"><span>À l’ouverture</span><b>0 pièce</b></div>
    <div><p class="lbl" id="p-ab">Pourquoi ce produit obligatoire manque-t-il ?</p>
    <div class="g2 m1 p-abs" role="radiogroup" aria-labelledby="p-ab">${ABS.map((r, i) => `<button class="opt p-opt ${i === 2 ? 'on' : ''}" role="radio" aria-checked="${i === 2}"><span class="grow"><b>${r}</b></span>${radio(i === 2)}</button>`).join('')}</div></div>
  </section>
</div>`, dock(bt('Produit précédent', 'Précédent', '', 'chevron-left'), bt('Ouvrir la journée', '', 'p')));

SCREENS['jp-nuit'] = () => page('journee', `${head('Jeudi 3 décembre, tous les ateliers')}
${steps(1)}
${stxt('Étape 2 sur 6 : production de nuit.', 'Indiquez ce qui a été cuit cette nuit, produit par produit.')}
<div class="split p-split">
  ${listPane('<b>0 sur 3</b> confirmés', 0, [['Viennoiserie', [['Croissant au beurre', 'Préparé hier : 24', '24 pièces', 'cur'], ['Pain au chocolat', 'Préparé hier : 18', '18 pièces', ''], ['Pain aux raisins', 'Rien de préparé hier', '0 pièce', '']]]])}
  <section class="card prod">
    ${prodHead('Produit 1 sur 3', 'Croissant au beurre', 'Viennoiserie, courte conservation')}
    <div class="p-info">${I('package', 24)}<span class="grow"><b>Préparé hier pour aujourd’hui : 24 pièces</b><small>Saisi hier, à l’étape « Demain »</small></span></div>
    <div class="qlbl"><label class="lbl" for="q">Cuit cette nuit</label><span class="small">Repris de la préparation d’hier</span></div>
    <div class="qty"><input id="q" value="24" inputmode="numeric"><span>pièces</span></div>
    ${steppers()}
    <div class="g2 p-g2">${fact('layers', 'Reste d’hier', '0 pièce', 'Étape 1')}${fact('calendar-days', 'Plan du jour', '36 pièces', 'À confirmer à l’étape 3')}</div>
    <div class="p-res"><span>À l’ouverture, plan du jour compris</span><b>60 pièces</b></div>
  </section>
</div>`, dock(bt('Produit précédent', 'Précédent', '', 'chevron-left'), bt('Confirmer et continuer', 'Confirmer', 'p')));

// Écart à l'ouverture : un tiroir, une seule confirmation.
SCREENS['jp-manques'] = () => K.journee() + drawer('Écart de stock : Macaron pistache', 'Écart de stock', `<div class="dr-b p-drb p-dr-gap">
  <div class="p-prog"><span class="small">Écart 1 sur 1, avant de passer à la nuit</span><div class="bar"><i style="width:100%"></i></div></div>
  <div><h3 class="p-pn">Macaron pistache</h3><p class="sub p-m0">Longue conservation, Biscuits</p></div>
  <p class="p-m0">Hier soir : <b>24 pièces</b> en stock. Vous en confirmez <b>20</b> ce matin. Que sont devenues les <b>4 pièces</b> ?</p>
  <div class="opts" role="radiogroup" aria-label="Les 4 pièces">${[['Elles sont jetées', 'Perte de 4 pièces', 1], ['Elles sont encore là', 'Le stock reste à 24']].map(([t, s, on]) =>
    `<button class="opt ${on ? 'on' : ''}" role="radio" aria-checked="${!!on}"><span class="grow"><b>${t}</b><small>${s}</small></span>${radio(on)}</button>`).join('')}</div>
  ${reasons('Date dépassée', 'Motif de la perte')}
  <button class="btn w">${I('layers')}Répartir entre plusieurs motifs</button>
  ${photo(1)}
</div>`, `${ba('Stock hier soir', '24 pièces', 'Stock après', '20 pièces', 'down')}<button class="btn p w">Jeter 4 pièces et continuer</button>`);

/* ── Comptage demandé avant l'ouverture ─────────────────────────────── */
SCREENS['jp-comptage'] = () => page('journee', `${head('Jeudi 3 décembre, tous les ateliers')}
<section class="card pad p-note"><span class="p-ic">${I('hash', 24)}</span><div><h2 class="h2">Avant d’ouvrir : comptez 4 produits</h2>
  <p class="sub p-m0">Un comptage corrige le stock enregistré. Ce n’est ni une production ni une perte.</p></div></section>
<div class="split p-split">
  ${listPane('<b>0 sur 4</b> comptés', 0, [['Viennoiserie', [['Pâte feuilletée', 'Système : 2,4 kg', '2,2 kg', 'cur']]], ['Pâtisserie', [['Éclair chocolat', 'Système : 4 pièces', '', ''], ['Macaron pistache', 'Système : 24 pièces', '', ''], ['Cookie noisette', 'Système : 18 pièces', '', '']]]])}
  <section class="card prod">
    ${prodHead('Produit 1 sur 4', 'Pâte feuilletée', 'Viennoiserie, pâtes, moyenne conservation')}
    <div class="qlbl"><label class="lbl" for="q">Quantité comptée</label><span class="small">Dans le système : <b>2,4 kg</b></span></div>
    <div class="qty"><input id="q" value="2,2" inputmode="decimal"><span>kg</span></div>
    ${steppers(['−1', '−0,5', '−0,1', '+0,1', '+0,5', '+1'])}
    <div class="p-res p-down"><span>Écart avec le système</span><b>0,2 kg en moins</b></div>
  </section>
</div>`, dock(bt('Produit précédent', 'Précédent', '', 'chevron-left'), bt('Confirmer et compter le suivant', 'Confirmer', 'p')));

/* ── Préparation pour demain ─────────────────────────────────────────── */
const demain = () => page('journee', `${head('Jeudi 3 décembre, tous les ateliers')}
${steps(4)}
${stxt('Étape 5 sur 6 : préparation pour demain.', 'Indiquez ce qui est prêt pour vendredi 4 décembre.')}
<div class="split p-split">
  ${listPane('<b>2 sur 3</b> préparés', 67, [['Viennoiserie', [['Croissant au beurre', 'Courte conservation', '24 pièces', 'cur'], ['Pain au chocolat', 'Courte conservation', '18 pièces', 'ok'], ['Pain aux raisins', 'Courte conservation', '0 pièce', '']]]])}
  <section class="card prod">
    ${prodHead('Produit 1 sur 3', 'Croissant au beurre', 'Viennoiserie, courte conservation')}
    <div class="qlbl"><label class="lbl" for="q">Prêt pour vendredi 4 décembre</label><span class="small">Enregistré : <b>24 pièces</b></span></div>
    <div class="qty"><input id="q" value="24" inputmode="numeric"><span>pièces</span></div>
    ${steppers()}
    <div class="p-log"><p class="lbl">Lots préparés aujourd’hui</p>
      <div class="p-lr"><span>10:12</span><span class="grow">Nathan Colin</span><b>24 pièces</b></div></div>
    <button class="btn s w">${I('plus')}Ajouter un lot préparé</button>
  </section>
</div>${end('demain')}`, dock(bt('Passer sans rien changer', 'Ne rien changer'), bt('Enregistrer et passer à la clôture', 'Enregistrer', 'p')));
SCREENS['jp-demain'] = demain;
SCREENS['jp-demain-lot'] = () => demain() + drawer('Ajouter un lot préparé : Pain aux raisins', 'Pain aux raisins', `<div class="dr-b p-drb">
  <p class="sub p-m0">Courte conservation, Viennoiseries. Le lot s’ajoute à ce qui est déjà prêt pour vendredi 4 décembre.</p>
  <div><label class="lbl" for="p-q">Combien de pièces dans ce lot ?</label>
  <div class="qty p-q-up"><b class="p-sign" aria-hidden="true">+</b><input id="p-q" value="12" inputmode="numeric"><span>pièces</span></div></div>
  ${steppers()}
</div>`, `${ba('Prêt pour demain', '0 pièce', 'Après ce lot', '12 pièces', 'up')}<button class="btn p w">Ajouter un lot de 12 pièces</button>`);

/* ── Clôture produit par produit (formulaire commun au mode normal et au mode pilote) ── */
const CLOSE_L = [['Courte conservation : tout part au rebut', [['Croissant au beurre', 'Jeté : 22 pièces', '22', 'ok'], ['Pain au chocolat', 'Jeté : 15 pièces', '15', 'ok'], ['Chausson aux pommes', 'Jeté : 3 pièces', '3', 'ok']]],
  ['Moyenne conservation', [['Éclair chocolat', 'Gardé : 12 pièces', '12', 'ok'], ['Tarte citron meringuée', 'En stock : 2 pièces', '2', 'cur'], ['Pâte feuilletée', 'En stock : 1,8 kg', '1,8 kg', '']]],
  ['Longue conservation', [['Macaron pistache', 'En stock : 20 pièces', '20', ''], ['Cookie noisette', 'En stock : 14 pièces', '14', '']]]];
const LATE_L = CLOSE_L.map(([g, rows]) => [g, rows.map(([n, , q], i) => [n, g.startsWith('Courte') ? 'À jeter : ' + q + ' pièces' : 'En stock : ' + q, q, g.startsWith('Courte') && i === 0 ? 'cur' : ''])]);
// Mode pilote (pilot_closing_waste_supported) : 9 produits, le pain aux raisins compté à l'ouverture reste dans la liste même sans stock.
const PCLOSE_L = [['Courte conservation : tout part au rebut', [['Croissant au beurre', 'Jeté : 22 pièces', '22', 'ok'], ['Pain au chocolat', 'Jeté : 15 pièces', '15', 'ok'], ['Pain aux raisins', 'Rien en stock', '0', 'ok'], ['Chausson aux pommes', 'Jeté : 3 pièces', '3', 'ok']]],
  ['Moyenne conservation', [['Éclair chocolat', 'Gardé : 11 pièces', '11', 'ok'], ['Tarte citron meringuée', 'En stock : 2 pièces', '2', 'cur'], ['Pâte feuilletée', 'En stock : 1,8 kg', '1,8 kg', '']]],
  ['Longue conservation', [['Macaron pistache', 'En stock : 20 pièces', '20', ''], ['Cookie noisette', 'En stock : 14 pièces', '14', '']]]];
const PSSL_L = [['Courte conservation : tout part au rebut', [['Croissant au beurre', 'À jeter : 22 pièces', '22', 'cur'], ['Pain au chocolat', 'À jeter : 15 pièces', '15', ''], ['Pain aux raisins', 'Rien en stock', '0', ''], ['Chausson aux pommes', 'À jeter : 3 pièces', '3', '']]],
  ['Moyenne conservation', [['Éclair chocolat', 'En stock : 12 pièces', '12', ''], ['Tarte citron meringuée', 'En stock : 2 pièces', '2', ''], ['Pâte feuilletée', 'En stock : 1,8 kg', '1,8 kg', '']]],
  ['Longue conservation', [['Macaron pistache', 'En stock : 20 pièces', '20', ''], ['Cookie noisette', 'En stock : 14 pièces', '14', '']]]];
// Pied fixe : stock avant / après au-dessus des deux boutons. En mode pilote, rien ne bouge ce soir : « Stock dans le système » et « Quantité comptée ».
// Sur tablette, le pied s'aligne sur la fiche produit (colonne de droite) : la liste de gauche reste lisible.
const lb = (t, m) => `<span class="tab-only">${t}</span><span class="mob">${m}</span>`;
const closeDock = (pilot, v1, v2) => `<div class="dock p-dk p-dkba"><div class="dock-in"><div class="p-dkr">${pilot ? ba(lb('Stock dans le système', 'Dans le système'), v1, lb('Quantité comptée', 'Compté'), v2, 'n') : ba(lb('Stock avant clôture', 'Avant clôture'), v1, 'Après clôture', v2, 'down')}
  ${bt('Produit précédent', 'Précédent', '', 'chevron-left')}${bt('Enregistrer et produit suivant', 'Enregistrer', 'p')}</div></div></div>`;
const cloture = (o = {}) => {
  const { late, pilot, ssl } = o, n = pilot ? 9 : 8, sslCard = late || ssl;
  const list = pilot ? (ssl ? PSSL_L : PCLOSE_L) : late ? LATE_L : CLOSE_L, done = pilot ? (ssl ? 0 : 5) : late ? 0 : 4;
  return page('journee', `${head(late ? 'Mercredi 2 décembre, journée pas encore clôturée' : 'Jeudi 3 décembre, tous les ateliers')}
${late ? `<section class="card pad p-note p-warn" role="alert"><span class="p-ic">${I('alert-triangle', 24)}</span><div><h2 class="h2">La journée d’hier n’est pas clôturée</h2>
  <p class="p-m0">Clôturez mercredi 2 décembre pour pouvoir ouvrir aujourd’hui, jeudi 3 décembre.</p></div></section>` : ''}
${steps(5)}
${pilot ? stxt('Étape 6 sur 6 : clôture, sans mouvement de stock.', 'Comptez le stock restant en fin de journée. Le stock sera corrigé lors de la validation du rapprochement dans Panel.')
  : stxt(late ? 'Étape 6 sur 6 : clôture de mercredi 2 décembre.' : 'Étape 6 sur 6 : clôture.', 'Pour chaque produit, indiquez ce qui reste vendable demain ; le reste part au rebut.')}
<div class="split p-split">
  ${listPane(`<b>${done} sur ${n}</b> enregistrés`, Math.round(done * 100 / n), list)}
  <section class="card prod">${sslCard ? `
    ${prodHead(`Produit 1 sur ${n}`, 'Croissant au beurre', 'Viennoiserie, courte conservation')}
    <div class="p-info">${I('clock', 24)}<span class="grow"><b>Courte conservation : rien n’est gardé pour demain.</b><small>${pilot
      ? 'Les 22 pièces sont déclarées au rebut, motif « Date dépassée » ; le stock ne bouge pas ce soir.' : 'Les 22 pièces en stock partent au rebut, motif « Date dépassée ».'}</small></span></div>
    <div class="p-res p-down"><span>À jeter</span><b>22 pièces</b></div>
    ${photo(pilot ? 1 : 0)}` : `
    ${prodHead(`Produit ${pilot ? 6 : 5} sur ${n}`, 'Tarte citron meringuée', 'Pâtisserie, tartes, moyenne conservation')}
    <div class="qlbl"><label class="lbl" for="q">${pilot ? 'Compté, vendable demain' : 'Vendable demain'}</label><span class="small">${pilot ? 'Dans le système' : 'En stock ce soir'} : <b>2 pièces</b></span></div>
    <div class="qty"><input id="q" value="1" inputmode="numeric"><span>pièces</span></div>
    ${steppers()}
    <div class="g2 quick"><button class="btn">Tout garder (2)</button><button class="btn">Tout jeter (0)</button></div>
    <div class="p-res p-down"><span>À jeter</span><b>1 pièce</b></div>
    ${reasons('Abîmé', 'Motif du rebut')}
    ${photo(1)}`}
  </section>
</div>${end(pilot ? (ssl ? 'pssl' : 'pkeep') : late ? 'retard' : 'cloture')}`, closeDock(pilot, sslCard ? '22 pièces' : '2 pièces', sslCard ? '0 pièce' : '1 pièce'));
};
SCREENS['jp-cloture'] = () => cloture();
SCREENS['jp-retard'] = () => cloture({ late: 1 });

/* ── Résumé avant de clôturer, puis journée clôturée ─────────────────── */
const WASTE = [['Croissant au beurre', '22 pièces', 'Date dépassée'], ['Pain au chocolat', '15 pièces', 'Date dépassée'], ['Chausson aux pommes', '3 pièces', 'Date dépassée'], ['Tarte citron meringuée', '1 pièce', 'Abîmé']];
const KEEP = [['Éclair chocolat', '12 pièces', 'Moyenne conservation'], ['Tarte citron meringuée', '1 pièce', 'Moyenne conservation'], ['Pâte feuilletée', '1,8 kg', 'Moyenne conservation'], ['Macaron pistache', '20 pièces', 'Longue conservation'], ['Cookie noisette', '14 pièces', 'Longue conservation']];
const PWASTE = [['Croissant au beurre', '22 pièces', 'Date dépassée'], ['Pain au chocolat', '15 pièces', 'Date dépassée'], ['Chausson aux pommes', '3 pièces', 'Date dépassée'], ['Éclair chocolat', '1 pièce', 'Abîmé'],
  ['Tarte citron meringuée', '1 pièce', 'Abîmé'], ['Cookie noisette', '1 pièce', 'Dégustation'], ['Pâte feuilletée', '0,2 kg', 'Qualité']];
const PKEEP = [['Éclair chocolat', '11 pièces', 'Moyenne conservation'], ['Tarte citron meringuée', '1 pièce', 'Moyenne conservation'], ['Pâte feuilletée', '1,6 kg', 'Moyenne conservation'], ['Macaron pistache', '20 pièces', 'Longue conservation'], ['Cookie noisette', '13 pièces', 'Longue conservation']];
const lrow = (n, q, d) => `<div class="p-lrow"><span class="p-sn"><b>${n}</b><small>${d}</small></span><b class="p-lq">${q}</b></div>`;
const dechets = (pilot = 0) => {
  const W = pilot ? PWASTE : WASTE, K2 = pilot ? PKEEP : KEEP, wt = pilot ? '43&nbsp;pièces et 0,2&nbsp;kg' : '41 pièces', kt = pilot ? '45&nbsp;pièces et 1,6&nbsp;kg' : '47&nbsp;pièces et 1,8&nbsp;kg';
  return page('journee', `${head('Jeudi 3 décembre, tous les ateliers')}
${steps(5)}
${stxt('Résumé de la clôture.', 'Vérifiez avant de clôturer : ensuite, la journée ne se modifie plus.')}
${pilot ? `<section class="card pad p-note"><span class="p-ic">${I('clipboard-check', 24)}</span><div><h2 class="h2">Aucun mouvement de stock ce soir</h2>
  <p class="p-m0">Le comptage final sert au rapprochement. Validez le rapprochement dans Panel.</p></div></section>` : ''}
<section class="card facts p-sum" aria-label="Totaux"><div class="g2">${fact('trash', 'À jeter', wt, `${W.length} produits, ${W.length} photos`)}${fact('calendar-days', 'Gardé pour demain', kt, `${K2.length} produits`)}</div></section>
${secnav('Résumé', [['p-jet', 'À jeter', W.length], ['p-garde', 'Pour demain', K2.length]], 'p-jet')}
${grp('p-jet', 'À jeter', `<div class="card p-list">${sh('À jeter', `${wt}, motif et photo pour chaque produit`)}${W.map(([n, q, r]) => lrow(n, q, r + ', 1 photo')).join('')}</div>`)}
${grp('p-garde', 'Pour demain', `<div class="card p-list">${sh('Pour demain', `${kt}, vendables vendredi 4 décembre`)}${K2.map(([n, q, l]) => lrow(n, q, l)).join('')}</div>`)}`,
  dock(bt('Revenir aux produits', 'Revenir', '', 'chevron-left'), bt('Clôturer la journée', '', 'p')));
};
SCREENS['jp-dechets'] = () => dechets();

const CLOSED = [['Viennoiserie', [['Croissant au beurre', '4 pièces', '0 pièce'], ['Pain au chocolat', '3 pièces', '0 pièce'], ['Chausson aux pommes', '1 pièce', '0 pièce'], ['Pâte feuilletée', '0 kg', '1,2 kg']]],
  ['Pâtisserie', [['Éclair chocolat', '1 pièce', '3 pièces'], ['Tarte citron meringuée', '1 pièce', '0 pièce'], ['Macaron pistache', '0 pièce', '14 pièces'], ['Cookie noisette', '0 pièce', '9 pièces']]]];
SCREENS['jp-close'] = () => page('journee', `${head('Jeudi 3 décembre, journée clôturée')}
${steps(6)}
<section class="card pad p-note p-ok"><span class="p-ic">${I('check-circle', 24)}</span><div><h2 class="h2">Journée clôturée</h2>
  <p class="p-m0">Le stock de ce soir est enregistré ; cette journée ne se modifie plus. Demain, vendredi 4 décembre, commence par l’étape « Veille ».</p></div></section>
<section class="card facts p-sum" aria-label="Totaux"><div class="g2">${fact('trash', 'Jeté', '10 pièces', '5 produits')}${fact('calendar-days', 'Gardé pour demain', '26 pièces et 1,2 kg', '4 produits')}</div></section>
${secnav('Ateliers', CLOSED.map(([s, l]) => ['p-c-' + s.slice(0, 4).toLowerCase(), s, l.length]), 'p-c-vien')}
${CLOSED.map(([s, l]) => grp('p-c-' + s.slice(0, 4).toLowerCase(), s, `<div class="card p-list"><div class="sec-h"><h2 class="h2">${s}</h2><span class="sub">${l.length} produits</span></div>
  <div class="p-crow p-chead" aria-hidden="true"><span>Produit</span><span>Jeté</span><span>Pour demain</span></div>
  ${l.map(([n, w, k]) => `<div class="p-crow"><b>${n}</b><span><small class="mob">Jeté : </small>${w}</span><span><small class="mob">Pour demain : </small>${k}</span></div>`).join('')}</div>`)).join('')}`);

/* ── Mode pilote (reconciliation_pilot: true) avec le formulaire commun (pilot_closing_waste_supported: true, commit e578f7c) ──
   Même pavé, même pied fixe, motif et photo dès qu'il y a un déchet ; seul le texte change : aucun mouvement de stock ce soir,
   le stock est corrigé à la validation du rapprochement dans Panel. Envoi : close_draft puis close avec closing_count_only et reported_waste_quantity. */
SCREENS['jp-pilote'] = () => cloture({ pilot: 1, ssl: 1 });
SCREENS['jp-pilote-compter'] = () => cloture({ pilot: 1 });
SCREENS['jp-pilote-resume'] = () => dechets(1);

// Journée clôturée en mode pilote : la page lit closing.count_only et closing.lines[].counted_quantity, rien d'autre.
const PIL = [6, 7, 8, 9, 1, 2, 3, 4, 5]; // ordre de l'assistant : Pâtisserie, puis Viennoiserie
const CNT = { 6: 11, 7: 1, 8: 20, 9: 13, 1: 0, 2: 0, 3: 0, 4: 0, 5: 1.6 };
const PSEC = [['p-q-pat', 'Pâtisserie'], ['p-q-vien', 'Viennoiserie']];
SCREENS['jp-pilote-close'] = () => page('journee', `${head('Jeudi 3 décembre, journée clôturée')}
${steps(6)}
<section class="card pad p-note p-ok"><span class="p-ic">${I('check-circle', 24)}</span><div><h2 class="h2">Journée clôturée, sans mouvement de stock</h2>
  <p class="p-m0">Le comptage final sert au rapprochement. Validez le rapprochement dans Panel.</p></div></section>
${secnav('Ateliers', PSEC.map(([id, s]) => ['c' + id, s, P.filter(p => p[2] === s).length]), 'cp-q-pat')}
${PSEC.map(([id, s]) => grp('c' + id, s, `<div class="card p-list"><div class="sec-h"><h2 class="h2">${s}</h2><span class="sub">${P.filter(p => p[2] === s).length} produits</span></div>
  <div class="p-crow p-crow2 p-chead" aria-hidden="true"><span>Produit</span><span>Quantité comptée</span></div>
  ${PIL.map(byId).filter(p => p[2] === s).map(([id, n, , , , , un]) => `<div class="p-crow p-crow2"><b>${n}</b><span><small class="mob">Compté : </small>${u(CNT[id], un)}</span></div>`).join('')}</div>`)).join('')}`);
}
