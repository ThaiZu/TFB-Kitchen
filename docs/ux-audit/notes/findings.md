# Constats vérifiés (audit UX Kitchen, 2026-12-03)

Captures : scratchpad/audit/shots/{tablet,mobile}-<id>[-full|-annotated].png ; rapport lint : audit/report.json
Viewports : tablette 1180×820 (paysage), mobile 390×844. Données : tools/mock-api + extmock.php (scratchpad).

## Coque (toutes les pages)
- MOBILE : barre d'onglets = 7 onglets à flex:1 0 90px dans 390px → défilement horizontal, Commandes/Livraisons/Profil hors écran, aucun indice (atelier-theme.css:314-331).
- Libellés d'onglets 10.5px, couleur #a89e93 sur blanc → contraste 2.63:1 (échec AA). Partout.
- Bouton employé « NC · Nathan Colin » : pilule (badge rounded-pill), 32px de haut (<44), passe sur 2 lignes en mobile ; « Mode anonyme » noir pilule. base.twig:141-161.
- « Tous les ateliers » : pilule, sens peu clair (filtre secteur), ouvre une modale.
- Topbar mobile = 2 rangées (~110px sticky) = 13% de l'écran.
- Ombre de la feuille de menu fermée (0 12px 48px) déborde en haut de chaque page (dégradé gris visible).
- Menu : 10 entrées en liste, déborde sur tablette paysage (profil/déconnexion sous la ligne de flottaison) ; icônes dupliquées (package ×2, list-checks ×2, clipboard-check ×2) ; doublonne la barre d'onglets.
- Nommage incohérent : « Accueil » (onglet) / « Tableau de bord cuisine » (menu) ; « Checklists » / « Listes de contrôle » ; « Fiches de production » / titre de page « Produits » ; « Mes commandes — Commander des ingrédients auprès des fournisseurs » (accueil) mène aux commandes CLIENTS.
- Snackbar #4cd038 / #ff6666 hors charte, blanc sur vert clair illisible (base.twig showSnack).
- Échelles : 9–17 valeurs d'espacement distinctes par page, 9–22 styles de texte par page, rayons multiples (9/10/13/14/18/22/28/999).

## Accueil
- 4 lignes pleine largeur sur tablette paysage, ~45% de l'écran vide ; aucune information d'état (journée ouverte ?, checklists en retard, commandes à préparer).

## Journée de production
- 6 étapes : libellés sur 2 lignes (tablette et mobile), mobile sur 2 rangées ; étape active = trait bas 3px rouge (bande de couleur sur la tranche).
- Sous-navigation (Journée/Plan/Étiquettes) : 3 boutons de largeurs inégales 216/185/186, remplit 64% de la ligne ; ressemble au titre (doublon « Journée de production » ×2).
- Date en ISO « 2026-12-03 » dans une boîte qui ressemble à un bouton.
- Un produit par écran, sans vue d'ensemble ni accès direct à un produit ; progression « 0 produits confirmés sur 7 » avec barre grise vide.
- Stepper −10 −5 −1 [18] +1 +5 +10 : petits (44px) au centre d'une grande carte ; en mobile la rangée se casse (−10 … +1 séparés) et passe sous le pied fixe.
- production-day.css code en dur 8 bordeaux différents (#8d1d2c #94182e #9a182e #a0122b #9c1d31 #93182d #991b32 #95172d) et 2 verts (#2e7d32 vs token #2D7A3E).
- Erreur API : « Impossible de charger la journée de production. » texte nu, sans action.

## Checklists
- Vue d'ensemble : progression jaune (#ffc107) + « 20% » jaune sur blanc, contraste faible ; heure passée (06:00) sans état « en retard » ; date ISO.
- Compte incohérent : carte « 1 / 5 effectuées » vs tâche « Réponses enregistrées : 2 sur 5 » (DONE+FAILED).
- Tâche : bande rouge 4px à gauche de la tâche active ; pilules « En attente », « Heure prévue 06:15 » ; « Effectuée » plein vert ressemble à déjà choisi ; deux barres fixes empilées (navigation + « Valider et passer à la suite ») dont l'une passe sous la barre d'onglets ; boutons de nav inégaux 165/165/340 ; « Prendre la photo / Effacer » inégaux 172/103.
- Message en polonais codé en dur : « Nie można pobrać zadań przypisanych do pracownika. » (ChecklistController.php:57).

## Commandes
- Contrôle segmenté en pilule + compteurs en pilule ; compteur de l'onglet actif contraste 1.00:1 (blanc sur blanc).
- Mobile : le segmenté déborde (« Livraison » coupé), « Nouvelle commande » sort de la carte ; titre « Commandes — 03.12.2026 » cassé sur 3 lignes.
- Tablette : tableau 8 colonnes, nom client sur 4 lignes, numéro de téléphone cassé, « 38,40 / € » cassé ; en-têtes en capitales espacées ; actions empilées 42px (<44) ; « 4 commandes » répété 3 fois (segment, pastille, onglet).
- Pilules : Particulier, Entreprise (B2B), Click & Collect, Livraison.
- Interrupteur « En attente uniquement » 27px de large, libellé mal aligné.
- Nouvelle commande mobile : tableau des lignes déborde de 150px ; placeholder téléphone « +48... » (Pologne) dans un magasin belge.

## Fiches de production
- Filtre SSL/MSL sans « Tous » : la liste n'affiche que la moitié du catalogue (6 sur 12) par défaut ; LSL absent.
- Mobile : libellés de filtres tronqués (« Sous-catég… ») ; cartes 2 colonnes très serrées, titres cassés.
- Tablette : carte = photo + nom petit (15px) + catégorie, beaucoup de blanc.

## Autres
- Réclamations : filtres en pilules de couleur 23px de haut.
- Profil : interrupteur en pilule.
- Connexion : pastille « Portail Cuisine » redondante (pilule).
- Modale employé : bouton fermer 32×32 ; 3 vignettes en 2+1 ; boutons de pied inégaux 98/215.
- Modale atelier : 3 vignettes en 2+1.
- Détail de commande / fiche introuvable → page 404 générique (« Page introuvable ») au lieu d'un état « indisponible, réessayer ».
