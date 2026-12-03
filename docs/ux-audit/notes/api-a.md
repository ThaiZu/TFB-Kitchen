# Vérification « aucune nouvelle API » : groupe a

Classes : A = la page actuelle le fait ; B = champ renvoyé par un appel existant et lu par le code ; C = calculé dans la page ou le contrôleur ; D = texte fixe, lien, état local ; X = interdit.
Chemins relatifs au dépôt /home/user/TFB-Kitchen. Les routes de SP/extmock-a.php ne servent pas de preuve.
Tous les écrans gardent l’en-tête et la navigation de la maquette commune (mock/kit.css, mock/app.js) : sélecteur « Atelier » = A (base.twig:162, production-sector.js), onglets du bas = D (liens vers des pages existantes).

## plan (+ plan-patisserie) : /production-plan

| élément | classe | preuve |
|---|---|---|
| Appel des données | A | ProductionDayRepository.php:9-10 GET /shops/{id}/production-plan?offset&sector_id ; ProductionDayService.php:34-43 |
| Titre « Plan de production » | A | production_plan.json:2 |
| Sous-titre « Jeudi 3 décembre, tous les ateliers » | C + A | model.date (index.twig:6) mis en toutes lettres ; atelier choisi = ProductionSector::current (ProductionDayService.php:39) |
| Onglets Journée / Plan / Étiquettes (tablette) | A + D | index.twig:7 (Journée, Plan) ; Étiquettes = lien vers /product-labels existant |
| Barre de jours Aujourd’hui / Demain / Après-demain | A | index.twig:8 offset 0..2, aria-current="date" |
| Date sous chaque jour (« jeudi 3 décembre », mobile « jeudi 3 ») | C | date du magasin (ShopClock, ProductionDayService.php:29) + offset |
| Fait « À produire 190 pièces, 8 produits » | C | somme de products[].quantity, nombre de products |
| Faits Matin / Midi / Après-midi : total de pièces | C | somme de cycle_quantities[cycle.key] (index.twig:13) |
| Faits : heures « 05:00 à 07:30 » | B | cycles[].start / end (index.twig:12) |
| Nom des moments Matin, Midi, Après-midi | B | cycles[].name (index.twig:12) |
| Barre de sections Viennoiserie 4 / Pâtisserie 4 | C | regroupement par products[].sector_name (index.twig:13), compte |
| Total par atelier « 112 pièces, 4 produits » | C | somme et compte par atelier |
| En-tête de colonnes Produit / À produire | A | production_plan.json:7-8 |
| Nom du produit | B | products[].name (index.twig:13) |
| « Viennoiseries, conservation courte » | B + D | category_name et shelf_life_category (index.twig:13) ; SSL/MSL/LSL écrit en mots (texte fixe, même sens que production_day.json:61-63) |
| Quantité à produire + « pièces » | B + A | products[].quantity, plan_pieces (production_plan.json:9) |
| Quantité par moment, zéro discret | B + C | cycle_quantities[cycle.key] (index.twig:13) ; style du zéro |
| « Moment à définir » + phrase (Cookie noisette) | B + D | cycle_quantities null : index.twig:13 affiche déjà « — » avec plan_cycles_unavailable ; phrase = texte fixe |
| Note globale si cycle_distribution_available est faux (non montrée) | A | index.twig:11 |

Données de démo : sector_id retiré des produits de extmock-a.php (aucun code ne le lit dans la réponse du plan). Champs restants : tous lus par index.twig:6-13 ou ProductionDayService.php:40.

## etiquettes (+ etiquettes-recentes) : /product-labels

| élément | classe | preuve |
|---|---|---|
| Appels | A | ProductLabelController.php:15-35 : GET …/product-label-printing/catalog et /jobs, POST …/create, POST …/jobs/{id}/reprint |
| Titre « Étiquettes produits » | A | product_labels.json:2 |
| Sous-titre « Jeudi 3 décembre, imprimante du magasin » | C + D | date du jour ; l’imprimante est réglée par magasin (routes /shops/{id}/…) |
| Barre de sections À imprimer 2 / Impressions récentes (mobile « Historique ») 5 | C + D | comptes des lignes locales et de jobs ; ancres locales |
| Liste des produits, nom | B | catalog products[].name (product-labels.js:19-20) |
| Formats « Produit entier ou part », « Boîte de 6 ou de 12 » | B + A | products[].portions[].name (product-labels.js:18) ; « Produit entier » = lp_whole (product_labels.json:7) |
| « 6 produits » | C | compte du catalogue |
| Recherche | A | data-search, product-labels.js:19, 29 |
| « Ajouter » / « Dans la liste » | A + D | ajout de ligne product-labels.js:23 ; repère = état local |
| Note « Un produit manque ? … format d’étiquette et durée de conservation » | A + D | même règle que lp_empty_catalog (product_labels.json:17), dite sans « Admin » |
| Tag « Imprimante configurée » | B | printer_configured (product-labels.js:30) ; sinon lp_no_printer (product_labels.json:18) |
| Ligne à imprimer : nom, format | A | lines product_id, portion_id, name, portionName (product-labels.js:23) |
| Choix du format Produit entier / Boîte de 6 / Boîte de 12 | A | portion_id null ou id de portion (product-labels.js:18, 23) |
| Compteur − / + « 24 étiquettes » | A + D | count (product-labels.js:23), limites 300 par ligne et 1000 au total (product_labels.json:19) |
| Corbeille « Retirer » | A | lp_remove (product_labels.json:10), état local |
| Date de préparation « Aujourd’hui, jeudi 3 décembre à 09:40 » | A + C | data-prepared, prérempli avec maintenant (product-labels.js:2), envoyé en prepared_at (:25) ; affichage sans secondes |
| Total « 30 étiquettes » | C | somme des count |
| Bouton « Imprimer 30 étiquettes » | écriture existante | POST …/create {request_id, prepared_at, lines[{product_id, portion_id, count}]} (product-labels.js:25) |
| « Vider la liste » | D | état local |
| Impression : heure « 06:48 » | B + C | jobs[].created_at (product-labels.js:21), heure extraite |
| Groupes « Aujourd’hui », « Hier, mercredi 2 décembre » | C | jour extrait de created_at |
| Produits de l’impression | B | payload_json.products[].ProductName (product-labels.js:21) |
| États En attente / Transmise / Pas envoyée / À vérifier | B + A | jobs[].status pending, submitted, failed, uncertain (product_labels.json:26-31), mots raccourcis |
| Notes sous l’état (« L’imprimante va la prendre. », « Rien n’a été envoyé à l’imprimante. », « Regardez si les étiquettes sont sorties… ») | D | texte fixe par statut, même sens que lp_status_* et lp_confirm_reprint (product_labels.json:25) |
| « Réimprimer » sur Transmise, Pas envoyée, À vérifier | A | product-labels.js:21 (submitted, failed, uncertain) ; POST …/jobs/{id}/reprint (ProductLabelController.php) |
| « 5 impressions » | C | compte de jobs |
| « Actualiser la liste » (bouton mobile, pied tablette) | A | data-refresh (product-labels.js:29), lp_refresh |
| Note « Une impression n’est pas sortie ? … » | D | texte fixe |

Données de démo : catalog (printer_configured, products id/name/portions id/name) et jobs (id, status, created_at, payload_json.products[].ProductName) : tous lus par product-labels.js.

## inventaire (+ inventaire-scan) : /material-stocktaking

| élément | classe | preuve |
|---|---|---|
| Appels | A | MaterialStocktakingRepository.php:14 GET /shops/{id}/material-inventory, :19 POST …/materials/stocktakings/verify-codes, :24 POST …/materials/stocktakings |
| Titre, sous-titre « Emballages, étiquettes et ingrédients, jeudi 3 décembre » | D + C | texte fixe ; catégories et date du jour |
| Choix « Compter à la main » / « Scanner les emballages » | A | onglets scanner / manual (material_stocktaking/index.twig:39) |
| Note « L’inventaire remplace le stock de toutes les matières » | A | manual_warning (material_stocktaking.json:1) |
| Recherche « Chercher une matière » | A | search (index.twig:37) |
| « 4 sur 13 matières comptées » + barre | C | lignes remplies / screen.lines |
| Barre de sections Emballages 6 / Étiquettes 2 / Ingrédients 5 | B + C | category_name (MaterialStocktakingService.php:131), regroupement et compte ; le filtre par catégorie existe (index.twig:37-38) |
| « 2 sur 6 comptées » par catégorie | C | lignes remplies par catégorie |
| Consigne par catégorie (« Comptez les pièces une à une… », « Pesez ou mesurez ; une décimale suffit… ») | D | texte fixe choisi par nom de catégorie ; rien si la catégorie a un autre nom |
| Nom de la matière | B | material_name (MaterialStocktakingService.php:130) |
| « Prévu : 85 pièces » | B + C | current_quantity, unit_name (:131-132) ; unité écrite en entier par une table locale, sinon unit_name tel quel |
| « À compter » (champ vide) | D | état local ; la page actuelle préremplit current_quantity (index.twig:31) |
| « Comme prévu » | A + D | recopie current_quantity, la valeur que la page actuelle met déjà (index.twig:31) |
| − / + d’une unité | A | index.twig:37 |
| « Compté : 42 pièces, écart de −3 », vert / ambre | C | saisie locale − current_quantity |
| Encadré « Avant d’enregistrer » : écart, « 9 matières, dont les 5 ingrédients » | C | mêmes calculs |
| « Matière suivante à compter » | D | focus local sur la prochaine ligne vide |
| « Enregistrer l’inventaire » | écriture existante | /ajax/material-stocktaking/save {type: manual, quantities} → POST …/stocktakings type MANUAL (MaterialStocktakingService.php:46-51) ; manualItems (:72-89) exige une quantité pour chaque matière, donc le bouton mène d’abord à la première ligne « À compter » |
| Scan : champ « Code de l’emballage », tag « Prêt », le champ reste actif | A + D | addCode, code.focus() (index.twig:36, 40) ; scanner_help (material_stocktaking.json:1) |
| Vérification à chaque lecture | A | même appel /ajax/material-stocktaking/preview {codes} (index.twig:41) → verify-codes (MaterialStocktakingService.php:27-38), appelé plus souvent |
| « Chaque lecture compte pour un emballage… » | A + D | chaque item vaut 1 et s’additionne (MaterialStocktakingService.php:104, index.twig:41) |
| « Lus jusqu’ici » : matière, « Emballage de 50 : 2 lus », « 100 pièces » | B + C | items name, package_size_in_base_unit, unit_name, id_material, id_unit (MaterialStocktakingService.php:91-108) ; regroupement et produit comme index.twig:41 |
| « 4 codes, 3 matières » | C | compte des items et des id_material |
| Corbeille par matière | A + D | retrait de codes de la liste locale (index.twig:35) |
| Note « Un emballage scanné n’apparaît pas dans la liste ? … » | D | texte fixe (remplace la ligne « Code … Inconnu », voir X) |
| « 10 matières n’ont pas été scannées. Elles passeront à 0… » + leurs noms | A + C | scanner_warning (material_stocktaking.json:1) ; screen.lines moins les id_material lus |
| « Vider la liste » | D | état local |
| « Enregistrer l’inventaire scanné » | écriture existante | /ajax/material-stocktaking/save {type: scanner, codes} → POST …/stocktakings type SCANNER (MaterialStocktakingService.php:52-61) |

Données de démo : material-inventory (id_material, material_name, category_name, unit_name, current_quantity) et verify-codes (data[].code, id_package, id_material, name, unit_name, package_size_in_base_unit, id_unit) : tous lus par MaterialStocktakingService.

## journee-verrou : /production-day sans personne au poste

| élément | classe | preuve |
|---|---|---|
| Appel des données | A | ProductionDayRepository.php:8 GET /shops/{id}/production-day |
| Bouton d’en-tête « Prendre mon poste » | A | data-shift-action="login" (base.twig:155) ; libellé proche de day_shift_open (production_day.json) au lieu de shift_anonymous |
| Titre, sous-titre, onglets Journée / Plan / Étiquettes | A + D | production_day/index.twig:7 et production_plan/index.twig:7 (Journée, Plan) ; Étiquettes = lien vers /product-labels ; date du jour |
| 6 étapes Veille, Nuit, Jour, Stock, Demain, Clôture | A | day_wizard_carry, _night, _production, day_stock, day_wizard_prepare, day_closing (production_day.json) ; même barre que la maquette Journée (mock/app.js) |
| « Étape 1 sur 6 : stock de la veille. La journée n’est pas encore ouverte… » | A + D | sheet.status NOT_OPEN et day_worker_opening_required (production_day/index.twig:12-13) |
| « 7 produits à confirmer à l’ouverture » | C | carryEntries() : produits d’ouverture avec stock > 0 (production-day.js:377) |
| « Lecture seule, stock avant ouverture » | A | boutons inactifs sans poste ; day_carry « Stock avant ouverture » |
| Groupes Pâtisserie / Viennoiserie | B + C | sector_name, tri localeCompare (production-day.js:74, 361) |
| Nom, « Longue conservation », quantité « 18 pièces », « 2,4 kg » | B + C | name, shelf_life_category, stock_quantity / in_stock, unité kg ou pièces (production-day.js:24, 28, 76, 388) |
| Note « Ces quantités sont le stock avant ouverture… » | D | texte fixe |
| « Qui ouvre la journée ? » + consigne | D | texte fixe |
| « Au planning aujourd’hui » : Nathan Colin, Marek Kowalski, Ali, initiales | B | /ajax/tablet-worker/roster (ChecklistController.php:326-340, base.twig:424) : name, initials ; seulement on_schedule (StaffService.php:266) ; sources GET /shops/{id}/schedule et /employees (StaffRepository.php:41, 47) |
| Toucher un nom puis taper le code PIN | A | selectWorker (base.twig:367) + PIN, POST /ajax/tablet-worker/start (base.twig:465) ; la liste est montrée dans la page au lieu de la fenêtre, même appel |
| « Votre nom n’apparaît pas ? Seules les personnes au planning… » | A + D | la liste est limitée au planning du jour (ChecklistController.php:321-324, StaffService.php:266) |

Données de démo : aucune route du groupe a pour cet écran.

## X trouvés et ce que j’en ai fait

1. etiquettes : « Imprimante prête » (l’API dit seulement qu’un poste d’impression est choisi) → « Imprimante configurée » (printer_configured).
2. etiquettes : état « Imprimée » (aucun statut ne dit que l’étiquette est sortie) → « Transmise » (submitted).
3. etiquettes : « Pas imprimée » + cause « L’imprimante n’a pas répondu » (cause inventée) → « Pas envoyée » + « Rien n’a été envoyé à l’imprimante. » (failed).
4. etiquettes : « Hier et aujourd’hui » (fenêtre de l’historique inconnue) → « 5 impressions » (compte).
5. etiquettes : sous-titre « imprimante de l’atelier » (laisse croire à une imprimante par atelier) → « imprimante du magasin ».
6. inventaire : « Un rouleau entier compte pour 500 étiquettes » (taille inventée) → consigne générale de comptage.
7. inventaire-scan : « Paquet de 50 », « Rouleau de 500 » (type d’emballage inconnu) → « Emballage de 50 » (package_size_in_base_unit).
8. inventaire-scan : ligne « Code 5410000000999, Inconnu » (rien ne prouve que verify-codes renvoie les autres codes quand un code est inconnu, donc X) → retirée ; note fixe « Un emballage scanné n’apparaît pas dans la liste ? Son code n’a pas été reconnu : prévenez votre responsable. » et une consigne « Chaque lecture compte pour un emballage ».
9. journee-verrou : horaires des personnes (start/end du planning, jamais lus par le code) → retirés.
10. journee-verrou : « Stock relevé à la clôture d’hier à 21:40 par Marek Kowalski » (aucun champ heure ni auteur) → note fixe sur le stock avant ouverture.
11. extmock-a.php : sector_id des produits du plan (non lu) → retiré.
12. plan : aucun autre X.
