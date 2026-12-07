# Historique — lots 7 à 9

La tranche couvre les vues Calendar/List et les filtres week/month/year/custom de la section §33. Les actions Répéter, Copier et Enregistrer comme routine restent accessibles dans le détail. Le lot 8 ajoute le partage textuel avec prévisualisation et options de notes/charges : voir [WORKOUT_SHARING.md](WORKOUT_SHARING.md). Le lot 9 ajoute photos, vidéos et légendes privées : voir [WORKOUT_MEDIA.md](WORKOUT_MEDIA.md). Les parcours locaux de §33 sont implémentés ; le statut DONE ne certifie pas la validation native ni la synchronisation cloud des fichiers.

## Navigation et dates

L’historique s’ouvre sur toutes les séances terminées, de la plus récente à la plus ancienne, avec 20 cartes par page. À timestamp identique, l’UUID stabilise l’ordre. Le changement de période ou de jour remet la pagination à la première page et ferme le détail. Une actualisation qui réduit les résultats ramène l’affichage à une page valide.

Les filtres Semaine, Mois et Année sélectionnent la période civile actuelle, avec navigation précédente/suivante et retour à la période actuelle. La semaine commence le lundi dans les deux langues. Les dates personnalisées utilisent AAAA-MM-JJ, avec les deux bornes incluses. Une date inexistante, un champ vide ou une plage inversée désactive Appliquer ; le dernier filtre appliqué reste visible jusqu’à validation du nouveau.

Le calendrier affiche six semaines et le nombre de séances de chaque jour dans la période appliquée. Il permet de parcourir les mois qui intersectent cette période. Les jours hors période sont désactivés. Toucher un jour filtre les cartes ; toucher à nouveau ce jour, ou Afficher toute la période, retire ce filtre. Les vues Liste et Calendrier partagent la période et le jour sélectionnés. Parcourir un mois ne modifie pas la période appliquée et retire le filtre de jour. Les commandes et jours exposent leurs libellés, sélection et désactivation aux outils d’accessibilité.

La date de classement est celle du **début de séance dans le fuseau actuel du téléphone**. Une séance terminée après minuit reste sur son jour de début. Les instants stockés restent en UTC ; les calculs calendaires utilisent des dates civiles, sans supposer qu’un jour dure 24 heures. Un changement de fuseau peut changer le jour affiché, sans modifier la séance. Les sélections de navigation restent dans l’état de l’écran et ne sont pas des préférences persistées.

## Détail et données

Les exercices et séries validées respectent leur ordre enregistré. Le détail affiche les valeurs utiles au type de suivi : répétitions, poids ou assistance, secondes et mètres ; RPE/RIR, notes, groupes et records restent visibles. Les séries non validées et supprimées sont exclues du détail des performances. Les valeurs sont formatées en FR/EN et le poids est converti pour kg/lb sans réécriture.

Les performances proviennent de la lecture transactionnelle `TrainingService.state()`. Les projections de calendrier et de filtre sont pures ; navigation, changement de langue et conversion d’unité n’écrivent ni entité ni outbox. Les erreurs de lecture affichent Réessayer, y compris si des données précédentes restent visibles. Le lot 9 lit séparément les pièces jointes via `WorkoutMediaService` et ajoute une migration SQLite/PostgreSQL ainsi que les modules Expo de sélection, fichiers et vidéo.

Les tests couvrent les frontières de semaine/mois/année, années bissextiles, fuseaux UTC−7/UTC+14, journées de 23 et 25 heures, dates inclusives, reprise d’une vraie base SQLite, isolation par propriétaire et parcours hors ligne. Les hôtes React Native sont simulés ; rendu, gestes et lecteurs d’écran sur téléphone restent à vérifier. Voir [TESTING.md](TESTING.md).
