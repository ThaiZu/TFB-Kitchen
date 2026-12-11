# Fiches de production : onglet « Sous-recettes »

Les fiches de production ont deux onglets en tête de page : **Produits**
(`/knowledge/products`, inchangé) et **Sous-recettes** (`/knowledge/recipes`).
Une page par onglet ; les deux cases ont la même largeur, en rectangles aux
coins arrondis, l'onglet ouvert en fond blanc et bordure pleine. L'onglet du bas
« Fiches de production » reste allumé sur les deux, et sur les fiches.

## Liste

`GET /subrecipes` — la route du swagger déjà lue par le Panel (`{id, name}`).
Tri par nom, éléments sans id ou sans nom écartés. Recherche locale sans casse
ni accents (« creme » trouve « Crème pâtissière »), compteur et message « aucune
sous-recette ». Une réponse en échec ou mal formée n'est pas montrée comme une
liste vide : la page dit « Impossible de charger… » avec un lien Réessayer.

## Fiche technique d'une sous-recette

`/knowledge/recipes/{id}` lit `GET /subrecipes/{id}/technical-sheet/raw` (même
forme que celle d'un produit : `object`, `recipe`, `preparation`, `photos`,
`competences`), puis une lecture par sous-recette qu'elle contient, au plus 12 —
exactement comme la fiche produit. Une fiche qui ne répond pas donne une 404.

L'affichage est celui de la fiche produit (`knowledge/product/detail.twig`), en
mode « sous-recette » (`ProductDetailModel::isSubrecipe()`) :

- en-tête « Sous-recette », nom, photo principale de la fiche ; repères
  Rendement (ex. « 1 040 g »), stockage… quand l'API les donne ; allergènes de
  tous les niveaux ;
- Recette : une carte par préparation dans l'ordre du travail, onglets
  « Recette » / « Mise en œuvre », temps, étapes, photos, compétences ; pas de
  « Nombre de pièces » (le rendement est une quantité, pas des pièces) ;
- Photos ;
- **pas de Cuisson ni de Vente** : une sous-recette n'est ni cuite ni vendue seule,
  et aucune lecture `webshop-image` ni `baking-parameters` n'est faite ;
- retour vers la liste des sous-recettes.

Sur la fiche d'un produit comme sur celle d'une sous-recette, chaque carte de
sous-recette porte, sous « Mise en œuvre », le lien « Fiche technique de la
sous-recette ».

La carte « Sous-recettes » de `/knowledge` est remise, puisque l'écran existe.

## Tests

- `bin/knowledge-subrecipe-test.php` (101 vérifications) : lectures API, tri,
  erreurs, routes, rendu en cinq langues, fiche produit inchangée avec ses liens.
- `bin/knowledge-subrecipe-browser-test.cjs` (40 vérifications, 1024 et 390 px) :
  onglets égaux, recherche, fiche sans cuisson ni vente, focus des sections,
  lien vers la fiche imbriquée, pas de débordement. `KITCHEN_SHOTS=<dossier>`
  enregistre des captures.

Données fictives, transport API simulé. Non vérifié contre l'API réelle : que le
jeton d'une tablette magasin ait le droit de lire `GET /subrecipes` (le Panel le
lit avec un jeton siège) et que la fiche brute d'une sous-recette contienne bien
`recipe`. Sans `recipe`, la fiche affiche les étapes, photos et compétences,
sans ingrédients.
