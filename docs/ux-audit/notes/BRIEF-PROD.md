# Brief : la journée de production en détail, action par action (avant / après)

Demande de l'utilisateur : « montre-moi en détail les écrans de la production : rajouter, retirer, … ».
L'audit a une fiche « Journée » (un seul état : la saisie du matin). Il faut maintenant CHAQUE action et CHAQUE état de la journée
de production, avec la capture actuelle annotée et la maquette proposée, en tablette et en mobile.

Dossier de travail (SP) : /tmp/claude-0/-home-user-TFB-Kitchen/3104fc81-ec1d-551d-8bd6-733986a59c7c/scratchpad
Dépôt (LECTURE SEULE) : /home/user/TFB-Kitchen
Lis d'abord en entier : SP/BRIEF.md (règles de design, serveurs, outils de capture/annotation/contrôle, format des textes du rapport)
puis SP/BRIEF-API.md (AUCUNE NOUVELLE API : classes A/B/C/D/X ; ici aussi aucun X n'est permis).

## Le module à couvrir
- Page : /kitchen/production-day ; vue src/app/Views/production_day/index.twig ; tout est rendu par public/assets/js/production-day.js (115 ko) ;
  textes : src/core/I18n/translations/page/fr/production_day.json ; contrôleur ProductionDayController, ProductionDayService, ProductionDayRepository.
- API existante : GET /shops/{id}/production-day (la feuille : status, products, opening, closing, stock_check, opening_blocker,
  preparation*, closing_drafts, waste_reasons, absence_reasons, can_prepare, late_closing…), GET /shops/{id}/production-day/windows,
  GET /shops/{id}/production-day/sectors, GET /shops/{id}/production-plan,
  POST /shops/{id}/production-day/{open|adjust|close|prepare|prepare_add|close_draft|count|stock_count|photos}.
  Lis dans production-day.js quels champs chaque écran lit et quelle charge chaque POST envoie : c'est la limite de ce qu'une maquette peut montrer ou envoyer.
- États et actions à couvrir (complète la liste si le JS en montre d'autres ; écarte ce qui est hors journée) :
  1. Journée non ouverte : saisie du stock avant ouverture et de la production à l'ouverture, « Ajouter un autre produit », « Ouvrir la journée » (open).
  2. Ouverture avec manques : « Résoudre les écarts de stock » : quantité manquante à jeter ou stock rétabli, motifs répartis, photo obligatoire.
  3. Journée ouverte, stock actuel : la liste et ses actions.
  4. Rajouter : « Ajouter un produit » (assistant en 3 étapes : catégorie, produit, quantité ; déjà en production, quantité après ajout) = prepare_add.
  5. Rajouter : « Modifier le stock » puis « Ajouter la production » (adjust).
  6. Retirer : « Modifier le stock » puis « Enregistrer une perte » (motif, photo, maximum) (adjust).
  7. Compter le stock (count / stock_count), si l'écran existe.
  8. Préparer le lendemain (prepare), si l'écran existe.
  9. Clôture : à jeter / pour le lendemain selon la conservation (courte : tout est jeté, verrouillé ; moyenne et longue : zéro perte par défaut),
     brouillon (close_draft).
  10. Clôture : « Confirmez les déchets » produit par produit (motif, photo, progression), puis « Clôturer la journée » (close).
  11. Journée clôturée, en lecture seule ; clôture en retard (late_closing) ; journée précédente encore ouverte (opening_blocker).
  12. Erreurs utiles : enregistrement non confirmé (Réessayer), conflit de stock, sans poste.
  Regroupe en 8 à 10 fiches au plus (une fiche peut avoir une capture « plus bas » ou une variante, cf. extra_before / extra_after).

## Captures « avant »
- Le faux API ne sert aujourd'hui qu'une journée NOT_OPEN (route GET production-day dans SP/extmock.php). Ajoute dans SP/extmock-p.php
  (inclus EN PREMIER par extmock.php) les états dont tu as besoin, choisis par le contenu du fichier SP/pd-state (ex. « open », « shortages »,
  « closing », « closed », « late ») : SI LE FICHIER N'EXISTE PAS, extmock-p.php ne répond à rien (les captures existantes ne doivent pas changer).
  Réponds aussi aux POST de commandes et photos pour que les assistants avancent. Données fictives cohérentes avec celles déjà servies
  (Croissant au beurre, Pain au chocolat, Éclair chocolat, Tarte citron meringuée, Macaron pistache, Cookie noisette… ; motifs de perte déjà servis).
  Les champs que tu sers doivent être ceux que production-day.js lit (pas de champ inventé).
- Captures : before-one.cjs / annotate-one.cjs (voir BRIEF.md) ou tes propres scripts p-*.cjs pour enchaîner plusieurs clics (ouvrir un tiroir,
  choisir une opération, avancer dans l'assistant). Mets pd-state avant chaque capture, et SUPPRIME SP/pd-state à la fin.
  Ids avant préfixés « pd- » (ex. pd-open, pd-shortages, pd-add-2, pd-waste, pd-closing, pd-closing-confirm, pd-closed).
  Annotations : chaque constat numéroté a son cadre numéroté (« ok » partout).

## Maquettes « après »
- Pars de la maquette « journee » déjà validée (SP/mock/app.js, fonction journee, styles dans SP/mock/screens.css : deux volets, liste des produits
  et saisie à grosses cibles ; elle vient d'être revue pour n'utiliser que l'API existante). Lis-la, ne la modifie pas : écris tes écrans dans
  SP/mock/x-p.js et SP/mock/x-p.css (classes préfixées p-), ids après préfixés « jp- » (ex. jp-ouvrir, jp-manques, jp-ajout, jp-production, jp-perte,
  jp-cloture, jp-dechets, jp-close). page('journee', …) pour l'onglet actif.
- Une seule logique d'interface pour « rajouter » et « retirer » : mêmes tiroirs, mêmes pavés de quantité, mêmes cibles de 56 px, le signe et la
  couleur du texte disent le sens ; le stock avant / après est toujours visible avant d'enregistrer ; motif et photo seulement quand l'API les exige.
- Barre de sections avec focus dès qu'un écran a plusieurs sections (règle 6 de BRIEF.md) ; tiroirs à droite (règle validée : les menus et choix
  sont des tiroirs) ; mobile 390 px soigné.
- Contrôle : node after-one.cjs <tes écrans> --json audit/after-p.json → 0 partout ; regarde chaque PNG (vue et page entière, tablette et mobile).

## Fichiers : n'écris QUE dans les tiens
SP/extmock-p.php, SP/pd-state (temporaire), SP/mock/x-p.js, SP/mock/x-p.css, SP/annot-p.json, SP/report/new/p.json, SP/audit/before-p.json,
SP/audit/after-p.json, SP/audit/api-p.md, scripts p-*.cjs, et les PNG de tes états dans SP/audit/shots, SP/audit/annot, SP/audit/after.
Rien d'autre (mock/app.js, screens.css, kit.css, icons.js, after.html, extmock.php, build.py… sont interdits). Icône manquante : ICONS['nom'] dans x-p.js.

## Textes du rapport : SP/report/new/p.json
Même format que dans BRIEF.md (id, nav, before, after, extra_before, extra_after, extra_before_cap, extra_after_cap, title, lede, finds, code,
changes, data) PLUS le champ « api » de BRIEF-API.md. « nav » : un mot (Ouverture, Manques, Ajout, Production, Perte, Comptage, Clôture, Déchets…).
Tableau de vérification : SP/audit/api-p.md (élément | classe | preuve).

## Rends-moi (message final, court, en français)
La liste des fiches (id avant → id après, avec la variante éventuelle), la dernière sortie de after-one.cjs, les repères d'annotation,
les X écartés, et les points incertains.
