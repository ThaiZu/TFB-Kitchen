# Groupe c : vérification « aucune nouvelle API »

Classes : A = la page actuelle l’affiche ou le fait ; B = un appel existant renvoie ce champ (preuve : code qui le lit, sinon faux API du dépôt) ;
C = calculé à partir de A/B ; D = texte fixe, lien vers une page existante, état local ; X = interdit.
Chemins relatifs au dépôt /home/user/TFB-Kitchen. Nos routes de démo (SP/extmock-c.php) ne servent de preuve pour rien.

## connexion (avant : login, /auth)

| Élément | Classe | Preuve |
|---|---|---|
| Logo L’Atelier Cuisine | A | src/app/Views/auth/login.twig (auth-brand, logo.png + module_name) |
| Titre « Connexion de la tablette », phrase « Reliez cette tablette à votre magasin. » | D | texte fixe |
| Libellé « Magasin » | A | auth.json shop_label (aria-label du select, login.twig) |
| Liste des magasins, valeur « L’Atelier — Bruxelles Centre » | B | GET /public/shops (src/app/Repositories/Shop/ShopRepository.php:19), affichée par shop.getRepresentativeName() (login.twig, option) ; ShopModel.php lit representative_name |
| Libellés « Identifiant », « Mot de passe » visibles | A | auth.json login_placeholder, password_placeholder (aujourd’hui en texte d’exemple) |
| Champ identifiant, champ mot de passe | A | login.twig, name="login", name="password" |
| Bouton « Afficher » le mot de passe | D | état local (type password / text) dans le navigateur |
| Bouton « Connecter la tablette » | A | POST /auth avec shop_id, login, password (AuthController.php:45-58), libellé seul change |
| Note « Ensuite, chacun prend son poste… code PIN » | D | texte fixe ; exact : POST /ajax/checklists/shift avec employee_id + pin (ChecklistController.php:279) |
| Aide « Accès oubliés ? Demandez l’identifiant et le mot de passe à votre responsable. » | A | auth.json login_help_hint, reformulé |
| Pastille « Portail Cuisine », pied « © … Kitchen Manager » | retirés | textes fixes, retrait expliqué dans le rapport |

## accueil-libre et accueil-libre-poste (avant : dashboard-anon, /dashboard sans poste)

| Élément | Classe | Preuve |
|---|---|---|
| Barre du haut : logo, « Atelier Tous », menu | A | src/app/Views/layouts/base.twig:131, :162 (productionSectorButton), :163 |
| « Prendre mon poste » (bouton du haut) | A | base.twig:155 data-shift-action="login" ouvre la liste et le code (base.twig:405-450, GET /ajax/tablet-worker/roster, POST /ajax/tablet-worker/start, src/core/Bootstrap/Routes/ChecklistRoutes.php:33-41) ; libellé seul change |
| « Bonjour » | D | texte fixe |
| « Jeudi 3 décembre » | C | jour du magasin, ShopClock::today (src/app/Http/Controllers/Controller.php:121), mis en toutes lettres |
| Nom du magasin « L’Atelier — Bruxelles Centre » | B | GET /devices/me, champ name (src/app/Repositories/Me/DeviceRepository.php:19, DeviceModel.php) ; affiché tel que servi |
| Carte « Qui utilise la tablette ? », sous-titre, note « Votre nom n’apparaît pas ? … » | D | textes fixes ; exact : seules les personnes au planning peuvent prendre leur poste (ChecklistController.php:297 employee_not_scheduled) |
| « Au planning aujourd’hui » : Nathan Colin, Marek Kowalski, Ali | A | DashboardController.php:19-27 entry_employees (GET /shops/{id}/schedule, StaffRepository.php:39) ; dashboard.twig:147-153 |
| Initiales NC, MK, A | A | StaffService::initials (StaffService.php:333), dashboard.twig:150 |
| Fonction sous le nom (Boulanger, Pâtissier, Vendeur) | A | employee.responsibility, dashboard.twig:151 ; vient de positions[].name et level_name de GET /shops/{id}/employees?include=positions (StaffService.php:105 withResponsibilities, StaffRepository.php:45) |
| Toucher un nom puis taper le code | A | dashboard.twig:269 POST /ajax/checklists/shift (employee_id, pin) |
| Tuile Journée : « À ouvrir » | B | GET /shops/{id}/production-day, status NOT_OPEN (ProductionDayRepository.php:8, ProductionDayService.php:21, production-day.js) |
| Tuile Journée : « 7 produits à confirmer » | C | nombre de sheet.products (ProductionDayService.php:26) |
| Tuile Journée : « avant l’ouverture de 06:30 » | B | GET /public/shops, opening_hours lu par ShopModel.php:31 (magasin choisi par shop_id du jeton) |
| Tuile Checklists : « Ouverture du magasin, prévue à 06:00 : 1 tâche faite sur 5 » | B | GET /consultant/shops/{id}/checklists?date= (ChecklistRepository.php:16) : name, execution_time (checklist/index.twig:496), tasks_done, tasks_total (tools/mock-api/data.php:386) |
| Tuile Checklists : « 1 en retard » | C | execution_time passée et tasks_done < tasks_total |
| Tuile Commandes : « 4 en attente » | A | GET /ajax/orders/pending-count (OrderController.php:76), déjà le compteur de l’onglet (base.twig:557) |
| Tuile Commandes : « Prochaine commande à 09:30 : Claire Dubois » | B + C | même appel que le compteur (OrderService::getOrders, OrderController.php:80) : pick_up_datetime (OrderModel.php:53), client (OrderModel.php:72, getClientName) ; la plus proche en heure |
| Tuile Fiches : « 12 produits » | C | nombre de produits de GET /shops/{id}/products/available?include=kitchen_cards (ProductRepository.php:35, ProductController.php:23) |
| Tuile Fiches : « Recettes, conservation, réchauffe et étiquettes. » | D | texte fixe |
| « Avec votre poste » (Journée, Checklists, Commandes) | A | dashboard.twig:112, :123 data-shift-required-link ; Journée : saisie seulement avec un poste (production-day.js, writable() lit root.dataset.shift) |
| « Ouvert à tous » (Fiches) | A | aucun data-shift-required-link sur ce lien (dashboard.twig) |
| Noms « Commandes clients », « Checklists » | D | libellés |
| Autres outils : Livraisons, Étiquettes, Plan de production, Inventaire | D | liens vers des pages existantes du menu |
| Tiroir : liste des personnes du jour avec fonction | A | dashboard.twig:147-153 (même liste que la fenêtre actuelle) |
| Tiroir : « Continuer sans poste » | A | dashboard.twig:142 et :258 (interrupteur « Continuer anonymement » : va à la page demandée sans poste) |
| Tiroir : « Sans poste, chaque tâche cochée demande votre nom et votre code PIN. » | D | texte fixe ; exact : ChecklistController.php:235-245 (employee_id et pin exigés sans poste) |

## profil et profil-securite (avant : profile, /me)

| Élément | Classe | Preuve |
|---|---|---|
| Titre « Mon profil » | D | texte fixe (le menu dit déjà « Mon profil ») |
| « Nathan Colin, au poste depuis 06:02 sur cette tablette » | C | cookie signé du poste : name, opened_at (src/app/Services/Checklist/ShiftService.php:117 ; ShiftSession::current, Controller.php:122) |
| Barre de sections Identité, Aujourd’hui, Sécurité, Tablette | D | ancres de la page |
| NC, Nathan Colin | A | checklist_identity (Controller.php:136, barre du haut base.twig:144) |
| Fonction « Boulanger » | B + C | positions de GET /shops/{id}/employees?include=positions (StaffService::withResponsibilities) pour l’identifiant du poste (StaffService::getEmployees, appel existant) |
| Magasin « L’Atelier — Bruxelles Centre » | A | GET /devices/me, name (me/about.twig, supplier.getName()) |
| Tablette « Tablette atelier » | B | nom de l’appareil dans le jeton : dv_nm lu par AuthMiddleware.php:50 (device_name), servi par tools/mock-api/index.php:127 |
| Atelier affiché « Tous les ateliers » | A | production_sector_name (Controller.php:120), bouton du haut |
| Note « Votre nom et votre fonction viennent de la fiche du personnel… » | D | texte fixe |
| Mon poste : « En poste », « Jeudi 3 décembre », « Depuis 06:02 » | C | cookie du poste : work_date, opened_at |
| « Fin au plus tard 18:02 » | C | opened_at + ShiftService::MAX_S (12 h, ShiftService.php:38) |
| « Tâches faites : 1 sur 8 à votre nom » | C | somme de tasks_done / tasks_total des checklists à son nom, calcul existant de ChecklistController.php:51-80 |
| Mes checklists du jour : nom, « Prévue à 06:00 », « 1 sur 5 » | B + C | GET /employees/{id}/tasks?date= (ChecklistRepository.php:70) croisé avec GET /consultant/shops/{id}/checklists et …/progress (ChecklistRepository.php:16, :25), comme l’écran Checklists ; execution_time |
| « en retard » | C | heure prévue passée, tâches restantes |
| « Voir mes checklists » | D | lien vers /checklists |
| Carte poste : « se ferme tout seul après 8 h sans action enregistrée, et au plus tard à 18:02 » | C/D | ShiftService.php:35 SLIDING_S = 8 h, :38 MAX_S = 12 h ; docs/kitchen-worker-shift-duration.md |
| « Si vous partez sans le quitter… » | D | texte fixe |
| « Quitter mon poste » | A | base.twig:151 data-shift-action="logout", POST /ajax/tablet-worker/stop (base.twig:360) |
| Code PIN : « 4 chiffres… signe chaque tâche » | A/D | 4 cases (base.twig:190-194) ; texte fixe |
| « Code oublié… Prévenez votre responsable. » | D | texte fixe, sans promesse sur qui le change |
| Connexion : « Tablette atelier, reliée au magasin … » | B | dv_nm (AuthMiddleware.php:50) et GET /devices/me name |
| « La déconnecter ferme aussi votre poste… » | A/D | AuthService.php:46-52 (ShiftSession::close puis cookies) |
| « Déconnecter la tablette » | A | GET /logout (AuthController.php:66), déjà au menu |
| Magasin de la tablette : nom, TVA, adresse, téléphone, e-mail | A | GET /devices/me : name, tax_number, street, street_number, zip, city, phone, email (DeviceModel.php ; me/about.twig) |
| Pays « Belgique » | C | country_code BE (DeviceModel.php) mis en toutes lettres |
| « Lecture seule », « Ces données ne se modifient pas ici… administrateur du réseau » | A | me.json read_only_hint, supplier_about_help_body |
| Son des nouvelles commandes : Activé / Coupé | A | localStorage kitchen.orderSound (me/about.twig:258-269) |
| « Tester le son » | A | me/about.twig:71 soundOrderTest |

## erreur (avant : error-404, /page-inexistante)

| Élément | Classe | Preuve |
|---|---|---|
| Logo en tête | D | image locale assets/brand/logo.png |
| Icône, « Page introuvable », phrase rassurante | D | textes fixes |
| « Page précédente » | D | historique du navigateur |
| « Retour à l’accueil » | A | src/app/Views/layouts/error_mobile.twig, lien mode_home |
| Raccourcis Journée, Checklists, Commandes, Fiches | D | liens vers des pages existantes ; à n’afficher que s’ils sont dans les onglets du mode (tab_keys, Controller.php:131) |
| « Un bouton de l’application vous a mené ici ? Signalez-le… » | D | texte fixe |

## Données de démo (SP/extmock-c.php)

GET /devices/me sert id, name, tax_number, street, street_number, city, zip, phone, email, country_code : tous lus par
src/app/Models/Me/DeviceModel.php. Aucun champ X, rien à corriger ; la capture « avant » du profil reste valable.

## X trouvés et ce que j’en ai fait

1. accueil-libre et son tiroir : horaire de chaque personne (« 06:00 à 14:00 »). La ligne de planning n’est lue que pour l’identifiant
   et le nom (StaffService::peopleOf) ; start et end n’existent que dans le faux API du dépôt (tools/mock-api/data.php:73-84), ni le code
   ni docs/ENDPOINTS_EMPLOYES_PLANNING.md n’en parlent. Dans le doute : X. Remplacé par la fonction (responsibility, déjà affichée).
2. accueil-libre, tuile Commandes : « 4 aujourd’hui » et « retrait en magasin ». Le compteur compte les commandes EN ATTENTE ; le mode
   de remise n’est pas toujours servi (OrderController.php:45, :73). Remplacé par « 4 en attente » et « Prochaine commande à 09:30 : … ».
3. profil : horaire du jour en grand (« 06:00 à 14:00 »). Même raison que 1. Remplacé par « Depuis 06:02 » et « Fin au plus tard 18:02 »,
   calculés depuis le cookie du poste.
4. profil : « Mes prochains jours » (six jours avec horaires et repos). Le planning n’est jamais demandé pour une date future et ses
   horaires ne sont pas lus. Remplacé par « Mes checklists du jour » (checklists à son nom, heure prévue, avancement), données déjà lues
   par l’écran Checklists.
5. profil : « Atelier : Viennoiserie » comme attribut de la personne et « Responsabilité : Ouverture du magasin ». Aucun champ ne les porte.
   Remplacés par « Tablette » (dv_nm) et « Atelier affiché » (atelier choisi sur la tablette) ; la fonction vient des positions.
6. profil : « Votre responsable peut le changer » (code PIN) et « données tenues par le siège » : affirmations sans appui dans le code.
   Remplacées par « Prévenez votre responsable » et « Ces données ne se modifient pas ici ».
7. connexion : « Identifiant du magasin » et « avec les accès du magasin ». Le compte est celui de l’appareil (jeton device_id, dv_nm) :
   libellé ramené à « Identifiant », comme aujourd’hui.
8. accueil-libre : « les checklists et les commandes seront à votre nom ». Rien ne montre que la commande garde la personne au poste :
   ramené à « les tâches que vous validez seront à votre nom ». Tiroir : « Vous pourrez consulter ; votre code PIN sera demandé à chaque
   tâche » remplacé par la règle exacte (nom et code PIN à chaque tâche cochée sans poste).
9. Journée « Ouvert à tous » était faux (saisie seulement avec un poste) : passée en « Avec votre poste ».

Points incertains (laissés hors des maquettes ou signalés) : horaires du planning (start, end) ; fonction (positions) : lue par le code
mais absente du faux API du dépôt ; heure d’ouverture du magasin : opening_hours lu par ShopModel, mais seul l’écran de connexion appelle
GET /public/shops, et le tableau de bord devra retrouver son magasin par shop_id.
