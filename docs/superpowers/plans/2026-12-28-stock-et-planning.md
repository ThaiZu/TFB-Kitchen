# Stock et planning dans Kitchen

Maquettes acceptées le 28/12/2026 : points 1, 2, 3, 5, 6, 7 et 8. Point 4 (la case « Planning » du menu) : pas encore décidé, donc pas ajouté.
Toute personne qui a ouvert son service avec son code peut modifier le planning.

## Stock (Kitchen)
- Journée › Stock : un bouton « Corriger » entre « Jeter » et « + Cuisson ».
- Le tiroir montre d'abord les produits qui ne sont plus en caisse (stock à 0). Rien n'est choisi d'avance : un comptage remplace le stock.
- Enregistrement : `POST /inventory/count`, déjà là, avec le stock lu, le dernier mouvement et une clé unique. Une vente entre-temps donne un conflit : le tiroir se relit et garde la personne dedans.
- Un échec réseau garde la demande et la renvoie à l'identique (même clé, jamais deux comptages).

## Planning (Kitchen)
- `/planning` : sept jours, les personnes du jour, leurs heures. Un appui sur les heures ouvre le tiroir ; « + Service » ajoute quelqu'un.
- Lecture : `GET /shops/{id}/schedule?date=` pour chaque jour et `GET /shops/{id}/employees?include=positions`. Le PIN et les salaires de la fiche ne quittent jamais le serveur.
- Écriture : `POST /schedule`, `PATCH /schedule/{id}`, `DELETE /schedule/{id}`, comme le Panel.
- Le serveur relit le jour avant d'écrire : la personne est de l'équipe, le service est de ce magasin et n'a pas changé depuis l'affichage, les heures ne chevauchent pas un autre service de la même personne.

## Panel
- Produits › Stock : les produits plus en caisse en premier, bouton « Corriger », − / + , « Annuler » et « Enregistrer » ; plus de case à cocher.
- Planning : la fenêtre d'un service passe devant le menu.

## À vérifier avec l'API
- Le compte de la tablette a-t-il le droit d'écrire `/schedule` ? Un refus (403) s'affiche dans le tiroir et rien n'est perdu.
