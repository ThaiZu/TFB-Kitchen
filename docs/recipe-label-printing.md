# Étiquettes de recette (AFSCA) — contrat d'API

État au 18/12/2026. **Rien de ce document n'existe encore.** Il prolonge la file
d'impression des étiquettes produits (`docs/product-label-printing.md`) : même
imprimante, même caisse choisie dans le Panel, même cycle de vie des jobs.

Maquette validée comme base de travail :
https://claude.ai/artifact/Y7p81M7qjBHUJUai6T71BS (écran « Étiquettes ›
Recettes », détail de l'étiquette, impressions récentes).

---

## 1. Le besoin

Un bac de **crème pâtissière qui reste** en fin de production part au frigo.
Pour l'AFSCA, il doit porter une étiquette lisible qui dit :

| Sur l'étiquette | Pourquoi |
|---|---|
| Nom de la préparation | identifier le bac |
| Date et heure de fabrication | point de départ de la DLC |
| **DLC** (« À consommer jusqu'au ») | retrait du bac, contrôle |
| Conservation (0/+4 °C ou −18 °C) | où le bac doit se trouver |
| Ingrédients, **allergènes en gras** | information allergènes, même en interne |
| Liste des allergènes | lecture rapide |
| **Préparé par** | qui a fabriqué, distinct de qui imprime |
| N° de lot | traçabilité, rappel d'un bac |
| Reste ou production | un reste garde sa date de fabrication d'origine |

Règle métier centrale : **la DLC part de la fabrication, jamais de la mise au
frigo.** Un reste fabriqué à 09:40 et rangé à 17:30 a la même DLC qu'un bac
étiqueté à 09:40.

Hors périmètre v1 : DLC secondaire après décongélation ou ouverture, étiquettes
bilingues FR/NL sur une même étiquette, recettes vendues au client (elles
passent par l'étiquette produit).

---

## 2. Conventions (inchangées)

- **Corps nu**, sans enveloppe `{"success","data"}` : `ApiClient` la construit.
- **Échec = code HTTP**, détail dans `description` (codes listés au § 6).
- Toutes les routes sont sous `/api/v1/shops/{shop}/product-label-printing/`,
  avec le même contrôle de portée boutique que les étiquettes produits.
- Le proxy Kitchen (`ProductLabelController`) **impose** `employee_id` (employé de
  la session signée) et `lang`. Il transmet le reste tel quel. `employee_id` est
  celui qui **demande** l'impression ; l'opérateur est un champ à part.
- Dates RFC 3339 à la seconde avec décalage, fuseau de la boutique. Les durées
  de conservation sont des minutes écoulées (changements d'heure compris),
  comme pour les produits.

---

## 3. Données à ajouter côté recette

Une recette (ou sous-recette) devient étiquetable quand elle porte ses durées
de conservation. Saisie dans le Panel, sur la fiche technique.

```sql
-- TFB-Api/database/2026_12_xx_recipe_label_settings.sql
CREATE TABLE IF NOT EXISTS recipe_label_settings (
  recipe_id                   INT UNSIGNED NOT NULL PRIMARY KEY,
  label_code                  VARCHAR(4)  NOT NULL,        -- « CP », sert au lot
  fridge_shelf_life_minutes   INT UNSIGNED NULL,           -- NULL = pas de frigo
  freezer_shelf_life_minutes  INT UNSIGNED NULL,           -- NULL = congélation interdite
  is_label_enabled            TINYINT(1)  NOT NULL DEFAULT 1,
  updated_at                  DATETIME    NOT NULL,
  updated_by                  INT UNSIGNED NULL,
  CONSTRAINT chk_recipe_label_code CHECK (label_code REGEXP '^[A-Z0-9]{2,4}$')
);

CREATE TABLE IF NOT EXISTS recipe_label_lot_counter (
  shop_id        INT UNSIGNED NOT NULL,
  business_date  DATE         NOT NULL,   -- date de FABRICATION, fuseau boutique
  recipe_id      INT UNSIGNED NOT NULL,
  last_seq       SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (shop_id, business_date, recipe_id)
);
```

- Une recette sans aucune des deux durées n'est **pas** proposée à
  l'impression (elle apparaît dans `catalog` avec `printable: false`).
- Les durées sont celles du plan HACCP de la franchise. La maquette utilise des
  exemples (48 h, 72 h, 5 j…), à ne pas reprendre tels quels.
- `label_code` est unique par franchise (index à ajouter si les recettes sont
  partagées entre boutiques).

---

## 4. Lire : catalogue des recettes

`GET catalog` garde `products` et ajoute `recipes`. Kitchen ignore aujourd'hui
toute clé inconnue : l'ajout est sans risque pour l'écran Produits.

```json
{
  "products": [ … inchangé … ],
  "recipes": [
    {
      "id": 412,
      "name": "Crème pâtissière vanille",
      "code": "CP",
      "printable": true,
      "fridge_shelf_life_minutes": 2880,
      "freezer_shelf_life_minutes": null,
      "ingredients": [
        {"name": "lait entier", "allergen": true},
        {"name": "sucre", "allergen": false},
        {"name": "jaunes d'œufs", "allergen": true},
        {"name": "amidon de maïs", "allergen": false},
        {"name": "beurre", "allergen": true},
        {"name": "vanille", "allergen": false}
      ],
      "allergens": ["lait", "œufs"],
      "allergens_known": true,
      "missing": []
    }
  ]
}
```

- `name` et `allergens` dans la langue `Accept-Language` (déjà envoyé par
  `ApiClient`).
- **Ingrédients par poids décroissant**, quantités converties en grammes depuis
  `required_quantity` / `id_unit`. Les quantités ne sont pas renvoyées.
- **Une sous-recette dans la recette** s'écrit comme un ingrédient composé :
  `{"name": "praliné noisette (noisettes, sucre)", "allergen": true}`. Ses
  allergènes remontent dans `allergens`.
- `allergens_known: false` quand aucun élément n'a de donnée allergène.
  L'étiquette écrit alors « Allergènes : non renseignés », **jamais « aucun »**
  (même règle que l'étiquette produit : une donnée vide n'affirme pas
  l'absence). Pour imprimer « aucun », la fiche doit l'indiquer explicitement :
  un drapeau `allergens_checked` côté recette est à ajouter si on le souhaite.
- `missing` liste ce qui empêche l'impression : `shelf_life`, `label_code`,
  `ingredients`. Kitchen l'affiche à côté du nom, en texte.

### Opérateurs

**Pas de nouvelle route.** Kitchen lit `GET /shops/{shop}/schedule?date=…` à la
date de fabrication, comme la checklist (voir `ENDPOINTS_EMPLOYES_PLANNING.md`
et `StaffService::peopleOf()`), servi à l'écran par
`GET /ajax/product-labels/operators?date=` (§ 9). L'API revérifie à l'envoi (§ 6).

---

## 5. Écrire : demande d'impression

`POST create` accepte une ligne de sorte `recipe` à côté des lignes produit
actuelles (sans `kind`, une ligne reste une ligne produit).

```json
{
  "request_id": "0f1c9a1e-6a63-4a3e-9c1f-2b8c7d5e4a10",
  "employee_id": 41,
  "lang": "fr",
  "prepared_at": "2026-12-18T17:32:00+01:00",
  "lines": [
    {
      "kind": "recipe",
      "recipe_id": 412,
      "count": 2,
      "weight_g": 2400,
      "storage": "fridge",
      "origin": "leftover",
      "prepared_at": "2026-12-18T09:40:00+01:00",
      "operator_employee_id": 57
    }
  ]
}
```

| Champ de ligne | Obligatoire | Règle |
|---|---|---|
| `kind` | oui | `"recipe"` |
| `recipe_id` | oui | recette `printable` de la franchise |
| `count` | oui | entier 1–50 : **une étiquette par bac** |
| `weight_g` | non | entier > 0, poids total de la ligne ; imprimé tel quel |
| `storage` | oui | `"fridge"` ou `"freezer"` ; la durée correspondante doit exister |
| `origin` | oui | `"leftover"` ou `"production"` |
| `prepared_at` | non | sinon celui de la demande ; **date de fabrication** |
| `operator_employee_id` | oui | au planning de la boutique à la date de fabrication |

Calculs faits **par l'API**, jamais par le client :

- `expires_at = prepared_at + durée(storage)` en minutes écoulées.
- `lot = "L" + AAMMJJ(prepared_at) + "-" + code + "-" + NN`. `NN` vient de
  `recipe_label_lot_counter`, incrémenté dans la transaction qui crée la
  demande (`SELECT … FOR UPDATE`, puis upsert). **Un lot par ligne** : les bacs
  d'une même ligne partagent le lot et portent « bac 1/2 », « bac 2/2 ».
- Un **job par étiquette** : le format recette est la grande étiquette (un
  exemplaire par lot physique d'impression, comme le grand format produit).

Limites : 20 lignes recette par demande, 1 000 étiquettes par demande au total
(limite actuelle partagée avec les produits).

Idempotence inchangée : même `request_id` + même contenu → réponse d'origine
(même lot, aucun compteur consommé) ; contenu différent → `409`.

### Réponse `200`

```json
{
  "request_id": "0f1c9a1e-6a63-4a3e-9c1f-2b8c7d5e4a10",
  "jobs": [{"id": "9812", "status": "pending"}, {"id": "9813", "status": "pending"}],
  "lines": [
    {"kind": "recipe", "recipe_id": 412, "lot": "L261218-CP-03",
     "expires_at": "2026-12-20T09:40:00+01:00", "job_ids": ["9812", "9813"]}
  ]
}
```

Kitchen montre `expires_at` et `lot` dans le message de confirmation. Le proxy
remonte déjà `data` de la réponse décodée (`ApiClient::post()` la garde).

---

## 6. Refus

| HTTP | `description` | Quand |
|---|---|---|
| 422 | `recipe_not_found` | recette absente ou d'une autre franchise |
| 422 | `recipe_not_printable` | `missing` non vide ou `is_label_enabled = 0` |
| 422 | `storage_not_allowed` | durée nulle pour le `storage` demandé |
| 422 | `operator_not_scheduled` | opérateur absent du planning à la date de fabrication |
| 422 | `prepared_in_future` | `prepared_at` > maintenant + 5 min |
| 422 | `already_expired` | `expires_at` ≤ maintenant : **on n'étiquette pas un bac périmé** |
| 422 | `invalid_line` | `count`, `weight_g`, `origin` ou `kind` hors règle |
| 409 | `request_conflict` | même `request_id`, contenu différent |
| 403 | — | portée boutique, session Kitchen absente (proxy) |

Une ligne refusée refuse toute la demande : rien n'est créé, aucun numéro de lot
n'est consommé.

---

## 7. Contenu figé du job (`payload_json`, version 2)

Comme pour les produits, le job garde un instantané immuable. Ni la caisse ni
une réimpression ne relisent la recette, le planning ou l'heure courante.

```json
{
  "version": 2,
  "kind": "recipe",
  "lang": "fr",
  "format": "large",
  "shop": {"id": 12, "name": "Châtelain"},
  "recipe": {"id": 412, "name": "Crème pâtissière vanille", "code": "CP"},
  "origin": "leftover",
  "storage": "fridge",
  "storage_text": "0 / +4 °C",
  "prepared_at": "2026-12-18T09:40:00+01:00",
  "expires_at": "2026-12-20T09:40:00+01:00",
  "shelf_life_minutes": 2880,
  "weight_g": 2400,
  "container_index": 1,
  "container_count": 2,
  "lot": "L261218-CP-03",
  "ingredients": [{"name": "lait entier", "allergen": true}, …],
  "allergens": ["lait", "œufs"],
  "allergens_known": true,
  "operator": {"id": 57, "name": "Marek W."},
  "requested_by": {"id": 41, "name": "Ana K."},
  "qr": "…code technique actuel…"
}
```

`GET jobs` renvoie ces jobs avec les autres. Kitchen reconnaît `kind: "recipe"`
pour l'onglet « Impressions récentes » (recette, lot, DLC, opérateur, état).
`version` 0 et 1 restent lues comme aujourd'hui.

**Réimpression** (`POST jobs/{job}/reprint`) : nouveau job, même contenu (même
lot, mêmes dates, même opérateur). Seul `requested_by` de la nouvelle demande
d'audit change. Une réimpression d'un job dont `expires_at` est passé est
refusée avec `already_expired`.

---

## 8. Caisse (POS) : gabarit ZPL « recette »

Nouveau gabarit grand format, noir seul, dans le constructeur ZPL existant.
Ordre de haut en bas, comme sur la maquette :

1. `L'ATELIER BY · {shop}` à gauche, `RESTE · FRIGO` / `PRODUCTION · CONGÉLATEUR` à droite.
2. Nom de la recette en capitales, 2 lignes au plus.
3. `{poids} kg · bac {i}/{n}` (poids absent : `bac {i}/{n}` seul).
4. **Bloc inversé (blanc sur noir)** : « À consommer jusqu'au » puis la DLC
   `dim. 20/12/2026 09:40`, plus gros texte de l'étiquette.
5. Deux colonnes : « Fabriqué le » / « Conservation ».
6. « Ingrédients : » avec les allergènes en **gras capitales**.
7. « Allergènes : … » (ou « non renseignés »).
8. Ligne, puis « Préparé par {opérateur} », « Lot {lot} » et le QR technique.

Le texte ne doit **jamais** être coupé en silence. Si les ingrédients ne tiennent
pas à la taille minimale, le job passe `blocked` avec `label_overflow` et
Kitchen le montre dans l'historique. Les caractères typographiques sont
convertis pour la page de code, comme pour le ticket recette (’ → ', œ conservé
si la police le permet, sinon « oe »).

---

## 9. Ce qui change ailleurs

- **Kitchen** (fait, en attente de l'API) : onglet « Recettes » de
  `/product-labels`, à côté de « Produits » et « Impressions récentes ».
  - Parcours : recette → origine (reste / production) → poids et nombre de
    bacs → frigo / congélateur → date et heure de fabrication → opérateur →
    « Imprimer ». Chaque choix amène l'étape suivante à l'écran. Une seule
    conservation permise : elle est choisie d'office. L'aperçu de l'étiquette
    suit chaque choix ; le lot y reste « attribué à l'envoi ».
  - La DLC affichée est `prepared_at + durée` (même calcul que l'API, pour
    prévenir) ; une DLC dépassée ou une fabrication dans le futur bloque
    l'envoi. La valeur imprimée reste celle que rend l'API.
  - Opérateurs : `GET /ajax/product-labels/operators?date=AAAA-MM-JJ` lit le
    planning du jour de fabrication via `StaffService` (personnes au planning
    seulement ; planning illisible → `502 reason:schedule`, jamais une liste de
    repli). Aucun opérateur n'est présélectionné. Changer de jour retire un
    opérateur absent de ce planning.
  - Le proxy `create` transmet les lignes telles quelles ; il impose
    seulement `employee_id` (signé par la session) et `lang`. Un renvoi après
    une réponse perdue rejoue le même `request_id`.
  - Le catalogue est lu une fois pour les deux onglets. Sans clé `recipes`
    (API pas encore déployée), l'onglet le dit au lieu d'afficher une liste
    vide. Les refus du § 6 ont chacun leur message (`rl_err_<code>`).
  - L'historique affiche les jobs `kind: "recipe"` avec lot, bac `i/n`, DLC
    et opérateur. Libellés FR/NL/EN/PL/IT.
  - Tests : `php bin/product-labels-render-test.php`,
    `php bin/product-label-operators-test.php`,
    `node bin/product-label-recipes-browser-test.cjs` (1366/768/390 px).
- **Panel** : saisie de `label_code` et des deux durées sur la fiche technique
  de la recette ou sous-recette.
- **Impressions automatiques** : aucune. Les recettes ne sont jamais
  étiquetées automatiquement à la réception de production.

---

## 10. Recette à faire après déploiement

1. Crème pâtissière, reste fabriqué à 09:40, imprimé à 17:30 : DLC = 20/12 09:40,
   pas 20/12 17:30.
2. Deux bacs : deux étiquettes, même lot, « bac 1/2 » et « bac 2/2 ».
3. Rejouer la même demande après une réponse perdue : mêmes jobs, même lot,
   compteur non consommé.
4. Deuxième demande de la même recette le même jour : lot `…-04`.
5. Congélateur demandé pour la crème pâtissière : refus `storage_not_allowed`.
6. Opérateur hors planning du jour : refus `operator_not_scheduled`.
7. Reste fabriqué il y a trois jours (DLC 48 h) : refus `already_expired`.
8. Recette sans donnée allergène : « Allergènes : non renseignés ».
9. Réimpression le lendemain : mêmes dates, même opérateur, même lot.
10. Recette aux ingrédients très longs : job `blocked` / `label_overflow`, rien
    de tronqué sur papier.
11. Passage à l'heure d'hiver/été dans l'intervalle : la DLC compte les minutes
    réellement écoulées.

## Questions ouvertes

- Durées réelles par recette : à fournir depuis le plan HACCP de la franchise.
- Boutiques néerlandophones : étiquette en NL seule (langue de l'employé, comme
  aujourd'hui) ou bilingue FR/NL ?
- Faut-il un drapeau `allergens_checked` pour pouvoir imprimer « aucun
  allergène » sur une recette comme la compotée de framboise ?
- Décongélation : une v2 devra ajouter une DLC secondaire « décongelé le ».
