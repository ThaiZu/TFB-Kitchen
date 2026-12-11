# Imprimer une recette sur la caisse

Dans la fiche produit de Kitchen, l’opérateur choisit le nombre de pièces, ouvre « Imprimer la recette » et vérifie le ticket de 80 mm. Kitchen vérifie alors l’affectation du document `recipe_ticket` via `GET /shops/{shop}/print-jobs/settings`. Une caisse ayant déjà déclaré la prise en charge de ce document peut recevoir une demande même si elle est momentanément hors ligne.

Le bouton « Imprimer sur la caisse » envoie l’aperçu à `POST /shops/{shop}/print-jobs/create` avec `type: recipe_ticket`, un `request_id` et le `payload` ci-dessous. Le contrôleur Kitchen déduit la boutique de la session et le client API transmet le cookie signé de l’employé dans `X-Kitchen-Shift`. Avant l’envoi, Kitchen conserve le contenu exact et la clé dans le stockage de session de l’onglet, pour la boutique, l’employé, l’appareil et le produit. Après une réponse perdue ou un rechargement, l’aperçu restaure le ticket d’origine. « Vérifier la demande » soumet la même clé au serveur. Une confirmation efface la copie locale. Rouvrir l’aperçu permet de demander explicitement un autre exemplaire. Une caisse compatible dont l’imprimante doit être configurée peut recevoir la demande en attente. Kitchen signale également une caisse sans activité récente (plus de deux minutes). Le message de confirmation indique la prise en compte de la demande par la file.

Les préparations proviennent de `RecipeWorkPlan`. La fonction `recipeTicketPayload()` de `src/app/Views/knowledge/product/detail.twig` extrait le contenu affiché, y compris les quantités ajustées, les étapes de mise en œuvre, les allergènes et le pied de page non fiscal.

## Contenu de `recipeTicketPayload()`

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
