/* Écrans du groupe b : ajouter chaque écran à K.SCREENS. */
{
const { I, IMG, page, drawer, radio, kv, SCREENS } = K;

/* Icônes manquantes (trait 24 × 24, style Lucide) */
ICONS['truck'] = '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><path d="M17 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/><path d="M7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/>';

/* ── Aides communes ── */
const mob = () => innerWidth <= 600;
const back = l => `<p class="small back">${I('chevron-left', 18)} ${l}</p>`;
/* Barre de sections : app.js fait défiler jusqu’à la section, y met le focus et garde la section en cours surlignée. */
const secnav = (label, items, cur, start) => `<nav class="secnav" aria-label="${label}"${start ? ` data-start="${start}"` : ''}><div class="seg">${items.map(([id, l, n]) =>
  `<a href="#${id}" class="${id === cur ? 'on' : ''}"${id === cur ? ' aria-current="true"' : ''}>${l}${n != null ? ` <span class="n">${n}</span>` : ''}</a>`).join('')}</div></nav>`;
const grp = (id, label, body) => `<section class="pgrp" id="${id}" tabindex="-1" aria-label="${label}">${body}</section>`;
const stepper = (v, name, what = 'Quantité') => `<div class="b-step"><button class="b-sb" aria-label="Un de moins : ${name}">${I('minus')}</button>
  <input class="b-si" value="${v}" inputmode="numeric" aria-label="${what} : ${name}"><button class="b-sb" aria-label="Un de plus : ${name}">${I('plus')}</button></div>`;
const fact = (ic, k, v, s) => `<div class="fact"><span class="k">${I(ic, 18)}${k}</span><b>${v}</b><small>${s}</small></div>`;
const dock = (sum, btn) => `<div class="dock"><div class="dock-in b-dock">${sum ? `<p class="b-dsum tab-only">${sum}</p>` : ''}${btn}</div></div>`;

/* ════════ 1. Livraisons : réception des marchandises ════════ */
/* Données : GET /shops/{id}/kitchen-deliveries (id, supplier_name, status, delivery_date en jour seulement, product_count, pack_count). */
const DL_SECS = [['attendues', 'À réceptionner', 2], ['recues', 'Réceptionnées', 3]];
const EXPECTED = [
  ['<span class="tag warn">' + I('truck') + 'En transit</span>', 'Laiterie des Fagnes', 'Commande n° 5012', '5 produits', '33 colis', 'p'],
  ['<span class="tag">' + I('clock') + 'Nouvelle</span>', 'Moulins de la Dyle', 'Commande n° 5013', '4 produits', '22 colis', 's']];
const RECEIVED = [
  ['Emballages Meuse', 'Mercredi 2 décembre · n° 5010', '3 produits, 6 colis'],
  ['Primeurs du Sablon', 'Mardi 1er décembre · n° 5008', '4 produits, 15 colis'],
  ['Laiterie des Fagnes', 'Lundi 30 novembre · n° 5007', '5 produits, 31 colis']];
const livraisons = () => page(mob() ? 'plus' : 'livraisons', `
<div class="head"><div class="grow"><h1>Livraisons</h1><p>Jeudi 3 décembre</p></div>
  <button class="btn tab-only">${I('refresh-cw')}Actualiser</button></div>
<div class="b-col">
${secnav('Sections des livraisons', DL_SECS, 'attendues')}
${grp('attendues', 'À réceptionner aujourd’hui', `<div class="b-sh"><h2 class="h2">À réceptionner aujourd’hui</h2><span class="sub">2 livraisons</span></div>
  ${EXPECTED.map(([st, n, d, k, c, btn]) => `<article class="card b-dl">
    <span class="b-when">${st}<small>Prévue aujourd’hui</small></span>
    <span class="b-who"><b>${n}</b><small>${d}</small></span>
    <span class="b-ctl">${I('package')}<span><b>${k}</b><small>${c}</small></span></span>
    <button class="btn ${btn} b-go">${I('package')}Réceptionner</button></article>`).join('')}`)}
${grp('recues', 'Réceptionnées', `<div class="b-sh"><h2 class="h2">Réceptionnées</h2><span class="sub">Ouvrez une livraison pour voir l’écart de chaque ligne</span></div>
  <div class="card b-list">${RECEIVED.map(([n, d, c]) => `<a class="b-rrow"><span class="b-who"><b>${n}</b><small>${d}</small></span><span class="b-cnt">${I('package', 18)}${c}</span><span class="tag ok">${I('check')}Réceptionnée</span><span class="og">${I('chevron-right')}</span></a>`).join('')}</div>
  <section class="card b-help" aria-label="Produit manquant ou abîmé"><span class="b-help-t"><b>Un produit manquant ou abîmé ?</b><small>Créez la réclamation sur la commande de la livraison concernée.</small></span>
    <button class="btn">${I('send')}Nouvelle réclamation</button></section>`)}
<button class="btn w mob">${I('refresh-cw')}Actualiser la liste</button>
</div>`);

/* ── 1 bis. Réception d’une livraison : Laiterie des Fagnes, n° 5012 ── */
/* Données : GET /shops/{id}/kitchen-deliveries/{id} ; envoi : POST …/receive avec shipment_revision, delivered_on et quantities, rien d’autre. */
const RC_SECS = [['arrivee', 'Arrivée'], ['quantites', 'Quantités'], ['ecart', 'À vérifier'], ['validation', 'Validation']];
const LINES = [['Beurre doux 82 %, plaque 2 kg', 'LF-2204', 6, 6], ['Crème fraîche 35 %, 1 L', 'LF-1310', 8, 8], ['Lait entier, 1 L', 'LF-1001', 12, 12],
  ['Œufs frais calibre M, plateau de 30', 'LF-3030', 4, 3], ['Mascarpone, 500 g', 'LF-1550', 3, 3, 1]];
const reception = (start = '') => page(mob() ? 'plus' : 'livraisons', `
<div class="head"><div class="grow">${back('Livraisons')}<h1>Laiterie des Fagnes</h1><p>Commande n° 5012, prévue aujourd’hui</p></div>
  <span class="tag warn b-htag">${I('truck')}En transit</span></div>
<div class="split b-pf">
  <div class="b-side">
    <section class="card facts" aria-label="Où en est la réception"><div class="g2">
      ${fact('truck', 'Arrivée', '07:42', 'Jeudi 3 décembre')}${fact('package', 'Produits', '5', 'Dont 1 hors catalogue')}
      ${fact('package', 'Colis reçus', '32 sur 33', '1 colis en moins')}${fact('alert-triangle', 'Écarts', '1', 'Œufs frais : −1')}</div></section>
    <section class="card pad b-note"><h2 class="h2">${I('clock', 20)}Devant le livreur</h2>
      <p>Comptez les colis et corrigez seulement ce qui diffère de la commande. À l’enregistrement, le stock et les prix d’achat sont mis à jour.</p></section>
  </div>
  <div class="b-main">
    ${secnav('Étapes de la réception', RC_SECS, start || 'arrivee', start)}
    ${grp('arrivee', 'Arrivée', `<div class="card b-card">
      <div class="sec-h"><h2 class="h2">Arrivée</h2><span class="sub">Jour et heure réels</span></div>
      <div class="b-body">
        <div class="g2 m1 b-dt"><div><span class="lbl">Jour de livraison</span><div class="field">${I('calendar')}<span class="grow"><b>Jeudi 3 décembre</b></span></div></div>
          <div><span class="lbl">Heure d’arrivée</span><div class="field">${I('clock')}<span class="grow"><b>07:42</b></span></div></div></div>
        <p class="small b-m0">Proposés à l’heure actuelle : corrigez si le camion est arrivé plus tôt.</p>
        <p class="b-ok">${I('check-circle', 24)}<span><b>Poste ouvert</b><small>La réception peut être enregistrée</small></span></p>
      </div></div>`)}
    ${grp('quantites', 'Quantités', `<div class="card b-card">
      <div class="sec-h"><h2 class="h2">Quantités</h2><span class="sub">32 colis reçus sur 33</span></div>
      <p class="b-hint">${I('circle-alert', 18)}<span>Les quantités reçues reprennent la commande : corrigez seulement ce qui manque ou ce que vous refusez.</span></p>
      <div class="b-lh"><span>Produit</span><span>Commandé</span><span>Reçu</span><span>Écart</span></div>
      ${LINES.map(([n, sku, o, r, unmapped]) => `<div class="b-ln${r !== o ? ' warn' : ''}">
        <span class="b-nm"><b>${n}</b><small>Réf. ${sku}</small>${unmapped ? `<small class="b-warn">${I('alert-triangle', 16)}Pas encore relié au catalogue : ne sera pas ajouté au stock</small>` : ''}</span>
        <span class="b-ord"><small class="mob">Commandé</small>${o}</span>${stepper(r, n, 'Colis reçus')}
        <span class="b-dif ${r === o ? 'ok' : 'warn'}"${r === o ? ' aria-label="Sans écart"' : ''}>${r === o ? I('check', 20) : '−' + (o - r)}</span></div>`).join('')}
    </div>`)}
    ${grp('ecart', 'À vérifier', `<div class="card b-card">
      <div class="sec-h"><h2 class="h2">À vérifier</h2><span class="sub">2 lignes</span></div>
      <div class="b-body">
        <div class="b-ec-h"><span><b>Œufs frais calibre M, plateau de 30</b><small>3 reçus sur 4 commandés</small></span><span class="tag warn">−1</span></div>
        <div class="b-ec-h"><span><b>Mascarpone, 500 g</b><small>Pas relié au catalogue : exclu du stock, à confirmer</small></span><span class="tag warn">${I('alert-triangle')}Hors stock</span></div>
        <p class="small b-m0">Produit manquant ou abîmé : après l’enregistrement, créez la réclamation sur la commande n° 5012, dans Réclamations.</p>
      </div></div>`)}
    ${grp('validation', 'Validation', `<div class="card b-card">
      <div class="sec-h"><h2 class="h2">Validation</h2><span class="sub">Avant le départ du livreur</span></div>
      ${kv([['Reçue le', 'Jeudi 3 décembre à 07:42'], ['Colis', '32 reçus sur 33 commandés, 1 plateau d’œufs en moins'],
        ['Hors stock', 'Mascarpone, 500 g : pas encore relié au catalogue'], ['À l’enregistrement', 'Le stock et les prix d’achat sont mis à jour.']])}
      <p class="small b-m0 b-body b-top">« Vérifier et réceptionner » montre d’abord ce résumé : rien n’est enregistré avant votre confirmation.</p>
    </div>`)}
  </div>
</div>`, dock('<b>32 colis sur 33</b> · 1 ligne avec écart', `<button class="btn p">${I('check')}Vérifier et réceptionner</button>`));

/* ════════ 2. Nouvelle commande client ════════ */
/* Données : GET /shops/{id}/clients?type=b2b et ?type=b2c, produits à la vente ; envoi : POST /client-orders (id_client, pick_up_datetime, comment, products) et POST /clients (téléphone, e-mail). */
const NO_SECS = [['client', 'Client'], ['articles', 'Articles'], ['retrait', 'Retrait']];
const commandeNouvelle = () => page('commandes', `
<div class="head"><div class="grow">${back('Commandes')}<h1>Nouvelle commande</h1><p>Client, articles, puis jour et heure de retrait</p></div></div>
<div class="b-split">
  <div class="b-main">
    ${secnav('Étapes de la commande', NO_SECS, 'client')}
    ${grp('client', 'Client', `<div class="card b-card">
      <div class="sec-h"><h2 class="h2">Client</h2><span class="sub">Sofia Marchetti</span></div>
      <div class="b-body">
        <div class="seg b-seg2"><button class="on" aria-pressed="true">Client existant</button><button aria-pressed="false">Nouveau client</button></div>
        <div class="field">${I('search')}<input class="b-in" value="Marchetti" aria-label="Nom ou téléphone du client"><button class="b-x" aria-label="Effacer la recherche">${I('x', 20)}</button></div>
        <div class="opts" role="radiogroup" aria-label="Clients trouvés">${[['Sofia Marchetti', '+32 470 00 00 03 · Particulier', 1], ['Marchetti Traiteur', '+32 2 000 00 07 · Entreprise']].map(([n, s, on]) =>
          `<button class="opt ${on ? 'on' : ''}" role="radio" aria-checked="${on ? 'true' : 'false'}"><span class="grow"><b>${n}</b><small>${s}</small></span>${radio(on)}</button>`).join('')}</div>
        <p class="small b-m0">Pas dans la liste ? « Nouveau client » demande le téléphone (+32…) et, si le client le souhaite, son <span class="b-nw">e-mail</span>.</p>
      </div></div>`)}
    ${grp('articles', 'Articles', `<div class="card b-card">
      <div class="sec-h"><h2 class="h2">Articles</h2><span class="sub">2 produits, 14 pièces</span></div>
      <div class="b-body">
        <div class="field">${I('search')}<span class="grow">Chercher un produit par son nom</span></div>
        <div><p class="lbl">Ajoutés récemment sur cette tablette</p><div class="g2 m1 b-quick">${[['Croissant au beurre', '1,30 €'], ['Pain au chocolat', '1,40 €'], ['Cougnou au sucre', '6,90 €'], ['Baguette tradition', '1,65 €']].map(([n, p]) =>
          `<button class="b-qp"><span class="grow">${n}</span><small>${p}</small>${I('plus', 20)}</button>`).join('')}</div></div>
      </div>
      <div class="b-ols">${[['Cougnou au sucre', '6,90 €', 2, '13,80 €'], ['Croissant au beurre', '1,30 €', 12, '15,60 €']].map(([n, p, q, t]) => `<div class="b-ol">
        <span class="b-nm"><b>${n}</b><small>${p} la pièce</small></span>${stepper(q, n)}<span class="b-lt">${t}</span>
        <button class="b-rm" aria-label="Retirer ${n}">${I('trash', 20)}</button></div>`).join('')}</div>
      <div class="b-tot"><span>Total TTC</span><b>29,40 €</b></div>
    </div>`)}
    ${grp('retrait', 'Retrait', `<div class="card b-card">
      <div class="sec-h"><h2 class="h2">Retrait</h2><span class="sub">Samedi 5 décembre à 10:30</span></div>
      <div class="b-body">
        <div><p class="lbl">Jour</p><div class="g4 b-days" role="radiogroup" aria-label="Jour de retrait">${[['Aujourd’hui', 'jeudi 3'], ['Demain', 'vendredi 4'], ['Samedi', '5 décembre', 1], ['Autre jour', 'calendrier']].map(([d, s, on]) =>
          `<button class="b-day ${on ? 'on' : ''}" role="radio" aria-checked="${on ? 'true' : 'false'}"><b>${d}</b><small>${s}</small></button>`).join('')}</div></div>
        <div><label class="lbl" for="b-h">Heure de retrait</label><div class="field">${I('clock')}<input id="b-h" class="b-in" value="10:30"></div></div>
        <div><label class="lbl" for="b-c">Commentaire pour l’équipe</label><textarea id="b-c" class="area b-area">Deux cougnous emballés séparément, pour offrir.</textarea></div>
      </div></div>`)}
  </div>
  <aside class="card pad b-sum tab-only" aria-label="Récapitulatif">
    <h2 class="h2">Récapitulatif</h2>
    <dl class="b-dl2"><dt>Client</dt><dd>Sofia Marchetti, +32 470 00 00 03</dd><dt>Retrait</dt><dd>Samedi 5 décembre à 10:30</dd>
      <dt>Articles</dt><dd>2 cougnous au sucre, 12 croissants au beurre</dd></dl>
    <div class="b-tot b-tot2"><span>Total TTC</span><b>29,40 €</b></div>
  </aside>
</div>`, dock(null, `<button class="btn tab-only">Annuler</button><button class="btn p">${I('check')}Enregistrer la commande</button>`));

/* ════════ 3. Détail d’une commande client : n° 1042 ════════ */
/* Données : GET /client-orders/{id}?include=products ; actions existantes : modifier (/orders/{id}/edit, PATCH /client-orders/{id}) et annuler (DELETE). */
const ARTS = [[6, 'Croissant au beurre', '1,30 €', '7,80 €'], [6, 'Pain au chocolat', '1,40 €', '8,40 €'], [1, 'Tarte aux fraises, 6 parts', '18,90 €', '18,90 €'], [2, 'Baguette tradition', '1,65 €', '3,30 €']];
const commande = () => page('commandes', `
<div class="head"><div class="grow">${back('Commandes')}<h1>Claire Dubois</h1><p>Commande n° 1042, retrait aujourd’hui à 09:30</p></div>
  <span class="tag info b-htag">Nouvelle</span></div>
<div class="split b-pf">
  <div class="b-side">
    <section class="card facts" aria-label="À retenir"><div class="g2">
      ${fact('clock', 'Retrait', '09:30', 'Aujourd’hui')}${fact('tag', 'Montant', '38,40 €', 'TVA 6 % comprise')}
      ${fact('package', 'Articles', '4', '15 pièces')}${fact('receipt', 'Statut', 'Nouvelle', 'Prise hier à 17:42')}</div></section>
    <section class="card pad b-note"><h2 class="h2">${I('message-square', 20)}Commentaire</h2>
      <p><b>Écrire « Joyeux anniversaire » sur la tarte, merci.</b></p></section>
  </div>
  <div class="b-main">
    ${secnav('Sections de la commande', [['articles', 'Articles'], ['client', 'Client'], ['suivi', 'Suivi']], 'articles')}
    ${grp('articles', 'Articles', `<div class="card b-card">
      <div class="sec-h"><h2 class="h2">Articles</h2><span class="sub">15 pièces, 1 étiquette par pièce</span></div>
      ${ARTS.map(([q, n, p, t]) => `<div class="b-art"><span class="b-q" aria-label="${q} pièce${q > 1 ? 's' : ''}">${q}</span><span class="b-nm"><b>${n}</b><small>${p} la pièce</small></span><span class="b-lt">${t}</span></div>`).join('')}
      <div class="b-tot"><span>Total TTC<small>dont TVA 6 % : 2,17 €</small></span><b>38,40 €</b></div>
    </div>`)}
    ${grp('client', 'Client', `<div class="card b-card">
      <div class="sec-h"><h2 class="h2">Client</h2><span class="sub">Particulier</span></div>
      ${kv([['Nom', 'Claire Dubois'], ['Téléphone', '+32 470 00 00 01'], ['E-mail', 'claire.dubois@example.com'], ['Ville', 'Bruxelles']])}
    </div>`)}
    ${grp('suivi', 'Suivi', `<div class="card b-card">
      <div class="sec-h"><h2 class="h2">Suivi</h2><span class="sub">Étape actuelle : Nouvelle</span></div>
      <div class="b-body"><ol class="g4 b-flow" aria-label="Étapes de la commande">${['Nouvelle', 'En production', 'Terminée', 'Retirée'].map((s, i) =>
        `<li class="${i === 0 ? 'on' : ''}"${i === 0 ? ' aria-current="step"' : ''}><span class="b-fn">${i + 1}</span><span>${s}</span></li>`).join('')}</ol></div>
      ${kv([['Prise par', 'Nathan Colin, mercredi 2 décembre à 17:42'], ['Terminée', 'Pas encore'], ['Retirée', 'Pas encore'], ['Référence', '52ea516915']])}
      <div class="b-body b-top"><button class="btn w b-danger">${I('trash')}Annuler la commande</button></div>
    </div>`)}
  </div>
</div>`, dock('À préparer pour 09:30 : <b>4 articles, 15 pièces</b>', `<button class="btn p">${I('square-pen')}Modifier la commande</button>`));

/* ════════ 4. Réclamations ════════ */
/* Données : GET /shops/{id}/material-complaints (complaint_key, created_at, updated_at, supplier_name, material_name, supplier_sku, order_key, reason_name, qty, unit_name,
   status NEW / IN_REVIEW / ACCEPTED / REJECTED, description, production_response, requested_action, accepted_qty, compensation_method, attachments) ; pièce jointe : GET …/attachments/{id}/presigned-url. */
const RCL = [
  ['R-0042', 'Mardi 1er décembre', '08:25', 'Primeurs du Sablon', 'Fraises gariguette, barquette 500 g', 'Produit abîmé', '2 pièces · CMD-2026-5008', '2 photos', ['warn', 'En cours'], 'Mise à jour le 2 décembre', 'Nous vérifions avec le transporteur.'],
  ['R-0041', 'Mardi 1er décembre', '08:20', 'Primeurs du Sablon', 'Citrons jaunes, filet 1 kg', 'Produit manquant', '1 pièce · CMD-2026-5008', 'Sans photo', ['info', 'Envoyée'], 'Sans réponse', null],
  ['R-0039', 'Mardi 24 novembre', '09:10', 'Moulins de la Dyle', 'Farine de froment T45, sac 25 kg', 'Produit abîmé', '1 pièce · CMD-2026-4987', '1 photo', ['ok', 'Acceptée'], 'Mise à jour le 26 novembre', 'Sac remplacé à la prochaine livraison.'],
  ['R-0036', 'Mardi 17 novembre', '14:30', 'Emballages Meuse', 'Sachet cougnou 20x35', 'Mauvais produit', '200 pièces · CMD-2026-4950', 'Sans photo', ['late', 'Refusée'], 'Mise à jour le 19 novembre', 'La référence 15x30 figurait sur la commande.']];
const rcCard = ([k, d, h, sup, prod, why, q, ph, [tk, tl], upd, resp]) => `<a class="card b-rc">
  <span class="b-rd"><b>${d}</b><small>${h} · n° ${k}</small></span>
  <span class="b-who"><b>${sup}</b><small>${prod}</small></span>
  <span class="b-rw"><b>${why}</b><small>${q}</small><small>${I(ph === 'Sans photo' ? 'camera' : 'paperclip', 16)}${ph}</small></span>
  <span class="b-rs"><span class="tag ${tk}">${tl}</span><small>${upd}</small></span>
  <span class="og">${I('chevron-right')}</span>
  ${resp ? `<p class="b-resp">${I('message-square', 18)}<span><b>Réponse du fournisseur :</b> ${resp}</span></p>` : ''}</a>`;
const reclamations = () => page('plus', `
<div class="head"><div class="grow"><h1>Réclamations</h1><p>Produits livrés abîmés, manquants ou non conformes</p></div>
  <button class="btn p tab-only">${I('plus')}Nouvelle réclamation</button></div>
<section class="card b-alert" aria-label="Écart à la livraison"><span class="tile-ic">${I('package', 24)}</span>
  <span class="b-alert-t"><b>Un écart à la livraison ?</b><small>Les quantités reçues se voient dans Livraisons : ouvrez la livraison, puis créez la réclamation sur sa commande.</small></span>
  <button class="btn">${I('truck')}Voir les livraisons</button></section>
<div class="b-filt"><div class="seg b-seg4"><a class="on" aria-current="true">Toutes <span class="n">4</span></a><a>En attente <span class="n">2</span></a><a>Acceptées <span class="n">1</span></a><a>Refusées <span class="n">1</span></a></div>
  <button class="field b-sel">${I('truck')}<span class="grow">Fournisseur <b>Tous</b></span>${I('chevron-down', 18)}</button></div>
<div class="b-col">
${[['En attente du fournisseur', '2 réclamations', RCL.slice(0, 2)], ['Clôturées', '2 réclamations', RCL.slice(2)]].map(([t, sub, list]) =>
  `<section class="b-grp" aria-label="${t}"><div class="b-sh"><h2 class="h2">${t}</h2><span class="sub">${sub}</span></div>
  <div class="olist">${list.map(rcCard).join('')}</div></section>`).join('')}
</div>
<button class="btn p w mob b-newr">${I('plus')}Nouvelle réclamation</button>`);

/* Variante : détail d’une réclamation, dans un tiroir à droite (remplace la fenêtre modale) */
const reclamationDetail = () => reclamations() + drawer('Réclamation n° R-0042', 'Réclamation n° R-0042', `<div class="dr-b">
  <div class="b-drh"><span class="tag warn">En cours</span><span class="sub">Mise à jour mercredi 2 décembre à 10:05</span></div>
  <div class="card b-drk">${kv([['Fournisseur', 'Primeurs du Sablon'], ['Produit', 'Fraises gariguette, barquette 500 g <span class="b-nw">(réf. PS-0412)</span>'], ['Commande', 'CMD-2026-5008'],
    ['Problème', 'Produit abîmé, 2 pièces'], ['Demande', 'Remplacement'], ['Signalée', 'Mardi 1er décembre à 08:25']])}</div>
  <div><p class="lbl">Description</p><p class="b-txt">Deux barquettes écrasées au fond du colis, fruits coulants.</p></div>
  <div><p class="lbl">Réponse du fournisseur</p><p class="b-txt b-ans">Nous vérifions avec le transporteur.</p></div>
  <div><p class="lbl">Pièces jointes</p><div class="g2 b-att">${[1, 2].map(i => `<button class="b-file"><span class="noimg">${I('camera', 24)}</span><span class="b-fl"><b>photo-${i}.jpg</b><small>402 Ko</small></span></button>`).join('')}</div></div>
</div>`);

/* ════════ 5. Nouvelle réclamation ════════ */
/* Données : GET /shops/{id}/orders?status=DELIVERED&include=products (id, order_key, delivered_on ; produits : material_name, supplier_sku, unit_name, pack_quantity, pack_size_in_base_unit)
   et GET /material-complaint-reasons ; envoi : POST /material-complaints (id_order, id_material, supplier_sku, id_unit, product_quantity, complaint_reason_code, description)
   puis POST /material-complaints/{id}/attachments. */
const RN_SECS = [['livraison', 'Livraison'], ['produit', 'Produit'], ['probleme', 'Problème'], ['photos', 'Photos']];
const REASONS = [['Produit abîmé'], ['Produit manquant'], ['Température trop haute', 1], ['Date trop courte'], ['Mauvais produit'], ['Autre']];
const reclamationNouvelle = () => page('plus', `
<div class="head"><div class="grow">${back('Réclamations')}<h1>Nouvelle réclamation</h1><p>Pour un produit livré abîmé, manquant ou non conforme</p></div></div>
<div class="b-split">
  <div class="b-main">
    ${secnav('Étapes de la réclamation', RN_SECS, 'livraison')}
    ${grp('livraison', 'Livraison', `<div class="card b-card">
      <div class="sec-h"><h2 class="h2">Livraison</h2><span class="sub">CMD-2026-5007</span></div>
      <div class="b-body"><div class="opts" role="radiogroup" aria-label="Commande livrée">${[['CMD-2026-5010', 'Livrée mercredi 2 décembre à 14:20'], ['CMD-2026-5008', 'Livrée mardi 1er décembre à 08:10'], ['CMD-2026-5007', 'Livrée lundi 30 novembre à 07:35', 1]].map(([n, s, on]) =>
        `<button class="opt ${on ? 'on' : ''}" role="radio" aria-checked="${on ? 'true' : 'false'}"><span class="grow"><b>${n}</b><small>${s}</small></span>${radio(on)}</button>`).join('')}</div>
        <p class="small b-m0">Commandes livrées, de la plus récente à la plus ancienne.</p></div></div>`)}
    ${grp('produit', 'Produit', `<div class="card b-card">
      <div class="sec-h"><h2 class="h2">Produit</h2><span class="sub">Crème fraîche 35 %, 1 L</span></div>
      <div class="b-body"><div class="opts" role="radiogroup" aria-label="Produit concerné">${[['Beurre doux 82 %, plaque 2 kg', '6 colis livrés · réf. LF-2204'], ['Crème fraîche 35 %, 1 L', '8 colis livrés · réf. LF-1310', 1], ['Lait entier, 1 L', '12 colis livrés · réf. LF-1001']].map(([n, s, on]) =>
        `<button class="opt ${on ? 'on' : ''}" role="radio" aria-checked="${on ? 'true' : 'false'}"><span class="grow"><b>${n}</b><small>${s}</small></span>${radio(on)}</button>`).join('')}</div>
        <div class="b-qrow"><span><span class="lbl b-mb0">Quantité concernée</span><small class="sub">En pièces, 8 au plus</small></span>${stepper(1, 'Crème fraîche 35 %, 1 L', 'Pièces concernées')}</div></div></div>`)}
    ${grp('probleme', 'Problème', `<div class="card b-card">
      <div class="sec-h"><h2 class="h2">Problème</h2><span class="sub">Un motif</span></div>
      <div class="b-body"><div class="g2 m1 b-reasons" role="radiogroup" aria-label="Motif">${REASONS.map(([l, on]) =>
        `<button class="b-pk ${on ? 'on' : ''}" role="radio" aria-checked="${on ? 'true' : 'false'}"><span class="grow">${l}</span>${radio(on)}</button>`).join('')}</div>
        <div><label class="lbl" for="b-d">Ce que vous avez constaté</label><textarea id="b-d" class="area b-area">7 °C mesurés à la livraison. Colis refusé et rendu au livreur.</textarea></div>
        <p class="small b-m0">Ce texte part tel quel avec la réclamation et ses pièces jointes.</p></div></div>`)}
    ${grp('photos', 'Photos', `<div class="card b-card">
      <div class="sec-h"><h2 class="h2">Photos</h2><span class="sub">Facultatives, 2 au plus</span></div>
      <div class="b-body"><div class="g2 b-shots">${[1, 2].map(i => `<button class="b-shot">${I('camera', 28)}<b>Photo ${i}</b><small>Prendre ou choisir</small></button>`).join('')}</div>
        <p class="small b-m0">Photo du produit ou de l’étiquette ; un PDF ou un document Word est aussi accepté.</p></div></div>`)}
    <section class="card pad b-next" aria-label="Après l’envoi"><h2 class="h2">Après l’envoi</h2>
      <ol class="b-nx">${['La réclamation apparaît dans Réclamations, au statut Envoyée.', 'La réponse du fournisseur s’y affiche dès qu’elle arrive.', 'Acceptée : la quantité acceptée et la compensation (remplacement, note de crédit ou remboursement) y figurent.'].map((t, i) =>
        `<li><span class="b-fn">${i + 1}</span><span>${t}</span></li>`).join('')}</ol></section>
  </div>
  <aside class="card pad b-sum tab-only" aria-label="Votre réclamation">
    <h2 class="h2">Votre réclamation</h2>
    <dl class="b-dl2"><dt>Commande</dt><dd>CMD-2026-5007, livrée lundi 30 novembre</dd><dt>Produit</dt><dd>Crème fraîche 35 %, 1 L</dd>
      <dt>Quantité</dt><dd>1 pièce</dd><dt>Problème</dt><dd>Température trop haute</dd><dt>Photos</dt><dd>Aucune pour l’instant</dd></dl>
  </aside>
</div>`, dock(null, `<button class="btn tab-only">Annuler</button><button class="btn p">${I('send')}Envoyer la réclamation</button>`));

Object.assign(SCREENS, {
  livraisons, 'livraisons-recep': () => reception('quantites'),
  'commande-nouvelle': commandeNouvelle, commande, reclamations, 'reclamations-detail': reclamationDetail, 'reclamation-nouvelle': reclamationNouvelle,
});
}
