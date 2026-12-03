# Groupe p : journée de production en détail, vérification « aucune nouvelle API »

Classes (BRIEF-API.md) : A = la page actuelle le montre ou le fait ; B = un appel existant le renvoie, prouvé par le code qui le lit ;
C = calculé ; D = texte fixe, lien ou état local ; X = interdit.
JS = public/assets/js/production-day.js ; FR = src/core/I18n/translations/page/fr/production_day.json ;
SVC = src/app/Services/Production/ProductionDayService.php ; REPO = src/app/Repositories/Production/ProductionDayRepository.php.
Appels : GET /shops/{id}/production-day (?date=, ?sector_id=), GET /shops/{id}/production-day/windows?date=, POST /shops/{id}/production-day/{operation}
(REPO : sheet(), windows(), command()) ; opérations écrites par JS : open, adjust, count, stock_count, prepare, prepare_add, close_draft, close, photos.
Enveloppe commune envoyée par JS (write) : workflow_version, sector_id, date, expected_revision, request_id, lines ; ligne pre(p) : id_product,
expected_stock, expected_initialized_at, expected_movement_id.

## 1. États et actions réels (base des captures « avant »)

| État ou action | Champs lus | Charge envoyée |
|---|---|---|
| Ouverture (wizard_version 2) : veille, nuit, jour | status, date, today, revision, products (stock_quantity, in_stock, unit, is_piece_based, is_divisible, shelf_life_category, category_name, category_groups, sector_name, is_mandatory_assortment, is_pdm, planned_production_quantity, default_opening, supported), prepared_for_today.lines, absence_reasons, waste_reasons | open : lines avec quantity, reason, comment, discard_confirmed, photo_ids, waste_allocations, opening_details (carried_quantity, overnight_quantity, production_quantity, stock_checked, absence_reason, absence_comment) |
| Écarts à l'ouverture (« Résoudre les écarts de stock ») | stock_quantity, waste_reasons | photos (id_product, upload_id, base64), puis la ligne dans open (waste_allocations, photo_ids, discard_confirmed) |
| Comptage demandé (stock_check) | stock_check.required, can_count, token, products | count : lignes (id_product, quantity, expected_*) + confirmed_count, expected_check_token |
| Stock actuel | products, windows (key, label, current, average, remaining_average, projected_stock), stock_products | adjust : pre(p), mode produce ou waste, quantity, reason, photo_ids, discard_confirmed |
| « Ajouter un produit » (page Stock) | products (shelf_life_category, category_name, stock_quantity) | adjust, mode produce (fenêtre addOnly), et non prepare_add |
| Comptage facultatif | stock_products (name, category_name, in_stock, inventory_initialized_at, last_movement_id) | stock_count : id_product, quantity, expected_* |
| Préparation pour demain | can_prepare, preparation (target_date, lines), preparation_log (created_at_utc, name, quantity, unit, employee_name), preparation_products, preparation_revision | prepare : [{id_product, quantity}] ; prepare_add (fenêtre « Préparation en cours ») : [{id_product, quantity}] ; expected_preparation_revision si présent |
| Clôture en onglets (sans closing_wizard_version) | stock_quantity, shelf_life_category, waste_reasons | close : lignes quantity, reason, photo_ids, discard_confirmed (confirm_empty_day si can_confirm_empty_close) |
| Clôture produit par produit (closing_wizard_version 1) | closing_drafts (line, draft_revision) | close_draft : ligne + draft_revision ; puis close avec closing_draft_version 1 |
| Journée clôturée | status CLOSED, read_only, closing.lines (waste_quantity, carryover_quantity) | aucune |
| Clôture en retard | opening_blocker (reason previous_open, date) ; SVC recharge la veille avec ?date= ; late_closing | close (pied « Clôturer et revenir à aujourd'hui ») |
| Mode pilote (reconciliation_pilot: true, commit 601e138) : ouverture | reconciliation_pilot ; carried_quantity peut dépasser stock_quantity (pas de max, pas d'avertissement), beginOpen() ne cherche pas les manques | open, sans lignes d'écart (pas de waste_allocations ni photo pour l'écart) |
| Mode pilote avec rebut déclaré (pilot_closing_waste_supported: true, TFB-Api #218, commit e578f7c ; seulement si closing_wizard_version 1 et sans can_confirm_empty_close) : même formulaire que la clôture | reconciliation_pilot, pilot_closing_waste_supported, opening.lines (produits comptés même à stock 0), closing_drafts[].line (count_only, quantity, reason, photo_ids, reported_waste_quantity), stock_quantity, shelf_life_category, waste_reasons ; défauts : courte conservation 0 restant et motif expiration, autres = stock ; rebut = stock − restant compté (closingWaste, pas de max) | photos ; close_draft avec closing_count_only: true, ligne pre(p) + quantity (restant compté), reason et photo_ids si rebut, discard_confirmed true, reported_waste_quantity si rebut, draft_revision ; puis close avec closing_count_only: true, closing_draft_version 1. Aucun mouvement de stock : correction à la validation du rapprochement dans Panel |
| Mode pilote sans pilot_closing_waste_supported : ancien comptage seul (previousPilotForm, JS ligne 783) | reconciliation_pilot, closing_drafts[].line.count_only | close_draft et close avec closing_count_only: true, reason null, photo_ids [] ; bouton reconciliation_pilot_save |
| Mode pilote : journée clôturée | closing.count_only, closing.lines[].counted_quantity (à défaut carryover_quantity) ; history() ne relit pas le rebut déclaré | aucune |
| Erreurs | réponses 409 / 400 / 403 / 422 (attente effacée, rechargement) et autres (attente gardée) | même commande renvoyée par « Réessayer » |

## 2. Maquettes « après »

### jp-ouvrir (étape « Jour ») et jp-nuit (étape « Nuit »)
| élément | classe | preuve |
|---|---|---|
| Étapes Veille, Nuit, Jour, Stock, Demain, Clôture, coche des étapes faites | A | JS : barre d'étapes de l'assistant (pd-tabs) et étape courante |
| Liste des produits groupée par atelier, total à l'ouverture | B | products.sector_name ; JS updateOpeningTotal() |
| Reste d'hier, cette nuit, sorti du four ce matin | B / D | opening_details.carried_quantity, overnight_quantity, production_quantity (brouillon local de JS) |
| « Prévu au plan : 6 pièces », « Plan du jour 36 pièces » | B | products.planned_production_quantity (JS newOpeningDraft) |
| « À l'ouverture » | C | somme des trois quantités, comme updateOpeningTotal() |
| Étiquette « Produit obligatoire » | B | products.is_mandatory_assortment (JS nameCell, FR « mandatory ») |
| Motifs d'absence (Ingrédients manquants, Panne de matériel, Production non terminée, Autre motif) | B | sheet.absence_reasons + FR day_wizard_absence_* |
| « Préparé hier pour aujourd'hui : 24 pièces » | B | prepared_for_today.lines (JS, étape nuit) |
| « Saisi hier, à l'étape « Demain » » | D | texte fixe |
| Produits de nuit seulement (Croissant, Pain au chocolat, Pain aux raisins) | B | products.is_pdm |
| « Ouvrir la journée », « Confirmer et continuer » | A | POST open ; navigation locale de l'assistant |

### jp-manques (écart à l'ouverture)
| élément | classe | preuve |
|---|---|---|
| « Hier soir : 24 pièces en stock » | B | products.stock_quantity |
| « Vous en confirmez 20 » et « 4 pièces » | D / C | quantité saisie localement, écart calculé (JS shortage) |
| « Elles sont jetées » / « Elles sont encore là » | A | JS : confirmation de mise au rebut / day_restore (rétablit quantity au stock) |
| Motifs, « Répartir entre plusieurs motifs » | B / A | waste_reasons ; waste_allocations déjà envoyé par JS |
| Photo obligatoire, vignette, suppression | A | JS wastePhotos(), POST photos |
| Pied fixe « Stock hier soir » / « Stock après » | C | stock_quantity et quantité confirmée |
| « Écart 1 sur 1 » | C | nombre d'écarts calculé par JS (shortageWizard) |

### jp-stock et jp-stock-erreur
| élément | classe | preuve |
|---|---|---|
| Créneau en cours « 11:00 à 14:00 » | B | windows[].current et label (format du libellé à confirmer) |
| « Encore 10 vendus d'ici 14:00, en moyenne » | B / C | windows.remaining_average arrondi ; heure de fin tirée du libellé |
| « Il en restera 12 » / « Il en manquera 3 à 14:00 » | B | windows.projected_stock (négatif = manque, comme pd-window-shortage) |
| « 2 manques prévus », comptes par atelier | C | nombre de projected_stock < 0, de produits par sector_name |
| Stock, unité, conservation, catégorie | B | stock_quantity, unit, shelf_life_category, category_name |
| Produit épuisé gardé dans la liste | B | products avec stock_quantity 0 (déjà renvoyés, aujourd'hui masqués) |
| « Retirer » / « Rajouter » | A | fenêtre d'ajustement, modes waste / produce |
| « Autres produits du magasin », « Compter un autre produit » | A / B | stock_products, bouton de comptage facultatif |
| Dock « Ajouter un produit », « Passer à la préparation pour demain » | A | boutons existants |
| Message « non confirmé » et « Réessayer l'enregistrement » dans le dock | A / D | JS sendPending() garde la commande et propose la reprise ; « +5 pas encore enregistré » vient de la commande locale |

### jp-ajout, jp-perte, jp-ajout-choix, jp-compter (même tiroir)
| élément | classe | preuve |
|---|---|---|
| Sens « Rajouter » / « Retirer » | A | mode produce / waste de adjust |
| Champ signé « + 10 », « − 1 », pas −10 à +10 | D | saisie locale, quantity envoyée positive comme aujourd'hui |
| « 12 pièces au plus » | A | JS refuse une perte supérieure au stock |
| Pied fixe « Stock maintenant » / « Stock après » | B / C | stock_quantity ± quantité |
| Motifs de perte, photo obligatoire | B / A | waste_reasons ; JS exige reason et photosReady() en mode waste |
| Pas de commentaire | A | JS envoie comment: null |
| Liste « Ajouter un produit » : recherche, conservation en mots, catégorie, stock, « épuisé » | A / B | choix existant (recherche, filtre de conservation) ; category_name, shelf_life_category, stock_quantity |
| Comptage d'un autre produit : produit, « Dans le système : 9 pièces » | B | stock_products (name, in_stock) |
| « Enregistrer le comptage » | A | POST stock_count |

### jp-comptage
| élément | classe | preuve |
|---|---|---|
| « Avant d'ouvrir : comptez 4 produits » et liste | B | stock_check.required, products |
| « Ce n'est ni une production ni une perte » | A | texte de la page actuelle (fenêtre de comptage) |
| « Dans le système : 2,4 kg » | B | in_stock, unit |
| Pas de 0,1, 0,5 et 1 kg | D | réglage local (is_divisible lu par JS) |
| « Écart avec le système : 0,2 kg en moins » | C | quantité comptée moins in_stock (JS pd-count-difference) |
| « Confirmer et compter le suivant » | A | POST count avec expected_check_token |

### jp-demain et jp-demain-lot
| élément | classe | preuve |
|---|---|---|
| « Prêt pour vendredi 4 décembre » | B / C | preparation.target_date, écrit en toutes lettres |
| Produits et quantités prêtes | B | preparation.lines, preparation_products |
| « Lots préparés aujourd'hui » : 10:12, Nathan Colin, 24 pièces | B | preparation_log (created_at_utc converti en heure locale par JS, employee_name, quantity, unit) |
| « Ajouter un lot préparé », pied « Prêt pour demain » / « Après ce lot » | A / C | POST prepare_add ; total actuel + lot |
| « Passer sans rien changer », « Enregistrer et passer à la clôture » | A | boutons existants (passer, prepare) |

### jp-cloture et jp-retard
| élément | classe | preuve |
|---|---|---|
| Liste par conservation, « Jeté : 22 », « Gardé : 12 » | B / C | shelf_life_category, closing_drafts |
| « Courte conservation : tout part au rebut », motif « Date dépassée » | A | JS verrouille la perte des produits de courte conservation, motif expiration |
| « Vendable demain », « Tout garder », « Tout jeter », « À jeter » | D / C | saisie locale ; stock moins quantité gardée |
| Motif et photo seulement s'il y a une perte | A | JS n'exige motif et photo que si la quantité jetée est positive |
| Pied fixe « Stock avant clôture » / « Après clôture » au-dessus des deux boutons | A | FR day_closing_before et day_closing_after, les deux cases de pc-stock-preview (stock_quantity et restant saisi) |
| « Enregistrer et produit suivant » | A | POST close_draft avec draft_revision |
| « Mercredi 2 décembre, journée pas encore clôturée », encadré de retard | B / C | late_closing, sheet.date (veille rechargée par SVC via opening_blocker.date), today |

### jp-dechets
| élément | classe | preuve |
|---|---|---|
| « À jeter 41 pièces, 4 produits, 4 photos » ; « Gardé pour demain 47 pièces et 1,8 kg » | C | closing_drafts (quantity, photo_ids) et stock_quantity, unit |
| Lignes : produit, quantité et unité, motif, nombre de photos | B | closing_drafts.line (reason, photo_ids), waste_reasons |
| « Revenir aux produits », « Clôturer la journée » | A | retour dans l'assistant ; POST close (closing_draft_version 1) |

### jp-close
| élément | classe | preuve |
|---|---|---|
| Encadré « Journée clôturée », plus de dock | B / D | status CLOSED, read_only |
| « Jeté », « Pour demain » par produit, avec unité | B | closing.lines (waste_quantity, carryover_quantity), unit |
| Totaux « 10 pièces », « 26 pièces et 1,2 kg » | C | somme des lignes |
| « Demain, vendredi 4 décembre, commence par l'étape « Veille » » | C / D | date + 1 jour, texte fixe |

### jp-pilote et jp-pilote-compter (mode pilote : même formulaire que la clôture)
| élément | classe | preuve |
|---|---|---|
| Écran en mode pilote, formulaire commun | B | reconciliation_pilot et pilot_closing_waste_supported (JS pilotMode() ligne 13, pilotClosingWaste() ligne 14) |
| « Étape 6 sur 6 : clôture, sans mouvement de stock. » | D | texte fixe, vrai d'après le JS : close_draft et close portent closing_count_only, sans mouvement de stock |
| Consigne « Comptez le stock restant en fin de journée. Le stock sera corrigé lors de la validation du rapprochement dans Panel. » | A | FR day_reconciliation_pilot_help (ligne 246), aujourd'hui dans l'aide « i » |
| Liste par conservation, 9 produits, « Jeté : 22 pièces », « Gardé : 11 pièces », « Rien en stock » | B / C | products (shelf_life_category, stock_quantity) et opening.lines, comme la Map closing de defaults() ; closing_drafts[].line.quantity |
| Courte conservation : « Les 22 pièces sont déclarées au rebut, motif « Date dépassée » », « À jeter : 22 pièces » | A / C | defaults() : quantity '0' et reason expiration si SSL (lignes 109 à 111) ; rebut = stock − restant (closingWaste, ligne 775) |
| « Compté, vendable demain », « Dans le système : 2 pièces », pavé, « Tout garder (2) », « Tout jeter (0) » | A / D | FR day_keep ; stock_quantity ; saisie locale, pas de max en mode pilote |
| « À jeter : 1 pièce », motif et photo dès qu'il y a un rebut | A / C | JS update() (ligne 807) et wastePhotos() (ligne 809) quand wasteFor() > 0 ; waste_reasons ; POST photos |
| Pied fixe « Stock dans le système » / « Quantité comptée » | A / B | FR day_reconciliation_pilot_system et day_reconciliation_pilot_count ; stock_quantity et restant saisi (les cases de pc-stock-preview disent aujourd'hui « Stock avant clôture » / « Après clôture ») |
| « Enregistrer et produit suivant » | A | POST close_draft avec closing_count_only: true et reported_waste_quantity si rebut (ligne 818) |

### jp-pilote-resume et jp-pilote-close
| élément | classe | preuve |
|---|---|---|
| Encadré « Aucun mouvement de stock ce soir » | D | titre fixe, vrai d'après closing_count_only |
| « Le comptage final sert au rapprochement. Validez le rapprochement dans Panel. » | A | FR day_reconciliation_pilot_saved (ligne 251), affiché aujourd'hui au résumé et sur la journée clôturée |
| « À jeter : 43 pièces et 0,2 kg, 7 produits, 7 photos » ; « Gardé pour demain : 45 pièces et 1,6 kg, 5 produits » | A / C | wasteTotal(pilot) (ligne 780) ; somme des restants comptés ; photo_ids |
| Lignes : produit, quantité et unité, motif, nombre de photos | B / C | closing_drafts[].line (quantity, reason, photo_ids), stock_quantity, unit, waste_reasons |
| « Revenir aux produits », « Clôturer la journée » | A | « Produit précédent » de l'assistant ; FR day_close (ligne 793), POST close avec closing_count_only: true, closing_draft_version 1 |
| « Journée clôturée, sans mouvement de stock » | B / D | status CLOSED et closing.count_only ; titre fixe |
| Quantité comptée par atelier, avec unité (« 1,6 kg ») | B | closing.lines[].counted_quantity (JS history(), repli sur carryover_quantity), unit et sector_name des products |
| Plus de bouton « Clôturer la journée » grisé | D | simple retrait |

## 3. X rencontrés et ce qui en a été fait
- « Enregistré mercredi 2 décembre par Nathan Colin » sous la préparation de la veille : prepared_for_today.lines ne porte que id_product et quantity. Retiré, remplacé par un texte fixe.
- Noms « Matin, Midi, Après-midi » pour les créneaux : il faudrait deviner les valeurs de windows.key. Écarté : la maquette n'affiche que le libellé (heures).
- previous_date, servi par SP/extmock-p.php pour la commodité, n'est lu ni par JS ni par SVC : non affiché ; la veille vient de opening_blocker.date et sheet.date.
- Heure de cuisson, auteur d'un mouvement de stock, historique des pertes par produit : aucun appel ne les renvoie à cette page. Non proposés.
- Correction de la consigne : « Ajouter un produit » de la page Stock envoie adjust en mode produce (fenêtre addOnly), pas prepare_add ; prepare_add sert aux lots « pour demain ».
- Mode pilote : aucune donnée ne dit si le rapprochement a été validé dans Panel, ni quand ni par qui la clôture a été enregistrée. Pas d'état « en attente » ni « validé » : la maquette garde la phrase de FR day_reconciliation_pilot_saved comme consigne.
- Mode pilote, journée clôturée : l'écart avec le système n'est pas recalculé, car rien ne dit si stock_quantity est déjà corrigé après close ; seule la quantité comptée est affichée.
- Mode pilote, journée clôturée : le rebut déclaré (reported_waste_quantity) n'est pas relu par history() pour une clôture count_only, et rien ne prouve que closing.lines le renvoie. Non affiché ; la maquette ne montre que la quantité comptée.
- Mode pilote : si l'API n'envoie pas pilot_closing_waste_supported (TFB-Api #218 non déployé), l'application garde l'ancien comptage seul ; les maquettes jp-pilote et jp-pilote-resume supposent le champ présent.
