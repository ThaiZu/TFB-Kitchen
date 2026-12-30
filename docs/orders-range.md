# Commandes à venir (`/orders`)

Vérifier les commandes d'une période, par catégorie et par produit. Maquette
validée : `docs/maquettes/commandes-periode.html`.

## Ce que voit l'équipe

- **Période** : aujourd'hui → J+7 par défaut (8 jours). Trois boutons —
  Aujourd'hui, Demain, 7 jours — et deux dates libres, 31 jours au plus.
  Changer une date recharge la page ; les filtres suivent.
- **Catégories** et **Produits** : deux listes à cocher. Rien n'est coché au
  départ, et rien de coché veut dire tout. La liste des produits ne montre que les
  produits des catégories cochées qui ont au moins une commande sur la période ;
  le nombre à droite est la quantité commandée (pièces, ou kg pour un produit au
  poids). Sur mobile, les listes s'ouvrent dans un tiroir.
- **Le compte** : une ligne sous le titre, « 5 commandes · 70 pièces · 1,5 kg »,
  selon les filtres.
- **Par commande** : une barre collante des jours ; un appui fait défiler
  jusqu'au jour et y met le focus. Une commande apparaît si au moins une de ses
  lignes correspond aux filtres ; seules ces lignes sont listées, les autres sont
  résumées (« + 2 autres articles »). Les jours sans commande restent visibles.
  La remarque de la commande se lit dans une vignette abricot, sous l'heure et le
  client, pas dans la liste des articles ; la consigne d'un article reste à côté
  de cet article.
- **Les portions** : une moitié ou un quart se lit après la quantité
  (« 3 × 1/4 Tarte aux fraises »), comme en Vente, sur la fiche et dans le
  formulaire aussi. Chaque portion est un article à part dans les trois vues et
  dans la liste des produits ; dans les totaux, elle compte pour une pièce.
- **Web, Comptoir ou Livraison** : un mot sous le statut de chaque commande, ici
  et dans « Rechercher » ; un camion pour une livraison. Une commande web
  à livrer est « Livraison ». Rien ne s'affiche tant que l'API ne donne pas
  l'origine (`docs/ENDPOINTS_COMMANDES_WEB.md`, section 3).
- **Par produit** : quantités par produit et par jour, sous-totaux par
  catégorie. Les sous-totaux et le total ne comptent que les pièces : on
  n'additionne pas des kilos et des pièces. Un appui sur une quantité ouvre les
  commandes de ce produit ce jour-là.
- **Par heure** : ce qu'il faut avoir prêt, par heure de retrait, puis par
  catégorie et par produit. Une commande de 8 h 15 ou de 8 h 45 est dans
  « 08 h » ; sans heure de retrait, elle est dans « Sans heure », en dernier.
  Sur un seul jour, la barre collante donne les heures ; sur plusieurs, les
  jours. Une commande aux articles non lus reste listée à son heure, avec un
  lien vers sa fiche. Un appui sur un produit ouvre ses commandes ce jour-là.
  Les consignes par article ne s'affichent que dans « Par commande ».
- **Rechercher** : un bouton à côté de « Nouvelle commande » ouvre un panneau
  (un tiroir sur mobile), le curseur dans « Nom, numéro ou téléphone ». Avant de taper, il
  montre les 5 dernières commandes passées dans le magasin, tous clients
  confondus. En tapant, les commandes du client les remplacent : une partie du
  nom suffit, sans accents et dans n'importe quel ordre ; le numéro de la
  commande et le téléphone aussi ; les retraits à venir
  d'abord, puis les passés. Un appui ouvre la commande. La recherche couvre les
  retraits des 30 derniers jours et des 90 suivants, quelle que soit la période
  affichée, et ne touche ni aux filtres ni aux vues.
- Les filtres et la vue restent dans l'URL (`cat`, `prod`, `view`) : un lien
  rouvre le même écran.
- **L'écran se relit tout seul**, toutes les minutes et au réveil de la
  tablette : une commande prise pendant le service apparaît sans que personne
  ne recharge la page. Rien ne bouge tant que rien n'a changé, les filtres, la
  vue et l'endroit de la page sont gardés, et la relecture attend qu'une liste
  à cocher ouverte soit refermée.

Tous les statuts sont affichés, y compris les commandes retirées : on vérifie
ce qui a été commandé, pas seulement ce qui reste à faire. Une commande annulée
reste dans « Par commande », avec son mot, mais n'est plus à préparer : elle ne
compte ni dans les commandes, ni dans les pièces, ni dans les filtres, ni dans
« Par produit » et « Par heure ». La ligne de compte la dit à part
(« 3 commandes · 65 pièces · 1 annulée »).

## D'où viennent les données

L'API n'a pas d'appel qui réunisse commandes, lignes et catégories. Le serveur
(`OrderService::getRangeBook`) en assemble trois :

1. `GET /shops/{id}/client-orders?date_from&date_to&include=products` — les
   commandes de la période ;
2. `GET /client-orders/{id}?include=products` — le détail des commandes
   revenues sans lignes, en parallèle (`ApiClient::getMany`, 8 à la fois) ;
3. `GET /shops/{id}/products/available` — le catalogue, seul à connaître la
   catégorie d'un produit.

Une source muette ne vide pas l'écran : sans catalogue, les produits sont
« sans catégorie » (avec un avertissement) ; une commande dont le détail ne
répond pas reste listée, avec « Articles non lus », et un avertissement donne
leur nombre. Seule la liste des commandes est indispensable.

`OrderRangeBook` (service pur) met le tout à plat pour la page ;
`public/assets/js/orders-range.js` filtre et dessine.

La relecture passe par `GET /ajax/orders/range?from&to`
(`OrderController::rangeData`), qui refait le même assemblage et renvoie le
même paquet que la page. L'écran ne redessine que si le paquet a changé, et
ne demande rien quand l'onglet est en arrière-plan : seule la tablette qui
montre vraiment la liste appelle l'API. Une panne laisse l'écran tel quel —
mieux vaut une liste d'il y a une minute qu'un écran vide.

Le panneau « Rechercher » a sa propre lecture, à chaque ouverture :
`GET /ajax/orders/search` → `OrderService::getSearchList` → un seul appel
`GET /shops/{id}/client-orders?date_from&date_to`, sans les lignes. « Dernières
passées » suit le numéro de commande, du plus grand au plus petit : la liste ne
garantit pas la date de prise de commande. `public/assets/js/orders-search.js`
est indépendant du reste de l'écran et marche aussi quand la période n'a pas pu
être chargée.

Ce qui manque côté API pour se passer des appels de détail :
`docs/ENDPOINTS_COMMANDES_WEB.md`, section 6.

## Une commande et son formulaire

- **`/orders/<id>`** (`orders/detail.twig`) : une commande retirée, non retirée
  ou annulée n'a plus « Modifier » ni « Annuler », et le serveur refuse aussi
  (`OrderModel::isClosed`, 409). Une annulation refusée reste sur la page et le
  dit.
- **`/orders/new`** et **`/orders/<id>/edit`** (`client/order/new.twig`,
  `order-form.js`) : client, produits, retrait. En modification, le prix, la
  note, la portion et la remise d'une ligne repartent tels quels, et
  « Enregistrer » reste gris tant que rien ne change.
- **Après l'envoi** : la page de la commande, avec « Commande enregistrée » une
  seule fois. Il faut pour cela que l'API rende `inserted_id` ; sinon on revient
  à la liste, avec le même message.
- **Le retour** (`orders-back.js`) rend la liste comme on l'a quittée : dates,
  filtres, vue et endroit de la page.

## Tests

```bash
php bin/orders-range-test.php
node bin/orders-range-browser-test.cjs
node bin/orders-search-browser-test.cjs
php bin/order-change-test.php
php bin/order-form-test.php
node bin/order-form-browser-test.cjs
```

Chaque test de navigateur lit les pages écrites par le test PHP qui le précède.
