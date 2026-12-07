# Calculs Nutrition

Un nutriment est une clé extensible accompagnée d’une valeur et d’une unité : `kcal`, `kJ`, `g`, `mg` ou `µg`. Le registre canonique (`src/types/nutrition.ts`, `src/features/nutrition/nutrients.ts`) couvre les 35 nutriments standards des sections §44–§45 (`energy_kcal`, `energy_kj`, `protein`, `carbohydrates`, `fat`, `fiber`, `sugars`, `added_sugars`, `saturated_fat`, `monounsaturated_fat`, `polyunsaturated_fat`, `trans_fat`, `sugar_alcohols`, `cholesterol`, `sodium`, `salt`, `potassium`, `calcium`, `iron`, `magnesium`, `zinc`, `phosphorus`, vitamines A, B1–B12, C, D, E, K) et reste ouvert à toute clé supplémentaire (`extraMicros`).

Une valeur inconnue reste absente (`undefined`) ; elle ne devient jamais un zéro calculé. L’UI affiche `—` pour les nutriments non renseignés et signale les totaux comme partiels lorsque certaines entrées ne renseignent pas tous les nutriments.

## Portions, conversions et snapshots

- **Mise à l’échelle** : `nutrimentsDeBase × quantité / baseQuantity` (ex. `per 100 g × grammes / 100`), avec portions fractionnaires (`0.25`, `0.5`, `1.5`, `2.25`, …) ou quantités libres en `g`/`ml`. Les valeurs non positives ou non finies sont rejetées (`DomainError('INVALID_SERVING')`).
- **Conversions sans perte ni arrondi source** :
  - Énergie : `1 kcal = 4.184 kJ` (`kcalToKj`, `kjToKcal`).
  - Masse : `1 g = 1000 mg = 1 000 000 µg` (`convertMassUnit`, `convertNutrientAmount`).
  - Sodium / sel : `saltG = sodiumMg × 2.5 / 1000` (`sodiumMgToSaltG`, `saltGToSodiumMg`).
  - Toute conversion entre dimensions incompatibles (ex. `kcal` vers `g`) lève `DomainError('INCOMPATIBLE_NUTRIENT_UNITS')`.
- **Snapshot immuable** : chaque entrée du journal (`food_diary_entries`) copie ses `nutrients` et son `foodSnapshot` avant insertion. Une modification ultérieure de l’aliment source (catalogue interne, cache ou aliment personnel) ne modifie jamais l’historique déjà enregistré. Aucun arrondi n’est appliqué avant le rendu.

## Totaux journaliers et dates civiles

Les totaux additionnent les snapshots actifs (`deletedAt === null`) du jour civil local (`YYYY-MM-DD`), indépendamment des timestamps UTC. Les unités de masse compatibles sont converties dans l’unité du premier snapshot ; une unité incompatible produit une erreur.

## Qualité et plausibilité (§59)

`computeFoodQuality` calcule un score de `0` à `100`, une étiquette honnête (`VERIFIED`, `TRUSTED`, `COMMUNITY`, `PERSONAL`) et des avertissements non bloquants : écart Atwater (`4·P + 4·G + 9·L`) supérieur à 25 % par rapport aux calories déclarées, somme des macros supérieure à `1.1 × baseQuantity`, graisses saturées/trans supérieures aux lipides totaux, sucres supérieurs aux glucides, sucres ajoutés supérieurs aux sucres ou incohérence sodium/sel. Aucun aliment communautaire ou personnel n’est présenté comme vérifié.

## Quick Add et périmètre suivant

Quick Add (§61) accepte calories, protéines, glucides, lipides, ainsi que fibres et polyols facultatifs sans fabriquer de micronutriments absents.

## Repas enregistrés, recettes, objectifs et analytique (lot 22)

- **Repas enregistrés et recettes (§70–§72)** : `computeRecipeNutrition` somme les ingrédients actifs sans fabriquer de zéros pour les micronutriments omis (`partialNutrientKeys`), calcule `perServingNutrients = totalNutrients / totalServings` et `per100gNutrients = totalNutrients × 100 / totalYieldGrams` lorsque `totalYieldGrams` est renseigné. Chaque journalisation (`logSavedMeal`, `logRecipeServing`) crée des snapshots immuables indépendants avec reçu d’idempotence.
- **Objectifs en grammes et pourcentages (§82–§84)** : conversions à 4 kcal/g (protéines), 4 kcal/g (glucides) et 9 kcal/g (lipides). En mode `PERCENTAGE`, la somme `proteinPct + carbsPct + fatPct` doit valoir `100 %` (±0,01), vérifiée par Zod, SQLite v10 et PostgreSQL #11.
- **Moteur énergétique transparent (§88)** : formule Mifflin-St Jeor (BMR → TDEE × facteur d’activité → ajustement `CUT | MAINTAIN | BULK` via `weeklyRateKg × 7700 / 7`), plancher de sécurité 1200 kcal sauf override explicite `customBmrOverride` / `customTdeeOverride`, accompagné d’un avertissement non médical (`isMedicalAdvice: false`).
- **Objectifs journaliers et Training-Aware (§85–§87)** : résolution par priorité `CUSTOM > TRAINING/REST override > WORKOUT_HISTORY > PROGRAM > dayOfWeekTargets[jour] > objectif de base`, plus deltas entraînement/repos et objectifs par créneau de repas.
- **Calories d’exercice et anti-double-comptage (§89–§90)** : modes `OFF | ADD_TO_GOAL | PERCENTAGE`. `deduplicateExerciseCalories` déduplique par `(source, externalEventId)`, chevauchement temporel ≥ 50 % et séances de même date/durée en conservant la source prioritaire.
- **Glucides nets régionaux (§91)** : en mode `NET_CARBS`, la règle US soustrait fibres et polyols (`max(0, carbs - fiber - sugarAlcohols)`) tandis que la règle EU ne re-soustrait pas les fibres déjà exclues sur les étiquettes européennes (`max(0, carbs - sugarAlcohols)`).
- **Analytique (§92–§95)** : modes de tableau de bord `MACROS | BALANCED | HEART | LOW_CARB | CUSTOM`, vue journalière complète des 35 nutriments, classement neutre des contributeurs (`FoodAnalysis`) et répartition par repas (`MacrosByMeal`), en conservant explicitement les valeurs inconnues (`—`) et la couverture partielle.
