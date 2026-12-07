# Bilan de fin de séance — lot 14

§29 est livré localement. Training → Terminer ouvre une revue de la séance active. Elle présente durée, séries validées, exercices réalisés, volume, records provisoires et muscles, avec titre, notes, confidentialité et calories facultatives modifiables avant la sauvegarde finale. Photos et vidéos peuvent être sélectionnées, consultées, légendées et retirées depuis ce bilan par le parcours médias existant.

## Règles du bilan

La durée est figée à l’ouverture du bilan, à la seconde, jusqu’à sa validation. Le temps passé à éditer les notes ou choisir un média n’allonge donc pas la durée revue. Revenir à la séance puis rouvrir le bilan reprend une nouvelle heure de fin. Si l’horloge devient antérieure au début, l’opération est refusée au lieu d’enregistrer une durée négative.

Les séries comptées sont validées, non supprimées, appartenant à cette séance et au propriétaire, avec une date de validation au plus égale à l’heure de fin. Les échauffements comptent dans les séries. Les séries non validées restent stockées mais sont exclues des métriques et signalées dans le bilan. Une séance vide peut être terminée avec des totaux nuls.

Les exercices sont les identités distinctes ayant au moins une série validée ; plusieurs occurrences d’un même exercice ne gonflent pas ce nombre. Le volume additionne charge kg × répétitions pour WEIGHT_REPS hors WARMUP uniquement. Un bilan comportant d’autres types de suivi affiche un volume partiel ; aucune charge corporelle, durée, distance ou assistance n’est transformée en tonnage. Les sept types de suivi conservent leurs séries et exercices réalisés.

Les muscles principaux et secondaires des séries de travail validées sont réunis sans doublon après normalisation Unicode, casse et espaces. Les PR reprennent le moteur existant et ses règles par type d’exercice, sans créer d’agrégat supplémentaire. L’historique reprend cette projection pour le volume, les exercices et les muscles, et affiche les métadonnées enregistrées.

Les calories sont une **saisie manuelle facultative** entre 0 et 100 000 kcal. Vide signifie inconnu (`null`), distinct de zéro. Le formulaire accepte virgule ou point et trois décimales maximum. Aucun calcul de dépense énergétique ni ajustement du budget alimentaire n’est effectué. Le choix PRIVATE/FRIENDS/PUBLIC est enregistré comme préférence ; les politiques RLS restent limitées au propriétaire et ce parcours ne publie rien.

## Revue et sauvegarde

`WorkoutSummaryService.review` lit un snapshot cohérent sans modifier les entités ni leur outbox. Les champs du formulaire restent des brouillons jusqu’à la confirmation. Le retour à la séance les abandonne, comme annoncé à l’écran ; les séries et médias déjà enregistrés restent durables. La séance reste montée pendant la revue.

La validation relit les révisions des séances, exercices, occurrences et séries du propriétaire, historique compris puisque les records en dépendent. Si une source a changé, il faut actualiser et revoir le bilan ; les champs saisis sont conservés. Une séance supprimée, abandonnée ou déjà fermée ne peut pas être finalisée par un nouvel aperçu. L’heure de fin proposée est aussi vérifiée.

Le titre, les notes, la confidentialité, les calories, le statut FINISHED, l’heure de fin et l’arrêt du repos sont sauvegardés ensemble, avec une seule opération d’outbox et un reçu local. Une panne d’écriture annule toute la transaction. Le reçu `workout-finalized:<owner UUID>:<request UUID>` contient la soumission exacte et rend les réessais idempotents, y compris après redémarrage ou perte de réponse après commit. Réutiliser son identité avec un contenu différent est refusé ; aucun compactage automatique des reçus n’est introduit.

Un verrou empêche les doubles appuis. Pendant la sauvegarde, les champs, médias et fermeture sont désactivés. Après une erreur de sauvegarde, les valeurs soumises restent figées pour un réessai identique ; revenir permet de rouvrir un formulaire. Une sélection ou écriture de média en cours bloque également la finalisation et le retour. Les erreurs de lecture proposent un réessai.

## Médias avant clôture

Les séances actives et terminées acceptent désormais les médias ; les séances abandonnées sont refusées. Les fichiers suivent le journal et les garanties de reprise de [WORKOUT_MEDIA.md](WORKOUT_MEDIA.md), indépendamment des brouillons de titre/notes du bilan. Fermer le bilan garde les médias importés. Terminer la séance garde leurs identités et copies privées.

Abandonner la séance écrit les tombstones de ses pièces jointes dans la même transaction que l’abandon. Le nettoyage existant retire leurs copies privées au démarrage ou à la prochaine opération de nettoyage, sans toucher aux originaux de la photothèque. Une importation en cours qui rencontre une séance abandonnée est annulée et sa copie STAGED nettoyée. La confirmation d’abandon annonce cette suppression.

## Schéma et validation

`Workout.caloriesKcal` est optionnel et nullable pour lire les anciennes données sans inventer une valeur. SQLite v7 ajoute des triggers de validation à l’insertion et à la modification. La migration PostgreSQL `202609090001_workout_summary.sql` ajoute la contrainte équivalente. Aucune réécriture des anciens payloads, révisions, opérations en attente ou reçus ; aucun nouveau package.

223 tests passent, dont les calculs multi-tracking, les transactions SQLite, la migration depuis v6, la reprise, les médias actifs/abandonnés, les parcours UI hors ligne et les contraintes/RPC/RLS PostgreSQL embarquées. Exports Hermes Android/iOS réussis. Les composants natifs sont simulés dans les tests : clavier, gestes, permissions, codecs et rendu sur appareil restent à vérifier. Le transport Supabase réel et le partage social restent désactivés.
