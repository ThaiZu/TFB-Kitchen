#!/usr/bin/env python3
import re
"""Génère index.html du rapport d'audit UX Kitchen à partir des contenus ci-dessous."""
import json, html, os
D = os.path.dirname(os.path.abspath(__file__))
SIZES = json.load(open(f'{D}/sizes.json'))
CMP = json.load(open(f'{D}/../audit/compare.json'))
e = html.escape

SEV = {'b': 'Bloquant', 'i': 'Important', 'p': 'À polir'}

FICHES = [
  dict(id='accueil', nav='Accueil', before='dashboard', after='accueil',
    title='Accueil : un sommaire, pas encore un tableau de bord',
    lede='La page d’accueil aligne quatre raccourcis et ne dit rien de la journée : pour savoir ce qui presse, il faut ouvrir chaque module.',
    finds=[
      ('i', 'Le bouton de l’employé connecté mesure 32 px de haut sur tablette (44 px conseillés). Sur mobile, « NC · Nathan Colin » passe sur deux lignes.'),
      ('p', '« Tous les ateliers » a l’air d’une action alors que c’est un filtre : rien ne dit qu’il change les produits affichés.'),
      ('b', 'Barre d’onglets : libellés de 10,5 px en gris #a89e93, contraste 2,63:1 au lieu de 4,5:1, et « Journée de production » sur deux lignes. Sur mobile, 7 onglets dans 390 px : Commandes, Livraisons et Profil sont hors écran, sans indice qu’on peut faire défiler.'),
      ('i', '« Mes commandes : commander des ingrédients auprès des fournisseurs » ouvre en réalité les commandes clients.'),
      ('i', 'Quatre lignes pleine largeur sans aucun état : journée ouverte ou non, checklist en retard, commandes à préparer. Sur tablette, près de la moitié de l’écran reste vide.'),
      ('p', 'L’ombre du menu fermé déborde en haut de chaque page (dégradé gris). Sur mobile, la barre du haut occupe deux rangées, soit 110 px fixes.'),
    ],
    changes=[
      'Quatre vignettes égales en 2 × 2 : chacune donne l’état du module et l’action suivante (« Ouvrir la journée », « Reprendre la checklist »).',
      'Les outils secondaires passent dans une rangée de quatre vignettes égales.',
      'Barre d’onglets à parts égales : 6 onglets sur tablette, 5 sur mobile avec « Plus ». Libellés de 13 px (12 px sur mobile) à 6,3:1.',
      'Atelier et employé en contrôles de 44 px, qui ouvrent chacun un tiroir à droite. Sur mobile, une seule rangée de 56 px avec les initiales ; l’atelier se change en tête du menu.',
    ]),
  dict(id='journee', nav='Journée', before='production-day', after='journee',
    title='Journée de production : voir les 7 produits et saisir sans viser',
    lede='Un produit à la fois, sans vue d’ensemble, avec des boutons de 44 px serrés au centre : la saisie du matin demande de la précision et de la mémoire.',
    finds=[
      ('p', 'Sous-navigation en trois boutons de largeurs différentes (216, 185 et 186 px) qui n’occupent que 64 % de la ligne ; « Journée de production » répète le titre juste au-dessus.'),
      ('p', 'Date au format ISO « 2026-12-03 », dans une boîte qui ressemble à un bouton.'),
      ('i', 'Six étapes aux libellés de 12,5 px sur deux lignes, à demi transparents (contraste d’environ 2:1). L’étape en cours n’est signalée que par un trait de 3 px dessous. Sur mobile, elles s’empilent sur deux rangées.'),
      ('i', '« 0 produits confirmés sur 7 » avec une barre grise vide : pas de liste, impossible de voir ou de rejoindre un produit précis.'),
      ('b', 'Boutons −10 à +10 de 44 px groupés au centre d’une carte de 760 px. Sur mobile, la rangée passe sous le pied fixe « Confirmer et produit suivant » à l’ouverture.'),
      ('p', 'La carte produit (760 px) n’est pas alignée sur la carte de progression (936 px) : deux bords gauches différents.'),
    ],
    code='production-day.css code en dur 8 bordeaux différents (#8d1d2c, #94182e, #9a182e, #a0122b…) et un vert #2e7d32 à la place du jeton #2D7A3E.',
    changes=[
      'Six étapes à parts égales, libellé court sur une ligne (Veille, Nuit, Jour, Stock, Demain, Clôture), étape en cours en aplat bordeaux.',
      'Sur tablette, deux volets : liste des produits par atelier avec quantité et état, fiche du produit en cours à droite.',
      'Champ de saisie de 72 px, six boutons égaux de 56 px, raccourcis « Tout vendable » et « Rien de vendable ».',
      'Un seul dock d’actions à parts égales au-dessus des onglets : le contenu défile au-dessus, rien ne passe dessous.',
      'Sur mobile : étapes en chiffres, bouton « Liste » pour sauter à un produit, boutons en deux rangées de trois.',
    ]),
  dict(id='checklists', nav='Checklists', before='checklists', after='checklists',
    title='Checklists : dire ce qui est en retard',
    lede='Les trois cartes donnent une heure et un pourcentage, pas l’urgence : une checklist prévue à 06:00 et pas finie ressemble aux autres.',
    finds=[
      ('p', 'Le changement de jour est replié dans un accordéon « Date 2026-12-03 », au format ISO.'),
      ('i', '« Ouverture du magasin » est prévue à 06:00 et incomplète, sans aucun état « en retard ».'),
      ('i', 'Progression en jaune #ffc107 et « 20 % » jaune sur blanc : contraste 1,63:1.'),
      ('p', 'Toute la carte est un lien sans action visible ; les titres passent en police d’affiche condensée, différente du reste de l’interface.'),
    ],
    changes=[
      'Sélecteur de date lisible (« Aujourd’hui, jeudi 3 déc. ») en contrôle de 44 px.',
      'État en tête de carte : « En retard », « Dans 3 h », « Ce soir », en rectangles arrondis de couleur.',
      'Compteur en mots (« 1 sur 5 tâches faites »), barre bordeaux, bouton pleine largeur « Reprendre » ou « Commencer ».',
      'Trois vignettes égales sur tablette, une colonne sur mobile.',
    ]),
  dict(id='tache', nav='Tâche', before='checklist-task', after='tache',
    title='Tâche de checklist : un seul pied de page, le bouton principal visible',
    lede='Deux barres collantes s’empilent : la navigation recouvre les boutons photo, et le bouton qui enregistre la réponse dépasse à peine sous la barre d’onglets.',
    finds=[
      ('i', '« Réponses enregistrées : 2 sur 5 » alors que la liste affichait « 1 / 5 effectuées » : les tâches non effectuées comptent comme des réponses.'),
      ('p', 'La tâche active est encadrée de noir avec une bande bordeaux de 4 px sur le bord gauche.'),
      ('p', '« En attente » et « Heure prévue 06:15 » en pastilles arrondies en pilule ; « Heure prévue » à 4,18:1.'),
      ('i', '« Effectuée » en vert plein avant tout choix : on croit la réponse déjà donnée.'),
      ('b', 'La barre « Tâche précédente, Tâche suivante, Retour » recouvre les boutons photo ; « Tâche suivante » a l’air désactivé.'),
      ('b', '« Valider et passer à la suite », le bouton qui enregistre, est coincé sous la barre d’onglets : seule une bande verte dépasse.'),
      ('p', '« Prendre la photo » et « Effacer » ont des largeurs différentes (172 et 103 px).'),
    ],
    code='Message d’erreur en polonais codé en dur : « Nie można pobrać zadań przypisanych do pracownika. » (ChecklistController.php:56).',
    changes=[
      'Sur tablette, la liste des cinq tâches à gauche (faite, non faite, en cours, par aplat et pictogramme), la tâche en cours à droite.',
      'Deux grandes vignettes égales « Faite » et « Pas faite », neutres tant qu’on n’a pas choisi.',
      'Boutons photo égaux ; un seul dock « Tâche précédente » et « Enregistrer et continuer » au-dessus des onglets.',
      'Le compteur distingue « 1 faite, 1 non faite sur 5 ».',
    ]),
  dict(id='commandes', nav='Commandes', before='orders', after='commandes', extra_before='orders-table',
    title='Commandes clients : des lignes qu’on lit d’un coup d’œil',
    lede='Le tableau de 8 colonnes écrase le nom et le téléphone du client ; sur mobile, le filtre sort de l’écran et la page défile en largeur.',
    finds=[
      ('i', 'Filtre segmenté et compteurs en pilule ; le compteur de l’onglet actif est blanc sur blanc (1:1). Sur mobile, « Livraison » sort de l’écran et la page défile de 25 px en largeur.'),
      ('p', 'Interrupteur « En attente uniquement » de 27 px de large, libellé sur deux lignes.'),
      ('b', 'Nom du client sur deux lignes, téléphone sur trois ou quatre, montant coupé « 38,40 / € » ; en-têtes en capitales espacées.'),
      ('p', 'Trois pastilles en pilule par ligne : type de client, mode de remise, statut.'),
      ('i', 'Deux actions empilées de 42 px de large par ligne, sans libellé.'),
      ('p', '« 4 commandes » répété trois fois (segment, pastille, onglet). Sur mobile, « Commandes — 03.12.2026 » se casse sur trois lignes et « Nouvelle commande » dépasse de la carte.'),
    ],
    changes=[
      'Un seul vocabulaire, « Retrait en magasin » et « Livraison » ; segmenté à parts égales « Toutes 4, Retraits 3, Livraisons 1 ».',
      'Une carte par commande : heure en grand et numéro, client et téléphone sur une ligne, mode, montant aligné à droite, statut en rectangle arrondi, toute la ligne cliquable.',
      'Filtres en trois champs égaux de 48 px ; « À traiter uniquement » en vraie case à cocher.',
      'Sur mobile, la carte tient sur deux rangées et rien ne déborde.',
    ]),
  dict(id='fiches', nav='Fiches', before='product-cards', after='fiches',
    title='Fiches de production : tout le catalogue par défaut',
    lede='Le filtre de conservation n’a pas d’option « Tous » : la page n’affiche que 6 produits sur 12, et rien ne le signale.',
    finds=[
      ('p', 'Le titre dit « Produits » alors que l’onglet et le menu disent « Fiches de production ».'),
      ('b', 'Bascule « SSL / MSL » sans « Tous » ni « LSL » : la moitié du catalogue est masquée par défaut, derrière des sigles internes.'),
      ('p', 'Sur mobile, libellés tronqués (« Sous-catég… ») et « Effacer » coincé à droite.'),
      ('p', 'Carte : nom en 13 px, catégorie en 11,5 px, beaucoup de vide autour.'),
    ],
    changes=[
      'Segmenté à parts égales en mots : « Tous 12, Courte, Moyenne, Longue ».',
      'Recherche pleine largeur, trois filtres égaux sur tablette, un seul bouton « Filtres » sur mobile.',
      'Cartes égales avec la photo en haut (4 colonnes sur tablette, 2 sur mobile), nom en 17 px, « Photo à ajouter » quand il n’y en a pas.',
      'La conservation sur une ligne pleine largeur en bas de chaque carte, avec une horloge : « Conservation courte » sur tablette, « Courte » sur mobile pour tenir sur une ligne. Plus aucune pastille.',
    ]),
  dict(id='produit', nav='Produit', before='product-sheet', after='produit', extra_before='product-sheet-steps', extra_after='produit-cuisson',
    extra_after_cap='Proposition, mobile, après un toucher sur « Cuisson »',
    title='Fiche produit : la recette dans l’ordre du travail, chaque section à un toucher',
    lede='Exemple du cougnou au sucre, avec des données de démonstration. La page ouvre sur une photo vide de 480 px, aligne 6 badges, liste les ingrédients deux fois et cache la cuisson dans un onglet passé sous la barre du bas. Elle se termine par deux cadres « Bientôt disponible ».',
    finds=[
      ('i', 'Sans photo, 480 px de hachures occupent tout le premier écran ; « Pas de photo » est à moitié masqué par l’icône. Le nom du produit n’apparaît qu’en bas.'),
      ('i', 'Six badges de couleurs différentes à la suite : « DLC 24h · SSL » (sigles internes), « 6.9 € » (point au lieu de la virgule), « Préparé à l’avance », « 58x40 ». Rien ne dit ce qui compte en cuisine.'),
      ('p', 'Le retour à la liste est une pilule de 261 px.'),
      ('b', 'Les onglets « Paramètres généraux » et « Paramètres de cuisson » sont sous la barre d’onglets à l’ouverture ; sur mobile, leurs libellés sont coupés. La cuisson reste introuvable sans défiler.'),
      ('p', 'Durées en pilules vertes, en minutes seulement : « Pousse 135 min ».'),
      ('i', 'Étapes numérotées dans des ronds sombres et placées avant les quantités : il faut lire la recette dans le désordre. Les ingrédients sont listés deux fois (étiquettes en haut, quantités 1 800 px plus bas) et les allergènes à part.'),
    ],
    changes=[
      'Une barre de sections fixe, Recette, Cuisson, Photos et Vente, en quatre parts égales. Un toucher fait défiler jusqu’à la section, la place sous les barres et y met le focus (cadre bordeaux) ; la section en cours reste surlignée pendant le défilement. Un lien vers une section ouvre la fiche directement dessus.',
      'En tête, quatre valeurs en cases égales : conservation 24 h, poids 350 g, cuisson 170 °C, prix conseillé 6,90 €. Plus de sigles ni de badges.',
      'Sans photo, une ligne « Photo à ajouter » de 64 px sur mobile au lieu de 480 px de hachures ; sur tablette, l’emplacement reste à gauche, au-dessus des valeurs.',
      'Allergènes en tête, dans un encadré bordeaux clair, et rappelés sous chaque ingrédient concerné.',
      'Ingrédients une seule fois, quantité alignée à droite, avec un sélecteur du nombre de pièces (proposition : il recalcule les quantités) ; la dorure regroupée comme préparation à part.',
      'Étapes dans l’ordre, chacune avec un titre, la consigne et sa durée en heures et minutes ; numéros dans des carrés arrondis. La cuisson réunit four, programme, température, durée, pièces par plaque et consignes avant, pendant et après.',
    ]),
  dict(id='menu', nav='Menu', before='menu', after='plus',
    title='Menu : un tiroir latéral, regroupé, que rien ne recouvre',
    lede='Dix lignes pleine largeur dans un ordre sans logique, et le profil passe sous la barre d’onglets restée par-dessus le menu.',
    finds=[
      ('i', 'Dix entrées de 60 px dans un ordre sans logique (Livraisons, Étiquettes, Plan, Journée, Inventaire, Tableau de bord…). Plan et Journée partagent la même icône, Livraisons et Fiches aussi.'),
      ('p', '« Tableau de bord cuisine » s’appelle « Accueil » dans les onglets ; « Listes de contrôle » s’appelle « Checklists ».'),
      ('b', 'Sur tablette, le profil et « Déconnexion » passent sous la barre d’onglets, qui reste au-dessus du menu ouvert.'),
    ],
    changes=[
      'Un tiroir qui glisse depuis la droite, du côté du bouton Menu et de l’onglet « Plus », sur toute la hauteur : la barre d’onglets passe dessous et ne cache plus rien. Sur mobile, il prend 88 % de la largeur ; la bande sombre qui reste à gauche le referme, et sa première ligne donne l’atelier.',
      'Une liste d’entrées de 52 px en deux groupes, « Production » et « Magasin », une icône par module et les mêmes noms que les onglets ; l’écran ouvert est signalé par un aplat bordeaux clair.',
      'L’état utile dans la liste (« À ouvrir », « 1 en retard », « 4 aujourd’hui ») en étiquettes rectangulaires ; « Mon profil » et « Déconnexion » fixés en bas, en deux boutons égaux.',
    ]),
  dict(id='employe', nav='Employé', before='worker-modal', after='employe',
    title='Choix de l’employé : un tiroir avec la liste du jour et un pavé de code',
    lede='La fenêtre fait son travail, mais ses cibles sont petites et ses rangées inégales.',
    finds=[
      ('i', 'Bouton de fermeture de 32 × 32 px.'),
      ('p', 'Trois personnes en 2 + 1 : Ali reste seul sur sa ligne.'),
      ('p', '« Annuler » et « Commencer le service » de largeurs différentes (98 et 215 px), serrés à droite.'),
    ],
    changes=[
      'Un tiroir qui s’ouvre à droite depuis le bouton de l’employé, comme le menu et l’atelier, avec la croix de fermeture de 44 px à la place du bouton.',
      'Une ligne de 64 px par personne au planning, avec initiales, nom complet et horaire : les noms longs restent sur une ligne. La personne choisie est encadrée en bordeaux et cochée.',
      'Code en 4 cases et pavé numérique de 12 touches égales de 56 px, dans le même tiroir : on choisit et on tape sans changer d’écran.',
    ]),
  dict(id='atelier', nav='Atelier', before='sector-modal', after='atelier',
    title='Atelier : un tiroir de choix, du côté du bouton',
    lede='Une fenêtre au milieu de l’écran pour un choix entre trois ateliers, présentés en 2 + 1 avec des pastilles d’initiales.',
    finds=[
      ('p', 'Trois ateliers en 2 + 1 : Pâtisserie reste seule sur sa ligne. Sur mobile, « Tous les ateliers » passe sur deux lignes.'),
      ('p', 'Des pastilles rondes d’initiales (« TI », « V », « P ») qui n’aident pas à choisir, en bordeaux plein sur chaque option.'),
      ('i', 'Bouton de fermeture de 32 × 32 px.'),
    ],
    changes=[
      'Un tiroir qui s’ouvre à droite depuis le bouton « Atelier » de la barre du haut ; sur mobile, depuis la première ligne du menu.',
      'Trois lignes égales pleine largeur, chacune avec le nombre de produits concernés ; l’atelier choisi est encadré en bordeaux et coché.',
      'La phrase d’explication reste en tête ; le choix s’applique d’un geste et referme le tiroir.',
    ]),
]

OTHERS = [
  ('login', 'Connexion', 'La pastille « Portail Cuisine » en pilule répète le titre. Les champs n’ont pas de libellé : seuls des textes indicatifs, qui disparaissent dès qu’on tape.'),
  ('dashboard-anon', 'Sans employé connecté', '« Mode anonyme » est le seul contrôle gris foncé de l’app et mesure 32 px de haut ; il ne dit pas qu’il sert à se connecter.'),
  ('production-plan', 'Plan de production', 'Une deuxième rangée de boutons (« Afficher aujourd’hui, demain, après-demain ») au style différent de la sous-navigation juste au-dessus ; le message renvoie à un « panneau » que l’équipe ne voit pas.'),
  ('product-labels', 'Étiquettes produits', 'Boutons désactivés en rose pâle peu lisibles ; formulaire sur une demi-largeur ; tableau « Impressions récentes » vide sans phrase d’état.'),
  ('order-new', 'Nouvelle commande', 'Le téléphone propose « +48... », l’indicatif polonais, dans un magasin belge (client/order/new.twig:182). « Aucun client sélectionné » en pilule ; sur mobile, le tableau des lignes déborde.'),
  ('deliveries', 'Livraisons et inventaire', 'Deux états d’erreur différents : bandeau ambre avec « Actualiser » loin du message pour les livraisons, bandeau rose sans aucune action pour l’inventaire.'),
  ('complaints', 'Réclamations', 'Filtres en pilules de couleur de 23 px de haut, « Nouveau » presque illisible ; en-têtes de tableau en capitales sur trois lignes.'),
  ('complaint-new', 'Nouvelle réclamation', 'L’étiquette « À DÉVELOPPER » est visible par les équipes sur l’étape du scan QR.'),
  ('profile', 'Réglages', 'Interrupteur en pilule ; « Les données de l’appareil ne sont pas disponibles pour le moment » sans action pour réessayer.'),
]

PRIOS = [
  ('Une barre d’onglets à parts égales et lisible', 'Sur mobile, trois onglets sur sept sont inaccessibles sans le savoir ; partout, les libellés sont à 2,63:1. Six onglets égaux sur tablette, cinq avec « Plus » sur mobile, libellés à 6,3:1.'),
  ('Plus rien sous les barres fixes', 'Le bouton qui enregistre une tâche, les boutons photo, la saisie des quantités et le profil passent sous des barres collantes. Une règle : un seul dock d’action, posé au-dessus des onglets, et le contenu qui défile au-dessus.'),
  ('La journée de production en deux volets', 'Liste des produits et saisie à grosses cibles : c’est l’écran le plus utilisé le matin, avec les mains occupées.'),
  ('Un accueil qui donne l’état du jour', 'Journée à ouvrir, checklist en retard, prochaine commande : l’équipe voit ce qui presse sans ouvrir chaque module.'),
  ('Tout le catalogue et des commandes lisibles', 'Fiches : « Tous » par défaut. Commandes : une carte par commande au lieu d’un tableau de 8 colonnes.'),
  ('Une seule forme, un seul bordeaux', 'Remplacer pilules et bandes de couleur par des rectangles arrondis (8, 12 et 16 px), passer les 8 bordeaux codés en dur sur le jeton, et garder les rangées de vignettes égales et pleines.'),
]

METRICS = [('contrast', 'Textes sous le contraste minimum'), ('ovf', 'Éléments coupés ou hors écran'), ('small', 'Cibles de moins de 44 px'),
           ('pills', 'Formes en pilule'), ('stripes', 'Bandes de couleur sur un bord'), ('uneq', 'Rangées de vignettes inégales'), ('wrap', 'Libellés de bouton sur deux lignes')]

CODE = [
  ('public/assets/css/atelier-theme.css:314-331', 'Barre d’onglets : « flex: 1 0 90px » fait déborder 7 onglets sur mobile ; libellés 10,5 px en #a89e93.'),
  ('public/assets/css/production-day.css', '8 bordeaux codés en dur (#94182e 26 fois, #8d1d2c 28 fois…) et #2e7d32 : à remplacer par var(--c-primary) et var(--c-vert).'),
  ('src/app/Http/Controllers/Checklist/ChecklistController.php:56', 'Message d’erreur en polonais affiché aux équipes.'),
  ('src/app/Http/Controllers/Knowledge/Product/TechnicalSheetController.php:24', 'Message d’erreur en polonais (« Produkt nie został znaleziony. ») sur la page d’une fiche introuvable.'),
  ('src/app/Views/knowledge/product/detail.twig:554', '« DLC », « min » et « pcs » écrits en dur, hors traductions ; le prix s’affiche « 6.9 € » au lieu de « 6,90 € ».'),
  ('src/app/Http/Controllers/Complaint/ComplaintController.php:101', 'Message d’erreur en polonais renvoyé à l’interface.'),
  ('src/app/Views/client/order/new.twig:182', 'Indicatif « +48... » à remplacer par celui du pays du magasin (+32 pour la Belgique).'),
  ('src/core/I18n/translations/page/fr/dashboard.json:20-21', '« Mes commandes, commander des ingrédients auprès des fournisseurs » mène aux commandes clients.'),
  ('src/app/Views/layouts/base.twig:301-304', 'Notifications en #4cd038 et #ff6666, hors charte : utiliser le vert et le bordeaux du thème.'),
  ('src/app/Views/complaints/create.twig:198, 281', 'Étiquette « À DÉVELOPPER » visible des équipes.'),
]

SWATCH = [('#8D1D2C', 'Bordeaux', 'Action, sélection, retard'), ('#F1ECE5', 'Lin', 'Fond des pages'), ('#241F1C', 'Encre', 'Texte'),
          ('#FBEEDF', 'Abricot clair', 'Information, compteurs'), ('#2D7A3E', 'Vert', 'Fait, prêt'), ('#8A520F', 'Ambre', 'À surveiller')]


# Pages ajoutées ensuite (groupes a, b, c) : textes dans report/new/all.json, produits par integrate.py
ORDER = ['livraisons', 'commande-nouvelle', 'commande', 'plan', 'journee-verrou', 'etiquettes', 'inventaire', 'reclamations',
         'reclamation-nouvelle', 'connexion', 'accueil-libre', 'profil', 'erreur']
if os.path.exists(f'{D}/new/all.json'):
    NEW = json.load(open(f'{D}/new/all.json'))
    NEW.sort(key=lambda f: ORDER.index(f['id']) if f['id'] in ORDER else 99)
    PROD = [f for f in NEW if f['id'].startswith('jp-')]  # journée de production action par action : juste après la fiche « Journée »
    NEW = [f for f in NEW if not f['id'].startswith('jp-')]
    k = next(i for i, f in enumerate(FICHES) if f['id'] == 'journee') + 1
    FICHES[k:k] = PROD
    FICHES += NEW
    done = {f['before'] for f in NEW}
    OTHERS = [o for o in OTHERS if o[0] not in done]

# Révision « aucune nouvelle API » des écrans principaux : textes remplacés champ par champ depuis report/new/m.json
if os.path.exists(f'{D}/new/m.json'):
    OVR = {o['id']: o for o in json.load(open(f'{D}/new/m.json'))}
    for f in FICHES:
        for k, v in OVR.get(f['id'], {}).items():
            if k not in ('id', 'data'): f[k] = [tuple(x) for x in v] if k == 'finds' else v


def img(name, alt, cls=''):
    w, h = SIZES[name]
    return f'<button class="shot {cls}" type="button" data-full="img/{name}.webp" aria-label="Agrandir : {e(alt)}"><img src="img/{name}.webp" alt="{e(alt)}" width="{w}" height="{h}" loading="lazy" decoding="async"></button>'


def pair(kind, f):
    lab = 'Aujourd’hui' if kind == 'avant' else 'Proposition'
    key = f['before'] if kind == 'avant' else f['after']
    figs = [(f'{kind}-tablet-{key}', f'{lab}, tablette', 't'), (f'{kind}-mobile-{key}', f'{lab}, mobile', 'm')]
    if kind == 'avant' and f.get('extra_before'):
        figs.append((f'avant-mobile-{f["extra_before"]}', f.get('extra_before_cap', f'{lab}, mobile, plus bas'), 'm'))
    if kind == 'apres' and f.get('extra_after'):
        figs.append((f'apres-mobile-{f["extra_after"]}', f.get('extra_after_cap', f'{lab}, mobile, section ciblée'), 'm'))
    cols = ' '.join('1.439fr' if c == 't' else '.462fr' for *_, c in figs)
    out = ''.join(f'<figure class="{c}">{img(n, cap + " : " + f["nav"])}<figcaption>{e(cap)}</figcaption></figure>' for n, cap, c in figs)
    return f'<div class="pair n{len(figs)}" style="--cols:{cols}">{out}</div>'


def fiche(i, f):
    finds = ''.join(f'<li><span class="num">{k + 1}</span><p>{e(t)} <span class="sev {s}">{SEV[s]}</span></p></li>' for k, (s, t) in enumerate(f['finds']))
    code = f'<p class="code"><b>Dans le code.</b> {e(f["code"])}</p>' if f.get('code') else ''
    ch = ''.join(f'<li>{e(c)}</li>' for c in f['changes'])
    at = re.sub(r'^Données\s*:\s*', '', f.get('api') or ''); at = at[:1].upper() + at[1:]
    api = f'<p class="code api"><b>Données.</b> {e(at)}</p>' if at else ''
    m = {k: sum(CMP[f'{vp}/{f["before"]}']['before'][k] for vp in ('tablet', 'mobile')) for k, _ in METRICS}
    a = {k: sum(CMP[f'{vp}/{f["before"]}']['after'][k] for vp in ('tablet', 'mobile')) for k, _ in METRICS}
    return f'''<section class="band fiche {'alt' if i % 2 else ''}" id="{f['id']}"><div class="wrap">
<h2>{e(f['title'])}</h2><p class="lede">{e(f['lede'])}</p>
{pair('avant', f)}
<h3>Ce qui gêne</h3><p class="hint">Les numéros renvoient aux cadres bleus des captures.</p>
<ol class="finds">{finds}</ol>{code}
{pair('apres', f)}
<h3>Ce qui change</h3><ul class="changes">{ch}</ul>{api}
</div></section>'''


rows = ''
for f in FICHES:
    cells = ''.join(
        f'<td>{sum(CMP[f"{vp}/{f["before"]}"]["before"][k] for vp in ("tablet", "mobile"))}<span class="to">{sum(CMP[f"{vp}/{f["before"]}"]["after"][k] for vp in ("tablet", "mobile"))}</span></td>'
        for k, _ in METRICS)
    rows += f'<tr><th scope="row"><a href="#{f["id"]}">{e(f["nav"])}</a></th>{cells}</tr>'
TOT_B = {k: sum(v['before'][k] for v in CMP.values()) for k, _ in METRICS}
TOT_A = {k: sum(v['after'][k] for v in CMP.values()) for k, _ in METRICS}
tot_rows = ''.join(f'<tr><th scope="row">{e(l)}</th><td>{TOT_B[k]}</td><td>{TOT_A[k]}</td></tr>' for k, l in METRICS)

others = ''.join(f'''<article class="other"><div class="pair n2" style="--cols:1.439fr .462fr">
<figure class="t">{img(f'autre-tablet-{k}', t + ', tablette')}</figure><figure class="m">{img(f'autre-mobile-{k}', t + ', mobile')}</figure></div>
<h3>{e(t)}</h3><p>{e(d)}</p></article>''' for k, t, d in OTHERS)

prios = ''.join(f'<li><h3>{e(t)}</h3><p>{e(d)}</p></li>' for t, d in PRIOS)
code = ''.join(f'<li><code>{e(p)}</code><p>{e(d)}</p></li>' for p, d in CODE)
sw = ''.join(f'<li><span class="sw" style="background:{c}"></span><b>{e(n)}</b><span>{c}<br>{e(u)}</span></li>' for c, n, u in SWATCH)
nav = ''.join(f'<a href="#{i}">{e(l)}</a>' for i, l in [('priorites', 'Priorités'), ('mesures', 'Mesures')] + [(f['id'], f['nav']) for f in FICHES] + ([('autres', 'Autres')] if OTHERS else []) + [('regles', 'Règles'), ('code', 'Code'), ('methode', 'Méthode')])
fiches = ''.join(fiche(i, f) for i, f in enumerate(FICHES))

tpl = open(f'{D}/template.html').read()
if not OTHERS:  # toutes les pages ont leur maquette : la section « Autres écrans » disparaît
    i = tpl.index('<section class="band" id="autres">'); j = tpl.index('</div></section>', i) + len('</div></section>')
    tpl = tpl[:i] + tpl[j:]
tpl = tpl.replace('{{NB}}', str(len(FICHES)))
for k, v in dict(NAV=nav, PRIOS=prios, TOTROWS=tot_rows, ROWS=rows, FICHES=fiches, OTHERS=others, SWATCH=sw, CODE=code,
                 B_CONTRAST=TOT_B['contrast'], B_OVF=TOT_B['ovf'], B_SMALL=TOT_B['small'], B_SHAPES=TOT_B['pills'] + TOT_B['stripes'],
                 HERO_B=img('hero-avant', 'Journée de production aujourd’hui', 'hb'), HERO_A=img('hero-apres', 'Journée de production proposée', 'ha')).items():
    tpl = tpl.replace('{{' + k + '}}', str(v))
open(f'{D}/index.html', 'w').write(tpl)
print('ok', len(tpl))
