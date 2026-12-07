# Sélecteur d’exercices — lot 16

§19 est livré pour la bibliothèque locale, dans Training et l’éditeur de routine. La création d’exercice et sa fiche restent disponibles ; voir [CUSTOM_EXERCISES.md](CUSTOM_EXERCISES.md).

## Recherche et filtres

La recherche réagit à chaque saisie, sans requête réseau. Noms, muscles et équipements sont comparés sans distinction de casse, d’accents ni d’espaces répétés. Le nom utilise une recherche par sous-chaîne ; le filtre musculaire inclut le muscle principal et les secondaires. Les filtres se combinent : muscle, équipement, favoris, récents, personnalisés et l’un des sept types de suivi. Réinitialiser retire tous les filtres et revient à la première page.

Les récents sont les exercices présents dans une séance active ou terminée, classés par date de début de leur dernière séance, puis nom et UUID. Les occurrences répétées sont dédupliquées. Séances abandonnées, futures et autres propriétaires sont exclues. Aucun délai d’expiration arbitraire n’est appliqué ; le filtre permet de retrouver les exercices déjà utilisés. Les ajouts à une routine seule ne constituent pas encore une utilisation en séance.

Les favoris sont enregistrés explicitement par exercice dans SQLite, par propriétaire, et retrouvés après redémarrage. Les réessais appliquent une valeur cible, sans inverser deux fois le favori. Une lecture ou écriture en erreur est visible et peut être réessayée ; un document corrompu n’est jamais remplacé silencieusement.

Toutes les définitions actuellement disponibles sont personnelles, créées ou importées. Le filtre Personnalisés les conserve donc toutes ; aucun catalogue natif n’est simulé. L’arrivée du catalogue §15 devra ajouter sa provenance et adapter ce filtre.

## Résultats et sélection

Chaque carte affiche nom, muscle principal, équipement, favori et accès à la fiche. La miniature utilise la première photo d’exercice disponible localement, dans l’ordre des médias. Une absence de photo, un fichier indisponible ou une pièce jointe vidéo seule affiche un état de remplacement ; aucune vidéo ne démarre dans la liste. Une erreur de chargement d’image propose un réessai.

La liste affiche 30 exercices par page, avec compteur et navigation jusqu’au dernier résultat. Changer un filtre revient à la première page ; une réduction des résultats ramène automatiquement à une page valide. Les homonymes gardent leurs identités propres.

Le mode multiple conserve une sélection ordonnée de 1 à 100 exercices distincts, même quand les filtres ou la page les masquent. La sélection reste visible séparément, avec retrait individuel, remise à zéro et compteur. Ajouter crée les occurrences dans l’ordre choisi, chacune avec une série initiale vide. Un exercice déjà présent peut recevoir une nouvelle occurrence lors d’une nouvelle demande volontaire.

La sélection simple et multiple utilisent la même commande transactionnelle. Sélection, double soumission et bascule du sélecteur sont bloquées pendant l’écriture. Un échec conserve la sélection soumise ; Réessayer réutilise son UUID. Aucun enfant ni élément d’outbox ne subsiste après un échec intermédiaire. Un reçu enregistré avec les enfants empêche les doublons après perte de réponse ou redémarrage, et ne ressuscite pas une occurrence supprimée ultérieurement.

## Persistance et limites

`ExerciseLibraryService` lit favoris et usages dans une transaction cohérente. `exerciseSearch` filtre et trie sans modifier les entités. `TrainingService.addExercises` et `RoutineService.addExercises` réutilisent leurs commandes d’ajout existantes dans une transaction unique avec le reçu.

SQLite reste en v8 : aucun changement de schéma ni dépendance supplémentaire. `local_settings` stocke les favoris versionnés sous `exercise-favorites:<owner>` et les reçus sous `exercise-selection:<owner>:<workout|routine>:<request UUID>`. Ces données restent locales, sans outbox ni purge automatique. Les enfants utilisent les entités et la RPC existantes ; la transaction distante demeure par entité, pas par sélection complète.

266 tests passent dans 32 fichiers. Recherche combinée, isolation, réouverture SQLite, rollback, réessais, parcours UI hors ligne et RPC/RLS embarquées sont validés ; voir [TESTING.md](TESTING.md). Les miniatures utilisent des hôtes natifs simulés dans les tests. Validation tactile/lecteur d’écran sur appareil, catalogue prérempli et synchronisation des favoris restent à réaliser.
