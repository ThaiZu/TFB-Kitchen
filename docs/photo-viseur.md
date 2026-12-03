# Le viseur des photos de contrôle qualité

Sam, 03/12/2026 : « que la photo se fasse toujours de face, dans le même angle », « visible directement à l'écran avec
un voyant rouge ou vert et des signalétiques pour guider », puis « un générateur de modèle de blueprint à base de la
photo, je mettrai les lignes et frontières avec l'éditeur ». Décisions du même jour : **le rouge ne bloque pas** (la
photo part, marquée « hors conditions » dans la note), **photo automatique** quand tout est vert.

Maquettes et choix : `consultant/docs/maquettes/viseur-photo-qualite/LISEZMOI.md` (dépôt consultant_BO).

## Ce que fait l'app Cuisine

| Où | Quoi |
|---|---|
| `src/app/Services/Checklist/PhotoGuideService.php` | quelles tâches ont un viseur (tâches à photo des checklists 1.1.02, 1.3.02, 2.2.02, 3.2.01 et leurs anciens codes), la tolérance (comptoir 3°, produit 5°), le modèle et son plan bornés |
| `ChecklistController::index` | pose le guide sur le bouton de la tâche (`data-photo-guide`) |
| `POST /ajax/checklists/tasks/{taskId}/photo-guide` | enregistre le modèle (photo vérifiée sur son contenu, 8 Mo au plus) ou, avec `plan_only=1`, le plan seul ; relaie à TF Buddy |
| `public/assets/js/photo-viseur.js` | le viseur plein écran : caméra en 1920 px, voyant, niveau, jauge de visée, bulle, consigne, calque et plan du modèle, photo automatique après 1,2 s de vert immobile, contrôle de la photo juste après (floue, sombre, reflet) |
| `public/assets/js/photo-plan.js` | le générateur (contours de la photo, lignes droites proposées) et l'éditeur (lignes, zones, effacer, retour, aimant horizontal / vertical) |
| `index.twig` | « Prendre la photo » ouvre le viseur sur une tâche qui en a un ; la caméra simple des autres tâches passe aussi en 1920 px, aperçu non coupé |

Le voyant est vert quand la tablette est sous l'angle du modèle, à la tolérance près : inclinaison (viser plus haut,
plus bas) et droit de l'image. Un produit photographié de dessus se cale à plat, avec la bulle. Sans modèle, le viseur
guide quand même (image droite, ou à plat) et propose « Prendre le modèle ». Sans capteur d'angle, le voyant reste
gris et la photo automatique ne part pas.

Une photo prise hors conditions ajoute une ligne à la note de la tâche, par exemple
« Photo hors conditions du viseur (angle) » ou « Angle de la photo non mesuré ». Rien d'autre ne change dans
`mark-as-done`.

## Ce qu'on demande à TF Buddy

Un **modèle par magasin et par tâche** : chaque magasin a ses propres comptoirs. Le `reference_image` actuel de la tâche
ne convient pas : il est commun à tous les magasins, et `PATCH /tasks/{id}` remet à zéro les champs omis.

### 1. Lire : `photo_guide` dans la progression de la checklist

`GET /consultant/shops/{shopId}/checklists/{checklistId}/progress?date=` : sur chaque tâche `requires_photo` qui a un
modèle pour ce magasin, un objet de plus. Pas d'appel supplémentaire.

```json
{
  "task_id": 402,
  "name": "Comptoir pains",
  "requires_photo": 1,
  "photo_guide": {
    "photo_url": "https://…/photo-guides/2-402.jpg",
    "tilt": 11.5,
    "roll": -0.4,
    "plan": { "v": 1, "traits": [
      { "t": "ligne", "p": [[0.05, 0.62], [0.95, 0.62]] },
      { "t": "zone",  "p": [[0.30, 0.40], [0.60, 0.40], [0.60, 0.55], [0.30, 0.55]] }
    ] },
    "updated_at": "2026-12-03T09:12:00+01:00"
  }
}
```

| Champ | Sens | Absent |
|---|---|---|
| `photo_url` | la photo modèle ; URL absolue `https://` (signée si besoin) ou chemin `/…`. Servie avec `Access-Control-Allow-Origin` pour que l'éditeur relise la photo pixel à pixel | pas de modèle |
| `tilt` | inclinaison de la tablette à la prise, en degrés : 0 caméra à l'horizontale, 90 caméra vers le sol | le viseur ne guide que le droit |
| `roll` | rotation de la tablette dans le plan de l'écran, en degrés, 0 = image droite | 0 |
| `plan` | ce que Sam a tracé : des lignes (2 points) et des zones (3 à 12 points), coordonnées relatives à la photo (0 à 1), 80 traits au plus | pas de plan, le cadre par défaut |
| `updated_at` | ISO 8601 ; le plus récent du modèle du serveur et de celui de la tablette l'emporte | le serveur l'emporte |

### 2. Écrire : `POST /shops/{shopId}/tasks/{taskId}/photo-guide`

`multipart/form-data`, relayé tel quel par l'app Cuisine (aucune transformation de plus) :

| Champ | Contenu |
|---|---|
| `photo` | JPEG, 1920 px au plus sur le grand côté. Absent si `plan_only=1` |
| `tilt`, `roll` | nombres en degrés (vides si la tablette n'a pas de capteur) ; absents si `plan_only=1` |
| `plan` | le JSON ci-dessus (`{"v":1,"traits":[…]}`), déjà borné par l'app Cuisine |
| `plan_only` | `1` : on retouche le plan du modèle existant, photo et angle inchangés. Sans modèle : `409` |
| `employee_id` | la personne au poste quand elle est connue, vide sinon |

Réponse : `200` avec l'objet `photo_guide` enregistré. Un nouveau modèle remplace l'ancien (garder l'historique est
votre choix ; l'app ne lit que le dernier). `404`, `405` ou `501` sont lus comme « route pas encore servie » : la
tablette garde alors le modèle pour elle seule.

### Tant que ce n'est pas servi

La tablette garde chaque modèle dans son stockage local (`kitchen.photoGuide.{magasin}.{tâche}`, photo réduite à
1280 px) et dit « Modèle gardé sur cette tablette ». Il ne sert que sur la tablette où il a été pris. Le bouchon
d'API (`tools/mock-api`) sert déjà les deux routes, et deux checklists de contrôle qualité pour essayer ;
`MOCK_PHOTO_GUIDE_OFF=1` rejoue l'état actuel (route absente).

## Pas encore tranché

- **Qui prend le modèle.** Aujourd'hui, toute personne au poste sur la tablette peut le prendre ou le refaire (le
  modèle garde `employee_id`). Si c'est réservé au consultant en visite, il faut un rôle que l'app Cuisine sache lire.
- **Le résultat de la photo.** `mark-as-done` ne prend qu'une note : l'angle au moment de la prise et « hors conditions »
  y sont écrits en clair. Des champs dédiés (`photo_tilt`, `photo_roll`, `photo_conditions`) laisseraient le contrôle
  des tâches du cockpit trier les photos hors conditions.

## Tests

```bash
php bin/photo-viseur-test.php
```

```bash
node bin/photo-viseur-browser-test.cjs
```

Le premier écrit les pages que le second ouvre (même `CHECKLIST_FIXTURE_DIR`). Le second simule la caméra (une image
nette, une image sombre) et les capteurs d'angle.
