# Vérification « aucune nouvelle API », groupe m (écrans principaux)

Classes : A = la page actuelle l’affiche ou le fait ; B = un appel existant renvoie ce champ, lu par le code de l’app ; C = calculé à partir de A/B ;
D = texte fixe, lien vers une page existante, état local ; X = interdit.
Chemins relatifs au dépôt /home/user/TFB-Kitchen. « extmock » ne sert jamais de preuve.

## Barre du haut et barre d’onglets (aides partagées, non modifiées)

élément | classe | preuve
---|---|---
Logo, bouton Menu | D | layouts/base.twig (menu latéral existant)
Contrôle « Atelier Tous » | A | base.twig:208 (fenêtre productionSectorModal), page_components.json:120 « Tous les ateliers »
Contrôle employé « NC Nathan Colin » | A | base.twig:151 (menu de poste), ChecklistController.php:300-305 (name, initials renvoyés par la prise de poste)
Onglets Accueil, Journée, Fiches, Checklists, Commandes, Livraisons, Plus | D | routes existantes /, /production-day, /knowledge/products, /checklists, /orders, /deliveries (src/core/Bootstrap/Routes)
Compteur « 4 » sur Commandes | A | OrderController::pendingCount, GET /ajax/orders/pending-count (total)

## 1. Accueil (accueil)

élément | classe | preuve
---|---|---
« Bonjour Nathan Colin » (nom complet) | A | nom de la session de poste : ChecklistController.php:300 (ShiftSession::open avec name), affiché dans base.twig
Date « Jeudi 3 décembre » | C | ShopClock::today, date en toutes lettres
Nom du magasin « L’Atelier — Bruxelles Centre » | B | GET /devices/me, DeviceRepository.php:19, DeviceModel.php:22 (name) ; même nom servi par GET /public/shops (tools/mock-api/data.php:34)
Journée « À ouvrir » | B | GET /shops/{id}/production-day, ProductionDayRepository.php:8, ProductionDayService::screen (status NOT_OPEN/OPEN/CLOSED)
« 7 produits à confirmer » | C | compte de products dans la même réponse
« avant l’ouverture de 06:30 » | B | GET /public/shops, ShopRepository.php:19, ShopModel.php:31 (opening_hours), tools/mock-api/data.php:29
« Ouvrir la journée » | D | lien vers /production-day (dashboard.twig:88) ; l’ouverture elle-même reste dans la page Journée
Checklists « 1 en retard » | C | execution_time comparé à l’heure du magasin, tasks_done < tasks_total
« Ouverture du magasin, prévue à 06:00 : 1 tâche faite sur 5 » | B | GET /consultant/shops/{id}/checklists, ChecklistRepository.php:16 ; ChecklistController.php:77 (tasks_total), checklist/index.twig:416 (execution_time)
« Reprendre la checklist » | D | lien vers /checklists (dashboard.twig:112, data-shift-required-link)
Commandes « 4 en attente » | A | GET /ajax/orders/pending-count (total), déjà affiché dans l’onglet
« Prochaine commande à 09:30 : Claire Dubois » | B + C | GET /shops/{id}/client-orders, OrderRepository.php:40 ; OrderModel.php:53 (pick_up_datetime), client name ; la plus proche se calcule
« Voir les commandes » | D | lien vers /orders (dashboard.twig:123)
Fiches « 12 produits » | C | compte de GET /shops/{id}/products/available, ProductRepository.php:35
« Consulter les fiches » | D | lien vers /knowledge/products (dashboard.twig:101)
Autres outils : Livraisons, Étiquettes, Plan de production, Inventaire | D | routes /deliveries, /product-labels, /production-plan, /inventory

## 2. Journée de production (journee)

élément | classe | preuve
---|---|---
Titre, « Jeudi 3 décembre, tous les ateliers » | C + A | date du jour (sheet.date, production_day/index.twig:6) en toutes lettres ; atelier choisi (production-sector.js)
Sous-navigation Journée, Plan, Étiquettes | A | production_day/index.twig:7 (pd-module-nav)
Six étapes Veille, Nuit, Jour, Stock, Demain, Clôture | A + D | étapes du parcours production-day.js:370-371 (wizard_carry, wizard_night, wizard_production, stock, wizard_prepare, closing), libellés courts fixes
« Étape 1 sur 6 : stock de la veille » et consigne | D | texte fixe, même sens que wizardHeading (production-day.js:375)
Liste par atelier (nom, conservation, quantité) | B + C | products de GET /shops/{id}/production-day : sector_name, shelf_life_category, stock ; tri par atelier déjà fait (production-day.js:79)
État confirmé ou en cours par produit | A | stock_checked par produit, compteur carry_walk_progress (production-day.js:380, 406)
« 2 sur 7 confirmés », barre | A | carry_walk_progress « {done} produits confirmés sur {total} »
« Produit 5 sur 7 » | C | position dans la liste
Nom, étiquettes atelier, catégorie, conservation | A | carryReviewView, badges sector_name, category_name, shelf_life_category (production-day.js:377-390)
« Vendable aujourd’hui », « Stock avant ouverture : 18 pièces » | A | carryReviewView (Vendable, Stock avant ouverture)
Unité « pièces » ou « kg » | A | production-day.js:28 (unit)
Champ et boutons −10 à +10 | A | carryStepper (production-day.js:377-390)
« Tout vendable (18) », « Rien de vendable (0) » | C | remplit le champ avec le stock de la veille ou 0 (état local), envoyé ensuite par l’écriture existante
« Produit précédent », « Confirmer et continuer » | A | close_walk_previous (production-day.js:469) et bouton de confirmation ; POST /shops/{id}/production-day/{operation} (ProductionDayRepository.php:14)
Bouton « Liste » (mobile) | D | saut local vers la liste

## 3. Checklists (checklists)

élément | classe | preuve
---|---|---
« 3 à faire aujourd’hui » | C | compte des checklists non terminées
Sélecteur « Aujourd’hui, jeudi 3 déc. » | A | paramètre date de GET /consultant/shops/{id}/checklists?date= (ChecklistRepository.php:16)
Nom, « Prévue à 06:00 » | B | name, execution_time (checklist/index.twig:416)
« En retard », « Dans 3 h », « Ce soir » | C | execution_time comparé à l’heure du magasin
« 1 sur 5 tâches faites », barre | B | tasks_done, tasks_total (ChecklistController.php:77)
« Reprendre » ou « Commencer » | D | lien vers la checklist (route /checklist existante)
Volet « Terminées aujourd’hui » | C | même liste ; le contrôleur écarte déjà les terminées (ChecklistController.php:92-93)

## 4. Tâche de checklist (tache)

élément | classe | preuve
---|---|---
« Ouverture du magasin », « Prévue à 06:00, en retard de 1 h 12 » | B + C | name, execution_time ; écart calculé
Liste des 5 tâches, état, note | B | GET /consultant/shops/{id}/checklists/{id}/progress (ChecklistRepository.php:25), GET /employees/{id}/tasks (ChecklistRepository.php:70) : name, status, note, execution_time
« 1 faite, 1 non faite sur 5 » | C | compte par status (ChecklistController.php:156)
« Tâche 2 sur 5 » | C | position
« Prévue à 06:15 » | B | execution_time de la tâche (checklist/index.twig:416-420)
« Photo facultative » | B | requires_photo (checklist/index.twig:391, 458)
« Faite » / « Pas faite » | A | status DONE ou FAILED (ChecklistController.php:214-215)
Note, aide « Facultative si la tâche est faite. Sinon, indiquez la raison. » | A | note obligatoire pour FAILED (ChecklistController.php:218-219)
« Prendre une photo » | A | seule prise de vue, la galerie a été retirée exprès (checklist/index.twig:706-717)
« Tâche précédente », « Enregistrer et continuer » | A | parcours actuel ; POST /employees/{id}/tasks/{taskId}/mark-as-done avec status, note, photo (ChecklistRepository.php:88)

## 5. Commandes clients (commandes)

élément | classe | preuve
---|---|---
« À retirer le jeudi 3 décembre » | C | date du filtre en toutes lettres
« Nouvelle commande » | D | lien vers /orders/new (orders/overview.twig:220)
Filtre « Retrait aujourd’hui, jeu. 3 déc. » | A | paramètre date (OrderController.php:24, date_from et date_to)
Champ « Nom du client » | A | paramètre client_name
« En attente uniquement » | A | paramètre pending_only (OrderController.php:31)
Segmenté « Toutes 4, Nouvelles 2, En production 2 » | C | compte par order_status de la liste chargée
Heure de retrait, n° | B | id, pick_up_datetime (OrderModel.php:53)
Client, téléphone | B | client name/surname/company_name, phone (OrderModel.php:199-216)
« Particulier » / « Entreprise » | A | client is_b2b (orders/overview.twig:259)
« Acceptée par Nathan Colin » | A | accepting_employee_display_name (OrderModel.php:57)
Montant | A | total_value (OrderModel.php:69)
Statut « Nouvelle », « En production » | A | order_status new, in_production et leurs traductions
Ligne cliquable | D | lien vers /orders/{id}

## 6. Fiches de production (fiches)

élément | classe | preuve
---|---|---
Titre, sous-titre | D | texte fixe (knowledge.json:12 products_overview_subtitle)
Recherche | A | overview.twig (data-product-name, filtre local)
« Tous 12, Courte 6, Moyenne 5, Longue 1 » | A + C | bascule SSL/MSL/LSL (data-life, overview.twig:21) ; « Tous » = pas de filtre ; nombres comptés
Filtres Atelier, Catégorie, Sous-catégorie | A | overview.twig:12, knowledge.json:70-72
« 12 produits, triés par atelier » | C | compte et tri par sector_name (overview.twig:21)
Carte : photo ou « Photo à ajouter » | A | overview.twig:23 (hasMainPhoto)
Carte : nom, catégorie | A | overview.twig:24
Carte : conservation | A | data-life, shelf_life_category
Lien vers la fiche | A | route /knowledge/product/{id}

## 7. Fiche produit (produit, produit-cuisson)

élément | classe | preuve
---|---|---
Retour « Fiches de production » | D | lien vers /knowledge/products
« Brioches, atelier Viennoiserie » | B | category_name, sector_name (ProductModel.php:75, 48)
Barre de sections Recette, Cuisson, Photos, Vente | D | ancres et focus locaux
Photo ou « Photo à ajouter » | B | ProductPhotoModel main_photo_path ; GET /products/{id}/webshop-image (TechnicalSheetRepository.php:37)
Conservation « 24 h », « Ambiant » | B + C | shelf_life_minutes 1440 en heures (ProductModel.php:69), storage_name (ProductModel.php:78)
Poids « 350 g », « Par pièce » | B | single_weight (ProductModel.php:56), affiché en g par detail.twig
Cuisson « 170 °C », « 22 minutes » | B | baking_settings.temperature_c, duration_seconds (_baking.twig:30-34)
Prix conseillé « 6,90 € », « TVA 6 % » | B | suggested_sale_price, tax_val_perc (ProductModel.php:64, 53)
Allergènes, « Contient : gluten, lait, œufs » | B + C | allergene (ProductModel.php:63) et allergènes de chaque ingrédient ; union calculée
Ingrédients, quantités, dorure | B | GET /products/{id}/technical-sheet/raw (TechnicalSheetRepository.php:23) : elements, recipe_quantity, unit_name, sous-recette
Sélecteur « 10 pièces » et quantités recalculées | C | yield_quantity (RecipeModel.php:21) et recipe_quantity, mise à l’échelle
« Quantités pour 10 pièces, le rendement de la recette… » | C + D | yield_quantity, texte fixe
Étapes 1 à 6 (consigne) | B | step_number, step_description (PreparationStepModel.php:14-15)
Pétrissage 19 min, Pousse 2 h 15, Cuisson 22 min | B | types : name, duration_second (PreparationTypeModel.php:16-17)
« 2 h 56 au total » | C | somme des duration_second
« Compétence requise » et description | B | CompetenceModel.php:16-17
Cuisson « Four ventilé, programme 4 » | B | baking_program.oven_name, number (_baking.twig:24) ; GET /shops/{id}/products/{id}/baking-parameters (TechnicalSheetRepository.php:45)
Température, mode, préchauffage, ventilation | B | temperature_c, mode, preheat_temperature_c, fan_setting (_baking.twig:33)
Durée, « Refroidir 30 min » | B | duration_seconds, cooling_minutes (_baking.twig:30, 33)
Par plaque, plaques par four, par lot | B | products_per_tray, trays_per_oven, batch_capacity (_baking.twig:30)
Consigne | B | stage.description (_baking.twig:21)
Programme 4 et sa description | B | baking_program.description (_baking.twig:26)
Avant cuisson, Chargement, Vérifier la cuisson, Après cuisson | B | before_baking, loading_instructions, readiness_instructions, after_baking (_baking.twig:38-39)
Remarque | B | instructions.notes_1 (_baking.twig:48-52)
Photos Produit, Cuisson, Exemples ; « Aucune pour l’instant » | B + C | photos produit, photo_1..3_url des étapes (_baking.twig:41), galeries correct et incorrect (_baking.twig:56-74) ; état vide calculé
Vente « Préparé à l’avance » | B | is_prepared_before_sales (ProductModel.php:61)
Conservation « 24 h, stockage ambiant à 20 °C, en sachet fermé. » | B + C | shelf_life_minutes, storage_name, storage_temperature, storage_description (ProductModel.php:69-78)
Emplacement | B | positioning_name, positioning_description (ProductModel.php:76)
Emballage | B | package name et description (PackageModel.php:19-20, detail.twig:806-809)
Matériel | B | package materials name, quantity (PackageMaterialModel.php:27, 34)
Étiquette « Format 58 × 40, 1 pièce par étiquette » | B | label_size, quantity_per_label (ProductModel.php:70, 66)
Régime « Végétarien » | B | is_vegetarian (ProductModel.php:57)

## 8. Menu (plus)

élément | classe | preuve
---|---|---
Ligne Atelier « Tous les ateliers » | A | page_components.json:120, ouvre le choix d’atelier existant
Entrées Accueil, Journée, Plan, Étiquettes, Fiches, Inventaire, Livraisons, Checklists, Commandes, Réclamations | D | routes existantes (src/core/Bootstrap/Routes)
« À ouvrir » | B | status de GET /shops/{id}/production-day
« 1 en retard » | C | comme l’accueil
« 4 en attente » | A | GET /ajax/orders/pending-count
« Mon profil » | D | route /me
« Déconnexion » | A | data-shift-action="logout" (base.twig:151, 497)

## 9. Choix de l’employé (employe)

élément | classe | preuve
---|---|---
Titre, phrase d’aide | D | texte fixe
Personnes du planning, initiales, nom complet | A | GET /ajax/tablet-worker/roster (base.twig:424-439, ChecklistRoutes.php:33), planning GET /shops/{id}/schedule (StaffRepository.php:41)
Fonction (Boulanger, Pâtissier, Vendeur) | A | responsibility affichée par base.twig:442, servie par StaffService (GET /shops/{id}/employees?include=positions)
« Code PIN de Nathan Colin », 4 cases | A | saisie du code de 4 chiffres (base.twig:456)
Pavé numérique, « Corriger » | D | saisie locale
« Effacer » | A | « Effacer le PIN » de la fenêtre actuelle
« Commencer le service » | A | tablet_worker_start (page_components.json:96), POST /ajax/tablet-worker/start avec employee_id et pin (base.twig:463-466)

## 10. Atelier (atelier)

élément | classe | preuve
---|---|---
Titre, phrase d’aide | A + D | production_sector_hint (page_components.json:119), reformulée
« Tous les ateliers », Viennoiserie, Pâtisserie | A | GET /ajax/production-sector (production-sector.js:10, items id et name), page_components.json:120
« 12 produits », « 7 produits », « 5 produits » | C | compte par sector_id sur GET /shops/{id}/products/available (overview.twig:21, data-sector-id)
Choix et coche | A | POST /ajax/production-sector (production-sector.js:19)

## X trouvés et ce qui en a été fait

Accueil
- « Bonjour Nathan » (prénom extrait du nom complet, rien ne sépare prénom et nom) : remplacé par le nom complet de la session de poste.
- « magasin Bruxelles Centre » (fragment tiré du nom) : remplacé par le nom servi tel quel.
- « 4 aujourd’hui » (nombre de commandes du jour, pas servi seul) : remplacé par « 4 en attente », le total de /ajax/orders/pending-count.
- « Prochain retrait en magasin » (mode de remise non servi) : remplacé par « Prochaine commande à 09:30 : Claire Dubois ».

Menu
- « 4 aujourd’hui » : remplacé par « 4 en attente ».

Commandes
- Mode de remise par ligne et segmenté « Retraits, Livraisons » : l’API ne le renvoie pas (docs/ENDPOINTS_COMMANDES_WEB.md:19, overview.twig:196-199). Retirés ; segmenté par statut (C) et type de client (A) à la place.
- Recherche par téléphone : l’app n’envoie que client_name. Champ renommé « Nom du client ».
- Statuts « Prête » et « En préparation » : valeurs inexistantes. Remplacés par « Nouvelle » et « En production » (new, in_production).
- « À traiter uniquement » : renommé « En attente uniquement », le filtre réel ; « Acceptée par » (A) rétabli.

Tâche
- « Choisir une image » : la galerie a été retirée exprès de l’app. Un seul bouton « Prendre une photo » avec l’aide existante.
- Note « Facultatif » : faux pour « Pas faite », où elle est exigée. Aide corrigée.

Fiche produit
- Titre et durée par étape : l’étape n’a que step_number et step_description. Retirés ; consignes seules, plus les types de préparation avec leurs durées et leur total.
- « Pièce cuite », « Repos 30 min », « 4 cm d’écart » (tirés d’un texte libre), « En fin de cuisson » (c’était la description du programme), « C’est cuit quand », fusion « Avant : préchauffer… » : remplacés par les champs réels et leurs libellés (cooling_minutes « Refroidir 30 min », notes_1 « Remarque », description du programme, readiness_instructions « Vérifier la cuisson », préchauffage en case à part).
- Photo « Vitrine » : le cadre « Exposition » n’est qu’annoncé (coming_soon). Remplacée par « Exemples » (galeries).
- « 58 × 40 mm » : aucune unité servie. Devient « Format 58 × 40 ».
- « Préparé avant l’ouverture » : le champ dit seulement préparé avant la vente. Devient « Préparé à l’avance ».

Employé
- Horaires « 06:00 à 14:00 » : le planning lu ne donne que l’identité. Remplacés par la fonction (responsibility, déjà affichée).
- « Valider » sur le pavé : remplacé par « Commencer le service » au pied du tiroir (A) ; « Corriger » ajouté (état local).

Journée, Checklists, Fiches, Atelier, barres partagées : aucun X. Journée : « pcs » devient « pièces », comme l’app ; « Produit 3 sur 7 » corrigé en « Produit 5 sur 7 » pour suivre la liste. Tâche : « DLC » dans le nom de démonstration d’une tâche devient « dates limites » (sigle interne, pas une question d’API).

Données de démo : SP/extmock.php sert encore fulfilment_mode, channel et les statuts « Nouvelle », « En préparation », « Prête » pour les commandes. Ce fichier n’est pas dans ceux que je peux modifier ; la maquette après ne s’en sert plus.

## Points incertains

- responsibility (fonction) : lue par base.twig:442 et StaffService, mais absente du faux API de l’équipe.
- opening_hours : lue par ShopModel et servie « 06:30 » par tools/mock-api, mais /public/shops n’est appelé aujourd’hui que par la connexion ; l’accueil devrait l’appeler aussi (appel existant, champ existant).
- pending_only : on ne sait pas si « en attente » inclut les commandes en production ; la maquette suppose que oui (4 en attente = 2 nouvelles + 2 en production).
- single_weight : l’unité n’est pas servie ; « g » suit l’affichage actuel de detail.twig.
- Nombre de produits par atelier : demande d’appeler le catalogue (GET /shops/{id}/products/available) à l’ouverture du tiroir.
- Ordre des étapes : quand preparation_revision est présent, Clôture passe avant Demain (production-day.js:371).
