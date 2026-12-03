# Brief : révision « aucune nouvelle API » des maquettes après (TFB-Kitchen)

Demande de l'utilisateur : « faire toutes les propositions uniquement [de sorte] qu'elles ne créent aucune nouvelle API ».
Chaque maquette « après » doit pouvoir être construite dans l'app actuelle SANS rien ajouter côté serveur :
aucun nouvel appel, aucun nouveau champ lu, aucun nouveau paramètre envoyé, aucune nouvelle valeur de statut.
Tout le reste du brief d'origine (SP/BRIEF.md : règles de design, outils, fichiers autorisés) reste valable.

Dossier de travail (SP) : /tmp/claude-0/-home-user-TFB-Kitchen/3104fc81-ec1d-551d-8bd6-733986a59c7c/scratchpad
Dépôt (LECTURE SEULE) : /home/user/TFB-Kitchen

## Ce qui compte comme « API existante »
L'API est un service externe (KITCHEN_API_BASE) ; le dépôt n'en contient que le client. Une donnée ou une action est permise si :
- A : la page actuelle l'affiche ou la fait déjà ;
- B : un appel que l'app fait DÉJÀ (n'importe où dans le dépôt : src/app/Repositories, src/app/Services, contrôleurs, JS de public/) renvoie ce champ,
  prouvé par le code qui le lit (modèle PHP, Twig, JS) ou, à défaut, par le faux API du dépôt (tools/mock-api/data.php, index.php) écrit par l'équipe ;
- C : il se calcule dans le navigateur ou dans le contrôleur à partir de A/B (compte, somme, tri, filtre, regroupement, date en toutes lettres,
  écart commandé/reçu, mise à l'échelle d'une recette) ;
- D : c'est un texte fixe, un lien vers une page existante, un état local (URL, localStorage, focus, onglet ouvert) ;
- une écriture (bouton qui enregistre) est permise seulement si un appel d'écriture existant accepte déjà ces champs (lis le code qui construit la requête).
- X (INTERDIT) : tout le reste. Les routes et champs que NOUS avons ajoutés dans SP/extmock*.php ne prouvent RIEN : ils ont été écrits pour la démo.
  Vérifie chaque champ de nos données de démo contre le code de l'app. Un champ présent seulement dans extmock-*.php = X.

## Travail, pour chacun de tes écrans (et de ses variantes)
1. Inventaire : liste chaque donnée affichée et chaque action de la maquette après (vue tablette ET mobile, y compris tiroirs, compteurs, états,
   dates, heures, statuts, totaux, liens entre pages, boutons). Pour chacun : classe A/B/C/D/X et la preuve (chemin:ligne du code, route).
2. Pour chaque X : remplace par une solution A/B/C/D qui rend le même service autant que possible (ex. un lien vers la page existante au lieu
   d'un formulaire nouveau ; une information calculée ; un texte d'aide), ou retire l'élément. Ne garde aucun X, même « facultatif ».
   Ne retire pas un élément qui est A/B/C/D : le but n'est pas d'appauvrir les maquettes.
3. Si nos données de démo (extmock-*.php) contiennent des champs X dont la maquette se servait, corrige aussi les données de démo de TON fichier
   pour qu'elles n'aient que des champs réels (ne casse pas la capture « avant » : relance-la seulement si la page actuelle change).
4. Mets à jour la maquette, relance le contrôle (`node after-one.cjs <écrans> --json audit/after-<groupe>.json`), vise toujours 0 partout,
   et REGARDE les PNG tablette et mobile (vue et page entière) : les règles de design s'appliquent toujours (rectangles arrondis seulement,
   pas de bande de bord, rangées égales et pleine largeur, mobile sans débordement ni chevauchement, barre de sections avec focus).
5. Rapport : mets à jour les textes de tes écrans (voir « Fichiers » pour l'endroit) :
   - « changes » : retire ce qui n'existe plus, dis ce qui le remplace ; garde 3 à 6 phrases concrètes ;
   - « lede » et « title » seulement si l'idée change ;
   - nouveau champ « api » : une ou deux phrases en français qui citent les appels utilisés, par ex.
     « Données : GET /shops/{id}/kitchen-deliveries pour la liste, GET /shops/{id}/kitchen-deliveries/{id} pour les lignes,
     POST /shops/{id}/kitchen-deliveries/{id}/receive pour les quantités reçues. Aucun appel ni champ nouveau. »
     Pas de flèche, pas de majuscules décoratives.
   - « finds » (constats sur l'app actuelle) : ne change rien, sauf si un constat parle d'une donnée qui n'existe pas.
6. Écris le tableau de vérification dans SP/audit/api-<groupe>.md : par écran, une ligne par élément : élément | classe | preuve.
   Fin du fichier : la liste des X trouvés et ce que tu en as fait.

## Rends-moi (message final, court, en français)
Par écran : les X trouvés et leur remplacement ; la dernière sortie de after-one.cjs ; les points où tu n'es pas sûr qu'un champ existe
(ne tranche pas en ta faveur : dans le doute, c'est X).
