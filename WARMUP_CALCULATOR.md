# Calculateur d’échauffement — lot 13

§37 est livré pour les séries de travail poids + répétitions. Dans une séance active, le bouton « Calculateur d’échauffement » apparaît sur les séries non validées hors WARMUP. Une charge et des répétitions positives sont nécessaires. L’aperçu est disponible aussi dans un superset ; l’insertion demande de sortir d’abord l’exercice du groupe pour préserver ses tours guidés. Les autres types de suivi ne sont pas interprétés comme des charges de travail.

## Configuration et calcul

Le formulaire utilise l’unité du profil à son ouverture. Les réglages kg et lb sont indépendants. Il propose 2 à 8 paliers, chacun avec un pourcentage et un nombre de répétitions modifiables, ainsi qu’un pas de charge totale. La configuration initiale est 40 % × 8, 60 % × 5, 80 % × 3, avec un pas de 2,5 kg ou 5 lb. Ces valeurs sont éditables avant toute insertion.

Les pourcentages doivent être strictement croissants, entre 0,1 et 99,9 avec une décimale. Chaque palier accepte 1 à 10 000 répétitions entières. Le pas est compris entre 0,001 et 2 000, avec trois décimales. Virgule et point sont acceptés ; champs vides, valeurs négatives, exposants et précision excessive restent invalides. La charge de travail suit la borne canonique existante de 2 000 kg.

Pour chaque palier : convertir la charge de travail dans l’unité choisie, multiplier par le pourcentage, puis arrondir **vers le bas** à un multiple du pas. Le calcul utilise des millièmes pour la grille ; une tolérance de 1e-10 sur le quotient neutralise les erreurs flottantes aux multiples exacts. Les charges produites sont converties en kg pour le stockage, avec le facteur existant 0,45359237 kg/lb.

Les résultats doivent rester positifs, strictement croissants après arrondi et inférieurs à la charge de travail. Si la grille produit zéro ou deux charges identiques, le calcul refuse l’ensemble avec une explication ; aucun palier n’est retiré ou ajusté silencieusement. Par exemple, 103 kg avec les pourcentages initiaux et un pas de 1,25 kg donnent 40, 61,25 et 81,25 kg. Le calcul ne suppose ni une barre minimale ni un inventaire de disques : §36 permet de vérifier séparément le montage disponible.

## Aperçu et ajout

Prévisualiser lit un état SQLite cohérent, sans écriture de séance, de réglages ou d’outbox. La charge et les répétitions de travail sont affichées avec toutes les séries proposées. Modifier un champ ou ajouter/retirer un palier retire immédiatement l’aperçu. Fermer abandonne le brouillon. FR/EN, format des nombres et kg/lb sont couverts par les tests de parcours hors ligne.

« Ajouter avant la série de travail » crée des identités nouvelles de type WARMUP, non validées, sans RPE, RIR, durée ou distance. La série de travail conserve ses valeurs ; l’ordre des séries existantes est conservé et leurs positions sont réindexées. Les tombstones restent intacts. Les séries ajoutées restent éditables, supprimables et validables par les commandes Training existantes. Leurs performances sont exclues des records et du volume de travail suivant les règles déjà en place.

L’ajout, les changements de position, leur outbox, les réglages et le reçu d’idempotence partagent une transaction. Un aperçu capture les identités/révisions de l’exercice, de son occurrence et de toutes ses séries vivantes ordonnées. L’ajout relit la source et recalcule les propositions. Toute modification concurrente de ces données, fermeture de séance ou suppression de la source impose une nouvelle revue. Une seconde prévisualisation concurrente ne peut donc pas ajouter à partir de l’ancien état.

Un UUID de demande reste stable lors d’un réessai. Le reçu durable reconnaît une demande déjà appliquée et retourne les mêmes identités sans écriture, même après redémarrage ou suppression ultérieure d’une série. Réutiliser cet UUID avec un autre contenu est refusé. Un double appui est également bloqué dans l’interface ; saisie et fermeture sont désactivées pendant l’opération. Les erreurs de lecture proposent un réessai ; les erreurs d’écriture conservent le brouillon et l’aperçu, sauf si la source est devenue invalide.

## Persistance et limites de validation

`WarmupCalculatorService` utilise les `workout_sets` existants et `local_settings`. Les réglages `{ version: 1, configuration }` sont mémorisés lors de l’ajout sous `warmup-calculator:<owner>:<unit>`. Les reçus `{ request, ids }` vivent sous `warmup-applied:<owner>:<request UUID>`. Les documents sont validés ; une lecture corrompue ou d’une autre version/unité échoue sans effacement. Aucun compactage automatique des reçus n’est introduit. Les aperçus non appliqués ne sont pas persistés.

Aucune dépendance ni migration SQLite/PostgreSQL supplémentaire. Les séries et leurs positions alimentent l’outbox existante ; les réglages et reçus restent locaux. Le protocole distant conserve sa granularité par entité : l’atomicité de la génération est locale, pas une transaction multi-entités sur le serveur.

Les tests couvrent calcul, vraies transactions SQLite, fermeture/réouverture, isolation, échecs injectés, RPC/RLS sous PostgreSQL embarqué et interface avec hôtes React Native simulés. Le rendu, le clavier et les gestes sur téléphone restent à vérifier ; le transport cloud de l’application reste désactivé.
