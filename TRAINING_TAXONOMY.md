# Muscles et équipements — lot 19

Les sections §16–17 disposent de référentiels extensibles, disponibles hors ligne dans la création d’exercice et les filtres de bibliothèque. Le catalogue initial d’exercices, ses alias et sa provenance §15 restent à livrer.

## Identifiants et libellés

`src/features/training/taxonomy.ts` définit 19 muscles et 13 équipements avec identifiants stables et libellés FR/EN. Les identifiants n’indiquent pas le type de suivi : un équipement peut servir à plusieurs types d’exercice.

| Muscle      | Français              | Anglais     |
| ----------- | --------------------- | ----------- |
| chest       | Pectoraux             | Chest       |
| upper_chest | Haut des pectoraux    | Upper chest |
| back        | Dos                   | Back        |
| lats        | Grands dorsaux        | Lats        |
| traps       | Trapèzes              | Traps       |
| rear_delts  | Deltoïdes postérieurs | Rear delts  |
| front_delts | Deltoïdes antérieurs  | Front delts |
| side_delts  | Deltoïdes latéraux    | Side delts  |
| biceps      | Biceps                | Biceps      |
| triceps     | Triceps               | Triceps     |
| forearms    | Avant-bras            | Forearms    |
| abs         | Abdominaux            | Abs         |
| obliques    | Obliques              | Obliques    |
| glutes      | Fessiers              | Glutes      |
| quadriceps  | Quadriceps            | Quadriceps  |
| hamstrings  | Ischio-jambiers       | Hamstrings  |
| calves      | Mollets               | Calves      |
| adductors   | Adducteurs            | Adductors   |
| lower_back  | Lombaires             | Lower back  |

| Équipement      | Français        | Anglais         |
| --------------- | --------------- | --------------- |
| barbell         | Barre           | Barbell         |
| dumbbell        | Haltère         | Dumbbell        |
| cable           | Poulie          | Cable           |
| machine         | Machine         | Machine         |
| smith_machine   | Machine Smith   | Smith Machine   |
| bodyweight      | Poids du corps  | Bodyweight      |
| assisted        | Assistance      | Assisted        |
| kettlebell      | Kettlebell      | Kettlebell      |
| resistance_band | Bande élastique | Resistance Band |
| ez_bar          | Barre EZ        | EZ Bar          |
| trap_bar        | Trap bar        | Trap Bar        |
| plate           | Disque          | Plate           |
| other           | Autre           | Other           |

## Création et recherche

Les listes se déplient à côté des champs libres. Leur recherche accepte identifiants et libellés dans les deux langues, sans distinction de casse ni d’accents. La sélection remplit le champ dans la langue active. Les muscles secondaires se sélectionnent/désélectionnent individuellement ; le muscle principal est exclu et les doublons entre langues sont supprimés à la validation.

À la création depuis l’interface, une valeur reconnue exactement devient l’identifiant canonique. Les valeurs libres restent autorisées et conservent les règles existantes : espaces extérieurs retirés, secondaires normalisés en minuscules, limite de 80 caractères par valeur. Ainsi « Épaules » reste une extension et n’est pas assimilé arbitrairement à un deltoïde.

Les filtres de bibliothèque cherchent dans les rôles principaux et secondaires, se combinent avec l’équipement et les autres filtres, et restent valides après changement de langue. La recherche demeure partielle : « dos » peut retrouver plusieurs libellés contenant ce terme. Les statistiques musculaires reconnaissent aussi les deux langues dans leur recherche.

## Stockage et compatibilité

Les champs `primaryMuscle`, `secondaryMuscles` et `equipment` restent des chaînes extensibles dans l’entité existante. Aucun enum fermé, package, table ou migration supplémentaire : SQLite v8 et huit migrations PostgreSQL conservés. L’ajout d’une entrée au référentiel ne nécessite pas de réécrire les exercices.

Les anciennes valeurs et celles importées ne sont pas réécrites. Seuls les identifiants canoniques sont traduits à l’affichage dans la bibliothèque, les fiches, les statistiques et le bilan ; les autres valeurs conservent leur texte. La recherche peut reconnaître un ancien libellé FR/EN, sans écriture. Le partage de routine conserve les identifiants et les extensions.

Le calcul statistique garde sa normalisation existante et sépare toujours travail principal, secondaire et combiné. Il ne fusionne pas rétroactivement les synonymes : une ancienne valeur « Pectoraux » et `chest` peuvent former deux lignes. Les changements de langue et les recherches ne touchent ni les définitions, ni l’historique, ni l’outbox. Voir [MUSCLE_STATISTICS.md](MUSCLE_STATISTICS.md).

## Validation

Les tests couvrent les 32 entrées contractuelles, les correspondances FR/EN, Unicode, rôles et doublons, valeurs libres, filtres combinés, création par les vrais composants/services/SQLite et partage de routine. Les régressions statistiques et bilan vérifient les libellés traduits avec les mêmes mesures. Les hôtes React Native sont simulés ; rendu, gestes et lecteurs d’écran restent à vérifier sur téléphone.
