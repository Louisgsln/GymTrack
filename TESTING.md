# Validation du lot initial

Les résultats finaux sont mis à jour après exécution des commandes, pas déduits de la présence des fichiers.

## Couverture réelle

- Unitaires : kg/lb, Epley, deadline du timer, portions fractionnaires, nutriments, unités et date civile locale.
- SQLite réel : migration répétée, fermeture/réouverture de fichier, reprise de séance/séries/notes/timer, historique, rollback si outbox indisponible, écritures concurrentes, validation, isolation locale, séries dupliquées/supprimées/dévalidées, révision obsolète.
- Nutrition : snapshot 100 kcal préservé après modification de la source à 120 kcal ; totaux fractionnaires et suppression avec outbox.
- Sync : perte de réponse après commit, retry idempotent, récupération SYNCING, FIFO et conflit conservé.
- PostgreSQL embarqué PGlite : migration SQL réelle, application des payloads réels de SQLite, receipts, conflit, RLS sous authenticated, écritures directes refusées, injection de table refusée, foreign keys entre propriétaires et valeurs invalides.

Les doubles de transport existent uniquement dans `tests/`. Les migrations et repositories de production sont exécutés sans remplacement dans les tests d’intégration.

## Limites explicites

PostgreSQL embarqué simule uniquement `auth.users`, `auth.uid()` et les rôles de Supabase ; les migrations métier sont réelles. Aucun test n’a appelé un projet Supabase distant ni validé Auth, Realtime ou Storage.

Les bundles Hermes Android/iOS ont été exportés. Aucun émulateur/SDK Android, Xcode, téléphone pilotable ou Docker n’est disponible dans l’environnement constaté. Les crashs/kill et redémarrages testés concernent le fichier SQLite dans Node, pas encore le cycle de vie natif Expo ni VoiceOver/TalkBack. Les E2E des sections 205–216 restent ouverts.

CI fournie dans `.github/workflows/ci.yml` ; son exécution hébergée n’a pas encore eu lieu.

## Résultats observés — 2026-09-05

- Tests : 24 passent (7 fichiers), incluant SQLite et PostgreSQL embarqué. Le test de l’adaptateur Expo vérifie également les clés étrangères du writer et l’isolation des lectures avant commit.
- TypeScript strict : passe, aucune erreur.
- ESLint : passe, aucune erreur ni avertissement.
- Exports Android et iOS : bundles Hermes générés.
- Audit npm après correction UUID : 0 critique, 0 élevée, 8 alertes modérées transitives issues de `decode-uri-component` ≤ 0.4.2 (GHSA-vcc3-ghjq-m6fr). La version corrigée 0.5.0 est ESM et ne remplace pas directement le require CommonJS de query-string 7 ; aucun override incompatible n’a été appliqué. À résoudre avec la migration compatible de la chaîne Router avant distribution publique.
- `xcode → uuid 11.1.1` est ciblé sur l’API v4 CommonJS, conservée.

Prettier format check et `expo install --check` passent. L’arbre npm ne contient aucun conflit de dépendances directes. Le smoke test du générateur UUID xcode passe avec l’override.

## Lot 2 — routines, 2026-09-06

43 tests passent dans 9 fichiers, dont 19 nouveaux tests :

- Migration réelle SQLite v1 → v2 avec séance active et outbox conservées ; ouverture répétée des migrations.
- Création/édition/duplication/suppression de routines, réordonnancement complet des trois niveaux, permutations invalides, accès entre propriétaires, validation des valeurs.
- Fermeture/réouverture d’un fichier, démarrage atomique, impossibilité d’écraser la séance active, copies indépendantes, notes/repos/cibles conservés et rollback complet des créations/imports/suppressions en cas d’erreur.
- Conversion historique → routine et répétition/copie de séance ; remise à zéro des validations ; cibles de durée/distance.
- Partage JSON versionné sans IDs de compte/historique, validation stricte, copie indépendante et rejet des versions/contenus invalides.
- React : création/édition/démarrage à travers l’écran, revue avant partage/import, confirmation avant suppression et premier rendu/modification sans réseau. Les services, repositories, hooks et SQLite sont réels ; les hôtes React Native, navigation et feuille de partage sont des doubles de test. Ces vérifications ne sont pas des E2E sur téléphone.
- PostgreSQL embarqué : chaîne des deux migrations appliquée ; envoi de la queue routines → séance → suppressions ; conservation des références, RLS et refus des écritures directes.

TypeScript, ESLint et compatibilité Expo passent. Les bundles Hermes Android/iOS ont été générés avec les nouveaux écrans. Les dépendances de tests restent hors du bundle applicatif. L’installation npm signale toujours les 8 alertes modérées transitives déjà documentées au lot 1.

La feuille de partage native entre applications, le cycle de vie sur appareil et la connexion réelle à Supabase restent non vérifiés faute d’environnement accessible/configuré.

## Lot 3 — performances et PR, 2026-09-06

54 tests dans 10 fichiers, dont 11 nouveaux :

- `tests/performance.test.ts` : cinq métriques par exercice, cumul des occurrences, égalités et tolérance flottante, formule injectable, filtres de type/échauffement, correction/dévalidation/suppression/abandon, rang des séries et occurrences, trous non validés, séance pertinente et exclusion des séances ultérieures.
- Reconstruction chronologique indépendante de l’ordre des lignes ; correction des records suivants après changement d’une donnée source. Réouverture d’un vrai fichier SQLite, queue inchangée après lecture et isolation des propriétaires.
- `tests/routines-ui.test.tsx` couvre désormais aussi les écrans Training/History : rendu à froid hors ligne, valeurs précédentes, kg/lb sans écriture, validation et dévalidation des records provisoires, confirmation de clôture, records historiques et première référence.

Les tests UI utilisent les vrais composants/hooks/services/SQLite avec des hôtes React Native simulés. Ils ne certifient pas le rendu visuel ou l’accessibilité sur téléphone. Aucun test cloud ou mobile natif supplémentaire n’est prétendu. Les 277 sections contractuelles restent contrôlées par le test de matrice.

Formatage, ESLint et TypeScript passent. Les exports Hermes Android (1293 modules) et iOS (1269 modules) sont générés ; l’exécution du compilateur local a nécessité de sortir du sandbox Windows. Aucune dépendance supplémentaire pour ce lot.

## Lot 4 — supersets, 2026-09-06

68 tests passent dans 11 fichiers, dont 14 nouveaux :

- `tests/supersets.test.ts` : tailles 2/3/4+, ordre par tour et séries inégales, minuteur uniquement en fin de tour, dévalidation, réorganisation des blocs/membres/séries, refus des permutations incorrectes et des groupes séparés.
- Propriétaires/parents, modifications d’une séance fermée, copies avec UUID indépendants dans les deux directions, format partagé v2, import v1 et rejet des groupes invalides.
- Rollback groupe/membres/outbox, copie groupée annulée sur panne de série, groupe source incohérent refusé, suppression d’un membre de routine sans altérer la séance source, reprise d’un fichier réel et migration v2 → v3 sans réécriture des anciennes données/queue.
- `tests/postgres.test.ts` : troisième migration, outbox réelle avec création, changement de repos, copies, suppression de routine et tombstones de groupes ; idempotence, contrainte de repos, références au mauvais parent, isolation RLS et écritures directes interdites.
- `tests/routines-ui.test.tsx` : tri-set créé hors ligne à travers l’écran, mode guidé A1 → A2 → A3 → A1, repos après le tour, confirmation avant dissociation ; groupe de routine et démarrage indépendant.

Les hôtes natifs restent simulés dans les tests UI. Les tests sur téléphone, notifications OS et raccordement Supabase réel ne sont pas déclarés réalisés. Aucun ajout de dépendance pour ce lot.

Formatage, ESLint et TypeScript passent sans erreur ni avertissement de lint. Les exports Hermes Android (1297 modules) et iOS (1267 modules) sont générés avec les commandes de groupe et le mode guidé.

## Lot 5 — dossiers de routines, 2026-09-06

82 tests passent dans 12 fichiers, dont 14 nouveaux :

- `tests/routine-folders.test.ts` : classement par dossier, insertion avant une routine, suppression avec conservation des graphes/séances, duplication dans le dossier source, imports/conversions sans dossier, références étrangères et ancrages périmés refusés, rollback, déplacements concurrents et réouverture sans écriture supplémentaire.
- Migration d’une vraie base v3 contenant un payload sans `folderId` et son opération en attente ; données inchangées et lecture compatible après v4. Résolution des zones de dépôt et annulation des cibles invalides.
- `tests/routines-ui.test.tsx` : gestes natifs grant/move/release/terminate jusqu’au service SQLite, déplacement entre dossiers et insertion, réorganisation de dossiers hors ligne, annulation sans outbox, parcours par boutons, création/renommage/suppression confirmée et dossier sélectionné conservé après édition.
- `tests/postgres.test.ts` : quatrième migration et outbox réelle, déplacements puis tombstone, séance conservée, répétition idempotente, mauvais propriétaire refusé par FK, lecture RLS et écriture directe interdite.

Les mesures et hôtes React Native sont simulés dans les tests d’interface. Le geste physique, les lecteurs d’écran et le défilement natif restent non vérifiés sur appareil. Le drag vise les éléments visibles ; les boutons permettent d’atteindre les dossiers hors écran. Aucune dépendance supplémentaire pour ce lot.

Formatage, ESLint et TypeScript passent. Les exports Hermes Android (1302 modules) et iOS (1278 modules) sont générés avec l’organisation des dossiers.

## Lot 6 — programmes, 2026-09-08

94 tests passent dans 13 fichiers, dont 12 nouveaux :

- `tests/programs.test.ts` : composition avec routines répétées, ordre, édition, duplication avec références partagées, snapshots indépendants, suppression des liens, refus des mauvais propriétaires et permutations invalides.
- Rollback des copies/suppressions/démarrages, garde contre les routines vides et démarrages concurrents, réouverture SQLite et migration v4 → v5 conservant les anciennes lignes et opérations en attente.
- `tests/routines-ui.test.tsx` : parcours hors ligne création/édition/composition/réorganisation/démarrage/duplication/suppression, champs invalides et routine vide sans création de séance.
- `tests/postgres.test.ts` : cinquième migration et outbox réelle, références répétées, copies et tombstones, idempotence, FK propriétaire, isolation RLS et écritures directes interdites.

Les exports Hermes Android (1307 modules) et iOS (1283 modules) sont générés. Les hôtes natifs des tests UI restent simulés ; aucun test sur téléphone ou serveur Supabase réel n’est déclaré réalisé. Aucune dépendance supplémentaire pour ce lot.

## Compatibilité Expo Go SDK 57 — 2026-09-08

Migration incrémentale SDK 55 → 56 → 57. Expo 57.0.21, React Native 0.86.3, React/renderer 19.2.3 et TypeScript 6.0.3 sont installés. Les versions natives Reanimated 4.5.1 et Worklets 0.10.1 sont explicites pour éviter les versions transitives incompatibles avec Expo Go.

Les 94 tests dans 13 fichiers et TypeScript passent après chaque étape. Sur SDK 57, `npm run check` passe (formatage, ESLint, TypeScript, tests), Expo Doctor valide 21/21 contrôles et les exports Hermes Android (1488 modules) et iOS (1353 modules) réussissent. `npm ls --depth=0` ne signale aucune dépendance invalide. L’installation npm signale encore 3 vulnérabilités modérées transitives ; aucune correction majeure forcée n’a été appliquée.

La configuration déclare les plugins de localisation et de barre de statut. `npm run go` sélectionne explicitement Expo Go. Le serveur Metro a été démarré sur localhost, son manifeste annonce GYMTRACK et `sdkVersion: 57.0.0`, puis le serveur de vérification a été arrêté. Les schémas SQLite et les migrations métier sont inchangés. L’exécution réelle sur téléphone et les builds APK/IPA restent à vérifier.

## Lot 7 — calendrier et filtres d’historique, 2026-09-08

107 tests passent dans 15 fichiers, dont 13 nouveaux :

- `tests/history.test.ts` : validation de dates réelles, années bissextiles, semaines lundi/dimanche, frontières de mois/année, déplacements sans débordement, grille de six semaines, bornes inclusives, ordre déterministe et comptages.
- Processus Node lancés avec les fuseaux Europe/Paris, America/Los_Angeles et Pacific/Kiritimati : jours de 23/25 heures et classement de part et d’autre de minuit UTC. Réouverture d’une vraie base SQLite : début avant minuit/fin après, exclusion des séances actives/abandonnées et d’un autre propriétaire, outbox inchangée.
- `tests/history-ui.test.tsx` : filtres et navigation de périodes hors ligne, pagination réinitialisée ou bornée après rafraîchissement, calendrier partagé avec la liste, sélection/désélection des jours, dates invalides/inversées, jours hors période désactivés, états vides, reprise après erreur SQLite, actualisation et libellés FR/EN.
- Détail des sept types de suivi, durée/distance/assistance/poids du corps, RPE/RIR et kg/lb ; les changements d’affichage ne produisent aucune écriture. Les tests existants de routines, groupes, historique vers routine et records passent également.

`npm run check` passe : formatage, ESLint sans avertissement, TypeScript et tests. Exports Hermes Android (1492 modules) et iOS (1355 modules) réussis sous SDK 57. Aucune dépendance ou migration supplémentaire. Les avertissements Node SQLite expérimental et détection de module TypeScript concernent les outils de test. Les composants natifs sont simulés ; aucun test sur téléphone, lecteur d’écran ou serveur Supabase réel n’est déclaré réalisé.

## Lot 8 — partage de séance, 2026-09-08

117 tests passent dans 16 fichiers, dont 10 nouveaux :

- `tests/workout-sharing.test.ts` : notes et charges exclues par défaut, options indépendantes, FR/EN et kg/lb, identifiants et autres séances exclus, absence de mutation, snapshot conservé, rejet des propriétaires étrangers et séances actives/abandonnées.
- Ordre des groupes et séries, types de séries, exclusion des séries non validées/supprimées, records actuels sans anciennes valeurs, sept types de suivi et volume limité aux séries WEIGHT_REPS hors échauffement. Refus d’un texte trop long sans troncature et réouverture d’une vraie base SQLite sans nouvelle outbox.
- `tests/history-ui.test.tsx` : aucun appel natif avant confirmation, payload égal au texte affiché, options remises à zéro à la réouverture, confidentialité/outbox inchangées, verrou de double appui, annulation iOS, erreur/retry, logs sans données privées et texte inchangé malgré une modification du modèle après revue.
- Erreur SQLite, anciennes réponses après changement d’option et texte trop long : aucun partage de données périmées, reprise explicite possible. Les tests de détail d’historique existants couvrent également le formateur désormais partagé.

`npm run check` passe avec formatage, ESLint sans avertissement et TypeScript. Exports Hermes Android (1495 modules) et iOS (1360 modules) réussis sous SDK 57. Aucune dépendance ou migration supplémentaire. L’API native Share est simulée ; la réception réelle et le rendu sur téléphone ne sont pas déclarés vérifiés. Un résultat Android `sharedAction` ne déclenche aucun message de livraison réussie.

## Lot 9 — médias de séance, 2026-09-08

135 tests passent dans 19 fichiers, dont 18 nouveaux :

- `tests/workout-media.test.ts` : signatures/tailles réelles, images/vidéos, propriétaires, séances terminées, URI distantes refusées, légendes, originales conservées, outbox sans URI/EXIF, partage sans médias. Copie partielle, erreur d’écriture/outbox, nettoyage interrompu et repris, tombstones, fichier manquant, sélection annulée/refusée et concurrence.
- Reprise Android avec identité d’import stable, commit avant effacement du marqueur sans doublon, réouverture SQLite et conservation des opérations. Upgrade réel v5→v6 appliqué deux fois sans réécriture des séances ni de l’outbox.
- `tests/media-ui.test.tsx` : parcours hors ligne, sauvegarde explicite de légende, image en erreur/rechargement, confirmation de suppression, annulation, refus/retry, fichier manquant, double appui, ouverture vidéo explicite sans autoplay et fermeture, FR/EN.
- `tests/media-native.test.ts` : contrat des adaptateurs Expo avec doublures, en-tête borné en lecture seule et fermeture même en erreur, copie asynchrone attendue, chemins privés UUID, traversée refusée, original conservé, sélection et résultat Android sans EXIF/base64.
- `tests/postgres.test.ts` : sixième migration et RPC réelles sous PGlite, limites de taille/type, champs supplémentaires refusés, FK, idempotence, légende/tombstone, RLS et interdiction d’écriture directe.

`npm run check` passe : formatage, ESLint, TypeScript et tests. Expo Doctor valide 21/21 contrôles ; exports Hermes Android (1531 modules) et iOS (1397 modules) réussis. Les modules Expo de sélection, fichiers et vidéo sont compatibles SDK 57. Les tests n’exécutent pas les composants natifs : permissions/photothèque, codecs et destruction d’activité sur téléphone restent à vérifier. Aucun bucket ou transfert cloud réel n’est déclaré livré.

## Lot 10 — statistiques d’entraînement, 2026-09-08

156 tests passent dans 21 fichiers, dont 21 nouveaux :

- `tests/statistics.test.ts` : périodes glissantes et bornes inclusives, fins de mois/bissextiles, semaines vides/partielles et dénominateurs, somme des durées, cohérence entre totaux et graphes, occurrences d’exercice réunies, noms identiques conservant leurs identités.
- Exclusion des séances actives/abandonnées/étrangères/futures et séries supprimées/non validées/futures. Échauffements, valeurs indisponibles, zéro réel, sept types de suivi, fréquence distincte, Epley avec une répétition et absence de charge corporelle inventée.
- Continuité hebdomadaire sur changement d’année, semaine courante ouverte, remise à zéro après semaine manquée et contexte antérieur à la période. Fuseaux Europe/Paris (23/25 heures), America/Los_Angeles et Pacific/Kiritimati, attribution au jour local du début et durée en secondes réelles. La restauration du fuseau est explicite pour Node sous Windows.
- Réouverture d’une vraie base SQLite, isolation par propriétaire, correction de validation d’une série et reconstruction sans nouvelle outbox.
- `tests/statistics-ui.test.tsx` : navigation Historique → Statistiques hors ligne, cinq périodes, métriques, valeurs exactes et kg/lb/FR/EN, recherche/choix d’exercice, mesures indisponibles, état vide, pagination des barres et retour aux semaines récentes, erreur SQLite/retry, actualisation des données et recalcul de continuité au premier plan. Le listener est libéré à la fermeture.

`npm run check` passe : formatage, ESLint, TypeScript et 156 tests. Exports Hermes Android (1534 modules) et iOS (1390 modules) réussis. Aucune nouvelle dépendance ou migration. Les composants natifs sont simulés ; rendu, toucher et lecteurs d’écran sur téléphone restent à vérifier. Aucun agrégat serveur ou test Supabase distant supplémentaire n’est revendiqué pour cette projection locale.

## Lot 11 — statistiques musculaires, 2026-09-08

176 tests passent dans 22 fichiers, dont 20 nouveaux :

- `tests/muscles.test.ts` : attributions principales/secondaires/combinées, déduplication d’une série et union des fréquences entre rôles, occurrences/exercices différents et absence de mutation. Normalisation des espaces, casse et Unicode, sans fusion de synonymes.
- Sept types de suivi : séries et fréquence conservées, volume mesurable WEIGHT_REPS uniquement. Couverture partielle et distinction zéro/inconnu. Échauffements, séries supprimées/non validées/futures, séances actives/abandonnées/futures, propriétaires et relations invalides exclus.
- Périodes 7D/30D inclusives, 3M/1Y glissantes, années bissextiles et deux transitions d’heure Europe/Paris avec attribution au jour local de début. Réouverture SQLite, isolation et reconstruction après correction des muscles ou suppression d’une série, sans nouvelle outbox.
- `tests/statistics-ui.test.tsx` : rôles et quatre périodes hors ligne, volumes partiels, FR/EN/kg/lb, recherche, pagination puis réduction des données, états vides, erreur SQLite/retry et signalement de données anciennes, changement de période au premier plan sans perte des séances.
- Création d’un exercice via le sélecteur : champ secondaire facultatif, séparateurs, limite par nom, principal/doublons retirés, données et outbox enregistrées, brouillon vidé et création suivante sans secondaire. Les tests de statistiques d’entraînement existants vérifient aussi la sélection de source et l’horloge désormais partagées.

Formatage, ESLint et TypeScript validés ; suite complète de 176 tests réussie. Exports Hermes Android (1537 modules) et iOS (1404 modules) réussis. Aucune dépendance ou migration supplémentaire. Les composants natifs sont simulés ; validation tactile et lecteurs d’écran sur téléphone restent à réaliser. Aucun agrégat serveur, catalogue musculaire complet ou nouvelle synchronisation distante n’est déclaré livré.

## Lot 12 — calculateur de disques, 2026-09-08

191 tests passent dans 24 fichiers, dont 15 nouveaux :

- `tests/plates.test.ts` : montage symétrique, minimum de disques, solution non gloutonne, meilleure charge sous une cible impossible, barre seule et cible sous la barre. Regroupement des poids identiques avant appariement, quantités impaires, zéro disponible, millièmes et lb indépendantes.
- Comparaison du moteur à une recherche exhaustive sur 300 inventaires déterministes : charge optimale, cardinalité minimale, inventaire respecté, reconstruction exacte et résultat indépendant de l’ordre de saisie. Cas dense aux limites de poids/précision ; saisies non finies, précision excessive, quantités/types hors limites refusés.
- Configurations locales kg/lb, séparation des propriétaires, réouverture d’une vraie base SQLite, séance et outbox inchangées. Trigger d’échec d’écriture avec ancien document conservé ; corruption/version inconnue/unité incohérente refusées sans effacement.
- `tests/plates-ui.test.tsx` : accès Training hors ligne, deux côtés affichés, résultat retiré après saisie invalide, virgule décimale, quantités impaires, cible impossible et barre seule. Brouillons kg/lb indépendants, sauvegarde explicite, réouverture et FR/EN sans réinterprétation des valeurs.
- Lecture/écriture en échec puis retry, absence de faux succès, double sauvegarde bloquée et champs/unité désactivés pendant l’écriture. Ouverture/fermeture de la fenêtre sans remontage de la séance active ; son état de validation invalide et ses données/outbox restent intacts.

`npm run check` passe : formatage, ESLint sans avertissement, TypeScript et 191 tests. Exports Hermes Android (1541 modules) et iOS (1407 modules) réussis. Aucun package ou schéma supplémentaire. Les composants natifs sont simulés ; rendu, toucher et lecteur d’écran sur téléphone restent à vérifier. Les configurations ne sont pas synchronisées au cloud.

## Lot 13 — calculateur d’échauffement, 2026-09-09

208 tests passent dans 26 fichiers, dont 17 nouveaux :

- `tests/warmups.test.ts` : progression configurable, pas de charge, arrondi inférieur en kg/lb, millièmes, limites et saisies invalides. Charges strictement croissantes sous la cible sur 572 combinaisons de charge/unité ; grille impossible refusée sans fusion de paliers.
- Aperçu sans écriture, insertion en tête et au milieu, tombstones conservés, valeurs de travail préservées, WARMUP non validées sans effort copié et exclusion des records/du volume de travail après validation.
- Aperçus périmés après édition, réorganisation, ajout, suppression, complétion ou fermeture ; seconde demande concurrente refusée. Aperçu en superset autorisé avec insertion refusée pour préserver les tours.
- Vraies transactions SQLite avec échec injecté au milieu de l’outbox et lors de l’écriture du reçu : séries, positions, outbox et réglages restaurés ensemble. Réessai réussi, double application concurrente idempotente, fermeture/réouverture et aucune résurrection d’une série supprimée. Isolation des propriétaires et documents corrompus/future version/autre unité refusés sans effacement.
- `tests/warmups-ui.test.tsx` : parcours Training hors ligne, aperçu/annulation sans remontage de la séance, insertion des propositions affichées, réglages retrouvés, FR/EN et kg/lb canoniques. Champs invalides, virgule, ajout/retrait de paliers, retrait de l’aperçu après modification, erreur de progression, lecture/écriture en échec et réessai.
- Perte de réponse après commit puis réessai sans doublon, double appui et fermeture bloqués pendant l’opération, source modifiée nécessitant une nouvelle revue, saisie de travail invalide désactivant l’ouverture et insertion de superset indisponible.
- `tests/postgres.test.ts` : vraie outbox rejouée par la RPC existante dans PostgreSQL embarqué. Ordre des WARMUP/série de travail, charges et état non validé conservés ; répétition d’opération et isolation RLS vérifiées.

`npm run check` passe : formatage, ESLint sans avertissement, TypeScript et 208 tests. Exports Hermes Android (1544 modules) et iOS (1385 modules) réussis dans `artifacts/lot13-export`. Le premier lancement restreint a échoué sur l’exécution de `hermesc.exe` ; la relance autorisée a terminé les deux plateformes. Aucun package ni migration supplémentaire. Ces exports ne sont pas des APK/IPA ; les composants natifs sont simulés dans les tests, sans validation sur téléphone ni transport cloud actif.

## Lot 14 — bilan de fin de séance, 2026-09-09

223 tests passent dans 28 fichiers, dont 15 nouveaux :

- `tests/workout-summary.test.ts` : sept types de suivi, volume mesurable uniquement, séries validées/échauffements, exercices distincts malgré les occurrences, muscles principaux/secondaires dédupliqués, propriétaire et données vides.
- Revue sans écriture, durée figée malgré le temps de saisie, PR, séries non validées conservées et métadonnées finales sauvegardées ensemble sans changer le journal alimentaire. Titre/notes/confidentialité/calories invalides refusés et zéro distinct de null.
- Source modifiée, séance abandonnée et propriétaire étranger refusés. Échec injecté lors de l’écriture du reçu avec rollback du workout et de l’outbox, double finalisation concurrente idempotente, refus du même UUID avec d’autres données et réouverture d’une vraie base SQLite.
- Photos et vidéos ajoutées avant clôture puis conservées après finalisation. Abandon avec tombstones et nettoyage des copies privées, originaux conservés ; abandon pendant une copie provoquant le refus du commit et le nettoyage STAGED.
- Migration depuis une vraie base SQLite v6, répétabilité, anciennes entités/outbox inchangées, triggers v7 refusant les calories invalides et acceptant null/zéro/nombre. Les assertions des anciennes migrations incluent v7.
- `tests/workout-summary-ui.test.tsx` : parcours Training → bilan → historique hors ligne avec données réelles, métadonnées FR/EN, virgule, kg/lb, zéro/inconnu, photo avant clôture et valeurs finales relues dans l’historique.
- Retour sans remontage ni modification de la séance, brouillons abandonnés comme annoncé, validations, séances vides, lecture en échec/retry, écriture en échec et perte de réponse après commit. Même soumission réessayée sans outbox supplémentaire, double appui et fermeture bloqués pendant la sauvegarde, source périmée nécessitant une nouvelle revue avec brouillon conservé, sélection média en cours bloquant la finalisation.
- `tests/postgres.test.ts` : septième migration, payloads antérieurs sans calories acceptés, vraies opérations finales par RPC, calories hors bornes/de type invalide refusées, métadonnées fidèles, idempotence et RLS propriétaire maintenue même avec privacy PUBLIC. Le parcours précédent des PR se termine désormais via le nouveau bilan.

`npm run check` réussit : formatage, ESLint sans avertissement, TypeScript et 223 tests. Exports Hermes Android (1549 modules) et iOS (1415 modules) réussis dans `artifacts/lot14-export`. Aucun package supplémentaire. Les tests utilisent des hôtes natifs simulés et PostgreSQL embarqué : aucune validation sur téléphone, build APK/IPA, migration distante ou publication sociale n’est revendiquée.

## Lot 15 — exercices personnalisés, 2026-09-09

248 tests passent dans 30 fichiers, dont 25 nouveaux :

- `tests/custom-exercises.test.ts` : sept types de suivi créés avec instructions et repos, refus de complétion sans valeurs, cibles applicables et minuteur, fin de séance, conversion en routine, export/import de définition et démarrage indépendant sans validation copiée ni URI privé.
- UUID de création stable, appels concurrents sans doublon ni nouvelle outbox, conflit si la définition change et contrôle du propriétaire. Limites de repos, instructions et type ; réouverture d’une vraie base SQLite avec définition, métadonnées médias et outbox conservées.
- Photos et vidéos d’exercice, légende, fichiers indépendants des pièces jointes de séance et abandon sans perte des médias d’exercice. Suppression avec nettoyage réessayable, mauvais parent/propriétaire refusés, échec injecté dans l’outbox avec rollback, copie partielle et récupération Android idempotente sans modifier le journal des séances.
- Migration SQLite v7→v8 répétable, définitions et outbox antérieures inchangées. Les assertions des migrations Training et routines incluent désormais v8.
- `tests/custom-exercises-ui.test.tsx` : création hors ligne de chacun des sept types depuis Training, fiche automatique, instructions, repos et champs de série correspondants jusqu’à la complétion. Repos invalide/zéro, perte de réponse après commit, formulaire verrouillé et réessai sans doublon. Sélection média en échec/réessai, fermeture bloquée pendant le sélecteur et fiche depuis une routine en anglais avec média commun.
- `tests/media-native.test.ts` : mêmes identités dans les deux catégories, dossiers privés distincts et suppression d’un média d’exercice conservant la copie de séance et l’original. Les adaptateurs Expo utilisent des doublures.
- `tests/postgres.test.ts` : huitième migration, vraie définition personnalisée et outbox média appliquées par RPC, légende et tombstone, répétition idempotente, mauvais parent et métadonnées invalides refusés, RLS et interdiction des écritures directes. Les parcours médias, statistiques et bilan existants restent couverts après extraction du moteur partagé.

La suite complète de 248 tests, le formatage et TypeScript passent. Les avertissements d’ordre des imports détectés pendant `npm run check` ont été corrigés ; le lint final passe sans avertissement, ainsi que TypeScript et les 28 tests des quatre suites UI affectées après les derniers ajustements. Exports Hermes Android (1552 modules) et iOS (1418 modules) réussis dans `artifacts/lot15-export`. Aucun package supplémentaire. Les permissions, codecs et interruptions sur téléphone restent à vérifier ; ces exports ne sont pas des APK/IPA et aucune migration distante ni synchronisation binaire n’est déclarée livrée.

## Lot 16 — sélecteur d’exercices, 2026-09-12

266 tests passent dans 32 fichiers, dont 18 nouveaux :

- `tests/exercise-picker.test.ts` : recherche sans accents/casse/espaces répétés, filtres combinés incluant muscles secondaires, équipement, type, favoris, récents et personnalisés ; homonymes conservés et tri par dernière séance.
- Favoris par propriétaire, concurrence et réessais idempotents, rollback d’écriture, absence d’outbox, documents corrompus/future version conservés sans effacement. Récents issus des séances, occurrences dédupliquées et exclusions abandon/futur/autre propriétaire.
- Ajouts multiples ordonnés en séance et routine, une série vide par occurrence, réessai concurrent sans doublon et conflit si l’ordre soumis change. Échecs injectés au milieu de l’outbox et à l’écriture du reçu avec rollback complet ; réessai réussi ensuite.
- Sélections vides, dupliquées ou supérieures à 100, exercice étranger/inexistant, séance fermée et routine supprimée refusés. Réouverture d’une vraie base SQLite conservant favoris et reçus ; réessai sans résurrection d’une occurrence supprimée.
- `tests/exercise-picker-ui.test.tsx` : filtres réactifs hors ligne, ajout/retrait de favoris et récents après usage, pagination de 32 exercices, sélection ordonnée conservée entre pages/filtres et retrait même hors résultats, remise à zéro, ajout réel dans une routine en anglais.
- Réponse perdue après commit avec sélection conservée, réessai sans nouvelle outbox, double soumission et fermeture du sélecteur bloquées pendant l’écriture. Lecture/écriture des favoris en erreur puis réessai ; image privée affichée, erreur native simulée et rechargement, remplacement sans photo.
- `tests/postgres.test.ts` : vraie outbox de sélections séance/routine appliquée avec les huit migrations existantes, ordre, répétitions RPC et RLS propriétaire. Favoris et reçus absents des opérations synchronisables.

`npm run check` passe avec 266 tests, formatage et TypeScript. L’import inutilisé signalé par ESLint a été retiré et le lint final passe sans avertissement. Exports Hermes Android (1555 modules) et iOS (1421 modules) réussis dans `artifacts/lot16-export`. Aucune dépendance ni migration supplémentaire. Les tests simulent les hôtes natifs et utilisent PostgreSQL embarqué : rendu tactile, lecteur d’écran et images sur téléphone restent à vérifier. Aucun APK/IPA, déploiement distant ou transport cloud des favoris n’est déclaré livré.

## Lot 17 — minuteur de repos et notifications locales, 2026-09-12

292 tests passent dans 35 fichiers, dont 26 nouveaux :

- `tests/rest-timer.test.ts` : sept préréglages, durée personnalisée, +/-15, Skip, bornes et réglage durable ; UUID stable, réponse rejouée sans nouvelle échéance ni outbox, conflit de demande, propriétaire et séance fermée. Échec injecté dans le reçu avec rollback du workout, de l’outbox et du réglage ; corruption/version inconnue conservée sans effacement.
- Reprogrammation depuis l’échéance, permission demandée uniquement à l’activation, refus/révocation, expiration sans alerte immédiate, remplacement de l’ancienne notification et conservation des autres catégories. Réponse native perdue après programmation sans doublon ; annulation en erreur puis réessai.
- Observation des écritures validées seulement, pas des lectures ou rollbacks. Fin de tour de superset et finalisation par le bilan entraînant programmation/annulation. Clôture concurrente pendant un appel natif, demandes regroupées et réouverture d’une vraie base SQLite avec reconstruction du programme système sans prolongation du repos.
- `tests/rest-timer-ui.test.tsx` : parcours Training hors ligne, préréglages, saisie invalide/personnalisée, ajustements et Skip sans modification des séries. Retour au premier plan simulé après 40 secondes puis après expiration, refus puis autorisation des notifications, désactivation, réponse de commande perdue et réessai sans ajouter encore 15 secondes, verrouillage des doubles appuis et champs pendant une écriture retardée.
- `tests/rest-notifications-native.test.ts` : contrat des API Expo avec doublures, canal privé Android créé avant la demande, refus sans nouvelle sollicitation, statuts iOS granulaires, date absolue, identifiant stable et contenu générique, inventaire et annulation ciblée. Présentation au premier plan seulement si la source durable correspond, sans modification du badge.
- `tests/postgres.test.ts` : vraie outbox du workout pour démarrage, ajustement et Skip, dates fidèles, répétitions RPC et RLS propriétaire. Préférences locales et reçus de minuteur absents de la queue distante.

`npm run check` passe : formatage, ESLint sans avertissement, TypeScript et 292 tests. Le test UI attend désormais la disponibilité effective des réglages SQLite avant d’activer un contrôle, pour éviter une attente fixe insuffisante sous charge. `npx expo install --check` confirme la compatibilité après alignement des correctifs SDK 57 : Expo 57.0.22 et Expo Notifications 57.0.18. L’installation npm signale trois alertes modérées ; aucune correction forcée de dépendances hors compatibilité n’a été appliquée.

Exports Hermes finaux Android (1622 modules) et iOS (1372 modules) réussis dans `artifacts/lot17-export`. Le plugin Notifications et la permission Android d’alarme exacte sont configurés ; aucune migration de données supplémentaire. Ces exports ne sont pas des APK/IPA. Les autorisations réelles, alarmes exactes, livraison écran verrouillé/app arrêtée, codecs et lecteurs d’écran n’ont pas été testés sur téléphone. Les garanties de reprise et la fenêtre entre commit SQLite et planification native sont détaillées dans [REST_TIMER.md](REST_TIMER.md).

## Lot 18 — séries et effort, 2026-09-12

308 tests passent dans 37 fichiers, dont 16 nouveaux :

- `tests/set-entry.test.ts` : RPE 6–10 par pas de 0,5, RIR entier 0–10, valeurs invalides/non finies refusées, effacement nullable et conversion canonique lb/kg.
- Chacun des huit types de séries est sauvegardé, validé, relu après fermeture/réouverture d’une vraie base SQLite, puis copié en routine. Les valeurs RPE/RIR restent indépendantes malgré la préférence OFF persistée ; WARMUP reste exclu du volume de travail et les cibles ne reçoivent pas l’état de complétion.
- `tests/set-entry-ui.test.tsx` : claviers numériques déclarés et sélection au focus, virgule décimale conservée, invalides sans outbox et blocage de complétion. Saisies rapprochées entre champs, valeur durable finale et correction ultérieure visible après perte de focus.
- Brouillons invalides conservés entre RPE/RIR/OFF et kg/lb, validation limitée aux champs visibles, retour au brouillon invalide et conversions après correction. Choix rapide de tous les demi-points RPE, effacement indépendant, tous les types sélectionnables dans l’éditeur de routine et état accessible sélectionné.
- Sauvegarde de préférence en échec sans changement anticipé du store, réglages verrouillés jusqu’au réessai, puis RIR/OFF retrouvés dans SQLite. Performance précédente adaptée au mode et à la langue, effort masqué en OFF et absence de charge fictive pour le poids du corps.

`npm run check` passe : formatage, ESLint sans avertissement, TypeScript et 308 tests. Les problèmes React détectés par le lint pendant l’implémentation ont été corrigés sans désactivation des règles. Exports Hermes finaux Android (1622 modules) et iOS (1486 modules) réussis dans `artifacts/lot18-export`.

Aucun package ni migration supplémentaire ; schémas et protocole de synchronisation existants conservés. Les tests UI utilisent des hôtes natifs simulés : ils vérifient les propriétés du clavier et les événements de saisie, sans certifier son ouverture réelle, les gestes, le lecteur d’écran ou la vitesse perçue sur téléphone. Voir [SET_ENTRY.md](SET_ENTRY.md).

## Lot 19 — muscles et équipements, 2026-09-12

315 tests passent dans 39 fichiers, dont sept nouveaux :

- `tests/taxonomy.test.ts` : les 19 muscles et 13 équipements contractuels, leurs identifiants et libellés FR/EN ; correspondances Unicode/casse/accents, extensions libres, exclusion du principal et déduplication des secondaires entre langues. Filtres combinés sur données canoniques, anciennes et libres sans réécriture SQLite/outbox. Export/import de routine conservant identifiants et valeurs personnelles.
- `tests/taxonomy-ui.test.tsx` : création hors ligne via les vrais composants/services/SQLite, 19/13 choix présents, sélection/désélection des secondaires et exclusion du principal. Recherche bilingue, stockage canonique, fiche FR/EN sans mutation, filtres combinés et réinitialisation après changement de langue, recherche vide avec création libre toujours disponible.
- Les tests existants de statistiques et bilan attendent désormais les libellés traduits, avec les mêmes assertions de volume, fréquence et rôles principal/secondaire/combiné.

`npm run check` passe : formatage, ESLint, TypeScript et 315 tests. Exports Hermes Android (1624 modules) et iOS (1488 modules) réussis dans `artifacts/lot19-export`. Aucun package ni migration supplémentaire. Les tests UI utilisent des hôtes natifs simulés ; rendu, gestes et lecteurs d’écran restent à vérifier sur téléphone. Le catalogue initial §15 reste partiel. Voir [TRAINING_TAXONOMY.md](TRAINING_TAXONOMY.md).

## Lot 20 — bibliothèque d’exercices, 2026-09-12

325 tests passent dans 41 fichiers, dont dix nouveaux :

- `tests/exercise-catalog.test.ts` (7 tests) : 11 exercices originaux couvrant les sept types de suivi avec taxonomie canonique §16–17, instructions FR/EN, alias français et provenance `GYMTRACK` ; installation atomique et idempotente par propriétaire avec reçu `exercise_catalog:<ownerId>:v1`, concurrence, réouverture SQLite et conservation des exercices homonymes/historique ; rollback complet sur échec du reçu puis reprise ; rejet d’un reçu corrompu sans écrasement ni doublons ; normalisation/déduplication/validation des alias et provenance ; recherche par alias combinée aux filtres et exclusion de `GYMTRACK` par le filtre Personnalisés ; utilisation en séance/routine et partage portable v3 rétrocompatible v1/v2 avec provenance `IMPORTED`.
- `tests/exercise-catalog-ui.test.tsx` (2 tests) : recherche hors ligne d’un exercice du catalogue par alias français, fiche FR/EN avec provenance et ajout en séance ; validation/stockage d’alias personnalisés, remise à zéro du brouillon et exclusion des entrées `GYMTRACK` par le filtre Personnalisés.
- `tests/postgres.test.ts` (1 nouveau test) : neuvième migration (`202609120001_exercise_catalog.sql`), synchronisation des métadonnées `aliases`/`source` via la RPC existante, acceptation des payloads historiques, rejet des alias/provenances invalides par `valid_exercise_aliases` / `exercise_catalog_metadata`, répétition idempotente et isolation RLS.

Formatage, ESLint sans avertissement, TypeScript et 325 tests passent. Exports Hermes Android (1621 modules) et iOS (1491 modules) réussis. SQLite reste en v8 avec neuf migrations PostgreSQL et aucune dépendance supplémentaire. Les tests UI utilisent des hôtes natifs simulés et PostgreSQL embarqué : rendu/accessibilité sur téléphone, synchronisation cloud réelle et médias préremplis ne sont pas déclarés vérifiés. Voir [EXERCISE_CATALOG.md](EXERCISE_CATALOG.md).

## Lot 21 — Nutrition Core, 2026-09-13

364 tests passent dans 45 fichiers, dont 39 nouveaux :

- `tests/food-providers.test.ts` (15 tests) : registre des 35 nutriments canoniques, conversions sans perte (`kcal↔kJ`, `g↔mg↔µg`, `sodium↔sel`, rejet d’unités incompatibles), mise à l’échelle fractionnaire et portions personnalisées sans fabriquer de zéros, score de qualité 0–100 et avertissements de plausibilité, intégrité du catalogue interne de 32 aliments FR/EN, CRUD/recherche/code-barres/réouverture des aliments privés (`user_foods`), cache SQLite local (`food_cache` TTL et fallback périmé hors ligne), adaptateurs Open Food Facts et USDA FoodData Central (HTTP simulé succès, 429, hors ligne, clé absente → `CONFIG_REQUIRED`), recherche unifiée classée/dédupliquée/paginée, validation checksum GS1 (`EAN-8`, `EAN-13`, `UPC-A`, `UPC-E`) et persistance des signalements (`food_reports`).
- `tests/nutrition-diary-ops.test.ts` (13 tests) : seed atomique/idempotent des 4 créneaux par défaut (`meal-slots-seeded:<ownerId>:v1`), création illimitée/renommage/réordonnancement/archivage/suppression de créneaux sans casser l’historique, navigation date/semaine/calendrier, projections récents/fréquents/favoris, Quick Log avec snapshots immuables, Quick Add étendu (fibres, polyols, notes), journalisation atomique multi-jours avec rollback et reçu d’idempotence, copie de repas et « comme hier », déplacement sans recréation, opérations groupées atomiques (delete/move/copy/duplicate), préférence d’horodatage, notes privées (`isPrivate: true`) et réouverture SQLite sur disque.
- `tests/nutrition-core-ui.test.tsx` (9 tests) : parité FR/EN des 166 clés `nutrition.*` intégrées dans `src/i18n/messages.ts`, composants `QuickAdd`, `FoodDetails`, `FoodCreator`, `FoodSearch` et `DiaryView` (validations, virgules décimales, inconnus affichés `—`, double appui, sélection multiple, badge privé par défaut, bannière hors ligne/configuration requise, code-barres inconnu → création préremplie).
- `tests/nutrition-integration.test.tsx` (1 test E2E hors ligne) : `BoundDiaryView` branché aux vrais services SQLite v9 sur fichier disque — recherche d’un aliment interne en français (`Blanc de poulet cuit`), enregistrement dans Petit-déjeuner, changement de date, copie « Comme hier », création d’un aliment privé (`Yaourt grec maison`), fermeture/réouverture complète du fichier SQLite et vérification de la persistance et de l’outbox.
- `tests/postgres.test.ts` (1 nouveau test) : dixième migration (`202609130001_nutrition_core.sql`), rejeu complet de l’outbox SQLite v9 (`meal_slots`, `user_foods`, `food_notes`, `food_reports`, `food_diary_entries` enrichi) via `apply_local_operation`, isolation RLS propriétaire sur les 4 nouvelles tables, rejet des FK cross-owner et des contraintes JSONB invalides (`servings <= 0`).
- Les assertions de migration dans `tests/training.test.ts` et `tests/routines.test.ts` incluent désormais SQLite v9.

`npm run check` passe : formatage Prettier, ESLint sans erreur ni avertissement, TypeScript strict et 364 tests dans 45 fichiers. Exports Hermes Android (1648 modules, 4,7 Mo) et iOS (1512 modules, 4,4 Mo) réussis dans un dossier temporaire nettoyé ensuite. Aucune dépendance npm supplémentaire. Limites honnêtes : les adaptateurs USDA/OFF sont validés sur HTTP simulé (appels réseau live non exécutés), le scan caméra natif §57 attend `expo-camera` et un test appareil, et les tests UI utilisent des hôtes React Native simulés sans vérification sur téléphone ni transport cloud actif. Voir [NUTRITION_CALCULATIONS.md](NUTRITION_CALCULATIONS.md) et [FOOD_DATA_LICENSING.md](FOOD_DATA_LICENSING.md).

## Lot 22 — repas, recettes, objectifs et analytique nutritionnelle, 2026-09-14

418 tests passent dans 51 fichiers, dont 54 nouveaux (incluant +1 test de boost de récence insensible à la casse dans `tests/food-providers.test.ts`) :

- `tests/meals-recipes.test.ts` (11 tests) : CRUD et journalisation atomique de repas enregistrés (`saved_meals`, `saved_meal_items`) avec multiplicateurs, snapshots immuables et reçus d’idempotence ; création/édition/calcul total/par portion/pour 100 g de recettes (`recipes`, `recipe_ingredients`) sans fabriquer de zéros ; parsing d’ingrédients en bloc FR/EN et JSON-LD `schema.org/Recipe` hors ligne avec porte de confirmation explicite ; `RestaurantFoodProvider` (`CONFIG_REQUIRED` sans dataset, `TRUSTED` avec dataset injecté, zéro scraping) ; réouverture SQLite v10 sur disque.
- `tests/meals-recipes-ui.test.tsx` (5 tests) : parité FR/EN intégrée dans `messages.ts`, `SavedMealsView` (multiplicateurs, log, suppression confirmée), `RecipeEditor` (calculs live total/portion/100 g, inconnus `—`, sauvegarde et log), `BulkIngredientImport` (modes texte et JSON-LD, confirmation obligatoire).
- `tests/nutrition-goals.test.ts` (18 tests) : conversions grammes ↔ pourcentages (somme = 100 % sans dérive), moteur Mifflin-St Jeor non médical avec plancher 1200 kcal et overrides BMR/TDEE, déduplication multi-sources des calories d’exercice (`WORKOUT_LOG`, `APPLE_HEALTH`, `STRAVA`, etc.), résolution journalière par priorité (`CUSTOM > TRAINING/REST > WORKOUT_HISTORY > PROGRAM > dayOfWeekTargets`), glucides nets régionaux US vs EU, persistance SQLite v10 et détection automatique Training-Aware à partir des séances `workouts`.
- `tests/nutrition-goals-ui.test.tsx` (4 tests) : parité FR/EN intégrée dans `messages.ts`, `GoalSettings` (validation 100 % en direct, calculateur TDEE avec avertissement non médical visible, double appui et erreur).
- `tests/nutrient-analytics.test.ts` (8 tests) & `tests/nutrient-analytics-ui.test.tsx` (5 tests) : parité FR/EN intégrée dans `messages.ts`, tableau de bord 5 modes (`MACROS|BALANCED|HEART|LOW_CARB|CUSTOM`), vue des 35 nutriments groupés par catégorie, classement neutre des contributeurs (`FoodAnalysis`), répartition par repas avec objectifs par créneau (`MacrosByMeal`), préservation explicite des valeurs inconnues (`—`) et de la couverture partielle.
- `tests/nutrition-integration.test.tsx` (+1 test E2E) : parcours complet sur SQLite v10 disque — séance terminée déclenchant le jour `TRAINING` (+300 kcal), repas enregistré + recette 0,5× loggés via `BoundDiaryView`, vérification dans `NutrientDashboard` et `MacrosByMeal`, fermeture/réouverture SQLite.
- `tests/postgres.test.ts` (+1 test) : onzième migration (`202609140001_meals_recipes_goals.sql`), rejeu complet de l’outbox SQLite v10 sur les 6 nouvelles tables via `apply_local_operation`, isolation RLS propriétaire, rejet des FK cross-owner et des pourcentages de macros != 100 %.
- Les assertions de migration dans `tests/training.test.ts` et `tests/routines.test.ts` incluent désormais SQLite v10.

`npm run check` passe : formatage Prettier, ESLint sans erreur ni avertissement, TypeScript strict et 418 tests dans 51 fichiers. Exports Hermes Android (1665 modules, 4,9 Mo) et iOS (1533 modules, 4,6 Mo) réussis dans un dossier temporaire nettoyé ensuite. Aucune dépendance npm supplémentaire. Limites honnêtes : le fetch HTTP d’URL de recette serveur (§74), les datasets restaurant tiers licenciés (§75), le scan caméra natif (§57), les appels réseau USDA/OFF live (§49) et les tests sur appareil physique / cloud réel ne sont pas déclarés vérifiés. Voir [NUTRITION_CALCULATIONS.md](NUTRITION_CALCULATIONS.md).

## Lot 23 — santé, activité, progression, agrégats et Today, 2026-09-15

462 tests passent dans 58 fichiers, dont 44 nouveaux :

- `tests/water-activity.test.ts` (6 tests) & `tests/water-activity-ui.test.tsx` (4 tests) : hydratation canonique ml (`ml|L|oz`), historique, reçus `health-op`, activités cardio + estimateur MET non médical, déduplication multi-sources §90 et 3 modes d’ajustement calorique, pas manuels sans fabrication, jeûne optionnel non médical (`nonMedicalAcknowledged`, `one_active_fast`), parité FR/EN intégrée dans `messages.ts`, `WaterCard`, `ActivityView`, `FastingCard`, et persistance sur fichier SQLite v11.
- `tests/progress-streaks.test.ts` (9 tests) & `tests/progress-streaks-ui.test.tsx` (4 tests) : suivi du poids (conversions `kg↔lb`, moyenne mobile 7 j, périodes `7D|30D|90D|1Y|ALL`), seed idempotent de 9 types de mensurations + types personnalisés, clôture/réouverture de journée avec note neutre sous 800 kcal, 4 streaks en dates civiles locales sans dérive UTC, vue globale Progression, bilan hebdomadaire, insights groupes alimentaires neutres, rappels avec heures calmes et adaptateur injectable, parité FR/EN intégrée dans `messages.ts`, `BodyMetricsView`, `ProgressOverview`, `CompleteDayModal`, et réouverture SQLite v11.
- `tests/events-aggregates.test.ts` (10 tests) : journal transactionnel `domain_events` (hors `sync_queue`, rollback atomique), calcul et reconstruction complète de `daily_aggregates` et `training_aggregates` après purge du cache, déduplication §90, alignement `epley`/`buildPerformance`, nettoyage des exercices obsolètes et isolation propriétaire.
- `tests/today-dashboard-ui.test.tsx` (9 tests) : parité FR/EN intégrée dans `messages.ts`, modèle `TodayDashboard`, actions contextuelles `+` (`QuickActionSheet`), rendu peuplé et vide/sans objectif sans métriques fabriquées.
- `tests/health-today-integration.test.tsx` (1 test E2E) : parcours complet sur fichier SQLite v11 disque — séance terminée + nutrition + objectif + eau + activité + pas + poids → reconstruction des agrégats → `BoundTodayView` (ajout rapide `+250 ml` + `CompleteDayModal`) → `BoundProgressView` → fermeture/réouverture SQLite.
- `tests/postgres.test.ts` (+1 test) : douzième migration (`202609150001_health_progress.sql`), rejeu complet de l’outbox SQLite v11 sur les 9 nouvelles tables via `apply_local_operation` (33 tables synchronisables), isolation RLS propriétaire, rejet des FK cross-owner et des plans de jeûne invalides (`fastingHours + eatingHours > 24`).
- Les assertions de migration dans `tests/training.test.ts` et `tests/routines.test.ts` incluent désormais SQLite v11.

`npm run check` passe : formatage Prettier, ESLint sans erreur ni avertissement, TypeScript strict et 462 tests dans 58 fichiers. Exports Hermes Android (1700 modules, 5,3 Mo) et iOS (1564 modules, 5,0 Mo) réussis dans un dossier temporaire nettoyé ensuite. Aucune dépendance npm supplémentaire. Limites honnêtes : la synchronisation podomètre Apple Health / Health Connect (§100), la livraison OS des rappels de saisie sur téléphone (§112), les photos de progression (§105–§106), les appels réseau/cloud live et les tests sur appareil physique ne sont pas déclarés vérifiés.

## Lot 24 — auth, onboarding, isolation des comptes et synchronisation bidirectionnelle, 2026-09-16

514 tests passent dans 65 fichiers, dont 52 nouveaux :

- `tests/auth-migration.test.ts` (9 tests) & `tests/auth-ui.test.tsx` (6 tests) : refus explicite `CONFIG_REQUIRED` sans clés Supabase (zéro fausse auth), mapping HTTP GoTrue (`AUTH_INVALID_CREDENTIALS`, `AUTH_EMAIL_IN_USE`, `AUTH_WEAK_PASSWORD`, `AUTH_SESSION_EXPIRED`, `AUTH_PROVIDER_UNSUPPORTED`, `AUTH_UNAVAILABLE`), persistance session `SecureSessionStore` & déconnexion sans suppression des bases, isolation par compte (`gymtrack-<accountId>.db`), refus `MIGRATION_CONFIRMATION_REQUIRED` si `confirmed: false`, migration atomique parent-avant-enfant sur les 34 tables entre deux bases SQLite v12 réelles (outbox `PENDING` générée, zéro fuite cross-owner, reçu idempotent, garde `MIGRATION_ALREADY_COMPLETED`, rollback complet, `gymtrack.db` préservé, réouverture disque), parité FR/EN intégrée dans `messages.ts`, et parcours UI `AuthScreen` & `LocalMigrationPrompt`.
- `tests/onboarding.test.ts` (11 tests) & `tests/onboarding-ui.test.tsx` (5 tests) : sauvegarde progressive des 6 étapes dans SQLite v12 (`user_profiles`), reprise après fermeture/réouverture disque, progression monotone, saut des champs optionnels & `skipOnboarding`/`completeOnboarding` idempotents, rejets `INVALID_PROFILE` sans écriture/outbox, `updateUserProfile`, aperçu Mifflin-St Jeor non médical (`isMedicalAdvice: false`), isolation propriétaire, parité FR/EN intégrée dans `messages.ts`, et parcours interactif `OnboardingFlow`.
- `tests/bidirectional-sync.test.ts` (7 tests) & `tests/sync-ui.test.tsx` (12 tests) : synchronisation bidirectionnelle 2-appareils sur SQLite v12 réelles + `observeDatabase` + réouverture disque, pull keyset parent-avant-enfant sans réécriture d’outbox, détection de conflits push et pull sans écrasement silencieux, résolutions atomiques `KEEP_LOCAL`, `KEEP_REMOTE` et `MERGED` jusqu’à convergence, compactage sûr des seules opérations `SYNCED`, gestion `PERMANENT_ERROR`, persistance des curseurs & `resetSyncCursors`, parité FR/EN intégrée dans `messages.ts`, et parcours UI `SyncStatusCard` (6 états honnêtes) & `ConflictResolver` (fusion champ par champ).
- `tests/auth-sync-integration.test.tsx` (1 test E2E) : `BoundAccountView` connecté aux vrais services SQLite v12 sur disque — vérification de l’état honnête `UNCONFIGURED`, complétion du wizard 6 étapes (`Profile`), résolution explicite d’un conflit ouvert (`Keep Remote`) depuis l’onglet `Sync`, fermeture/réouverture du fichier SQLite et vérification de la persistance durable.
- `tests/postgres.test.ts` (+1 test) : treizième migration (`202609160001_auth_onboarding_bidirectional_sync.sql`), synchronisation bidirectionnelle 2-appareils complète (`deviceA` ↔ PGlite ↔ `deviceB`) via `apply_local_operation` (34 tables), `pull_owner_changes` et `get_remote_entity`, isolation RLS stricte sur `user_profiles` et sur les 2 RPC de lecture, rejet de liste blanche (`INVALID_ENTITY`), capture de conflit concurrent sans écrasement silencieux, résolution `MERGED` et convergence exacte des deux bases SQLite v12.
- Les assertions de migration dans `tests/training.test.ts` et `tests/routines.test.ts` incluent désormais SQLite v12.

`npm run check` passe : formatage Prettier, ESLint sans erreur ni avertissement, TypeScript strict et 514 tests dans 65 fichiers. Exports Hermes Android (1725 modules, 5,5 Mo) et iOS (1589 modules, 5,2 Mo) réussis dans un dossier temporaire nettoyé ensuite. Aucune dépendance npm supplémentaire. Limites honnêtes : aucune instance Supabase distante n’a été appelée en live, les SDK OAuth natifs Apple/Google sur téléphone, la suppression de compte serveur (§181) et les tests sur appareil physique ne sont pas déclarés vérifiés.

## Lot 25 — photos de progression, planification de repas, bibliothèque de recettes, courses et garde-manger, 2026-09-17

554 tests passent dans 71 fichiers, dont 40 nouveaux :

- `tests/progress-photos.test.ts` (9 tests) & `tests/progress-photos-ui.test.tsx` (7 tests) : cycle complet sur SQLite v13 + store fichiers privé (`addProgressPhoto`, filtres pose/dates, verrou strict `visibility: 'PRIVATE'` / `PHOTO_PRIVACY_VIOLATION`, limites MIME/15 Mo, rollback physique en cas d’erreur DB, `recover()` purgeant les fichiers `PENDING`/`CLEANUP_PENDING`, `buildPhotoComparison` ordre chronologique + `daysElapsed` + `weightDeltaKg` ou `null`, réouverture disque, adaptateur Expo), parité FR/EN intégrée dans `messages.ts`, `ProgressPhotosView` (badge Privé, filtres, formulaire, suppression en 2 étapes) et `PhotoComparisonView` (`SIDE_BY_SIDE` + `SLIDER` 0–100 %).
- `tests/meal-planner.test.ts` (7 tests) & `tests/meal-planner-ui.test.tsx` (4 tests) : intégrité des 24 recettes originales (`RECIPE_LIBRARY_ITEMS` à macros recalculées depuis les ingrédients), filtrage strict des allergènes FR/EN, génération déterministe multi-jours avec boost jours d’entraînement + scaling servings 0,5–3,0× + recettes utilisateur + `NO_ELIGIBLE_RECIPES` sans écriture orpheline, swap de repas recalculant totaux/ingrédients, journalisation 1-clic `logMealFromPlan` créant un snapshot `food_diary_entries` immuable avec reçu d’idempotence `plan-log`, réouverture disque SQLite v13, parité FR/EN intégrée dans `messages.ts`, `MealPlannerView` et `RecipeLibraryView`.
- `tests/grocery-list.test.ts` (8 tests) & `tests/grocery-list-ui.test.tsx` (4 tests) : normalisation FR/EN et fusion d’unités compatibles (`500 g + 1 kg → 1,5 kg`, `250 ml + 1 l → 1,25 l`) avec conservation distincte des unités incompatibles, génération depuis `meal_plan_meals` avec soustraction garde-manger (`alreadyInPantry`), regroupement sur 9 catégories, export texte & JSON portable v1 sans IDs personnels + import validé (`INVALID_GROCERY_SHARE`), `UnconfiguredGroceryProvider` (`CONFIG_REQUIRED`, zéro scraping), CRUD garde-manger + détection d’expiration, réouverture disque SQLite v13, parité FR/EN intégrée dans `messages.ts`, `GroceryListView` et `PantryView`.
- `tests/postgres.test.ts` (+1 test, 19 tests PGlite au total) : quatorzième migration (`202609170001_planning_and_progress_photos.sql`), synchronisation bidirectionnelle 2-appareils sur les 7 nouvelles tables (41 tables synchronisables au total), rejet CHECK `visibility = 'PUBLIC'` sur `public.progress_photos`, isolation RLS `owner_read` + écritures directes révoquées, rejet des FK composites cross-owner (`meal_plan_days`, `grocery_lists`) et rejet `INVALID_ENTITY` pour `progress_photo_files`.
- Les assertions de migration dans `tests/training.test.ts` et `tests/routines.test.ts` incluent désormais SQLite v13 ; `tests/bidirectional-sync.test.ts` vérifie les 41 types synchronisables.

`npm run check` passe : formatage Prettier, ESLint (`--max-warnings=0`) sans erreur ni avertissement, TypeScript strict et 554 tests dans 71 fichiers. Exports Hermes Android (1635 modules, 5,7 Mo) et iOS (1640 modules, 5,7 Mo) réussis dans un dossier temporaire nettoyé ensuite. Aucune dépendance npm supplémentaire. Limites honnêtes : aucune API de supermarché/livraison live autorisée n’est configurée (§124 `IN_PROGRESS`), aucun bucket Storage cloud distant (§178) ni test physique caméra/photothèque sur iOS/Android n’est déclaré vérifié.

## Lot 26 — Smart Logging, Coach IA unifié et suivi santé sensible optionnel, 2026-09-18

598 tests passent dans 77 fichiers, dont 44 nouveaux :

- `tests/smart-logging.test.ts` (12 tests) & `tests/smart-logging-ui.test.tsx` (6 tests) : cycle complet sur SQLite v14 (`temp_ai_images` local-only hors `sync_queue`, auto-purge immédiate après scan vs `keepExplicit`, purge TTL expiré, `scanMealPhoto` ne journalisant jamais automatiquement, refus `SMART_LOG_CONFIRMATION_REQUIRED` / `SMART_LOG_EMPTY_SELECTION`, snapshots immuables + reçu d’idempotence `smart-log`, parseur FR/EN `LocalFoodTextParser` multi-items + édition/retrait + confirmation, providers `UnconfiguredMealVisionProvider` & `UnconfiguredSpeechProvider` renvoyant `CONFIG_REQUIRED`), parité FR/EN intégrée dans `messages.ts`, `MealScanView` et `VoiceLogView`.
- `tests/ai-coach.test.ts` (6 tests) & `tests/ai-coach-ui.test.tsx` (6 tests) : permissions par défaut strictes (`allowProgressPhotos`, `allowPrivateFoodNotes`, `allowMedicationData` OFF), omission stricte des tranches désactivées dans `buildPermissionedAiContext`, `askCoach` ne mutant jamais les données métier, `proposeRoutineDraft` + `proposeMealDraft` (recalcul intégral des macros depuis le catalogue réel), `confirmAiDraft` exigeant `confirmed: true` (`AI_CONFIRMATION_REQUIRED`) et refusant la réapplication (`AI_DRAFT_ALREADY_APPLIED`) avant création atomique de `routines` ou `saved_meals`, `UnconfiguredRemoteAiProvider` (`CONFIG_REQUIRED`), réouverture disque SQLite v14, parité FR/EN intégrée dans `messages.ts`, `CoachView`, `AiPermissionsPanel` et `DraftPreviewCard`.
- `tests/medication-tracking.test.ts` (7 tests) & `tests/medication-tracking-ui.test.tsx` (6 tests) : désactivation par défaut, porte d’acceptation non médicale (`MEDICATION_MEDICAL_ACK_REQUIRED`), garde `MEDICATION_NOT_ENABLED`, verrou `visibility: 'PRIVATE'` (`MEDICATION_PRIVACY_VIOLATION`), CRUD doses & effets secondaires (sévérité `1..5`) avec résumé neutre non clinique, synchronisation/annulation de rappels utilisateur opt-in sans fausse livraison OS, isolation cross-owner, réouverture disque SQLite v14, parité FR/EN intégrée dans `messages.ts`, `MedicalDisclaimerBanner`, `MedicationTrackingView` et `SideEffectView`.
- `tests/postgres.test.ts` (+1 test, 20 tests PGlite au total) : quinzième migration (`202609180001_ai_smart_logging_glp1.sql`), synchronisation bidirectionnelle 2-appareils sur les 6 nouvelles tables (47 tables synchronisables au total), rejet CHECK `visibility != 'PRIVATE'` sur `optional_medication_logs` et `optional_side_effect_logs`, isolation RLS `owner_read` + écritures directes révoquées, rejet des FK composites cross-owner (`ai_messages`, `ai_generated_drafts`) et rejet `INVALID_ENTITY` pour `temp_ai_images`.
- Les assertions de migration dans `tests/training.test.ts` et `tests/routines.test.ts` incluent désormais SQLite v14 ; `tests/bidirectional-sync.test.ts` vérifie les 47 types synchronisables.

`npm run check` passe : formatage Prettier, ESLint (`--max-warnings=0`) sans erreur ni avertissement, TypeScript strict et 598 tests dans 77 fichiers. Exports Hermes Android (1656 modules, 6 Mo) et iOS (1661 modules, 6 Mo) réussis dans un dossier temporaire nettoyé ensuite. Aucune dépendance npm supplémentaire. Limites honnêtes : aucune clé API Vision/STT/LLM cloud live (proxy serveur) n’est configurée (§76, §78–§79, §81, §125–§127, §132 `IN_PROGRESS`), et aucune capture micro/caméra physique sur iOS/Android n’est déclarée vérifiée.

## Lot 27 — réseau social, confidentialité nutrition, partage de journal, groupes, modération et notifications, 2026-09-19

638 tests passent dans 83 fichiers, dont 40 nouveaux :

- `tests/social-feed.test.ts` (9 tests) & `tests/social-feed-ui.test.tsx` (6 tests) : graphe social sur SQLite v15 (`followUser`, `unfollowUser`, `sendFollowRequest`, `respondToFollowRequest`, refus auto-action `SELF_ACTION_NOT_ALLOWED`, blocage bidirectionnel annulant atomiquement follows/demandes et bloquant toute interaction `USER_BLOCKED`), publication manuelle de séances finies (`hideWeights` omettant `totalVolumeKg`, zéro fuite calories/poids/journal/médicaments), visibilité `PRIVATE | FRIENDS | PUBLIC`, réactions/commentaires, signalements anti-doublon (`DUPLICATE_REPORT`), réouverture disque SQLite v15, parité FR/EN intégrée dans `messages.ts`, réactions optimistes avec rollback sur échec (§223), `SocialFeedView`, `SocialProfileView`, `FollowRequestsView` et `ReportModal`.
- `tests/diary-sharing.test.ts` (8 tests) & `tests/diary-sharing-ui.test.tsx` (5 tests) : partage de journal alimentaire (`PRIVATE` par défaut, rejet `SOCIAL_PRIVACY_DENIED` si `shareNotes: true` ou `shareMedication: true`, liens hachés SHA-256 révocables avec expiration et compteur d’accès, zéro fuite notes privées/médicaments dans `viewSharedDiary`, copie 1-clic `copyFriendMeal` créant de nouvelles `DiaryEntry` indépendantes + reçu idempotent `friend_copy`), classements opt-in (`buildLeaderboard` excluant non opt-in et bloqués), comparaison opt-in (`buildUserComparison` excluant poids/calories/nutrition), réouverture disque SQLite v15, parité FR/EN intégrée dans `messages.ts`, `DiarySharingView`, `FriendDiaryViewer`, `LeaderboardsView` et `UserComparisonView`.
- `tests/groups-notifications.test.ts` (6 tests) & `tests/groups-notifications-ui.test.tsx` (5 tests) : groupes communautaires publics/privés (`OWNER`/`MODERATOR`/`MEMBER`, approbation de membres, bannissement, file de modération `PENDING_REVIEW` → `APPROVED`/`REJECTED`/`REMOVED`, commentaires filtrant les bloqués), notifications granulaires sur 14 types (`notification_preferences` local-only hors `sync_queue`, `muteAll`, heures silencieuses, raccordement `DomainEventBus`, marquage lu / tout lire), anti-abus (`consumeRateLimit` & `checkDailyQuota` sur `rate_limit_buckets` local-only hors `sync_queue`), réouverture disque SQLite v15, parité FR/EN intégrée dans `messages.ts`, `GroupsView`, `GroupDetailView` et `NotificationsView`.
- `tests/postgres.test.ts` (+1 test, 21 tests PGlite au total) : seizième migration (`202609190001_social_community_notifications.sql`), synchronisation bidirectionnelle 2-appareils sur les 15 nouvelles tables (62 tables synchronisables au total), RLS sensible à la visibilité et au blocage bidirectionnel (un post `PUBLIC` visible par un tiers disparaît immédiatement après synchronisation d’un `blocks`), rejet CHECK `shareNotes = true` / `shareMedication = true` / auto-blocage, rejet des FK composites cross-owner (`group_members`, `share_links`), écritures directes révoquées sur les 15 tables, RPC serveur `public.check_rate_limit` autorisant 2 appels puis refusant le 3e, et rejet `INVALID_ENTITY` pour `notification_preferences` et `rate_limit_buckets`.
- Les assertions de migration dans `tests/training.test.ts` et `tests/routines.test.ts` incluent désormais SQLite v15 ; `tests/bidirectional-sync.test.ts` et `tests/postgres.test.ts` vérifient les 62 types synchronisables.

`npm run check` passe : formatage Prettier, ESLint (`--max-warnings=0`) sans erreur ni avertissement, TypeScript strict et 638 tests dans 83 fichiers. Exports Hermes Android (1681 modules, 6,4 Mo) et iOS (1686 modules, 6,4 Mo) réussis dans un dossier temporaire nettoyé ensuite. Aucune dépendance npm supplémentaire. Limites honnêtes : aucun backend social temps réel multi-utilisateurs hébergé ni passerelle push native APNs/FCM n’est actif (§137–§139, §143–§145, §150 `IN_PROGRESS`), et aucun test physique sur téléphone iOS/Android n’est déclaré vérifié.

## Lot 28 — intégrations, abonnements/feature flags, RGPD/exports/imports et UX plateforme, 2026-09-20

692 tests passent dans 91 fichiers, dont 54 nouveaux :

- `tests/integrations.test.ts` (7 tests) & `tests/integrations-ui.test.tsx` (3 tests) : adaptateurs non configurés Apple Health / Health Connect (`UNAVAILABLE`, zéro capteur fictif) et Strava / Garmin / Fitbit / Samsung Health (`CONFIG_REQUIRED`), synchronisation idempotente par `(ownerId, source, externalEventId)` avec déduplication anti-double-comptage `deduplicateExerciseCalories` + audit `activity_adjustments`, verrou strict `shareNutritionDefault: false` et absence totale de jetons OAuth dans SQLite v16, snapshots Apple Watch/Wear OS et 4 Widgets, réouverture disque SQLite v16, parité FR/EN intégrée dans `messages.ts` et `IntegrationsView`.
- `tests/subscriptions.test.ts` (8 tests) & `tests/subscriptions-ui.test.tsx` (3 tests) : palier `FREE` par défaut, rejet client `BILLING_SERVER_VERIFICATION_REQUIRED`, application pull-only (`subscriptions`/`entitlements` écrivant 0 opération en `sync_queue`), expiration d’entitlement, kill-switch `feature_flags_cache` immédiat, rollout déterministe FNV-1a, `UnconfiguredBillingProvider` (`CONFIG_REQUIRED`), réouverture disque SQLite v16, parité FR/EN intégrée dans `messages.ts` et `SubscriptionView`.
- `tests/gdpr-export-import.test.ts` (11 tests) & `tests/privacy-ui.test.tsx` (3 tests) : politiques des 6 buckets privés + rejet traversée de chemin + validation magic-bytes/polyglot/EXIF (`UNSAFE_IMAGE_PAYLOAD`), consentements versionnés accordés/révoqués (`consent_records`), export JSON excluant strictement médicaments et notes privées par défaut (opt-in explicite vérifié), export CSV avec neutralisation d’injection de formules (`=`, `+`, `-`, `@`), rapport imprimable HTML échappé XSS, prévisualisation/commit atomique CSV & JSON avec rollback sur erreur, suppression de compte exigeant `confirmed: true` + `DELETE` (`DELETION_CONFIRMATION_REQUIRED`) avec effacement local intégral des 68 tables + tables locales, parité FR/EN intégrée dans `messages.ts`, `PrivacyCenterView` et `ExportImportView`.
- `tests/platform-ux.test.ts` (13 tests) & `tests/platform-ux-ui.test.tsx` (5 tests) : recherche globale multi-domaines (`SqliteGlobalSearchProvider`), historique local dédupliqué (`search_history` hors `sync_queue`), debounce + annulation `AbortController` (§222), analytique 13 événements strictement conditionnée au consentement GDPR `ANALYTICS` avec scrubbing PII/santé, `ErrorTracker` (`CONFIG_REQUIRED` + scrubbing), exécution et suivi d’échec des 6 tâches `background_jobs` + `NotificationSchedulingFacade`, personnalisation `home_preferences` + prompts coach + tips découverte, avertissement allergènes avec clause non-garantie obligatoire, Share Cards SVG excluant poids/calories par défaut, 6 routes deep-link + rejet `INVALID_DEEP_LINK`, idempotence de `seedDemoWorkspace` (`scripts/seed.ts`), parité FR/EN intégrée dans `messages.ts`, `GlobalSearchModal`, `ShareCardModal`, `HomePersonalizationSheet` et `DevCommandPalette` (strictement masquée si `isDev === false`).
- `tests/postgres.test.ts` (+1 test, 22 tests PGlite au total) : dix-septième migration (`202609200001_ecosystem_subscriptions_gdpr.sql`), synchronisation 2-appareils sur les 4 tables push+pull + pull des 2 tables serveur `subscriptions`/`entitlements` (68 entités pullées), rejet explicite `PULL_ONLY_ENTITY` sur push client vers `subscriptions`/`entitlements`, rejet CHECK `shareNutritionDefault = true`, isolation RLS `owner_read` + écritures directes révoquées + `subscription_events` inaccessible aux clients, 6 politiques `storage_bucket_policies` privées vérifiées, et rejet `INVALID_ENTITY` sur `search_history`, `background_jobs`, `feature_flags_cache` et `subscription_events`.
- Les assertions de migration dans `tests/training.test.ts` et `tests/routines.test.ts` incluent désormais SQLite v16 ; `tests/bidirectional-sync.test.ts` et `tests/postgres.test.ts` vérifient les 68 entités pullées.

`npm run check` passe : formatage Prettier, ESLint (`--max-warnings=0`) sans erreur ni avertissement, TypeScript strict et 692 tests dans 91 fichiers. Exports Hermes Android (1710 modules, 6,7 Mo) et iOS (1715 modules, 6,7 Mo) réussis dans un dossier temporaire nettoyé ensuite. Aucune dépendance npm supplémentaire. Limites honnêtes : aucun pont natif HealthKit/Health Connect/Watch/Widgets compilé sur appareil (§151–§157 `IN_PROGRESS`), aucun billing store/Stripe live (§160 `IN_PROGRESS`), aucun bucket Storage cloud distant ni purge cloud active (§178, §181 `IN_PROGRESS`), aucun DSN Sentry ni planification OS native en production (§196–§197 `IN_PROGRESS`).

## Lot 29 — Web Companion, Admin Web RBAC, journal d’audit immuable, E2E et durcissement, 2026-09-21

733 tests passent dans 100 fichiers, dont 41 nouveaux :

- `tests/web-companion.test.tsx` (4 tests, §184, §194) : chargement SQLite v17 réel sur les 8 routes (`login`, `diary`, `history`, `progress`, `reports`, `recipes`, `routines`, `profile`), raccourcis clavier `1..8`, landmarks ARIA (`banner`, `navigation`, `aria-current="page"`, `#main-content`), bascule FR/EN, bandeau honnête `UNCONFIGURED`/`CONFIG_REQUIRED`, exports RGPD et zéro fuite des logs médicament / notes alimentaires privées.
- `tests/admin-rbac-audit.test.ts` (5 tests) & `tests/admin-web.test.tsx` (4 tests, §185–§188) : matrice RBAC 4×12 (`SUPPORT`, `MODERATOR`, `CONTENT_ADMIN`, `SUPER_ADMIN`), rejets `ADMIN_ROLE_REQUIRED` / `ADMIN_PERMISSION_DENIED` sans aucune mutation ni ligne d’audit, bootstrap/assignation/révocation avec protection du dernier `SUPER_ADMIN`, opérations Admin Food (`verifyFood`, `disableFood`, `mergeDuplicateFoods`, `resolveFoodReport`) et Modération/Contenu atomiquement auditées, rejet SQL `UPDATE` & `DELETE` sur `admin_audit_logs` avec `AUDIT_LOG_IMMUTABLE`, réouverture disque SQLite v17 et console `AdminWebApp` RBAC/a11y.
- `tests/e2e/` (5 fichiers, 11 tests, §206–§216, §270–§274) :
  - `e2e-training.test.tsx` (1 test, §206) : cycle complet routine → séance → exercice personnalisé → séries (`WARMUP`/`NORMAL`/`DROP_SET`/RPE) → superset → repos → PR → bilan → statistiques/muscles → UI History → réouverture disque SQLite v17.
  - `e2e-nutrition.test.tsx` (3 tests, §207–§209, §212) : journalisation manuelle via `BoundDiaryView`, lookup EAN-13 connu + cache hors ligne, code-barres inconnu → création aliment privé → lookup & log, recette multi-ingrédients `0,5×` + immutabilité du snapshot après édition.
  - `e2e-smart-planning.test.tsx` (3 tests, §210–§211, §213) : dictée/texte FR/EN à revue obligatoire (`VoiceLogView`), scan photo avec auto-purge `temp_ai_images` (`MealScanView`), plan repas 3 j avec exclusion allergènes + swap + log 1-clic + liste de courses normalisée soustrayant le garde-manger.
  - `e2e-social-integration.test.tsx` (3 tests, §214–§216) : follow/post `hideWeights`/like optimiste/blocage/signalement, partage journal privé via lien SHA-256 révocable + copie repas ami sans fuite de notes/médicaments, sync Apple Health avec déduplication anti-double-comptage dans `activity_adjustments`.
  - `e2e-full-product-scenario.test.tsx` (1 test, §270–§274) : scénario unifié complet Onboarding 6 étapes → Training + PR → Objectif Training-Aware → Nutrition/Recette/Plan → Eau/Poids/GLP-1 privé → Agrégats → Coach IA permissionné + brouillon confirmé → Clôture de journée & streaks → Export RGPD JSON/HTML → réouverture disque SQLite v17 + `PRAGMA integrity_check = ok` + outbox.
- `tests/hardening-perf-a11y.test.tsx` (16 tests, §193–§194, §205, §228–§229) : stress 120 workouts / 200 entrées / 50 exercices + pagination/index §175, a11y de 5 écrans clés, stress offline 100+ mutations disque + réouverture + `integrity_check` & `foreign_key_check`, dates civiles/bissextiles/DST EU & US, précision conversions unités et allocation macros 10 000 bps.
- `tests/postgres.test.ts` (+1 test, 23 tests PGlite au total) : dix-huitième migration (`202609210001_admin_rbac_audit_log.sql`), RLS refusant toute lecture/écriture non-admin, rejets `ADMIN_ROLE_REQUIRED`/`ADMIN_PERMISSION_DENIED`, exécution des 5 RPC admin `SECURITY DEFINER` avec écriture atomique dans `admin_audit_logs`, rejet `AUDIT_LOG_IMMUTABLE` sur `UPDATE`/`DELETE` même sous superuser, et rejet `INVALID_ENTITY` des tables admin dans les RPC de sync utilisateur.
- Les assertions de migration dans `tests/training.test.ts` et `tests/routines.test.ts` incluent désormais SQLite v17.

`npm run check` passe : formatage Prettier, ESLint (`--max-warnings=0`) sans erreur ni avertissement, TypeScript strict et **733 tests dans 100 fichiers**. `npx expo install --check` confirme des dépendances à jour, `npx expo-doctor` valide **20/20 contrôles**, et les exports Hermes Android (1712 modules, 6,8 Mo) et iOS (1717 modules, 6,8 Mo) réussissent dans un dossier temporaire nettoyé ensuite. Aucune dépendance npm supplémentaire. Limites honnêtes : les E2E et audits a11y/perf sur téléphones physiques iOS/Android, le déploiement des 18 migrations sur projet Supabase live, les sessions hébergées Web Companion/Admin, les webhooks billing store/Stripe et les ponts natifs HealthKit/Health Connect/Watch/Widgets restent à valider sur les environnements cibles.

## Lot 30 — retrait du Coach IA, caméra code-barres, finition UI, Edge Functions Supabase et serveurs Web, 2026-09-22

**789 tests passent dans 102 fichiers** (dont 67 nouveaux tests de lot 30 après retrait des 2 suites Coach IA) :

- Retrait propre du Coach IA (§125–§132, §173, §236) : suppression de `tests/ai-coach.test.ts` et `tests/ai-coach-ui.test.tsx` ainsi que des 9 fichiers Coach IA ; nouveaux tests de mise à niveau SQLite v17 → v18 (`tests/routines.test.ts`) et PostgreSQL #19 PGlite (`tests/postgres.test.ts`, **24 tests PGlite** au total : suppression `CASCADE` des 4 tables `ai_*`, contraintes 10 flags et `home_preferences`, listes blanches RPC 62 push / 64 pull). Smart Logging (§76–§81) et suivi santé/GLP-1 (§133–§136) vérifiés 100 % intacts.
- `tests/barcode-scanner-ui.test.tsx` (11 tests, §57) : parité FR/EN et intégration exacte des 23 clés `barcodeCamera.*` dans `src/i18n/messages.ts`, états de permission caméra `undetermined` → `granted`/`denied`, état `unavailable` et `onMountError`, validation GS1 `EAN-13`/`EAN-8`/`UPC-A`/`UPC-E`, rejet des codes invalides, verrou anti-double-scan + réinitialisation, bascule lampe torche, pont `createExpoCameraAdapter`, repli saisie manuelle permanent, et câblage complet du bouton `Scanner un code-barres` dans `FoodSearch.tsx` → `BarcodeScannerModal` → `onBarcodeLookup` → `onSelectFood`.
- `tests/ui-completeness.test.tsx` (10 tests, §102, §112, §139, §141, §148–§149, §191, §235, §237) : parité FR/EN et intégration exacte des 42 clés `uiPolish.*` dans `src/i18n/messages.ts`, réordonnancement/masquage/mode compact/tips de découverte live sur `TodayDashboard` & `BoundTodayView`, alertes allergènes + clause non-garantie obligatoire dans `FoodDetails`, `MealPlannerView`, `RecipeLibraryView` et chargement live via `authSync.getUserProfile()` dans `BoundPlanningView`, protocole de jeûne `CUSTOM` avec validation `fastingHours + eatingHours <= 24`, sous-onglets scrollables horizontaux + `reminderStatus` réel dans `BoundProgressView`, sélecteur 4 réactions (`LIKE`/`FIRE`/`CLAP`/`STRONG`) dans `SocialFeedView`, et recherche par jeton de lien partagé + métriques réelles classements + sélecteur comparaison opt-in dans `BoundSocialView`.
- `tests/edge-functions.test.ts` (43 tests, §49, §74, §76–§81, §160, §181, §224) : helpers Web-Platform `_shared/http.ts` (CORS, Bearer JWT, garde SSRF stricte HTTPS/443 bloquant localhost/privé/link-local/métadonnées IPv4 & IPv6, vérification HMAC SHA-256 temps constant), `usda-proxy` (`503 CONFIG_REQUIRED`, zéro fuite `USDA_API_KEY`), `recipe-import` (`400 SSRF_BLOCKED`, JSON-LD `@graph`, `requiresConfirmation: true`, `autoSaved: false`), `smart-logging` (`503 CONFIG_REQUIRED`, `requiresConfirmation: true`, `ephemeralMediaDeleted: true`), `billing-webhook` (`401 INVALID_SIGNATURE`, idempotence, 10 entitlements) et `account-delete` (`DELETE` requis, purge des 6 buckets Storage privés, cascade DB).
- `tests/web-server.test.ts` (3 tests, §184–§185) : démarrage réel de serveurs HTTP `127.0.0.1:0` sur base SQLite v18 disque temporaire (modes `companion` et `admin` via `web/server.ts`), en-têtes sécurité stricts (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Content-Security-Policy`), routes HTML SSR + JSON/export et contrôle RBAC Admin.
- `tests/contract.test.ts` (2 tests) : 277/277 sections contractuelles présentes dans `FEATURE_MATRIX.md` (0 incohérence index/détail) et parité 100 % FR/EN dans `src/i18n/messages.ts`.

`npm run check` passe : formatage Prettier, ESLint (`--max-warnings=0`, 0 erreur, 0 avertissement), TypeScript strict (`tsc --noEmit`, 0 erreur) et **789 tests dans 102 fichiers**. `npx expo install --check` confirme des dépendances à jour (incluant `expo-camera` `~58.0.14`), `npx expo-doctor` valide **20/20 contrôles**, et les exports Hermes Android (**1716 modules, 6,7 Mo**) et iOS (**1721 modules, 6,7 Mo**) réussissent dans `.expo-verify-tmp` nettoyé ensuite. Limites honnêtes : le scan caméra physique, les E2E et audits a11y/perf sur téléphones iOS/Android, le déploiement des 19 migrations et 5 Edge Functions sur projet Supabase live (`supabase/DEPLOYMENT.md`), les secrets serveur USDA/Vision/STT/Billing et les ponts natifs HealthKit/Health Connect/Watch/Widgets restent à valider sur les environnements cibles.
