# UX : construire les 86 points acceptés

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Un chantier par agent, un contrôle indépendant ensuite.

**Goal:** Kitchen montre exactement les « après » acceptés, sans rien changer à ce qui a été refusé.

**Architecture:** Un socle commun (feuille `public/assets/css/kit.css`, aides de date et d'état) reprend les composants de la Vente sous le préfixe `k-`. Six chantiers l'emploient ensuite, chacun sur ses fichiers. PHP rend les pages, le JS existant garde sa logique.

**Tech Stack:** PHP 8.1+, Twig, Bootstrap 5 alpha, CSS et JS sans outil de compilation, tests `bin/*-test.php` et `bin/*-browser-test.cjs`.

**Spec:** `docs/ux-audit/points-choisis.md`

## Global Constraints

- Couleurs d'état : gris #675B51 pas commencé ou fini sans suite ; bleu #1F4F6B en cours ; vert #2D7A3E bon ; bordeaux #8D1D2C retard, refus, erreur ; ambre #8A5413 avertissement. Un état est un mot coloré, sans fond ni étiquette.
- Commande : Nouvelle, En préparation, Prête, Retirée, Non retirée. Réclamation : Nouvelle, En cours, Acceptée, Refusée.
- Choix en rose (#F6E6E8, texte bordeaux), action principale en bordeaux plein, bouton éteint beige #E4DCD2.
- Rectangles arrondis seulement : ni pilule, ni rond, ni bande de couleur au bord, ni hachures. Cases égales dans une rangée.
- Titre : Vank 28 px, graisse 400. Tiroir : fond blanc, titre Vank 20, croix blanche bordée de 44 px.
- Date : « lun. 21 déc., 07:35 », l'année seulement si ce n'est pas l'année en cours ; en titre « Samedi 26 décembre, 10:00 ». Nombre : virgule, vrai signe moins. « n° 1042 ».
- Erreur : rose clair, texte bordeaux, triangle. Réussite : vert clair, coche.
- Textes dans les cinq langues (fr, nl, en, it, pl), jamais en dur dans un gabarit. Production : « vous ». Vente : « tu ».
- Cibles de 44 px au moins, contour visible au clavier, aucun débordement à 360, 390, 768 et 1180 px.
- Aucun nouvel appel à l'API de TF Buddy sans repli quand la réponse n'a pas le champ.

## Ce que les refus changent dans les points acceptés

- 3.1 refusé : « Commencer le service » garde sa place, sa couleur et son texte en haut ; le ☰ du téléphone reste. Seule exception, 4.11 : sur Journée, sans personne en service, le bouton du haut est caché et celui du bas le remplace.
- 1.3 à voir, 6.1 et 6.2 refusés : les checklists gardent leurs cartes, leurs quatre boutons et leur haut de page. Seuls 1.1 et le socle (titre, fond, cartes, contours) s'y appliquent. « Valider et passer à la suite » ne change pas.
- 5.1 refusé : le bloc des filtres reste ouvert sur Commandes. 5.4 s'applique dans ses deux listes. 5.2 remplace les tuiles par une ligne.
- 5.3 refusé : les jours vides et les 8 jours restent. 5.6 refusé : le tableau Par produit reste, avec le style commun.
- 6.11 refusé : 1.12 s'applique dans la liste déroulante. 6.12 refusé : une livraison reçue garde son écran ; 6.3 ne vaut que pour la réception en cours.
- 7.2 et 7.5 refusés : le haut de la fiche, ses quatre onglets et le bas (Photos, Vente, emballage) restent. 7.3 et 7.4 changent les sections Recette et Cuisson.
- 7.1 : le panneau « Filtrer » des fiches se dessine quand même (Atelier, Catégorie, Sous-catégorie) dans le tiroir commun.
- 8.6 refusé : la fiche produit de la Vente au téléphone garde sa grande photo ; 8.7 et 8.8 s'y appliquent.
- 7.7 l'emporte sur 2.11 pour l'écran Étiquettes.

## Review Focus

1. Le réseau tombe après l'envoi : « Réessayer » renvoie la même demande, jamais une deuxième cuisson ni une deuxième commande.
2. L'API ne donne pas un champ attendu (téléphone, numéro créé, gain d'une promotion) : l'écran reste utile, sans « undefined » ni erreur.
3. Noms longs, polonais et néerlandais à 360 px : rien ne se coupe ni ne se chevauche.
4. Une commande retirée ou annulée ouverte par son ancienne adresse : la modification est refusée aussi côté serveur.
5. Retour arrière du navigateur et rechargement : ni message de réussite répété, ni saisie perdue sans question.

---

### Task 1: Socle (points 2.1, 2.2, 2.5, 2.8, aides de 2.3, 2.4, 2.6, 2.7, 2.11, 2.12)

**Files:** Create `public/assets/css/kit.css`, `public/assets/js/kit.js`, `src/core/Twig/KitExtension.php`, `src/app/Views/components/kit.twig`, `bin/kit-test.php`, `bin/kit-browser-test.cjs`. Modify `src/app/Views/layouts/base.twig`, `public/assets/css/atelier-theme.css`, `public/assets/css/kitchen-ux.css`, `public/assets/css/orders-range.css`.

**Produces:** classes `k-title k-h2 k-head k-back k-ib k-btn k-btn-p k-seg k-search k-list k-row k-tile k-step k-in k-bar k-msg(.is-error|.is-ok) k-state(.is-idle|.is-run|.is-ok|.is-late|.is-warn) k-drawer` ; macros Twig de `components/kit.twig` ; filtres Twig `date_short`, `date_title`, `nombre` et `order_state` ; `window.Kit.dateShort(value, {time})`, `Kit.dateTitle`, `Kit.number(n)`, `Kit.message(kind, text)`, `Kit.icon(name)`. Les cinq langues viennent des traductions, pas du code.

- [ ] Tests d'abord : dates (année en cours ou non, avec et sans heure, vide, invalide), nombres (virgule, « −3 »), états inconnus ; titres à 28 px et graisse 400 sur chaque page ; fond uni ; choix rose ; aucun contour après un appui, contour visible au clavier.
- [ ] Construire, comparer à 2.1, 2.2, 2.5, 2.8, faire passer tous les tests, commit.

### Task 2: Coque (1.2, 3.2 à 3.10, 2.12 pour ses tiroirs)
**Files:** `layouts/base.twig`, `components/*`, `auth/login.twig`, `dashboard/*`, `me/*`, `errors/*`, `app-shell.css`, `kitchen-session.js`, `production-sector.js`, `vente-shell.js`, traductions `auth dashboard me errors page_components vente_shell`. Contient 8.14 (textes propres à la Vente) et 8.11 (menu et onglets de la Vente).

### Task 3: Journée et plan (1.5, 2.10, 2.12, 2.13, 4.1 à 4.13)
**Files:** `production_day/*`, `production_plan/*`, `production-day.js`, `production-day*.css`, `production-plan.js`, `production_waste/*`, traductions `production_day production_plan production_waste`.

### Task 4: Commandes (1.8 à 1.11, 1.13, 1.14, 2.3, 2.4, 2.6, 2.7, 5.2, 5.4, 5.5, 5.7 à 5.14)
**Files:** `orders/*`, `client/order/*`, `orders-range.*`, `orders-search.js`, `OrderController`, `OrderService`, `OrderRangeBook`, `ApiClient::delete`, traductions `orders client`.

### Task 5: Réception, inventaire, réclamations, checklists (1.1, 1.12, 2.4, 2.7, 2.13, 6.3 à 6.10)
**Files:** `deliveries/*`, `material_stocktaking/*`, `complaints/*`, `checklist/*`, leurs JS, CSS et traductions.

### Task 6: Fiches et étiquettes (1.4, 2.11, 7.1, 7.3, 7.4, 7.6 à 7.8)
**Files:** `knowledge/*`, `product_labels/*`, `product-labels.*`, `knowledge-products.*`, `recipe_functions.js`, traductions `knowledge product_labels`.

### Task 7: Vente (1.6, 1.7, 2.13, 8.1 à 8.5, 8.7 à 8.10, 8.12, 8.13, 8.15)
**Files:** `vente/*`, `vente.js`, `vente.css`, `VenteController`, `VenteService`, traductions `vente`, `tools/mock-api/vente.php`.

Pour les tâches 2 à 7 :
- [ ] Écrire dans `bin/` le test de chaque comportement nouveau, le voir échouer.
- [ ] Construire dans les gabarits, le CSS et le JS (jamais par un script qui réécrit la page).
- [ ] Comparer chaque écran réel à l'« après » accepté, en tablette et en téléphone.
- [ ] Faire passer tous les tests, commit par groupe de points.

### Task 8: Ménage et contrôle
- [ ] Assembler les branches, retirer l'ancienne page `/knowledge`, les styles et textes devenus inutiles, corriger les mots néerlandais.
- [ ] Relecture indépendante : chaque point accepté, chaque refus, le code, les cinq langues, 360 px.
- [ ] Tous les tests, puis envoi sur la branche.
