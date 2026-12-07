# Partage de séance — lot 8

Cette tranche livre l’action share du détail d’historique (§33). Depuis une séance terminée : Détail → Partager la séance → vérifier le texte → ouvrir la feuille système et choisir une application. La préparation fonctionne hors ligne ; la destination choisie peut nécessiter du réseau.

## Contenu et options

Le texte contient le titre, la date locale de début, la durée, le nombre de séries validées, les exercices dans leur ordre, les repères de groupes, les types de séries, répétitions, durées/distances, RPE/RIR et records de répétitions. Les séries supprimées ou non validées ne sont pas exportées comme performances. Une séance vide est présentée explicitement sans série validée.

Deux options indépendantes, désactivées à chaque nouvelle ouverture, permettent d’inclure :

- Les notes de la séance et des exercices.
- Les charges/assistance, le volume et les records correspondants, selon l’unité kg/lb choisie.

Le volume partagé est la somme charge × répétitions des séries validées WEIGHT_REPS hors échauffement. Les données d’assistance, poids du corps, distance et durée n’y sont pas additionnées. Les records utilisent la projection existante, mais seules les valeurs acquises dans la séance partagée apparaissent ; les anciennes valeurs et autres séances sont exclues. Le formatage des séries est commun au détail d’historique et au partage, en FR/EN.

Le service construit les lignes explicitement : aucun identifiant interne, propriétaire, champ de confidentialité, révision, timestamp de validation, instruction d’exercice, routine ou donnée nutritionnelle n’est ajouté automatiquement. Le titre, les noms d’exercices et les notes activées sont des textes utilisateur : leur contenu reste visible dans la prévisualisation, sans tentative de censure automatique.

## Prévisualisation et confirmation

`WorkoutSharingService.export` lit un état Training cohérent, limité au propriétaire courant, puis produit uniquement le titre et le message. Une séance absente, étrangère, active ou abandonnée est refusée. Le service n’écrit aucune entité, préférence, queue, journal de partage ou fichier temporaire et ne modifie pas la confidentialité du workout.

Les options, la langue et l’unité font partie de la clé de prévisualisation. Un changement masque l’ancien texte pendant la nouvelle lecture. Une réponse tardive d’une ancienne option ne remplace pas la prévisualisation courante. En cas d’erreur, aucun bouton ne permet de partager un ancien résultat. La fermeture retire la prévisualisation du cache ; une réouverture recharge les données avec les options désactivées.

L’app transmet exactement le titre et le message prévisualisés, sans les reconstruire lors de la confirmation. Un verrou immédiat bloque le double appui ; les options et la fermeture du panneau sont désactivées pendant l’appel système. Une erreur permet une nouvelle tentative explicite et ne journalise que sa catégorie.

Le texte est limité à 50 000 unités de code JavaScript. Au-delà, l’app signale la limite et propose de retirer les notes ; aucun contenu n’est tronqué silencieusement. Une très grande séance dépassant la limite sans notes ne peut pas être partagée par ce parcours.

## Limites et validation

Une annulation iOS remontée par le système affiche Partage annulé. Le résultat Android `sharedAction` ne confirme pas une livraison ; l’app n’affiche donc aucun succès d’envoi et ne crée aucun statut de publication. Voir la [documentation React Native Share](https://reactnative.dev/docs/share.html).

Ce partage est textuel. Les médias §33 sont disponibles séparément dans le détail depuis le lot 9, sans inclusion dans le partage : voir [WORKOUT_MEDIA.md](WORKOUT_MEDIA.md). Les cartes graphiques §239, liens hébergés §240, import de performances et publications sociales restent des tranches distinctes à livrer.

Les tests couvrent le contenu, les exclusions, les options, les sept types de suivi, les propriétaires, la reprise SQLite, les lectures en échec, les réponses tardives, le double appui, l’annulation et l’erreur native. L’API Share est simulée dans les tests : le transfert effectif vers une autre application et le rendu sur téléphone restent à vérifier. Aucune migration ni dépendance supplémentaire.
