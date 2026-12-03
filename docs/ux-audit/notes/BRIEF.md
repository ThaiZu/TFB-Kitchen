# Brief : maquettes « avant / après » des pages restantes (TFB-Kitchen, app cuisine « L'Atelier »)

Dossier de travail (SP) : /tmp/claude-0/-home-user-TFB-Kitchen/3104fc81-ec1d-551d-8bd6-733986a59c7c/scratchpad
Dépôt (LECTURE SEULE, ne rien modifier) : /home/user/TFB-Kitchen (PHP + Twig ; vues dans src/app/Views, CSS dans public/assets/css, traductions dans src/core/I18n/translations/page/fr).

Un audit UX est déjà fait pour 10 écrans (accueil, journée, checklists, tâche, commandes, fiches, fiche produit, menu, employé, atelier).
Ta mission : le même travail pour TES écrans (liste en bas) : 1) capture actuelle + mesures, 2) constats numérotés et capture annotée,
3) maquette « après » tablette ET mobile, 4) textes du rapport. Le travail est en français, comme le rapport.

## Serveurs (déjà lancés, ne pas les relancer sauf s'ils ne répondent plus)
- App : http://127.0.0.1:8000/kitchen (connexion : #shop index 1, demo/demo ; les scripts le font pour toi).
- Faux API : 127.0.0.1:8081 servi par SP/extmock.php, qui inclut SP/extmock-{a,b,c}.php puis /home/user/TFB-Kitchen/tools/mock-api/index.php.
  Corps de réponse NU (pas d'enveloppe success/data : ApiClient l'ajoute). Aide : out($data, $code). Variables : $method, $path (sans query), $today.
  Si l'écran actuel est vide faute de données, ajoute des routes dans TON fichier SP/extmock-{groupe}.php uniquement.
  Relance si besoin : app → `cd /home/user/TFB-Kitchen && PHP_CLI_SERVER_WORKERS=6 JWT_SECRET=devsecret JWT_ISSUER=dev JWT_ACCESS_TOKEN_EXPIRY=3600 JWT_REFRESH_TOKEN_EXPIRY=86400 DEFAULT_COUNTRY=BE CURRENCY=EUR CURRENCY_SYMBOL=€ APP_NAME="TFB Kitchen" APP_DESC="Kitchen" KITCHEN_API_BASE=http://127.0.0.1:8081 php -d variables_order=EGPCS -S 127.0.0.1:8000 -t public tools/serve.php` (en arrière-plan) ; mock → `cd SP && PHP_CLI_SERVER_WORKERS=4 php -S 127.0.0.1:8081 extmock.php`.

## Fichiers : n'écris QUE dans les tiens (d'autres agents travaillent en parallèle)
- SP/mock/x-{groupe}.js et SP/mock/x-{groupe}.css (classes préfixées `{groupe}-`), SP/extmock-{groupe}.php,
  SP/annot-{groupe}.json, SP/report/new/{groupe}.json, SP/audit/before-{groupe}.json, SP/audit/after-{groupe}.json, scripts perso préfixés `{groupe}-`.
- Tu écris aussi les PNG de tes écrans dans SP/audit/shots, SP/audit/annot et SP/audit/after (les scripts le font).
- INTERDIT de modifier : mock/app.js, mock/kit.css, mock/screens.css, mock/after.html, mock/icons.js, after-run.cjs, annotate.cjs, audit-run.cjs,
  uxcheck.js, extmock.php, audit/report.json, audit/after/report.json, audit/compare.json, report/build.py, report/template.html, le dépôt.

## Outils
- Capture actuelle + mesures : `node before-one.cjs <id-avant> <route> --json audit/before-{groupe}.json [--noauth] [--noshift] [--click "#sel"] [--scroll "#sel"]`
  → audit/shots/{tablet,mobile}-<id>.png et -full.png. Regarde les PNG (outil Read) : ce sont tes « avant ».
- Annotation : écris SP/annot-{groupe}.json :
  `{ "<id-avant>": { "route": "/deliveries", "auth": true, "shift": true, "click": null, "scroll": null, "only": null, "m": [[1, ".selecteur", {"pos":"tr"}], [2, ".autre", {"all":1}], ...] } }`
  options d'un repère : nth, all (encadre l'union), pos (tl|tr|bl|br, où poser le numéro), only ("tablet"|"mobile"), under (encadrer même sous une barre fixe).
  `node annotate-one.cjs annot-{groupe}.json [id]` → audit/annot/{tablet,mobile}-<id>.png (vue de l'écran, DSF 2). Le terminal dit "ok", "absent", "hors écran" ou "sous une barre" par repère : vise "ok" partout (sinon change de sélecteur/pos, ou ajoute un état « plus bas » mobile-only avec "scroll").
  Regarde les images annotées : les numéros ne doivent ni se chevaucher ni cacher le texte important.
- Maquette : dans mock/x-{groupe}.js, enregistre chaque écran : `SCREENS['mon-ecran'] = () => page('<onglet actif>', \`...html...\`, extra)`.
  Aides (via `const { I, IMG, page, drawer, radio, kv, SCREENS } = K;`) : I(nomIcone, taille) ; page(onglet, corps, extra) met barre du haut + barre d'onglets ;
  onglets tablette : accueil, journee, fiches, checklists, commandes, livraisons ; mobile : accueil, journee, checklists, commandes, plus (pour un écran atteint par le menu, passe 'plus').
  drawer(label, titre, corps, pied) = tiroir latéral droit ; kv([[clé, valeur]]) = lignes clé/valeur (classe .kv).
  Icônes disponibles : `node -e "eval(require('fs').readFileSync('mock/icons.js','utf8').replace('const ICONS','global.ICONS'));console.log(Object.keys(ICONS).join(' '))"`.
  Icône manquante : ajoute-la dans ton x-{groupe}.js : `ICONS['nom'] = '<path d=\"...\"/>'` (trait 24×24, style Lucide).
  Écran sans barres (connexion, erreur) : renvoie ton propre HTML au lieu de page().
  Variante d'un écran (ex. tiroir ouvert, section ciblée) : autre clé, ex. SCREENS['livraisons-recep'] = () => ...
  Vue : file://SP/mock/after.html?s=mon-ecran
- Contrôle des maquettes : `node after-one.cjs ecran1,ecran2 --json audit/after-{groupe}.json` → audit/after/{tablet,mobile}-<ecran>.png (+ -full.png) et le détail de chaque défaut.
  Cible : coll=0 ovf=0/0 small=0 pills=0 rounds=0 stripes=0 wrap=0 contrast=0 clip=0 err=0 ; unequal=0 (sauf rangée d'étiquettes de contenu volontaire, à justifier).
  « under=x/y » : x = éléments sous une barre fixe à l'ouverture (normal si la page défile), y = en bas de page → doit être 0.
  Puis REGARDE chaque PNG (vue + page entière, tablette ET mobile) : écarts réguliers, rien qui se chevauche, rien de coupé, rien sous la barre d'onglets ou le dock.

## Lis d'abord (pour reprendre le style déjà validé)
- mock/kit.css (jetons, classes : .head, .card, .pad, .g2/.g3/.g4 grilles égales, .btn .btn.p .btn.s, .tag, .seg, .field, .lbl, .dock, .split, .tabs)
- mock/screens.css et mock/app.js : écrans existants (accueil, journee, tache, commandes, fiches, produit = fiche produit avec barre de sections, drawer/employe/atelier).
- Regarde 2 ou 3 rendus existants : audit/after/tablet-produit.png, audit/after/mobile-commandes.png, audit/after/mobile-produit-cuisson.png.
- report/build.py (liste FICHES) : ton des textes du rapport.

## Règles de design (non négociables, validées par l'utilisateur)
1. Formes : rectangles arrondis UNIQUEMENT (rayon 6 à 16 px : 8 contrôles/étiquettes, 12 cartes, 16 tiroirs). Aucune pilule (rayon ≥ moitié de la hauteur), aucune forme ronde :
   cases, boutons radio, compteurs, points, puces, avatars, numéros d'étape, barres de progression = rectangles arrondis. Pas de « badge » pastille.
2. Aucune bande de couleur sur un bord (border-left d'accent…) : l'état se lit par l'aplat, la couleur du texte ou un cadre complet.
3. Vignettes/tuiles d'une rangée : largeurs égales, qui remplissent toute la largeur, écarts identiques ; jamais de rangée 2 + 1 (mobile : 1 ou 2 colonnes qui tombent juste).
4. Cibles ≥ 44 px, boutons 48 px ; texte ≥ 13 px (12 px seulement dans la barre d'onglets mobile) ; Gotham en 400 et 600 seulement (jamais 500) ; Vank seulement pour le h1 de page.
5. Mobile 390 px soigné : aucun débordement horizontal, aucun libellé de bouton sur deux lignes, rien sous les barres fixes, un seul dock d'action au plus.
6. Auto-focus sur les sections (règle demandée par l'utilisateur) : dès qu'une page a plusieurs sections (ex. réception : attendues / à contrôler / écarts ;
   plan : par atelier ; profil : identité / planning / sécurité), utilise la barre de sections fixe comme la fiche produit :
   `<nav class="secnav" aria-label="..." data-start="id-optionnel"><div class="seg"><a href="#id" class="on" aria-current="true">…</a>…</div></nav>`
   puis `<section class="pgrp" id="id" tabindex="-1" aria-label="...">…</section>` ; app.js gère déjà défilement + focus + section surlignée.
   Une variante d'écran avec data-start="..." montre l'état « section ciblée » (cadre bordeaux de focus). Quand un écran s'ouvre sur un élément précis
   (une livraison, une commande), il défile jusqu'à lui et y met le focus.
7. Mots : français simple, phrase en minuscules, mêmes noms que les onglets (Accueil, Journée, Fiches, Checklists, Commandes, Livraisons) ;
   dates en toutes lettres (« jeudi 3 décembre »), jamais d'ISO ; pas de sigles internes (SSL, DLC seule, PZ…), pas de libellés en MAJUSCULES, pas de « → », pas de « Mot — fragment ».
   Un bouton dit ce qu'il fait (« Enregistrer la réception », pas « Valider »).
8. Données de démo fictives, contexte belge : magasin Bruxelles Centre, jeudi 3 décembre 2026, employé Nathan Colin, téléphones +32 470 00 00 0x, fournisseurs inventés.
   Aucune donnée personnelle réelle. Pas de photo d'un autre produit à la place d'un produit sans photo (« Photo à ajouter »).
9. Garde tout le contenu utile de la page actuelle (rien ne doit disparaître sans raison écrite dans « Ce qui change »).

## Textes du rapport : SP/report/new/{groupe}.json
Liste d'objets, un par écran, dans l'ordre de ta liste :
{ "id": "<ancre, = id après>", "nav": "<libellé court de navigation, 1 mot>", "before": "<id-avant>", "after": "<id-après>",
  "extra_before": "<id-avant mobile 'plus bas' facultatif>", "extra_after": "<id-après mobile facultatif, ex. variante section ciblée>",
  "title": "<Écran : l'idée de la proposition>", "lede": "<1-2 phrases : le problème principal, chiffré>",
  "finds": [["b"|"i"|"p", "<constat n°1, correspond au repère 1 de la capture annotée>"], ...],   // b = Bloquant, i = Important, p = À polir ; 3 à 6 constats
  "code": "<facultatif : chemin:ligne et défaut de code précis (message en polonais, couleur codée en dur…)>",
  "changes": ["<ce qui change, 3 à 6 phrases concrètes>"],
  "data": "<facultatif : routes ajoutées au faux API, en une phrase>" }
Chaque constat numéroté DOIT avoir son cadre numéroté sur la capture annotée (tablette ou mobile ou « plus bas »).

## Rends-moi (message final, court)
Liste des écrans (id avant → id après), la sortie de after-one.cjs (dernière exécution), les repères d'annotation (ok/absent), tout point incertain.
