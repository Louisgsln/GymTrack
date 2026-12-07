# Minuteur de repos — lot 17

§25 est livré pour le parcours local. La séance active affiche toujours le minuteur, les préréglages 30, 45, 60, 90, 120, 180 et 300 secondes, un champ personnalisé et Démarrer ce repos. La durée personnalisée est un entier de 1 à 3 600 secondes. +15 peut démarrer un repos court ; -15 ramène à zéro sans échéance négative ; Skip arrête le repos. L’allongement est plafonné à une heure restante.

Le dernier réglage manuel est conservé par propriétaire sur l’appareil. Il démarre le repos actuel ; les prochains repos automatiques gardent la priorité existante : repos de routine/occurrence, défaut d’exercice, ou repos de groupe après complétion du tour. Aucun modèle n’est modifié par ce panneau.

## Échéance durable et commandes

`workouts.restEndsAt` demeure la source de vérité. L’affichage calcule la différence entre l’échéance UTC et l’instant courant, arrondie à la seconde supérieure et bornée à zéro. Le rafraîchissement visuel se fait chaque seconde et immédiatement au retour au premier plan. Aucun compteur JavaScript ne doit continuer à tourner en arrière-plan pour conserver le temps restant.

`RestTimerService` enregistre la nouvelle échéance, l’outbox, le dernier réglage lors d’un démarrage et le reçu de commande dans la même transaction. Les boutons et champs sont verrouillés pendant une commande ; un échec conserve la soumission pour le réessai du panneau Training. Réessayer après perte de réponse ne recommence pas le compte à rebours et n’ajoute pas encore 15 secondes. Une commande différente avec le même UUID est refusée. Un ancien reçu ne redémarre pas un repos après clôture de la séance.

Les données utilisent les tables existantes : SQLite reste en v8. `local_settings` conserve `{ version: 1, seconds, notifications }` sous `rest-timer:<owner>` et la soumission validée sous `rest-command:<owner>:<request UUID>`. Les réglages et reçus sont locaux, sans purge automatique ; seule l’échéance du workout rejoint l’outbox. Une corruption des réglages est signalée sans les effacer.

## Notification locale

L’utilisateur active explicitement les notifications dans le panneau. Le système peut demander une permission ; un refus n’empêche pas d’utiliser le minuteur. L’interface distingue désactivation, autorisation, programmation, refus et erreur. Après modification des autorisations dans les réglages du téléphone, Revérifier relit leur état. Désactiver retire la notification de repos en attente.

`RestNotifications` compare l’échéance durable à l’inventaire des notifications du système. Le service programme une notification à date absolue, avec un identifiant stable contenant propriétaire, séance, échéance et langue. Il retire les anciennes notifications de repos et conserve les notifications des autres fonctions. La notification affiche seulement un message générique de fin de repos en FR/EN, sans nom de séance, exercice ou mesures personnelles.

`observeDatabase` déclenche la réconciliation après les écritures validées ; lectures et transactions annulées ne déclenchent rien. Ainsi, complétion d’une série, fin de tour, changement des groupes, Skip, abandon et bilan final passent par la même observation. Les demandes rapprochées sont regroupées et sérialisées : une écriture survenant pendant un appel natif provoque une nouvelle lecture de l’état courant. La notification est également vérifiée au démarrage, aux transitions d’état de l’app et après changement de langue.

Une erreur native n’annule pas la transaction Training. Son état reste visible et la réconciliation peut être réessayée. L’identifiant stable et l’inventaire système permettent de retrouver une programmation réussie dont la réponse a été perdue. Au redémarrage, une notification future manquante peut être reconstruite ; une échéance déjà passée n’est jamais reprogrammée comme une nouvelle alerte immédiate. En premier plan, le gestionnaire vérifie encore le réglage et l’échéance courante avant de présenter la notification.

## Intégration native et limites

`expo-notifications` est aligné sur Expo SDK 57, avec le plugin de configuration et un canal Android privé, sonore, d’importance haute. La permission Android `SCHEDULE_EXACT_ALARM` est déclarée pour les builds propres à l’application. Les réglages système, permissions, modes économie d’énergie et politiques du fabricant peuvent limiter la précision ou la présentation. Les notifications locales restent disponibles dans Expo Go ; les changements de manifeste nécessitent un nouveau build pour les clients de développement existants. Voir la [documentation Expo SDK 57](https://docs.expo.dev/versions/v57.0.0/sdk/notifications/).

La base SQLite et le planificateur du système ne partagent pas de transaction : une interruption entre leur mise à jour est réparée à la prochaine réconciliation. Une alerte peut manquer si le processus s’arrête avant sa programmation ; aucune garantie de livraison à la seconde sur appareil n’est revendiquée. Les paramètres restent locaux et aucun token push, serveur de notifications, tâche de fond JavaScript ou migration distante n’est ajouté.

La validation automatisée couvre les moteurs, SQLite réel, reprises, erreurs natives simulées, courses entre programmation et clôture, parcours UI hors ligne et RPC/RLS PostgreSQL embarquées. La livraison réelle écran verrouillé, les permissions Android/iOS, les alarmes exactes et le rendu sur téléphone restent à vérifier. Voir [TESTING.md](TESTING.md).
