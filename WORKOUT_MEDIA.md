# Médias de séance — lot 9

Depuis Historique → Détail d’une séance terminée → Photos et vidéos, choisir un fichier dans la photothèque. L’app en conserve une copie privée durable, disponible hors ligne après redémarrage. Les légendes se sauvegardent explicitement ; supprimer une pièce jointe demande confirmation et conserve l’original de la photothèque.

Lot 14 : ce parcours est aussi accessible depuis le bilan d’une séance active, avant sa clôture. La finalisation conserve les médias ; revenir à la séance garde les fichiers déjà importés. Abandonner la séance écrit leurs tombstones atomiquement avec le statut DISCARDED ; leurs copies sont nettoyées au démarrage ou à la prochaine passe de nettoyage. Une importation en cours revérifie le statut avant commit et nettoie son fichier STAGED si la séance est abandonnée. Les séances abandonnées ne reçoivent aucune pièce jointe. Voir [WORKOUT_SUMMARY.md](WORKOUT_SUMMARY.md).

## Formats et lecture

Photos JPEG, PNG, WebP et HEIC : 20 Mio maximum. Vidéos MP4 et MOV : 100 Mio maximum. Les dimensions fournies doivent être positives, au plus 16 384 pixels par côté. La signature du conteneur et la taille réelle sont contrôlées avant et après copie ; le nom et le MIME annoncés par le sélecteur ne font pas autorité. Cela ne garantit pas que chaque codec soit décodable sur chaque téléphone. Une erreur d’image/vidéo est visible et une commande permet de recharger le lecteur.

L’ouverture est explicite. Les vidéos utilisent les contrôles natifs sans lecture automatique et leur lecteur est libéré à la fermeture. L’app n’active ni caméra, ni microphone, ni lecture vidéo en arrière-plan. Les libellés et erreurs sont disponibles en français et en anglais.

## Persistance et interruptions

`WorkoutMediaService` sérialise les opérations médias et délègue les fichiers et le sélecteur aux interfaces `MediaFiles` et `MediaPicker`. L’adaptateur Expo stocke chaque copie dans `Paths.document/workout-media/<owner UUID>/<media UUID>.<extension autorisée>`. Les chemins sont reconstruits pour le téléphone courant, jamais enregistrés dans les payloads synchronisables.

SQLite v6 ajoute les métadonnées `workout_media` et le journal local `workout_media_files`. Une ligne STAGED précède la copie ; les métadonnées, l’outbox et le passage à READY sont validés ensemble après vérification. Un échec de copie ou de transaction laisse une trace nettoyable. Une suppression écrit le tombstone et DELETE_PENDING avant d’effacer le fichier ; si l’effacement échoue, la pièce jointe est masquée et le nettoyage peut être relancé. Il reprend également au démarrage et à la lecture des médias. Les fichiers d’un autre propriétaire sont ignorés.

Le sélecteur conserve localement la séance cible et l’identité de l’import. Si Android détruit l’activité pendant la sélection, le résultat en attente est récupéré au démarrage et rattaché à cette séance. L’identité stable évite un doublon après un commit suivi d’une interruption avant nettoyage du marqueur. Un échec de récupération affiche une indication et permet de sélectionner à nouveau le média.

## Confidentialité et synchronisation

L’outbox contient uniquement identité, propriétaire, relation à la séance, type, taille, dimensions, durée, légende, position et révisions/dates. Aucun chemin, nom de fichier source, base64 ou champ EXIF n’y est ajouté. Les métadonnées EXIF ne sont pas demandées au sélecteur ; **la copie binaire peut néanmoins conserver les métadonnées présentes dans le fichier**. Ce lot ne prétend pas anonymiser les images.

La migration PostgreSQL crée la table, ses contraintes, sa RLS propriétaire et l’extension de la RPC idempotente. Le transport distant reste désactivé tant que l’authentification et le pull ne sont pas raccordés. Aucun bucket ou transfert de fichiers cloud n’est livré : §178 conserve NOT_STARTED. Une métadonnée sans copie locale s’affiche comme fichier indisponible. Une future suppression reçue du serveur déclenchera aussi le nettoyage local.

Le partage textuel n’inclut ni médias ni légendes. Répéter/copier une séance ou la convertir en routine ne copie pas ses pièces jointes. Leurs fichiers restent privés dans le stockage de l’app, sans URL publique. La désinstallation peut effacer ces copies ; ce stockage local n’est pas une sauvegarde cloud.

## Moteur commun — lot 15

`WorkoutMediaService` délègue désormais à `MediaService`, partagé avec `ExerciseMediaService`. Une file commune sérialise les opérations et le sélecteur, mais tables, journaux, marqueurs et dossiers privés restent séparés. Les fichiers de séance conservent leur chemin historique et les anciens marqueurs de sélection restent lisibles. Les médias d’exercice sont consultables par sa fiche ; abandonner une séance ne les supprime pas. Voir [CUSTOM_EXERCISES.md](CUSTOM_EXERCISES.md).

## Validation et limites

Les tests automatisés couvrent import, taille/signature, fichiers manquants ou partiels, pannes SQLite/outbox, reprise du nettoyage, isolation, réouverture SQLite, récupération Android et idempotence. Les tests UI exercent sélection/annulation/erreur, légende, lecture/rechargement, absence d’autoplay et suppression confirmée. Les adaptateurs natifs sont testés avec des doublures : bibliothèque réelle, codecs, permissions, destruction d’activité et lecture sur téléphone restent à vérifier. Voir [TESTING.md](TESTING.md).
