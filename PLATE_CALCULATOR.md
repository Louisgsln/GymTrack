# Calculateur de disques — lot 12

Training → Calculateur de disques ouvre l’outil avant ou pendant une séance. Saisir la charge totale cible, le poids de la barre et les disques disponibles, puis Calculer les deux côtés. Le résultat indique séparément gauche et droite, du plus lourd au plus léger. Le calcul et sa configuration fonctionnent hors ligne et ne modifient aucune série, séance ou échéance de repos.

## Entrées et inventaire

La cible comprend la barre et les disques des deux côtés. Les accessoires ne sont pas ajoutés automatiquement : la valeur de barre saisie doit inclure les masses fixes que l’utilisateur souhaite compter. Barre et cible acceptent zéro. Chaque ligne de disque exige un poids positif et une quantité entière **totale pour les deux côtés réunis**, éventuellement zéro.

Les limites explicites sont 24 lignes, 200 disques au total, poids de 0 à 2 000 dans l’unité choisie et trois décimales maximum. Virgule et point décimal sont acceptés. Les saisies incomplètes, négatives, exponentielles, non finies ou hors limites désactivent calcul et sauvegarde. Aucune précision excédentaire n’est tronquée silencieusement.

Les lignes de même poids sont regroupées avant de former les paires : trois disques de 6 plus un autre disque de 6 donnent deux paires. Une quantité impaire laisse un disque inutilisé. Les côtés sont toujours identiques ; deux disques de masses différentes ne forment pas une paire.

Les inventaires kg et lb sont indépendants. L’unité initiale suit la préférence du profil, puis les boutons du calculateur changent de configuration sans conversion ni réinterprétation des chiffres. Les brouillons des deux unités sont conservés pendant l’ouverture de l’outil. Le changement de langue traduit l’interface et les nombres, sans changer les poids. Aucun jeu de disques disponible n’est supposé par défaut.

## Calcul exact et cible impossible

Les masses sont représentées en millièmes entiers de l’unité choisie. Chaque choix représente une paire de disques identiques. Le moteur résout un problème de combinaison avec quantités limitées : il maximise d’abord la charge réalisable sans dépasser la cible, puis minimise le nombre total de disques pour cette charge.

Le calcul ne se limite pas à prendre les plus gros disques. Pour une cible de 24, une barre de 0 et un inventaire de deux disques de 9 plus quatre de 6, il trouve deux disques de 6 par côté. Le choix glouton de 9 aurait manqué cette solution.

| Résultat                                    | Affichage                                                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Cible réalisable                            | Charge exacte, nombre total de disques et configuration identique de chaque côté                                   |
| Cible non réalisable, au-dessus de la barre | Meilleure charge inférieure, écart explicite sous la cible et configuration correspondante ; aucune fausse égalité |
| Cible égale à la barre                      | Configuration exacte sans disque                                                                                   |
| Cible sous la barre                         | Aucune configuration possible ; aucun montage supérieur à la cible n’est proposé                                   |

Le moteur ne propose pas de charge supérieure ni d’application automatique à une série. Plusieurs combinaisons de même charge et même nombre de disques sont départagées de façon déterministe, indépendamment de l’ordre de saisie. L’affichage les ordonne du plus lourd au plus léger ; le choix n’est pas présenté comme une préférence d’équipement.

La programmation dynamique utilise le PGCD des masses des paires pour réduire sa capacité. Une file monotone traite chaque poids en temps linéaire par rapport à cette capacité, sans boucle multipliée par la quantité disponible. La reconstruction conserve les choix bornés par inventaire. La capacité est au plus un million d’états, et le nombre de paires au plus cent. Ces bornes limitent le coût des saisies inhabituelles sans remplacer une solution exacte par une heuristique.

## Configuration locale et erreurs

Enregistrer cette configuration conserve cible, barre et inventaire pour l’unité courante. Les brouillons non enregistrés sont perdus à la fermeture, ce qui est indiqué dans l’interface. Une modification d’entrée, de ligne ou d’unité retire immédiatement le résultat précédent pour éviter de l’associer à une nouvelle saisie.

`PlateCalculatorService` enregistre un document validé `{ version: 1, configuration }` dans `local_settings`, sous `plate-calculator:<owner UUID>:<unit>`. La transaction ne touche aucune entité synchronisable et n’ajoute pas d’outbox. Chaque propriétaire et unité possède sa propre configuration ; aucune migration de table n’est nécessaire. Une version inconnue, un document corrompu ou une unité incohérente est refusé sans remise à zéro automatique.

Les échecs de lecture proposent Réessayer. Un échec d’écriture conserve le brouillon, n’affiche aucun succès et permet de réessayer la sauvegarde. Pendant l’écriture, les champs et le changement d’unité sont désactivés ; un verrou empêche les doubles appuis de lancer deux sauvegardes. Le formulaire de séance reste monté derrière la fenêtre du calculateur, y compris ses états de validation.

## Validation et limites

Les tests vérifient solutions exactes non gloutonnes, minimum de disques, inventaire limité/impair/dupliqué, barre seule, cible impossible, millièmes et unités. Une recherche exhaustive indépendante compare 300 inventaires déterministes ; un cas dense atteint les bornes de poids et précision. Persistance après réouverture SQLite, propriétaires, versions, corruption et rollback d’écriture sont également vérifiés.

Les tests UI couvrent les deux côtés, saisie française, résultats périmés retirés, indépendance kg/lb, sauvegarde/reprise, langue, erreurs/retry, verrou de double sauvegarde et conservation d’une séance active avec une saisie invalide. Voir [TESTING.md](TESTING.md). Les composants natifs sont simulés : rendu tactile et lecteurs d’écran sur téléphone restent à vérifier. Aucun transfert cloud des configurations ou calculateur d’échauffement n’est ajouté par ce lot.
