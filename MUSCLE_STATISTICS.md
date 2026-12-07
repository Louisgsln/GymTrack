# Statistiques musculaires — lot 11

Historique → Muscles livre les mesures de §35 : séries, volume et fréquence sur 7D, 30D, 3M et 1Y. Les vues Rôle principal, Rôle secondaire et Tous les rôles permettent de distinguer les contributions. La recherche et la pagination par douze muscles restent disponibles hors ligne ; les libellés et nombres suivent FR/EN, le volume kg/lb.

## Séries admissibles et périodes

La lecture utilise le snapshot transactionnel Training et les mêmes contrôles de propriétaire, de relations et d’instants que les statistiques d’entraînement. Les séances doivent être terminées et non futures. Seules les séries validées non supprimées, dont la validation n’est pas future, participent. Les séries WARMUP sont exclues de **toutes** les mesures musculaires, fréquence comprise. Les sept types de suivi contribuent au comptage des séries.

Les séances sont attribuées au jour local de leur début, même si elles finissent après minuit. 7D couvre aujourd’hui et les six jours civils précédents ; 30D couvre aujourd’hui et les vingt-neuf précédents. Les deux bornes sont incluses. 3M et 1Y reprennent les mois glissants de [TRAINING_STATISTICS.md](TRAINING_STATISTICS.md), avec anniversaire borné au dernier jour du mois cible puis début le lendemain. Le calcul civil ne suppose pas une journée de 24 heures.

## Attribution aux muscles

Pour chaque série admissible, on utilise `primaryMuscle` et `secondaryMuscles` de la définition actuelle de l’exercice. Les noms sont normalisés en Unicode NFC, minuscules, espaces extérieurs retirés et espaces internes consécutifs réunis. Les accents sont conservés. Les noms vides de muscles secondaires sont ignorés ; les doublons normalisés sont retirés, ainsi que le muscle principal lorsqu’il figure aussi parmi les secondaires.

| Vue             | Séries                                                                  | Volume mesurable                                                   | Fréquence                                                       |
| --------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------- |
| Rôle principal  | Une contribution pour le muscle principal de chaque série               | Volume complet de cette série si WEIGHT_REPS                       | Séances distinctes contenant au moins une de ces séries         |
| Rôle secondaire | Une contribution pour chaque muscle secondaire distinct de chaque série | Même volume complet pour chaque muscle secondaire, si WEIGHT_REPS  | Séances distinctes contenant au moins une de ces contributions  |
| Tous les rôles  | Union des séries attribuées à ce muscle, sans doublon dans une série    | Somme des volumes attribués au muscle, sans doublon dans une série | Union des séances des deux rôles, pas somme de leurs fréquences |

Aucun coefficient de 0,5 ou autre estimation d’effort relatif n’est appliqué aux muscles secondaires. Ces chiffres décrivent les associations déclarées dans les exercices, pas une mesure physiologique. Une série peut donc contribuer à plusieurs muscles : **additionner les lignes musculaires ne donne pas le total de la séance**. Le nombre de séries de travail affiché au-dessus des rôles compte chaque série source une seule fois.

Exemple : une séance contient une série de développé (principal poitrine, secondaire triceps) et une série d’extension (principal triceps, secondaire poitrine). Chaque muscle reçoit une série principale et une secondaire, deux séries dans Tous les rôles, mais une seule séance de fréquence combinée.

Les occurrences répétées d’un exercice et les exercices différents sollicitant le même muscle contribuent chacun leurs séries ; la fréquence reste dédupliquée par UUID de séance. Les noms d’exercice ne servent pas d’identifiants. Les synonymes et traductions de noms de muscles ne sont pas fusionnés automatiquement : `chest` et `poitrine` restent distincts. Le lot 19 livre les référentiels §16–17 et les choix FR/EN ; les nouvelles valeurs reconnues sont enregistrées sous identifiants canoniques, sans fusion rétroactive des statistiques. Voir [TRAINING_TAXONOMY.md](TRAINING_TAXONOMY.md). Les changements de définitions d’exercice reconstruisent les résultats historiques ; ce lot n’ajoute pas de snapshot musculaire par séance.

## Volume et couverture

Le volume mesurable est uniquement la somme `weightKg × reps` des séries WEIGHT_REPS admissibles. Les suivis poids du corps, assistance, poids × durée et distance/durée n’inventent ni masse corporelle ni volume poids × répétitions. Ils conservent leur contribution aux séries et à la fréquence.

Chaque ligne affiche le nombre de séries couvertes par son volume, par exemple 3/5. Un volume nul avec au moins une série WEIGHT_REPS reste **0** ; sans aucune série mesurable, il est **—**. Un volume partiel n’est donc pas présenté comme couvrant toutes les séries. L’affichage en lb·rep convertit le résultat canonique en kg·rep sans écriture.

## Saisie et interface

La création d’exercice propose désormais un champ facultatif Muscles secondaires, accessible dans le sélecteur partagé des séances et routines. Virgule, point-virgule et nouvelle ligne séparent les noms. La normalisation retire doublons et muscle principal ; chaque nom doit respecter la limite existante de 80 caractères. Une saisie invalide désactive la création, sans écriture. Le champ est vidé après création réussie pour éviter de réutiliser les secondaires du précédent exercice. Le stockage et l’outbox utilisent le champ existant de l’entité exercice.

Les lignes de statistiques ayant des séries dans le rôle choisi sont classées par nombre de séries décroissant, puis par nom. Les changements de rôle, période ou recherche reviennent à la première page ; une actualisation qui réduit les résultats borne la page courante. L’absence de résultat affiche un état vide explicite, sans inventer de muscles non entraînés.

Actualiser relit la requête Training partagée. L’horloge est réévaluée chaque minute et au retour au premier plan. Une erreur de lecture signale que les résultats précédents peuvent être anciens et propose Réessayer. Les changements de période, langue, unité et rôle n’écrivent ni données ni outbox et n’effacent aucune séance.

## Validation et limites

Tests de doublons et Unicode, deux rôles dans la même séance, fréquence distincte, sept types de suivi, volume partiel/zéro/inconnu, exclusions et propriétaires. Les périodes inclusives, années bissextiles et transitions d’heure d’été/hiver sont vérifiées, ainsi que la réouverture SQLite et la reconstruction après correction.

Les tests UI couvrent les quatre périodes, rôles, recherche, pagination, FR/EN et kg/lb, erreurs/retry, actualisation, retour au premier plan et création d’exercice avec secondaires. Voir [TESTING.md](TESTING.md). Aucune dépendance, table ou migration supplémentaire. Le rendu, le toucher et les lecteurs d’écran sur téléphone restent à vérifier ; les agrégats serveur et la cartographie corporelle restent distincts. Le lot 19 complète les référentiels, traduit les identifiants connus à l’affichage et permet leur recherche en FR/EN.
