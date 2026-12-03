/* Écrans du groupe c : ajouter chaque écran à K.SCREENS. */
{
const { I, IMG, LOGO, page, tabs, drawer, radio, kv, SCREENS } = K;

/* Icônes manquantes (trait 24 × 24, style Lucide) */
ICONS['volume-2'] = '<path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.4 18.4a9 9 0 0 0 0-12.8"/>';
ICONS['tablet'] = '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M12 18h.01"/>';
ICONS['key-round'] = '<path d="M2.6 18.4A2 2 0 0 0 2 19.8V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.2a2 2 0 0 0 1.4-.6l.8-.8a6.5 6.5 0 1 0-4-4z"/><path d="M16.5 7.5h.01"/>';
ICONS['map-search'] = '<path d="M14.1 6.9 9 4.3a2 2 0 0 0-1.8 0L3.6 6.1A1 1 0 0 0 3 7v12.4a.6.6 0 0 0 .9.5l3.3-1.6a2 2 0 0 1 1.8 0l2 1"/><path d="M9 4.3v14"/><path d="M15 7.1V10"/><path d="m21 21-1.9-1.9"/><path d="M17 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/>';

const brand = () => `<a class="brand"><img src="${LOGO}" alt="L'Atelier"><span>Cuisine</span></a>`;
/* Données réelles seulement (aucune nouvelle API) :
   le nom du magasin tel que l’API le sert (representative_name de GET /public/shops, name de GET /devices/me) ;
   les personnes du planning du jour avec leur fonction (positions de GET /shops/{id}/employees?include=positions),
   sans horaire : la ligne de planning n’est lue que pour l’identifiant et le nom (StaffService::peopleOf). */
const SHOP = 'L’Atelier — Bruxelles Centre';
const PEOPLE = [['NC', 'Nathan Colin', 'Boulanger'], ['MK', 'Marek Kowalski', 'Pâtissier'], ['A', 'Ali', 'Vendeur']];

/* ── 1. Connexion de la tablette au magasin (sans barres) ─────────── */
SCREENS['connexion'] = () => `<div class="c-auth"><div class="c-auth-in">
  <div class="c-auth-brand">${brand()}</div>
  <section class="card c-auth-card" aria-labelledby="c-auth-t">
    <h1 id="c-auth-t" class="c-h1">Connexion de la tablette</h1>
    <p class="sub c-auth-sub">Reliez cette tablette à votre magasin.</p>
    <form class="c-form" onsubmit="return false">
      <div><label class="lbl" for="c-shop">Magasin</label>
        <button type="button" class="field c-sel" id="c-shop">${I('store')}<span class="grow"><b>${SHOP}</b></span>${I('chevron-down', 18)}</button></div>
      <div><label class="lbl" for="c-login">Identifiant</label>
        <div class="field">${I('user')}<input id="c-login" class="c-in" value="atelier.bruxelles" autocomplete="username"></div></div>
      <div><label class="lbl" for="c-pass">Mot de passe</label>
        <div class="c-pass"><div class="field c-focus">${I('lock')}<input id="c-pass" class="c-in" type="password" value="atelier" autocomplete="current-password"></div>
        <button type="button" class="btn c-show" aria-pressed="false">${I('eye')}Afficher</button></div></div>
      <button class="btn p w c-go">${I('log-in')}Connecter la tablette</button>
    </form>
    <div class="c-note">${I('user-check', 24)}<p><b>Ensuite, chacun prend son poste</b> en touchant son nom et en tapant son code PIN personnel.</p></div>
  </section>
  <p class="c-help">Accès oubliés ? Demandez l’identifiant et le mot de passe à votre responsable.</p>
</div></div>`;

/* ── 2. Accueil quand personne n’a pris son poste ─────────────────── */
const topLibre = () => `<header class="top"><div class="top-in">
  ${brand()}
  <button class="ctl tab-only"><span class="k">Atelier</span> Tous ${I('chevron-down', 18)}</button>
  <button class="ctl c-who-ctl" aria-label="Personne au poste : prendre mon poste"><span class="ini c-ini0">${I('user', 18)}</span><span class="tab-only">Prendre mon poste</span>${I('chevron-down', 18)}</button>
  <button class="iconbtn" aria-label="Menu">${I('menu')}</button>
</div></header>`;
const appLibre = (body, extra = '') => `<div class="app">${topLibre()}<main>${body}</main>${extra}${tabs('accueil')}</div>`;
const MODS = [
  ['list-checks', 'Journée de production', '<span class="tag warn">' + I('clock') + 'À ouvrir</span>', '7 produits à confirmer avant l’ouverture de 06:30.', 1],
  ['clipboard-check', 'Checklists', '<span class="tag late">' + I('alert-triangle') + '1 en retard</span>', 'Ouverture du magasin, prévue à 06:00 : 1 tâche faite sur 5.', 1],
  ['receipt', 'Commandes clients', '<span class="tag info">4 en attente</span>', 'Prochaine commande à 09:30 : Claire Dubois.', 1],
  ['notebook', 'Fiches de production', '<span class="tag">12 produits</span>', 'Recettes, conservation, réchauffe et étiquettes.', 0]];
const accueilLibre = (extra = '') => appLibre(`
<div class="head"><div class="grow"><h1>Bonjour</h1><p>Jeudi 3 décembre, ${SHOP}</p></div></div>
<section class="card c-who" aria-labelledby="c-who-t">
  <div class="c-who-h"><span class="tile-ic">${I('user-check', 24)}</span><div><h2 class="h2" id="c-who-t">Qui utilise la tablette ?</h2>
    <p class="sub">Touchez votre nom, puis tapez votre code PIN : les tâches que vous validez seront à votre nom.</p></div></div>
  <p class="lbl c-who-l" id="c-who-l">Au planning aujourd’hui</p>
  <div class="g3 m1 c-people" role="list" aria-labelledby="c-who-l">${PEOPLE.map(([i, n, h]) =>
    `<button class="opt c-person" role="listitem"><span class="ini">${i}</span><span class="grow"><b>${n}</b><small>${h}</small></span>${I('chevron-right')}</button>`).join('')}</div>
  <p class="c-who-f">${I('circle-alert', 18)}<span>Votre nom n’apparaît pas ? Seules les personnes au planning d’aujourd’hui peuvent prendre leur poste : prévenez votre responsable.</span></p>
</section>
<h2 class="h2 sec">Aujourd’hui au magasin</h2>
<div class="g4 m1 c-mods">${MODS.map(([ic, t, tag, txt, lock]) => `<a class="card c-mod"><span class="tile-ic">${I(ic, 24)}</span>
  <span class="c-mod-b"><b class="c-mod-t">${t}</b><span class="c-mod-g">${tag}</span><span class="c-mod-x">${txt}</span>
  <span class="c-mod-f ${lock ? 'lk' : ''}">${lock ? I('lock', 18) + 'Avec votre poste' : I('eye', 18) + 'Ouvert à tous'}</span></span></a>`).join('')}</div>
<h2 class="h2 sec">Autres outils</h2>
<div class="g4 tools c-tools">${[['package', 'Livraisons'], ['tag', 'Étiquettes'], ['calendar-days', '<span class="tab-only">Plan de production</span><span class="mob">Plan</span>'], ['layers', 'Inventaire']].map(([ic, l]) =>
  `<a class="card tool">${I(ic, 24)}<span>${l}</span></a>`).join('')}</div>`, extra);
SCREENS['accueil-libre'] = () => accueilLibre();
/* Variante : un toucher sur Checklists sans poste ouvre le tiroir de choix, la liste d’abord ; continuer sans poste reste possible, en second */
SCREENS['accueil-libre-poste'] = () => accueilLibre(drawer('Qui utilise la tablette ?', 'Qui utilise la tablette ?', `<div class="dr-b">
  <p class="sub">Les checklists se cochent à votre nom. Touchez votre nom pour taper votre code PIN.</p>
  <div class="opts" role="radiogroup" aria-label="Personnes au planning aujourd’hui">${PEOPLE.map(([i, n, h]) =>
    `<button class="opt" role="radio" aria-checked="false"><span class="ini">${i}</span><span class="grow"><b>${n}</b><small>${h}</small></span>${radio(0)}</button>`).join('')}</div>
  <p class="c-who-f c-dr-f">${I('circle-alert', 18)}<span>Votre nom n’apparaît pas ? Prévenez votre responsable.</span></p>
</div>`, `<button class="btn w">Continuer sans poste</button><p class="small c-dr-note">Sans poste, chaque tâche cochée demande votre nom et votre code PIN.</p>`));

/* ── 3. Mon profil (menu, onglet Plus) : sections Identité, Aujourd’hui, Sécurité, Tablette ──
   Aucune nouvelle API : le poste vient du cookie signé (ShiftSession : nom, opened_at ; limites 8 h et 12 h de ShiftService),
   la fonction des positions déjà lues par StaffService, les checklists du calcul de ChecklistController (tâches de la personne),
   le magasin de GET /devices/me, le nom de la tablette du jeton (dv_nm), l’atelier de ProductionSector, le son de localStorage. */
const PSECS = [['identite', 'Identité'], ['jour', 'Aujourd’hui'], ['securite', 'Sécurité'], ['tablette', 'Tablette']];
const MYCL = [['Ouverture du magasin', 'Prévue à 06:00, en retard', '1 sur 5', 1], ['Contrôles HACCP', 'Prévue à 11:00', '0 sur 3', 0]];
const profil = (cur = 'identite') => page('plus', `
<div class="head"><div class="grow"><h1>Mon profil</h1><p>Nathan Colin, au poste depuis 06:02 sur cette tablette</p></div></div>
<nav class="secnav c-secnav" aria-label="Sections du profil" ${cur !== 'identite' ? `data-start="${cur}"` : ''}><div class="seg">${PSECS.map(([id, l]) =>
  `<a href="#${id}" class="${id === cur ? 'on' : ''}" ${id === cur ? 'aria-current="true"' : ''}>${l}</a>`).join('')}</div></nav>
<div class="c-prof">
<section class="pgrp" id="identite" tabindex="-1" aria-label="Identité"><div class="card">
  <div class="c-id"><span class="c-ini">NC</span><span class="c-id-t"><b>Nathan Colin</b><small>Boulanger</small></span></div>
  ${kv([['Magasin', SHOP], ['Tablette', 'Tablette atelier'], ['Atelier affiché', 'Tous les ateliers']])}
  <p class="c-cnote">${I('circle-alert', 18)}<span>Votre nom et votre fonction viennent de la fiche du personnel du magasin. Une erreur ? Prévenez votre responsable.</span></p>
</div></section>
<section class="pgrp" id="jour" tabindex="-1" aria-label="Aujourd’hui"><div class="g2 m1 c-plan">
  <div class="card c-today">
    <div class="sec-h"><h2 class="h2">Mon poste</h2><span class="tag ok">${I('check-circle')}En poste</span></div>
    <div class="c-today-b"><p class="small">Jeudi 3 décembre</p><b class="c-big">Depuis 06:02</b><p class="sub">Poste pris avec votre code PIN sur cette tablette.</p></div>
    ${kv([['Fin au plus tard', '18:02'], ['Tâches faites', '1 sur 8 à votre nom']])}
  </div>
  <div class="card c-week">
    <div class="sec-h"><h2 class="h2">Mes checklists du jour</h2><span class="sub">À votre nom</span></div>
    ${MYCL.map(([n, t, c, late]) => `<div class="c-day"><span class="c-cl"><span class="c-cl-n">${n}</span><small class="${late ? 'late' : ''}">${t}</small></span><b>${c}</b></div>`).join('')}
    <div class="c-cfoot"><button class="btn s w">${I('clipboard-check')}Voir mes checklists</button></div>
  </div>
</div></section>
<section class="pgrp" id="securite" tabindex="-1" aria-label="Sécurité"><div class="g3 m1 c-sec">
  <div class="card c-scard"><h2 class="h2">${I('user-check', 22)}Mon poste sur cette tablette</h2>
    <p>Ouvert à 06:02 avec votre code PIN. Il se ferme tout seul après 8 h sans action enregistrée, et au plus tard à 18:02.</p>
    <p class="small">Si vous partez sans le quitter, la personne suivante travaillera à votre nom.</p>
    <button class="btn s w">${I('log-out')}Quitter mon poste</button></div>
  <div class="card c-scard"><h2 class="h2">${I('key-round', 22)}Code PIN</h2>
    <p>4 chiffres, rien qu’à vous : il signe chaque tâche que vous validez.</p>
    <p class="small">Code oublié, ou quelqu’un l’a vu ? Prévenez votre responsable.</p></div>
  <div class="card c-scard"><h2 class="h2">${I('tablet', 22)}Connexion de la tablette</h2>
    <p>Tablette atelier, reliée au magasin ${SHOP}.</p>
    <p class="small">La déconnecter ferme aussi votre poste. Il faudra l’identifiant et le mot de passe pour la reconnecter.</p>
    <button class="btn w">${I('log-out')}Déconnecter la tablette</button></div>
</div></section>
<section class="pgrp" id="tablette" tabindex="-1" aria-label="Tablette">
  <div class="card">
    <div class="sec-h"><h2 class="h2">Magasin de la tablette</h2><span class="sub">Lecture seule</span></div>
    <div class="g2 m1 c-kv2">${kv([['Nom', SHOP], ['Numéro de TVA', 'BE0700.000.001'], ['Adresse', 'Rue du Marché aux Herbes 42, 1000 Bruxelles'], ['Pays', 'Belgique'], ['Téléphone', '+32 2 000 00 01'], ['E-mail', 'atelier1@example.test']])}</div>
    <p class="c-cnote">${I('circle-alert', 18)}<span>Ces données ne se modifient pas ici. Une erreur ? Prévenez l’administrateur du réseau.</span></p>
  </div>
  <div class="card c-sound">
    <div class="c-sound-t"><h2 class="h2">${I('volume-2', 22)}Son des nouvelles commandes</h2><p class="sub">Un bip prévient de l’arrivée d’une commande, sur cette tablette seulement.</p></div>
    <div class="c-sound-c"><div class="seg c-onoff" role="radiogroup" aria-label="Son des nouvelles commandes"><a class="on" role="radio" aria-checked="true">Activé</a><a role="radio" aria-checked="false">Coupé</a></div>
      <button class="btn">${I('volume-2')}Tester le son</button></div>
  </div>
</section>
</div>`);
SCREENS['profil'] = () => profil();
SCREENS['profil-securite'] = () => profil('securite');

/* ── 4. Page introuvable (sans barres) ─────────────────────────────── */
SCREENS['erreur'] = () => `<div class="c-err">
  <header class="c-err-top">${brand()}</header>
  <div class="c-err-in">
    <span class="c-err-ic">${I('map-search', 32)}</span>
    <h1 class="c-h1">Page introuvable</h1>
    <p class="sub c-err-sub">Cette adresse ne mène à aucune page : le lien est peut-être ancien, ou mal tapé. Rien n’a été modifié.</p>
    <div class="g2 m1 c-err-act"><button class="btn">${I('arrow-left')}Page précédente</button><a class="btn p">${I('home')}Retour à l’accueil</a></div>
    <section class="c-err-go" aria-labelledby="c-err-go-t"><h2 class="h2" id="c-err-go-t">Ou reprenez directement</h2>
      <div class="g4 c-gos">${[['list-checks', 'Journée'], ['clipboard-check', 'Checklists'], ['receipt', 'Commandes'], ['notebook', 'Fiches']].map(([ic, l]) =>
        `<a class="card tool">${I(ic, 24)}<span>${l}</span></a>`).join('')}</div></section>
    <p class="c-help">Un bouton de l’application vous a mené ici ? Signalez-le à votre responsable.</p>
  </div>
</div>`;
}
