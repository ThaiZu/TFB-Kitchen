# Imprimer la recette sur la caisse — note pour le développeur

**État : en développement.** Dans la fiche produit de la Cuisine, le bouton
« Imprimer la recette » ouvre l'aperçu du ticket. Le bouton « Imprimer sur la
caisse » de cet aperçu est **désactivé**. Le ticket doit être **envoyé au
système de caisse (POS)**, qui l'imprime sur son imprimante de tickets, celle
des tickets de caisse (80 mm). Ce document dit ce qui est prêt côté Cuisine,
ce qui manque côté API et caisse, et le format à transmettre.

---

## 1. Ce qui est prêt dans la Cuisine

| Où | Quoi |
|---|---|
| `src/app/Views/knowledge/product/detail.twig`, section « Quantités et mise en œuvre » | Le bouton `[data-kux-print-open]`, marqué « En développement » |
| même fichier, bloc `IMPRIMER LA RECETTE` | La fenêtre `#kuxRecipeTicket` et le ticket `[data-kux-ticket]`. Le bouton « Imprimer sur la caisse » y reste `disabled` (repère `TODO POS`) |
| même fichier, fonction `recipeTicketPayload()` | **Le contenu à envoyer**, lu sur le ticket tel qu'il est affiché (format au §3) |
| `src/app/Models/Knowledge/Product/RecipeWorkPlan.php` | Les préparations dans l'ordre du travail : quantités, temps, étapes, photos, compétences |
| `src/app/Repositories/Knowledge/Product/TechnicalSheetRepository.php` | Les lectures : `GET /products/{id}/technical-sheet/raw` (le produit), puis une lecture `GET /subrecipes/{id}/technical-sheet/raw` par sous-recette, au plus 12 |
| `public/assets/js/kitchen-ux.js` | Le nombre de pièces fait suivre toutes les quantités et les textes « pour 7 pièces », y compris sur le ticket |

Ce que le ticket contient déjà :
- en-tête, « Fiche de production », produit, nombre de pièces, date et heure de l'ouverture de l'aperçu ;
- le rendement de la recette ;
- pour chaque préparation, son numéro, son nom, sa quantité, ses ingrédients, ses temps et ses étapes numérotées ;
- les allergènes et la mention « Document interne, non fiscal ».

Les tests sont `bin/knowledge-recipe-test.php` (127 vérifications) et
`bin/knowledge-recipe-browser-test.cjs` (108 vérifications, à 1024 et 390 px).
Le test navigateur vérifie aussi `recipeTicketPayload()`.

## 2. Ce qui manque, et pourquoi la Cuisine ne le fait pas elle-même

Règle du projet : la Cuisine n'appelle **que des routes du swagger TF Buddy**
et n'en invente aucune. Aujourd'hui, aucune de ces routes ne transmet un
ticket libre à la caisse :

- `POST /shops/{shop}/order-printing/poll|claim|finish` sert aux commandes
  webshop. La caisse (`app=POS`) les lit et les imprime ;
- `/shops/{shop}/product-label-printing/*` sert aux étiquettes produits :
  file d'attente, format ZPL, imprimante d'étiquettes
  (voir `docs/product-label-printing.md`) ;
- `POST /pos/transactions/{id}/fiscal-receipt-printed` sert uniquement à
  confirmer un ticket fiscal.

Il faut donc une route côté API et un traitement côté caisse. La Cuisine
branchera le bouton dès que la route figurera dans le swagger.

## 3. Le contenu à envoyer : `recipeTicketPayload()`

```json
{
  "product_id": 501,
  "pieces": 7,
  "lang": "fr",
  "printed_at": "2026-12-05T13:32:00.000Z",
  "paper_width_mm": 80,
  "lines": [
    {"type": "header", "text": "L’ATELIER BY", "align": "center", "bold": true, "large": false, "upper": false, "indent": false},
    {"type": "rule"},
    {"type": "title", "text": "Fiche de production", "align": "center", "bold": true, "large": false, "upper": true, "indent": false},
    {"type": "title", "text": "Bûche praliné 16 cm", "align": "center", "bold": false, "large": true, "upper": false, "indent": false},
    {"type": "row", "left": "05/12/2026 14:32", "right": "Cuisine", "align": "left", "bold": false, "large": false, "upper": false, "indent": false},
    {"type": "rule"},
    {"type": "preparation", "left": "1 Ganache montée", "right": "350 g", "align": "left", "bold": true, "large": false, "upper": true, "indent": false},
    {"type": "row", "left": "Crème 35 %", "right": "269 g", "align": "left", "bold": false, "large": false, "upper": false, "indent": true},
    {"type": "text", "text": "Chauffe 5 min, Repos au froid 12 h, Foisonnement 4 min", "align": "left", "bold": false, "large": false, "upper": false, "indent": true},
    {"type": "step", "number": "1.", "text": "Porter la crème à frémissement.", "align": "left", "bold": false, "large": false, "upper": false, "indent": true},
    {"type": "footer", "text": "Document interne, non fiscal", "align": "center", "bold": false, "large": false, "upper": false, "indent": false}
  ]
}
```

- Les quantités sont **déjà calculées** pour le nombre de pièces choisi et
  formatées dans la langue de la tablette (`1 050 g`, `80,8 g`). La caisse ne
  recalcule rien et n'arrondit rien.
- `upper` ne s'applique qu'au texte de gauche (`left`) : l'unité reste en
  minuscules (`350 g`, `7 pcs`).
- `rule` est une ligne de tirets sur toute la largeur.
- Les textes peuvent contenir des caractères typographiques (’, « », °, ⌀).
  La caisse les convertit pour sa page de code, par exemple ’ → ' et ⌀ → Ø.

## 4. Proposition côté API : une file, comme pour les étiquettes

Le plus sûr est de reprendre le fonctionnement **déjà en production** des
étiquettes (`docs/product-label-printing.md`) : file d'attente, demande
idempotente, une seule caisse choisie, accusé de réception.

À ajouter dans TFB-Api **et dans le swagger**, par exemple sous
`/api/v1/shops/{shop}/recipe-ticket-printing/` :

| Route | Appelée par | Rôle |
|---|---|---|
| `POST create` | Cuisine | Corps : `request_id` (16 à 100 caractères, rejouable sans doublon) et le contenu du §3. L'employé vient de la session signée (`X-Kitchen-Shift`), pas du corps. Réponse : `inserted_id`, car `ApiClient::post()` ne garde que `message` et `inserted_id`. |
| `POST claim` | Caisse (`app=POS`) | Réserve le prochain ticket de la boutique, avec un bail (`lease`). |
| `POST finish` | Caisse | `submitted` ou `failed`. Un échec avant l'envoi à l'imprimante peut être retenté ; un résultat incertain n'est jamais réimprimé automatiquement. |
| `GET jobs` | Cuisine | Les derniers tickets et leur état, pour afficher « Envoyé à la caisse » ou l'erreur. |

**Quelle caisse imprime ?** Celle déjà choisie pour les commandes webshop
(`GET|PUT /panel/shops/{shop}/order-printer`) : c'est la même imprimante de
tickets 80 mm. Une autre solution, plus courte : ajouter un type
`recipe_ticket` à `order-printing` (poll, claim, finish). C'est à l'équipe API
de choisir.

Limites conseillées : 400 lignes par ticket et 200 caractères par ligne. Au-delà,
la demande est refusée par un `422` avec `description`.

## 5. Côté caisse (POS)

- Lire la file comme les commandes webshop : même boucle, même caisse choisie,
  sans exiger de caisse ouverte.
- Imprimer en **mode non fiscal** sur l'imprimante de tickets, et jamais dans
  la mémoire fiscale. Le pied « Document interne, non fiscal » fait partie du
  contenu reçu.
- Mise en page ESC/POS sur 80 mm, soit 48 colonnes en police A (42 selon le
  modèle) :
  - `left` est aligné à gauche et `right` à droite. Si `left` est trop long, il
    passe à la ligne et `right` reste sur la première ligne ;
  - `indent` décale de 2 colonnes. Une `step` aligne ses lignes suivantes
    après le numéro ;
  - `large` est en double hauteur, `bold` en gras, `align: center` est centré ;
  - à la fin : avance du papier et coupe.
- Ne rien ajouter ni recalculer : la caisse imprime ce que la Cuisine a montré
  à l'écran.

## 6. Côté Cuisine, le jour où la route existe

1. Ajouter la route au client API et un proxy Kitchen qui signe la demande
   avec la session de l'employé, comme pour les étiquettes.
2. Dans `detail.twig` (repères `TODO POS`) :
   - retirer `disabled` du bouton « Imprimer sur la caisse » ;
   - au clic, envoyer `recipeTicketPayload()` avec un `request_id` créé une
     seule fois par ouverture de l'aperçu ;
   - afficher « Envoyé à la caisse » ou l'erreur rendue par l'API, par exemple
     « Aucune caisse choisie pour l'impression ».
3. Retirer la mention « En développement » du bouton et de l'aperçu, dans les
   5 langues (`recipe_print_dev`, `recipe_print_dev_note`).
4. Étendre `bin/knowledge-recipe-browser-test.cjs` : envoi, rejeu sans
   doublon, erreur sans caisse.
