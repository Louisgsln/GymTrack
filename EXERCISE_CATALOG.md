# Bibliothèque d’exercices Cime

## Démonstrations 3D

Les 924 mouvements intégrés disposent chacun d’une [animation originale Cime](scripts/orbit_animation/README.md). Le mannequin articulé apparaît sur fond Nuit. La couleur Glacier repère le groupe musculaire principal indiqué dans la fiche. Pour les mouvements qui le permettent, deux angles montrent simultanément la même répétition.

L’application embarque les vidéos muettes MP4 H.264 de 640 × 360 pixels à 24 images/s, leurs affiches JPEG de 480 × 270 pixels et les miniatures JPEG de 192 × 168 pixels. Les GIF de 512 × 288 pixels à 24 images/s en moyenne sont disponibles séparément dans la galerie hors ligne. Les mouvements conservent leurs noms canoniques et leurs identifiants, y compris les neuf démonstrations avec haltères désormais produites par `arm_studio.py`.

## Machines de musculation

Les 919 positions existantes sont conservées. Les cinq nouvelles définitions bilingues de `src/data/machineMovements.ts` sont ajoutées à la fin du catalogue. Elles utilisent le suivi en charge et répétitions.

Dans « Ajouter un exercice », le filtre « Marques » donne accès à 45 mouvements associés à 101 références ou noms de machines. La recherche reconnaît aussi les noms de marques et les références directement, par exemple « gym80 4353N », « Hammer Strength Low Row » et « Technogym MG80 ». Les correspondances de `src/data/machineModels.ts` sont lues localement à la recherche. Elles ne créent aucune copie de la fiche en base. Les favoris, la sélection et l’historique sont communs aux modèles d’un même mouvement. Les exercices personnels et importés conservent leur identité.

Une différence de marque ou de nom commercial suffit pour ajouter une référence. Une nouvelle fiche exige une différence de geste, de trajectoire ou d’appui. Ainsi, les variantes debout et assise de l’abduction sont distinctes. La géométrie des machines et les réglages peuvent varier.

La recherche accepte les codes Hammer Strength avec ou sans tiret ou espace. Les noms allemands comme « Linear Rudermaschine » et « Seithebemaschine » renvoient à leur modèle gym80. Les modèles [4340](https://gym80.de/en/product/4340/), [4382](https://gym80.de/en/product/4382/) et [IL-HR](https://www.lifefitness.com/en-us/catalog/strength-training/plate-loaded/plate-loaded-iso-lateral-high-row) partagent une fiche de tirage haut. Le [Booty Booster 4352](https://gym80.de/en/product/4352/) et le Glute Drive PL-GLD partagent celle du hip thrust à la machine.

| Nouvelle variante                  | Modèle de référence                                                                                                                   | Différence de mouvement                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Rowing linéaire debout             | [gym80 4383](https://gym80.de/en/product/4383/)                                                                                       | Buste incliné en appui et chariot linéaire                      |
| Écarté incliné à la machine        | [gym80 4341](https://gym80.de/en/product/4341/)                                                                                       | Dossier incliné et deux bras indépendants                       |
| Développé à la machine prise large | [Hammer Strength IL-WC](https://www.lifefitness.com/en-us/catalog/strength-training/plate-loaded/plate-loaded-iso-lateral-wide-chest) | Prise large et poussée convergente légèrement descendante       |
| Élévations latérales debout        | [gym80 4385](https://gym80.de/en/product/4385/)                                                                                       | Position debout sur plateforme et sangles                       |
| Abduction de hanches 3D            | [gym80 4384](https://gym80.de/en/product/4384/)                                                                                       | Dossier incliné et trajectoire des coussins sur plusieurs plans |

Les clubs [Fitness Park Amiens Centre](https://www.fitnesspark.fr/club/amiens/) et [Montgeron](https://www.fitnesspark.fr/club/montgeron/) indiquent les trois marques. La sélection couvre des modèles représentatifs de ces marques, sans inventaire garanti par club.

| Fabricant       | Catalogues et modèles consultés                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| gym80           | [Catalogue](https://gym80.de/en/all-products/), [Glute Kraft](https://gym80.de/en/glute-kraft/), [Pendulum Squat 4353N](https://gym80.de/en/product/4353n/), [Low Row 4319](https://gym80.de/en/product/4319/)                                                                                                                                                                                                   |
| Hammer Strength | [Gamme](https://www.lifefitness.com/en-us/brands/hammer-strength), [V-Squat](https://shop.lifefitness.com/products/hammer-strength-plate-loaded-v-squat), [Front Lat Pulldown](https://www.lifefitness.com/en-us/catalog/strength-training/plate-loaded/plate-loaded-iso-lateral-front-lat-pulldown), [Pullover](https://www.lifefitness.com/en-us/catalog/strength-training/plate-loaded/plate-loaded-pullover) |
| Technogym       | [Pure Strength](https://www.technogym.com/en-US/category/pure-strength/), [Selection 900](https://www.technogym.com/en-US/category/selection-900/), [Rear Kick](https://www.technogym.com/en-INT/product/pure-strength-rear-kick_MG40.html), [Rotary Torso](https://www.technogym.com/en-INT/product/selection-900-rotary-torso_MNYP.html)                                                                       |

## Périmètre du lot initial

Les sections suivantes décrivent le lot 20 à sa livraison, avant l’extension du catalogue et l’ajout des démonstrations 3D.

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
