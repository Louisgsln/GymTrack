# Bibliothèque d’exercices — lot 20

§15 est livré localement avec un catalogue initial original, des alias recherchables et une provenance explicite. Il s’appuie sur le référentiel de muscles et d’équipements §16–17 ([TRAINING_TAXONOMY.md](TRAINING_TAXONOMY.md)), la création personnalisée §18 ([CUSTOM_EXERCISES.md](CUSTOM_EXERCISES.md)) et le sélecteur §19 ([EXERCISE_PICKER.md](EXERCISE_PICKER.md)).

## Catalogue initial original

`src/features/training/catalog.ts` embarque 11 exercices originaux rédigés pour ce dépôt, sans base de données, texte ou média tiers. Chaque entrée utilise des identifiants canoniques de muscles et d’équipements, des instructions bilingues FR/EN, un repos par défaut de 90 secondes, des alias français/courants et la provenance `GYMTRACK`. Les sept types de suivi contractuels sont couverts :

| Exercice                | Alias                                       | Muscle principal | Équipement | Type de suivi       |
| ----------------------- | ------------------------------------------- | ---------------- | ---------- | ------------------- |
| Barbell Bench Press     | Développé couché à la barre, Bench press    | chest            | barbell    | WEIGHT_REPS         |
| Barbell Squat           | Squat à la barre, Back squat                | quadriceps       | barbell    | WEIGHT_REPS         |
| Dumbbell Row            | Rowing haltère, Tirage haltère              | lats             | dumbbell   | WEIGHT_REPS         |
| Dumbbell Shoulder Press | Développé épaules haltères, Overhead press  | front_delts      | dumbbell   | WEIGHT_REPS         |
| Cable Curl              | Curl poulie, Flexion des biceps à la poulie | biceps           | cable      | WEIGHT_REPS         |
| Push-up                 | Pompes, Push up                             | chest            | bodyweight | BODYWEIGHT_REPS     |
| Assisted Pull-up        | Tractions assistées, Assisted chin-up       | lats             | assisted   | ASSISTED_BODYWEIGHT |
| Dumbbell Static Hold    | Maintien statique haltères, Farmer hold     | forearms         | dumbbell   | WEIGHT_DURATION     |
| Forearm Plank           | Gainage sur les avant-bras, Planche         | abs              | bodyweight | DURATION            |
| Walking Distance        | Distance de marche, Marche                  | quadriceps       | bodyweight | DISTANCE            |
| Running                 | Course à pied, Jogging                      | quadriceps       | bodyweight | DISTANCE_DURATION   |

## Alias et provenance

Les définitions d’exercice acceptent deux champs facultatifs afin de rester compatibles avec les données existantes :

- `aliases` : jusqu’à 20 alias, chacun compris entre 1 et 120 caractères après suppression des espaces extérieurs. `src/features/training/aliases.ts` découpe la saisie sur virgules, points-virgules et retours à la ligne, puis supprime les entrées vides, les doublons normalisés (casse, accents, espaces) et les équivalents du nom principal. Une saisie invalide bloque la création sans écriture.
- `source` : `CUSTOM`, `GYMTRACK` ou `IMPORTED`.

La recherche instantanée dans `src/features/training/exerciseSearch.ts` compare la requête au nom et à tous les alias, combinée aux filtres muscle, équipement, favoris, récents, type de suivi et personnalisés. Le filtre Personnalisés exclut désormais les entrées `GYMTRACK` (`source !== 'GYMTRACK'`) tout en conservant les exercices `CUSTOM`, `IMPORTED` et les anciennes définitions personnelles sans champ `source`.

La fiche d’exercice (`ExerciseDetails`) affiche la provenance localisée en FR/EN et la liste des alias. Le formulaire de création (`ExercisePicker`) propose un champ alias validé dont le brouillon est remis à zéro après création.

## Installation atomique et idempotente

`src/services/exerciseCatalog.ts` est appelé au démarrage dans `src/services/bootstrap.ts`. Dans une transaction SQLite unique par propriétaire, `installExerciseCatalog` :

- vérifie le reçu local `exercise_catalog:<ownerId>:v1` dans `local_settings` ; s’il existe et contient exactement les 11 UUID attendus, il retourne ces identités sans réécriture ni nouvelle outbox ;
- sinon, crée les 11 exercices du catalogue (avec leurs événements outbox) puis enregistre le reçu dans la même transaction.

Un échec avant validation annule l’ensemble des définitions et de l’outbox ; un démarrage suivant réessaie proprement. Les appels concurrents, redémarrages et réouvertures de base ne créent aucun doublon et laissent intacts les exercices personnels existants, même homonymes, ainsi que l’historique. Un reçu corrompu déclenche une erreur explicite sans être écrasé silencieusement ni provoquer de réinstallation en double.

## Partage portable v3 et stockage

Le format portable de routine (`src/features/routines/model.ts` et `src/services/routineSharing.ts`) passe en version 3 pour transporter les champs facultatifs `aliases` et `source` dans les définitions exportées, sans identifiants privés ni médias. Les imports v1 et v2 restent pris en charge ; les métadonnées propres à v3 sont refusées dans un document déclaré v2. À l’import, chaque exercice reçoit un nouvel UUID et la provenance explicite `IMPORTED`.

SQLite reste en v8 : aucune migration supplémentaire ni réécriture des payloads ou opérations outbox antérieurs. Côté PostgreSQL, la neuvième migration (`supabase/migrations/202609120001_exercise_catalog.sql`) ajoute la fonction immuable `public.valid_exercise_aliases(jsonb)` et la contrainte `exercise_catalog_metadata` sur `public.exercises` pour vérifier `aliases` et `source` lorsqu’ils sont présents, tout en acceptant les anciens payloads et en conservant la RLS propriétaire et la RPC idempotente.

## Validation et limites

325 tests passent dans 41 fichiers, dont 10 nouveaux pour cette tranche (`tests/exercise-catalog.test.ts`, `tests/exercise-catalog-ui.test.tsx` et `tests/postgres.test.ts`). Les tests couvrent le catalogue des 11 exercices et 7 types, l’installation atomique/idempotente et la reprise SQLite, le rollback et le reçu corrompu, la normalisation/validation des alias, la recherche et le filtre Personnalisés, le partage v3 avec compatibilité v1/v2, les parcours UI hors ligne FR/EN et la neuvième migration PostgreSQL avec RLS sous PGlite. Les exports Hermes Android et iOS réussissent ; aucune dépendance supplémentaire.

Limites explicites : le catalogue initial comprend 11 définitions textuelles sans photos ni vidéos intégrées (l’utilisateur peut joindre ses médias locaux via §18). Les tests d’interface utilisent des hôtes React Native simulés ; le rendu et l’accessibilité sur téléphone restent à vérifier. La contrainte PostgreSQL est vérifiée sous PGlite embarqué ; la synchronisation cloud réelle et le déploiement distant restent à activer.
