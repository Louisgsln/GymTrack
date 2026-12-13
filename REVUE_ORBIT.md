# Revue d’Orbit avant distribution

13 décembre 2026 · iOS et Android · SDK Expo 58

## Résultats

Les exports de production sont passés de **138,0 à 82,8 Mo** par plateforme. Le gain de **55,3 Mo** provient principalement du réencodage des démonstrations. Les vidéos et les aliments restent disponibles sans réseau.

| Contenu pour une plateforme      |         Avant |        Après |         Gain |
| -------------------------------- | ------------: | -----------: | -----------: |
| 924 vidéos                       |      90,62 Mo |     48,52 Mo |     42,10 Mo |
| Images, dont les aperçus         |      28,02 Mo |     17,75 Mo |     10,28 Mo |
| Code Hermes et données intégrées |      18,90 Mo |     16,00 Mo |      2,90 Mo |
| Polices et autres fichiers       |       0,49 Mo |      0,49 Mo |            — |
| **Total iOS**                    | **138,04 Mo** | **82,76 Mo** | **55,28 Mo** |
| **Total Android**                | **138,04 Mo** | **82,75 Mo** | **55,29 Mo** |

Mesure par plateforme avec un million d’octets par Mo, arrondie indépendamment par ligne. Le détail des catégories prend iOS comme référence. Le calcul additionne le programme Hermes et les fichiers uniques du manifeste Metro. Les outils de conception, les photos de référence et les GIF présents dans le dépôt étaient déjà absents des exports.

Une simulation ZIP des mêmes fichiers avec Deflate au niveau 6 donne **124,3 Mo avant et 71,7 Mo après**, sur chaque plateforme. Cette comparaison isole le gain sur les contenus compressés.

Le chiffre final sur téléphone dépend aussi des bibliothèques natives, des extensions, de la compression et du modèle d’appareil. Les tailles de téléchargement par variante se vérifient dans [App Store Connect](https://developer.apple.com/help/app-store-connect/manage-builds/view-builds-and-metadata/) et à partir du bundle Android avec [bundletool](https://developer.android.com/tools/bundletool). Aucun envoi vers les stores n’a été effectué.

## Ce qui a changé

- **Démonstrations.** Les 69 250 images des 924 vidéos ont gardé leur définition, avec 915 vidéos en 640 × 360 et 9 en 1 024 × 576. Les vidéos restent en H.264 à 24 images par seconde. La compression est avec perte. Le score de similarité structurelle moyen par vidéo, comparé aux fichiers précédents, est de 0,995 sur 1. Les 1 848 affiches et miniatures conservent leurs dimensions. Les pixels de l’icône et du logo de démarrage ont été vérifiés à l’identique.
- **Recherche alimentaire.** L’index fournit le code-barres et les lignes du catalogue utilisent un encodage compact. Les 30 000 fiches reconstituées ont été comparées à l’extrait initial. Les tests couvrent les accents, les marques, le signe % et la recherche par code-barres.
- **Démarrage et session.** Une base invitée neuve évite 937 créations et opérations de synchronisation associées. Sur SQLite de test, son empreinte logique passe de 4 845 568 à 1 765 376 octets, indépendamment de la taille de téléchargement. Les données existantes sont conservées. Une réponse de renouvellement vide ou tronquée préserve le compte enregistré. Une révocation explicite ferme la session.
- **Suivi.** Les modifications des repas actualisent Aujourd’hui et Progrès. Le changement de profil actualise le poids cible et les allergènes. Aujourd’hui et Séance partagent la lecture de la séance active. L’album privé se charge à l’ouverture. Sur Android, les onglets Journal et Progrès libèrent le bouton Retour lorsqu’ils passent en arrière-plan.
- **Conservation des données.** Les nouveaux reçus de fin de séance utilisent une empreinte de taille fixe. Les anciens reçus restent lisibles. La suppression de compte couvre les reçus liés à son identifiant et préserve ceux des autres comptes.
- **Configuration native.** Le scanner conserve la caméra, le micro est retiré et la superposition Android reste réservée au développement. Les versions Android de distribution utilisent R8 et la suppression des ressources inutilisées. Le décodeur GIF facultatif est désactivé. Les ressources d’édition sont exclues de l’envoi à EAS.

## Contrôles et limites

| Vérification      | Résultat et portée                                                                                                                                                                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tests applicatifs | 1 289 tests dans 132 fichiers, dont les flux de compte, les migrations, les cinq onglets, les rapports et la synchronisation simulée.                                                                                                                                        |
| Dépendances       | Expo Doctor valide 20 contrôles. Les versions installées correspondent au SDK. L’audit npm hors développement passe de 12 à 8 alertes, toutes modérées. Elles proviennent des chaînes de dépendances de glob, minimatch et css-what.                                         |
| Médias            | Décodage des 924 boucles, vérification des formats, durées et doublons. Les comparaisons automatiques ne valident pas la technique sportive.                                                                                                                                 |
| Paquets mobiles   | Exports Hermes, contrôle des fichiers intégrés iOS et Android, génération du projet Android de test et inspection des permissions. Le contrôle par empreinte des MP4 est aussi prévu dans la compilation native sur le bundle Android et l’application iOS du simulateur.    |
| Distribution      | Sur ce poste Windows, ni compilation Xcode, ni build Android signé, ni essai sur appareil physique. L’identifiant d’équipe Apple est absent de la configuration locale. Vérifier la signature, les extensions et les tailles par appareil dans l’environnement de diffusion. |

## Reproduire les mesures

1. Installer les dépendances avec `npm ci`, puis exécuter `npm run check`, `npm run typecheck:scripts`, `npm run build:web`, `npx expo install --check` et `npx expo-doctor`.
2. Lancer `npm run size:mobile`. Le contrôle vérifie les deux programmes Hermes, le nombre de vidéos et un plafond interne de **90 Mo** par export, choisi pour repérer les régressions. La commande `node scripts/mobile-size.mjs chemin/vers/export --report-only` permet de mesurer un ancien export sans appliquer le plafond.
3. Pour une compilation native, lancer `python scripts/check-packaged-media.py chemin/vers/paquet` sur un AAB, APK, IPA ou dossier .app de la même révision. La commande vérifie chaque vidéo par son empreinte, même si le compilateur a changé son nom. Tester ensuite hors ligne la connexion déjà établie, le journal, le scanner, une séance complète et les widgets sur appareils réels.
