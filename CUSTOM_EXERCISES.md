# Exercices personnalisés — lot 15

§18 est livré pour les parcours locaux. Le formulaire de bibliothèque crée une définition durable avec nom, muscle principal, muscles secondaires facultatifs, équipement, type de suivi, instructions facultatives et repos par défaut. Il propose les sept types : WEIGHT_REPS, BODYWEIGHT_REPS, ASSISTED_BODYWEIGHT, WEIGHT_DURATION, DURATION, DISTANCE et DISTANCE_DURATION. Les libellés sont disponibles en français et en anglais.

Le nom accepte 120 caractères, chaque nom de muscle et l’équipement 80, les instructions 5 000. Le repos est un entier de 0 à 3 600 secondes. Les muscles secondaires utilisent la normalisation et la déduplication existantes. Une saisie invalide ne crée aucune entité.

Après création, la fiche s’ouvre pour consulter la définition et ajouter des photos ou vidéos facultatives. Elle reste accessible depuis la bibliothèque, la séance active, l’éditeur de routine et le détail d’historique. Les instructions et le repos y sont visibles ; l’édition de la définition existante n’est pas proposée dans cette tranche.

## Même moteur Training

Les exercices créés utilisent les entités et services canoniques, sans moteur parallèle. Les séries et cibles affichent uniquement les champs du type choisi et appliquent les mêmes validations, conversions, règles de complétion, repos, performances et statistiques. Le repos d’une routine prévaut sur le défaut de l’exercice. Le volume mesurable reste limité aux séries WEIGHT_REPS de travail validées ; aucune masse corporelle ou charge d’assistance n’est inventée.

Les routines et séances locales référencent la même identité d’exercice. Le partage portable conserve la définition, les instructions, le type et le repos ; il ne transporte ni pièces jointes, ni fichiers, ni URI privés. L’import portable crée une nouvelle définition sans médias. Voir [ROUTINES.md](ROUTINES.md) et [TRAINING_CALCULATIONS.md](TRAINING_CALCULATIONS.md).

Le formulaire alloue un UUID stable avant soumission et conserve les champs soumis pendant un échec. Réessayer une création déjà enregistrée avec la même définition retourne l’entité existante sans nouvelle outbox. Réutiliser cet UUID avec une définition différente provoque un conflit. Une nouvelle création volontaire alloue un autre UUID, même si son nom est identique.

## Médias propres à l’exercice

Les photos et vidéos se rattachent à la définition après son enregistrement durable. Consultation hors ligne, légende, suppression confirmée, erreurs et réessais utilisent les mêmes composants que les médias de séance. Une sélection en cours bloque la fermeture de la fiche.

`MediaService` centralise le cycle d’import et de récupération derrière les services typés `WorkoutMediaService` et `ExerciseMediaService`. Leur file d’opérations est commune, afin de sérialiser aussi le sélecteur natif. Les fichiers sont séparés dans `Paths.document/exercise-media/<owner UUID>/<media UUID>.<extension>` et `Paths.document/workout-media/...`. Supprimer un média d’exercice ou abandonner une séance n’efface pas les fichiers de l’autre catégorie ; les originaux sont conservés.

Les limites existantes s’appliquent : 20 Mio par image, 100 Mio par vidéo, types et signatures autorisés, contrôle de l’en-tête et de la taille avant et après copie. Le journal SQLite v8 `exercise_media_files` conserve STAGED avant copie, puis READY avec les métadonnées et l’outbox dans une même transaction. DELETE_PENDING permet de reprendre un nettoyage interrompu. Les marqueurs de sélection sont distincts ; les anciens marqueurs de séance restent compatibles. La récupération du résultat Android est idempotente.

`exercise_media` porte la relation exercice/propriétaire et les métadonnées validées. La huitième migration PostgreSQL ajoute sa FK composite, ses contraintes, la RLS propriétaire et son traitement par la RPC idempotente. Aucun chemin privé, nom source ou binaire ne rejoint l’outbox ; le journal de fichiers reste local. La copie peut conserver les métadonnées intégrées au fichier source, comme décrit dans [WORKOUT_MEDIA.md](WORKOUT_MEDIA.md).

## Validation et limites

248 tests passent dans 30 fichiers, dont 25 nouveaux pour cette tranche. Les parcours couvrent les sept types jusqu’à la complétion et au partage de routine, la création sans doublon après perte de réponse, les médias indépendants, les pannes et reprises SQLite, les adaptateurs natifs avec doublures et la RPC/RLS dans PostgreSQL embarqué. Les exports Hermes Android/iOS réussissent ; voir [TESTING.md](TESTING.md).

Aucune dépendance supplémentaire. Le lot 16 complète le sélecteur §19 : voir [EXERCISE_PICKER.md](EXERCISE_PICKER.md). La bibliothèque native préremplie §15 reste partielle. Les permissions, codecs et interruptions Android sur téléphone restent à vérifier. Le transport cloud, les buckets et la synchronisation binaire ne sont pas activés ; les copies locales ne constituent pas une sauvegarde distante.
