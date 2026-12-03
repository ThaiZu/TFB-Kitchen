# Groupe b : vérification « aucune nouvelle API »

Classes : A = la page actuelle l'affiche ou le fait ; B = un appel existant renvoie le champ (code qui le lit) ;
C = calculé à partir de A/B ; D = texte fixe, lien vers une page existante, état local ; W = écriture acceptée par un appel existant.
Chemins relatifs au dépôt /home/user/TFB-Kitchen. Les données de démo (extmock-b.php) ne servent de preuve pour rien.

## livraisons (liste), tablette et mobile

| Élément | Classe | Preuve |
|---|---|---|
| Titre « Livraisons » | A | src/app/Views/deliveries/index.twig:5 |
| Date du jour « Jeudi 3 décembre » | D | date du navigateur |
| Bouton « Actualiser » (tablette), « Actualiser la liste » (mobile) | A | index.twig:5 (lien refresh_list vers /deliveries) |
| Barre de sections « À réceptionner 2 », « Réceptionnées 3 » | C | regroupement et compte sur status, index.twig:12 ; GET /shops/{id}/kitchen-deliveries (DeliveryRepository.php:8) |
| Groupe « À réceptionner aujourd'hui », « 2 livraisons » | C | status NEW / IN_TRANSIT et delivery_date = aujourd'hui, index.twig:12-13 |
| Étiquette d'état « En transit », « Nouvelle », « Réceptionnée » | B | status, index.twig:12 ; libellés page/fr/deliveries.json:42-44 |
| « Prévue aujourd'hui » | C | delivery_date (jour seul), index.twig:13 |
| Fournisseur, « Commande n° 5012 » | B | supplier_name et id, index.twig:12 |
| « 5 produits », « 33 colis » | B | product_count, pack_count, index.twig:14 |
| Bouton « Réceptionner » | D | lien vers /deliveries/{id}, index.twig:11 |
| Ligne reçue : fournisseur, « Mercredi 2 décembre · n° 5010 », « 3 produits, 6 colis » | B + C | supplier_name, delivery_date en toutes lettres, id, product_count, pack_count, index.twig:12-14 |
| Ligne reçue cliquable (chevron) | D | lien /deliveries/{id}, index.twig:11 |
| Texte « Ouvrez une livraison pour voir l'écart de chaque ligne » | D | l'écart est affiché pour une livraison reçue, receive.twig:28 |
| Carte « Un produit manquant ou abîmé ? » + « Nouvelle réclamation » | D | texte fixe, lien vers /complaints/new (ComplaintController.php:37) |

## livraisons-recep (réception d'une livraison), tablette et mobile

| Élément | Classe | Preuve |
|---|---|---|
| Retour « Livraisons » | A | receive.twig:5 |
| Titre fournisseur, « Commande n° 5012 » | B | supplier_name, id, receive.twig:8 ; GET /shops/{id}/kitchen-deliveries/{id} (DeliveryRepository.php:9) |
| « prévue aujourd'hui » | C | delivery_date (jour), receive.twig:8 |
| Étiquette « En transit » | B | status, receive.twig:8 ; deliveries.json:43 |
| Fait « Arrivée 07:42, Jeudi 3 décembre » | A | champs date et heure préremplis avec now, receive.twig:15 |
| Fait « Produits 5, dont 1 hors catalogue » | C | compte de lines et de mapped = false, receive.twig:20-22 |
| Fait « Colis reçus 32 sur 33, 1 colis en moins » | C | somme des quantités saisies et de ordered, deliveries.js:12 ; receive.twig:21-25 |
| Fait « Écarts 1, Œufs frais : −1 » | C | écart reçu − commandé, receive.twig:28 ; deliveries.js:12 |
| Note « Devant le livreur » (compter, corriger, stock et prix mis à jour) | D | texte fixe ; « met à jour le stock et les prix », deliveries.json:30 |
| Barre de sections Arrivée, Quantités, À vérifier, Validation | D | ancres dans la page |
| Champs « Jour de livraison », « Heure d'arrivée » | A + W | receive.twig:15 ; envoyés en delivered_on, deliveries.js:16 ; DeliveryService.php:26 |
| Texte « Proposés à l'heure actuelle : corrigez si… » | D | now prérempli et max = aujourd'hui, receive.twig:15 ; invalid_date, deliveries.json:39 |
| « Poste ouvert : la réception peut être enregistrée » | B | has_shift, DeliveryService.php:18 ; message inverse shift_required, receive.twig:9 |
| Texte d'aide des quantités | D | texte fixe ; la quantité reçue vaut ordered par défaut, receive.twig:25 |
| Colonnes Produit, Commandé, Reçu, Écart | A | receive.twig:22-28 ; deliveries.json:19-20, :28 |
| Nom, « Réf. LF-2204 » | B | name, sku, receive.twig:22 |
| Avertissement « Pas encore relié au catalogue… » | A | mapped, unmapped_line, receive.twig:22 |
| Commandé | B | ordered, receive.twig:23 |
| Compteur − valeur + | A + W | receive.twig:25 ; quantities, deliveries.js:16 |
| Écart (coche ou −1) | C | receive.twig:28 ; deliveries.js:12 |
| « À vérifier » : Œufs « 3 reçus sur 4 commandés », « −1 » | C | écart par ligne, comme la liste de la boîte de confirmation, receive.twig:36 |
| « À vérifier » : Mascarpone « exclu du stock, à confirmer » | A | exclusion des produits non reliés, deliveries.js:47-48 ; exclude_hint, deliveries.json:36 |
| Texte « après l'enregistrement, créez la réclamation… dans Réclamations » | D | texte fixe |
| Validation : « Reçue le », « Colis », « Hors stock », « À l'enregistrement » | A + C | receive.twig:15, :36 ; deliveries.json:30 |
| Texte « Vérifier et réceptionner montre d'abord ce résumé » | A | dialogue de confirmation, receive.twig:36 ; deliveries.js:16 |
| Dock « 32 colis sur 33 · 1 ligne avec écart » | A | dlSummary, receive.twig:32 ; deliveries.js:12 |
| Bouton « Vérifier et réceptionner » | A + W | review_delivery, deliveries.json:24 ; POST /shops/{id}/kitchen-deliveries/{id}/receive (DeliveryRepository.php:10, deliveries.js:39) |

## commande-nouvelle, tablette et mobile

| Élément | Classe | Preuve |
|---|---|---|
| Retour « Commandes », titre | A | page /orders/new, OrderController.php:92 |
| Sous-titre « Client, articles, puis jour et heure de retrait » | D | texte fixe |
| Barre de sections Client, Articles, Retrait | D | ancres |
| « Client existant » / « Nouveau client » | A | client/order/new.twig:181-186 (formulaire), :347-371 (choix) |
| Recherche « Marchetti » | A | recherche sur phone, name, surname, company_name, tax_number, new.twig:366-371 |
| Option « Sofia Marchetti, +32 470 00 00 03 · Particulier » | B | name, surname, phone, is_b2b, new.twig:347-362 ; GET /shops/{id}/clients?type=b2b et ?type=b2c (ClientRepository.php:15, :26) |
| Texte nouveau client : téléphone obligatoire, e-mail facultatif | A + W | new.twig:181-186, :635 ; POST /clients avec phone, email (new.twig:640-660, ClientRepository.php:37) |
| Recherche de produit par nom | A | new.twig:414-415 |
| « Ajoutés récemment sur cette tablette » (4 produits et prix) | D + B | liste gardée en localStorage ; nom et prix (portion_price, suggested_sale_price), new.twig:459 ; GET /shops/{id}/products/available (ProductRepository.php:35) |
| Lignes : nom, prix à la pièce, compteur, sous-total, retirer | A + C | new.twig:503-547 (lignes, prix, total de ligne) |
| Total TTC 29,40 € | C | somme des total_gross_value_after_discount (prix bruts) |
| Jour en quatre cases, « Heure de retrait » | W | pick_up_datetime, new.twig:698, :736-741 ; libellé client.json:48 |
| « Commentaire pour l'équipe » | W | comment, new.twig:699, :736-741 |
| Récapitulatif (client, retrait, articles, total) | C | valeurs déjà saisies |
| Annuler | D | retour à /orders |
| Enregistrer la commande | W | POST /client-orders avec id_client, pick_up_datetime, comment, products (new.twig:732-741 ; OrderController.php:202 ; OrderRepository.php:80) |

## commande (détail n° 1042), tablette et mobile

| Élément | Classe | Preuve |
|---|---|---|
| Retour « Commandes » | A | orders/detail.twig:62 |
| Titre « Claire Dubois » | B | client name, detail.twig:156 ; GET /client-orders/{id}?include=products (OrderRepository.php:64) |
| « Commande n° 1042, retrait aujourd'hui à 09:30 » | B + C | id, pick_up_datetime, detail.twig:109-111, :130 |
| Étiquette « Nouvelle » | B | order_status, detail.twig:99-100 (libellé accordé : texte) |
| Fait « Retrait 09:30, Aujourd'hui » | B + C | pick_up_datetime, detail.twig:110 |
| Fait « Montant 38,40 €, TVA 6 % comprise » | B | total_value, item_tax_perc, detail.twig:123, :363-364 |
| Fait « Articles 4, 15 pièces » | C | nombre de lignes, somme des quantity (is_piece_based), detail.twig:347-349 |
| Fait « Statut Nouvelle, Prise hier à 17:42 » | B | order_status, accepting_timestamp, detail.twig:99, :245-247 |
| Carte « Commentaire » | A | comment, detail.twig:282-288 |
| Barre de sections Articles, Client, Suivi | D | ancres |
| « 15 pièces, 1 étiquette par pièce » | B + C | quantity_per_label, detail.twig:340-342 |
| Lignes : quantité, nom, prix à la pièce, total | A | detail.twig:340-385 |
| Total TTC, « dont TVA 6 % : 2,17 € » | A + C | total_value, detail.twig:396 ; somme de total_tax_value_after_discount (OrderProductModel.php:33) |
| Client « Particulier », Nom, Téléphone, E-mail, Ville | A | detail.twig:156-202 |
| Suivi : quatre statuts Nouvelle, En production, Terminée, Retirée | B | valeurs de order_status, libellés status_new, status_in_production, status_completed, status_picked_up (orders.json:22-25) |
| « Prise par Nathan Colin, mercredi 2 décembre à 17:42 » | A | detail.twig:243-247 |
| « Terminée : pas encore », « Retirée : pas encore » | A | completion_timestamp, issuing_timestamp, detail.twig:262-274 |
| Référence 52ea516915 | A | po_hash, detail.twig:134-135 |
| Annuler la commande | A + W | detail.twig:81, :438 ; DELETE /client-orders/{id} (OrderRepository.php:90) |
| Dock « À préparer pour 09:30 : 4 articles, 15 pièces » | C | pick_up_datetime et comptes ci-dessus |
| Dock « Modifier la commande » | A | lien /orders/{id}/edit, detail.twig:77 ; PATCH /client-orders/{id} (OrderController.php:222) |

## reclamations (liste) et reclamations-detail (tiroir), tablette et mobile

| Élément | Classe | Preuve |
|---|---|---|
| Titre, sous-titre | D | texte fixe |
| « Nouvelle réclamation » (haut tablette, bas mobile) | A | lien /complaints/new |
| Bandeau « Un écart à la livraison ? » + « Voir les livraisons » | D | texte fixe, lien vers /deliveries |
| Filtres Toutes 4, En attente 2, Acceptées 1, Refusées 1 | A + C | filtre de statut, complaints/overview.twig:34-38 ; comptes sur status |
| « Fournisseur Tous » | A | overview.twig:41-48 |
| Groupes « En attente du fournisseur », « Clôturées », « 2 réclamations » | C | regroupement sur status (NEW, IN_REVIEW / ACCEPTED, REJECTED) |
| Date « Mardi 1er décembre », « 08:25 » | B + C | created_at, overview.twig:102 ; GET /shops/{id}/material-complaints (ComplaintRepository.php:13) |
| « n° R-0042 » | B | complaint_key, overview.twig:97-98 |
| Fournisseur, produit | B | supplier_name, material_name, overview.twig:105-106 |
| Motif « Produit abîmé » | B | reason_name, overview.twig:113 |
| « 2 pièces · CMD-2026-5008 » | B | qty, unit_name (pcs écrit « pièces »), order_key, overview.twig:112-122 |
| « 2 photos », « Sans photo » | B + C | attachments (nombre, mime_type), overview.twig:150-153, :300-305 |
| Étiquette En cours, Envoyée, Acceptée, Refusée | B | status IN_REVIEW, NEW, ACCEPTED, REJECTED, overview.twig:129-139 (NEW écrit « Envoyée » : libellé) |
| « Mise à jour le 2 décembre » | B | updated_at, overview.twig:142-143 |
| « Sans réponse » | A | no_response_yet, overview.twig:422 |
| « Réponse du fournisseur : … » | A | production_response, overview.twig:421-422 ; complaints.json:27 |
| Tiroir : titre « Réclamation n° R-0042 » | A | modale de détail, overview.twig:403-406 |
| Tiroir : statut, « Mise à jour mercredi 2 décembre à 10:05 » | A | overview.twig:414, dates :447-451 |
| Tiroir : Fournisseur, Produit (réf. PS-0412), Commande CMD-2026-5008 | A | supplier_name, material_name, supplier_sku, order_key, overview.twig:107-108, :407-409 |
| Tiroir : Problème « Produit abîmé, 2 pièces » | A | reason_name, qty, unit_name, overview.twig:410-412 |
| Tiroir : Demande « Remplacement » | A | requested_action, overview.twig:415-416 |
| Tiroir : Signalée le 1er décembre à 08:25 | A | created_at, overview.twig:447 |
| Tiroir : Description, Réponse du fournisseur | A | overview.twig:418-423 |
| Tiroir : pièces jointes photo-1.jpg, 402 Ko | A | name, size, overview.twig:455-468 ; GET /material-complaints/attachments/{id}/presigned-url (ComplaintRepository.php:72) |

## reclamation-nouvelle, tablette et mobile

| Élément | Classe | Preuve |
|---|---|---|
| Retour, titre, sous-titre | A + D | page /complaints/new |
| Barre de sections Livraison, Produit, Problème, Photos | D | ancres ; étapes 1 à 4 de complaints/create.twig |
| Commandes « CMD-2026-5007, Livrée lundi 30 novembre à 07:35 » | B + C | order_key, delivered_on, create.twig:224-225 ; GET /shops/{id}/orders?status=DELIVERED&include=products (MaterialOrderForComplaintRepository.php:94-95) |
| « de la plus récente à la plus ancienne » | A | tri sur delivered_on, MaterialOrderForComplaintRepository.php:119-122 |
| Produits « Crème fraîche 35 %, 1 L », « 8 colis livrés · réf. LF-1310 » | B | material_name, supplier_sku, pack_quantity, create.twig:476-484 |
| Quantité concernée, « En pièces, 8 au plus » | B + C + W | max = pack_quantity × pack_size_in_base_unit, unit_name, create.twig:477, :501-502 ; product_quantity, create.twig:259 |
| Six motifs | B + W | GET /material-complaint-reasons (ComplaintRepository.php:30), create.twig:312-315 ; complaint_reason_code |
| « Ce que vous avez constaté » | W | description, create.twig:322 |
| Aide « Ce texte part tel quel avec la réclamation et ses pièces jointes » | D | texte fixe |
| Photos 1 et 2, « Prendre ou choisir », PDF ou Word acceptés | A + W | create.twig:339-356 (deux pièces jointes, caméra ou fichier, accept) ; POST /material-complaints/{id}/attachments (ComplaintRepository.php:60-61) |
| « Après l'envoi » (statut Envoyée, réponse, quantité acceptée et compensation) | D | texte fixe qui décrit l'écran Réclamations : status, production_response, accepted_qty, compensation_method (overview.twig:421-438) |
| Récapitulatif (commande, produit, quantité, problème, photos) | C | valeurs saisies |
| Annuler | D | retour à /complaints |
| Envoyer la réclamation | W | POST /complaints/new transmet le formulaire (id_order, id_material, supplier_sku, id_unit, product_quantity, complaint_reason_code, description) à POST /material-complaints (ComplaintController.php:54-58 ; ComplaintRepository.php:43) |

## X trouvés et ce qui les remplace

livraisons
- Heure prévue de livraison (07:30, 10:00) : l'app n'affiche que le jour (index.twig:13 `date('d.m.Y')`), donc aucune preuve que l'API donne l'heure. Remplacée par « Prévue aujourd'hui ». Données de démo : delivery_date passé en jour seul.
- « En route » / « Prévue » : remplacés par les libellés existants de status, « En transit » et « Nouvelle ».
- Contrôle « Produits frais, température à relever : 4 °C au plus » / « Produits secs » : aucun champ de catégorie ni de température. Remplacé par le contenu réel (produits, colis).
- Section « Écarts » (crème fraîche refusée à 7 °C, « Sans réclamation », « Créer la réclamation ») : la liste ne donne pas les écarts, la température n'existe pas, et rien ne relie une livraison à ses réclamations. Retirée ; à la place, le texte « Ouvrez une livraison pour voir l'écart de chaque ligne » et la carte « Un produit manquant ou abîmé ? » avec le lien « Nouvelle réclamation ».
- Heure de réception (« à 14:20 »), « Reçue par … », « Conforme », « 2 réclamations envoyées », « 1 écart » : ni delivered_on ni employé ni écart dans la liste. Remplacés par le jour, les produits et colis, et l'étiquette « Réceptionnée ».
- « Magasin Bruxelles Centre » : aucun nom de magasin dans les appels de ces pages. Retiré.

livraisons-recep
- « attendue à 07:30 » : remplacée par « prévue aujourd'hui ».
- Température à cœur, seuil 4 °C, « Conforme », cases « Emballages intacts » et « Dates vérifiées » : rien de cela n'est accepté par POST …/receive (DeliveryService.php:26 ne garde que shipment_revision, delivered_on, quantities, confirm_exclude_unmapped_products). Retirés ; la section Arrivée garde jour et heure et affiche « Poste ouvert » (has_shift).
- Motif d'écart, note au fournisseur, « Ajouter une photo », « Préparer la réclamation » : non acceptés par l'enregistrement. Remplacés par la section « À vérifier », qui liste les écarts et le produit hors catalogue, et par un texte qui renvoie vers Réclamations après l'enregistrement.
- Nom du livreur, photo du bon, signature : non acceptés. Retirés.
- « Reçu par Nathan Colin » : aucun champ d'employé lu sur cette page. Remplacé par « Reçue le … ».
- Fait « Température 3,1 °C » et « 3,1 °C » dans le dock : remplacés par le fait « Produits 5, dont 1 hors catalogue » et par le résumé existant « 32 colis sur 33 · 1 ligne avec écart ».
- « Réception en cours » : remplacée par l'état « En transit » ; « Enregistrer la réception » devient le libellé existant « Vérifier et réceptionner ».

commande-nouvelle
- Choix « Retrait en magasin / Livraison » : POST /client-orders n'a pas de mode de remise, et OrderModel.php:111 dit que l'API n'en renvoie pas. Retiré ; la section garde le jour, l'heure et le commentaire.
- Champ « Magasin Bruxelles Centre » et « Prise par Nathan Colin, magasin Bruxelles Centre » : ni magasin ni employé sur cette page. Remplacés par le sous-titre « Client, articles, puis jour et heure de retrait ».
- « Ajouter un produit : nom ou catégorie » : la recherche ne porte que sur le nom (new.twig:414-415). Devient « Chercher un produit par son nom ».
- « Ajout rapide » sans règle : devient « Ajoutés récemment sur cette tablette », gardés dans le navigateur (localStorage).
- « TVA 6 % comprise » dans le récapitulatif : les produits à la vente n'ont pas de taux lu par cette page. Retiré, « Total TTC » reste.
- Données de démo : « email » retiré des clients de /shops/{id}/clients, cette page ne le lit pas.

commande
- « Commencer la préparation » : le PATCH /client-orders/{id} ne transmet que id_client, pick_up_datetime, comment et products (new.twig:736-741), et la page de détail ne fait que DELETE (detail.twig:438). L'écran WebShop change bien un statut, mais par une autre API (/franchisee/order-status) et d'autres commandes. Retiré ; le dock propose « Modifier la commande » et dit ce qu'il reste à préparer.
- « retrait en magasin », « Aujourd'hui, en magasin » : fulfilment_mode n'est pas renvoyé (OrderModel.php:111). Devient « retrait aujourd'hui à 09:30 ».
- « Commande passée sur le site » : channel n'est lu que par un modèle qui l'attend sans preuve que l'API le donne. Remplacé par « Étape actuelle : Nouvelle ».
- « Note du client » : c'est le commentaire de la commande, pas une note du client. Le titre devient « Commentaire ».
- Données de démo : fulfilment_mode et channel retirés de /client-orders/1042 à 1045. Gardés : e-mail, ville, type, numéro fiscal et conditions de paiement du client, lus par OrderModel et affichés par detail.twig.

reclamations, reclamations-detail
- Bandeau « 1 écart de livraison sans réclamation », avec la crème refusée à 7 °C : demande de croiser livraisons et réclamations, et la température n'existe pas. Remplacé par le bandeau d'aide « Un écart à la livraison ? » et le lien « Voir les livraisons ».
- « Réponse mercredi », « Réponse jeudi 26 novembre » : aucune date de réponse, seulement updated_at. Remplacées par « Mise à jour le … ».
- « livrée mardi 1er décembre » dans le tiroir : la réclamation n'a pas de date de livraison. Retirée, « CMD-2026-5008 » reste.
- « commande n° 5008 », « 2 barquettes » : remplacés par les vraies valeurs order_key (« CMD-2026-5008 ») et qty avec unit_name (« 2 pièces »).
- « 30 derniers jours » pour les réclamations clôturées : aucun filtre de date. Remplacé par le compte.

reclamation-nouvelle
- Nom du fournisseur dans le choix de la livraison et dans le récapitulatif : la liste des commandes livrées ne le lit pas (create.twig:224-225). Retiré ; le choix montre le numéro et « Livrée lundi 30 novembre à 07:35 ». Données de démo : supplier_name retiré de /shops/{id}/orders?status=DELIVERED.
- « Livraisons réceptionnées ces 7 derniers jours. Pour une plus ancienne, appelez le fournisseur. » : aucun filtre de date. Devient « Commandes livrées, de la plus récente à la plus ancienne. »
- Icônes propres à chaque motif : les codes des motifs ne sont pas connus d'avance. Retirées, les motifs gardent leur nom.
- « Le fournisseur reçoit ce texte tel quel » : on ne sait pas qui reçoit la réclamation. Devient « Ce texte part tel quel avec la réclamation et ses pièces jointes ».
- « Acceptée : avoir ou remplacement à la prochaine livraison » : devient « la quantité acceptée et la compensation (remplacement, note de crédit ou remboursement) y figurent ». Ce sont les champs accepted_qty et compensation_method.
- « En colis, 8 au plus » : la limite est en unité de base. Devient « En pièces, 8 au plus ».

Données de démo de extmock-b.php : rien d'autre n'y est X. La capture « avant » n'a pas été relancée : les champs retirés ne sont affichés par aucune des pages actuelles, et la date de livraison était déjà affichée sans heure.
