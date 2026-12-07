# Statistiques d’entraînement — lot 10

Historique → Statistiques affiche le tableau de bord et les mesures par exercice de §34. Tout fonctionne depuis les données SQLite du propriétaire local, sans réseau ni nouvelle écriture. Les boutons 1M, 3M, 6M, 1Y et ALL pilotent les chiffres et les graphes hebdomadaires. Les statistiques par muscle (§35) et les agrégats matérialisés (§234) restent distincts.

## Périodes et source

Les séances doivent être terminées, avec un début et une fin non futurs à l’instant de lecture. Elles sont classées au **jour local de début**, comme l’historique : une séance traversant minuit reste dans sa journée de départ. Le temps est la différence réelle fin − début en secondes, repos compris, bornée à zéro si l’horloge a reculé. Les journées de changement d’heure ne sont pas supposées durer 24 heures.

Les périodes en mois sont glissantes jusqu’au jour courant inclus. On recule de 1/3/6/12 mois en bornant le jour au dernier jour du mois cible, puis on commence le lendemain : au 8 septembre, 1M commence le 9 août ; au 31 mars 2024, 1M commence le 1er mars. ALL commence à la première séance admissible ; sans historique, la période se réduit à aujourd’hui.

Les semaines vont du lundi au dimanche. Les semaines vides sont conservées. La première et la dernière sont limitées aux bornes de la période ; chacune compte pour une semaine dans les moyennes affichées. Les libellés indiquent le dénominateur, y compris ces semaines partielles. Les calculs de jours civils utilisent UTC uniquement pour l’arithmétique après conversion des instants dans le fuseau local. Changer de fuseau peut déplacer un entraînement dans un autre jour/semaine sans réécrire sa date.

`buildStatistics` reçoit la lecture transactionnelle de `TrainingService.state()`, qui expose désormais son propriétaire. La projection contrôle les propriétaires et les relations séance → occurrence → série → exercice. Les séances actives/abandonnées, séries supprimées, non validées ou dont la validation est future sont exclues. Les choix d’affichage et de langue/unité ne produisent pas d’outbox. Les valeurs se reconstruisent après correction ou réouverture de SQLite.

## Tableau de bord

| Mesure                | Règle                                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Séances par semaine   | Nombre de séances terminées, même sans série validée ; moyenne = total / semaines couvertes                           |
| Séries par semaine    | Séries validées non supprimées de tous les types de suivi, échauffements compris ; moyenne sur les mêmes semaines     |
| Volume                | Somme kg × répétitions des séries WEIGHT_REPS validées hors WARMUP                                                    |
| Temps d’entraînement  | Somme des durées des séances, affichée en minutes ; des séances qui se chevaucheraient garderaient chacune leur durée |
| Semaines consécutives | Au moins une séance terminée rend une semaine active ; plusieurs séances dans cette semaine ne l’allongent pas        |

La continuité actuelle utilise tout l’historique, indépendamment de la période du graphe. Si la semaine courante n’a pas encore de séance, la continuité de la semaine précédente reste affichée ; une semaine entièrement manquée la remet à zéro. Les barres montrent la continuité atteinte dans chaque semaine active, zéro dans les semaines sans séance. Ce contexte inclut les semaines antérieures à la période et l’activité de la première semaine civile entière, même si son intervalle affiché est partiel. Aucun changement de continuité n’efface des données.

## Par exercice

Le rapprochement utilise l’UUID, jamais le nom. Toutes les occurrences du même exercice dans une séance sont réunies. La recherche affiche les exercices ayant au moins une série validée dans l’historique admissible, même si cette série est hors de la période choisie. La sélection conserve son identité pendant les changements de période et de langue ; si l’exercice disparaît des données, le premier exercice disponible devient la sélection.

| Mesure          | Types et calcul                                                                                          |
| --------------- | -------------------------------------------------------------------------------------------------------- |
| Charge maximale | Maximum de charge pour WEIGHT_REPS et WEIGHT_DURATION, hors WARMUP                                       |
| 1RM estimé      | Meilleure estimation Epley pour WEIGHT_REPS, hors WARMUP ; une répétition conserve la charge réalisée    |
| Volume          | Somme kg × répétitions pour WEIGHT_REPS, hors WARMUP                                                     |
| Répétitions     | Total pour WEIGHT_REPS, BODYWEIGHT_REPS et ASSISTED_BODYWEIGHT, hors WARMUP                              |
| Fréquence       | Nombre de séances distinctes avec au moins une série validée, échauffements compris, pour tous les types |

Aucune masse corporelle n’est inventée et l’assistance n’est pas traitée comme une charge soulevée. Une mesure non applicable apparaît « — ». Un maximum sans série admissible reste également indisponible ; les sommes applicables et fréquences sans activité valent zéro. L’estimation Epley reprend [TRAINING_CALCULATIONS.md](TRAINING_CALCULATIONS.md) et ne constitue pas une charge réellement réalisée. Le maximum poids × durée ajouté ici ne modifie pas les cinq catégories de PR du lot 3.

## Graphes et actualisation

Les barres horizontales représentent les valeurs de chaque semaine, avec dates et valeur exacte accessibles en texte. L’échelle part de zéro et reste commune à toute la période, y compris lors de la pagination. Douze semaines sont rendues à la fois, initialement les plus récentes, avec navigation vers les anciennes. Le changement de métrique/période/exercice revient aux semaines récentes. Pour un maximum hebdomadaire, on retient le maximum de ses séries ; les volumes, répétitions et fréquences hebdomadaires sont additionnés.

L’affichage convertit kg en lb, y compris le volume en lb·rep, sans modifier les valeurs canoniques. Les libellés, dates et nombres sont français/anglais. Actualiser relit les données ; les invalidations Training réutilisent la même requête. L’horloge est réévaluée chaque minute et au retour au premier plan pour les périodes et la continuité. Une erreur de lecture affiche Réessayer et avertit que les données déjà visibles peuvent être anciennes.

## Validation et limites

Les tests couvrent les frontières de périodes, années bissextiles, semaines partielles/vides, répétitions d’exercice, sept types de suivi, absence de métrique, continuité sur changement d’année, propriétaires et mutations. Les fuseaux Europe/Paris, America/Los_Angeles et Pacific/Kiritimati vérifient le jour de départ et les journées de 23/25 heures. Réouverture SQLite, navigation UI hors ligne, conversions, recherche, graphes, erreurs/retry et retour au premier plan sont testés. Voir [TESTING.md](TESTING.md).

Aucune migration ni dépendance supplémentaire. Les agrégats serveur, la synchronisation multi-appareils et les statistiques musculaires ne sont pas livrés par ce lot. Les composants React Native sont simulés dans les tests ; le rendu et les lecteurs d’écran sur téléphone restent à vérifier.
