# Commandes web — ce que l'API doit fournir

État au 31/07/2026. Ce document liste ce qui manque côté API pour que l'écran
des commandes du kitchen distingue réellement le Click & Collect de la
livraison.

## Où en est le front

Depuis le 18/12/2026, `/orders` est l'écran **Commandes à venir** : toutes les
commandes d'une période (aujourd'hui → J+7 par défaut), filtrées par catégorie
et par produit (voir `docs/orders-range.md`). La bascule
**Toutes · Click & Collect · Livraison** n'y figure plus : elle ne servait à
rien tant que l'API ne renvoie pas le mode de remise.

`OrderModel` sait toujours lire un mode de remise sous plusieurs graphies
plausibles — `fulfilment_mode`, `fulfillment_mode`, `delivery_type`,
`delivery_mode`, `order_type`, ou les booléens `is_delivery` / `delivery` — et
le compteur `/ajax/orders/pending-count` le détaille déjà. Le jour où le
back-end livre le champ, il pourra redevenir un filtre de l'écran.

**En attendant, aucun de ces champs n'est renvoyé.**

## Ce qui manque

### 1. Le mode de remise, sur la liste et le détail

`GET /shops/{shopId}/client-orders`
`GET /client-orders/{id}`

Un champ par commande, valeurs closes. Nom suggéré :

```json
{ "fulfilment_mode": "collect" }   // ou "delivery"
```

Sans lui, rien de ce qui suit n'a d'objet.

### 2. Le filtre côté serveur

`GET /shops/{shopId}/client-orders?fulfilment_mode=collect`

Le tri en PHP ne porte que sur la page déjà chargée : dès que la liste sera
paginée, filtrer côté client donnera des comptes faux. À prévoir avant la
pagination, pas après.

### 3. Le canal de prise de commande

Distinguer une commande passée **sur le web** d'une commande prise au
comptoir. `OrderModel::isWebOrder()` lit déjà `channel`, `source`, `origin` ou
`order_source` :

```json
{ "channel": "web" }   // ou "shop"
```

C'est une demande explicite : « tout ce qui est nécessaire à savoir sur les
commandes passées par le web ».

Le front est prêt. `OrderModel::getOrigin()` réunit les deux champs, et
Commandes à venir écrit le résultat sous le statut de chaque commande, dans la
liste et dans « Rechercher » :

| Ce que l'API renvoie | Ce que l'équipe lit |
|---|---|
| `fulfilment_mode: "delivery"`, quel que soit `channel` | Livraison, avec un camion |
| `channel: "web"` | Web |
| `channel: "shop"` | Comptoir |
| rien, ou une valeur inconnue | rien |

Dès que les deux champs arrivent sur `GET /shops/{shopId}/client-orders`, la
mention apparaît, sans rien changer dans le front. « Rechercher » ne lit que
cette liste : le détail seul ne suffit pas.

### 4. Les données propres à la livraison

Une commande livrée porte des informations qu'une commande retirée n'a pas, et
que la cuisine doit voir pour préparer :

- adresse de livraison (rue, code postal, ville, complément)
- créneau de livraison, s'il diffère de `pick_up_datetime`
- consignes de livraison (étage, code d'accès, téléphone de contact)
- transporteur ou mode d'acheminement, si le réseau en utilise plusieurs

À décider : champs à plat sur la commande, ou objet `delivery` imbriqué. La
seconde forme se prête mieux au fait que ces champs n'existent que pour une
partie des commandes.

### 5. Les compteurs par mode

Pour afficher le nombre de commandes sur chaque onglet sans charger les trois
listes :

```json
{ "counts": { "all": 24, "collect": 17, "delivery": 7 } }
```

Utile, pas indispensable — l'écran fonctionne sans.

### 6. Les lignes sur la liste

`GET /shops/{shopId}/client-orders?date_from=…&date_to=…&include=products`

L'écran Commandes à venir a besoin des lignes de chaque commande pour filtrer
par catégorie et par produit. La liste ne les renvoie pas : le front demande
alors le détail de chaque commande (`GET /client-orders/{id}?include=products`),
en parallèle, huit à la fois. Ça fonctionne, mais une semaine de Noël fait vite
plusieurs dizaines d'appels.

Le front envoie déjà `include=products` sur la liste. Le jour où l'API le
respecte (même forme que le détail : `products: [{ id_product, name, quantity,
is_piece_based, … }]`), les appels de détail disparaissent d'eux-mêmes, sans
modification du front. Ajouter `category_name` (et `id_category`) sur chaque
ligne permettrait en plus de se passer du catalogue
`/shops/{id}/products/available`, qui ne connaît pas les produits retirés de la
vente.

## Ce qui existe déjà et suffit

- `GET /shops/{shopId}/client-orders` avec `date_from`, `date_to`,
  `client_name`, `pending_only`
- `GET /client-orders/{id}?include=products`
- `POST /client-orders`, `PUT /client-orders/{id}`, `DELETE /client-orders/{id}`

## Une fois l'API en place

1. Retirer le tri PHP (`OrderService::filterByFulfilment`) au profit du
   paramètre serveur, et proposer le mode de remise comme filtre de
   Commandes à venir.
2. Retirer `hasFulfilmentData()`.
3. Garder `readFulfilmentMode()` : la normalisation reste utile quel que soit
   le nom retenu côté back-end.

## Un nouvel essai après un échec

Si l'enregistrement d'une nouvelle commande échoue, Kitchen ne sait pas si l'API
l'a créée. Au nouvel essai, il relit d'abord les commandes du jour de retrait :
même `id_client`, même minute de `pick_up_datetime`, même `total_value`, pas
annulée ni retirée → c'est elle, rien n'est renvoyé. Si la liste ne répond pas,
rien n'est envoyé non plus. Une liste sans ces champs ne trouve rien et la
commande part. Une vraie garantie demande un identifiant de demande côté API.
