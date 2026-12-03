# Audit UX de L'Atelier (app cuisine)

Ce dossier contient un audit des écrans de l'app cuisine. Pour chaque écran, il compare une capture de l'app actuelle, annotée, à une maquette proposée, en tablette (1180 × 820) et en mobile (390 × 844).
Toutes les données montrées sont fictives. Chaque maquette se construit avec l'API existante : aucun nouvel appel, aucun nouveau champ, aucun nouveau paramètre.

## Ouvrir

- `rapport/index.html` : le rapport complet, 35 fiches, dont 12 sur la journée de production action par action, mode pilote compris. Il s'ouvre dans un navigateur et s'appuie sur les images de `rapport/img/`.
- `maquettes/after.html` : les maquettes « après », en HTML et CSS. Le logo et les polices viennent de `public/assets/`. Les photos de produits viennent de `public/assets/webshop-product-images/`, absent du dépôt : là, la maquette affiche « Photo à ajouter ».
- `production/` : 16 planches avant / après de la journée de production :
  - ouvrir la journée ;
  - la nuit ;
  - les manques ;
  - le stock ;
  - rajouter et retirer ;
  - compter ;
  - préparer le lendemain ;
  - clôturer, avec la confirmation des déchets ;
  - la journée clôturée ;
  - la clôture en retard ;
  - les erreurs ;
  - le mode pilote (activé à Halle) : ouverture sans contrôle des manques, clôture avec le même formulaire que d’habitude mais sans mouvement de stock, résumé du rebut et journée clôturée.

## Règles de design suivies

- Rectangles arrondis uniquement : pas de pastilles ni de formes rondes.
- Pas de bande de couleur en bordure.
- Les vignettes d'une même rangée ont la même taille et prennent toute la largeur.
- La vue mobile n'a ni débordement ni chevauchement.
- Les menus, le choix de l'atelier et le choix de l'employé s'ouvrent dans des tiroirs.
- Pas de badge sur les fiches produits ; « Photo à ajouter » quand un produit n'a pas de photo.
- Les pages à sections ont une barre de sections collante qui suit le défilement.

## Notes

`notes/` contient :

- les consignes de chaque passe : `BRIEF.md`, `BRIEF-API.md` et `BRIEF-PROD.md` ;
- les constats : `findings.md` ;
- les tableaux de vérification des données : `api-*.md`. Pour chaque élément, ils donnent sa classe et la preuve dans le code :
  - A : la page actuelle l'affiche déjà ;
  - B : un champ d'un appel existant ;
  - C : une valeur calculée ;
  - D : un élément local ou fixe ;
- les mesures avant / après : `compare.json`.

## Outils

`outils/` contient les scripts qui ont produit le rapport :

- la capture avec Playwright : `before-one.cjs`, `annotate-one.cjs`, `after-one.cjs` et `p-run.cjs` ;
- le contrôle des règles de design : `uxcheck.js` ;
- un faux API de démonstration : `extmock*.php` ;
- l'assemblage du rapport : `integrate*.py`, `build.py` et `template.html`. Les textes des fiches sont dans `new/*.json`.

Les scripts ont servi dans un dossier de travail temporaire. Pour les relancer, il faut adapter leurs chemins. Ils attendent l'app sur le port 8000 et le faux API sur le port 8081.
Les captures brutes en PNG (environ 170 Mo) ne sont pas versionnées : le rapport en utilise des versions WebP.
