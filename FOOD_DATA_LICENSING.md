# Food Data Sources & Licensing

Orbit combines offline catalogs with online providers and keeps the source of each food.

## Authorized Data Sources

| Provider ID       | Source                                                                             | License / Terms                                                                           | Quality Label                                                             | Network Requirement                                                                      |
| ----------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `INTERNAL`        | GymTrack original starter catalog (`src/features/nutrition/providers/internal.ts`) | Original GymTrack reference data                                                          | `VERIFIED`                                                                | Offline (bundled)                                                                        |
| `INTERNAL`        | [Anses, Ciqual 2025, v1, 19 November 2025](https://doi.org/10.57745/RDMHWY)        | [Licence Ouverte Etalab 2.0](https://www.data.gouv.fr/pages/legal/licences/etalab-2-0)    | `VERIFIED`                                                                | Offline (bundled)                                                                        |
| `CUSTOM`          | User-created private foods (`user_foods` table)                                    | User-owned private data (`visibility: 'PRIVATE'` by default)                              | `PERSONAL`                                                                | Offline-first (optional user-scoped sync)                                                |
| `OPEN_FOOD_FACTS` | [Open Food Facts API v2](https://world.openfoodfacts.org)                          | **Open Database License (ODbL 1.0)** for database; CC BY-SA 3.0 for individual content    | `COMMUNITY`                                                               | Online with local SQLite `food_cache`                                                    |
| `USDA`            | [USDA FoodData Central API v1](https://fdc.nal.usda.gov)                           | **CC0 1.0 Public Domain** (U.S. Department of Agriculture, Agricultural Research Service) | `VERIFIED` (Foundation / SR Legacy / Survey FNDDS) or `TRUSTED` (Branded) | Online with user/app API key (`CONFIG_REQUIRED` when absent) + local SQLite `food_cache` |

## Attribution Requirements

- **Open Food Facts**: Whenever Open Food Facts data is displayed or exported, attribute `Open Food Facts` under the **ODbL 1.0** license (`https://opendatacommons.org/licenses/odbl/`). Requests identify the client with an explicit `User-Agent` header and respect API rate limits (`429` surfaces as `RATE_LIMITED`).
- **USDA FoodData Central**: Attribute `U.S. Department of Agriculture, Agricultural Research Service, FoodData Central` (`https://fdc.nal.usda.gov`). Public domain data; requires a valid `data.gov` API key configured by the deployment.
- **GymTrack Internal Starter Catalog**: Authored directly in-repo with standard nutritional reference profiles and bilingual (FR/EN) names and household servings. Contains zero scraped records.
- **User Custom Foods**: Strictly private to `owner_id` by default. Never shared with third-party services or other users without explicit future opt-in.

## Open Food Facts France

The separate [product extract](src/data/off-fr.json) is adapted from [the Open Food Facts export](https://static.openfoodfacts.org/data/fr.openfoodfacts.org.products.csv.gz), © Open Food Facts contributors, under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Redistribute that database under ODbL 1.0 and make its machine-readable form available to users. No product images are included.

Download the compressed export with its original modification time and run `python scripts/import-off-fr.py path/to/fr.openfoodfacts.org.products.csv.gz`. The importer selects 30,000 frequently scanned products sold in France with valid identifiers, a name, a brand and consistent energy and macronutrient values. It deduplicates normalized name and brand pairs. Optional nutrients remain absent when unknown. The file records its own snapshot date.

Each line of `rowsAscii` corresponds to the same line of `index`. Read the barcode after the last space of the index line. Apply UTF-8 percent decoding to the data line, then split it on `|` to obtain name, brands, unit, allergens, kcal, protein, carbohydrates, fat, fiber, sugars, saturated fat and salt per 100 g or 100 ml.

Local suggestions use the separate extract and the device cache. Explicit online searches use [Search-a-licious](https://search.openfoodfacts.org/) and remote barcode lookups use Product Opener v2.

## Anses Ciqual 2025

Credit the source as [Anses, Table de composition nutritionnelle des aliments Ciqual 2025, 19 November 2025](https://doi.org/10.57745/RDMHWY). The original dataset by Laure Du Chaffaut, Marine Oseredczuk and Julie Gauvreau-Béziat is published on Recherche Data Gouv. Orbit created this extract independently. Its use implies no endorsement by Anses.

The bundled `src/data/ciqual2025.json` contains 3,339 of the 3,484 original entries. The extract skips 145 rows without a numerical EU energy value in kcal. Each `ciqual-<alim_code>` identifier retains the original food code. When two unbranded labels normalize to the same name, search keeps the starter entry and its household servings. The original Ciqual entry remains accessible by ID.

The extract maps 31 nutrient columns per 100 g, including beverages by mass. It uses EU 1169/2011 energy and the N × 6.25 protein column. Unknown amounts, traces and values below a threshold remain absent. Explicit zeroes are preserved. Seven longer labels have shorter display names and retain the original in the description.

To reproduce the extract with Python 3.10+ and curl, run `python scripts/import-ciqual.py`. Alternatively, pass the path to the [French XLSX workbook](https://entrepot.recherche.data.gouv.fr/api/access/datafile/666260) as its sole argument. The script checks the pinned SHA-256 digest before parsing. Run `npx vitest run tests/ciqual.test.ts` to validate all records.

## Caching & Offline Provenance

- Remote lookup and search results are persisted locally in the non-synced `food_cache` SQLite table with explicit `provider`, `external_id`, `last_synced_at`, and `expires_at` metadata.
- Stale cache entries remain usable offline with an explicit `isStale: true` flag so users are never blocked without connectivity and always see honest freshness state.
- Logged diary entries store immutable nutrient snapshots (`foodSnapshot` + `nutrients`), preserving historical accuracy even if cache entries expire or custom foods are later edited.

## Prohibited Practices

- **No scraping of proprietary databases**: HTML scraping, reverse-engineering private mobile APIs, or copying datasets from MyFitnessPal, FatSecret, Cronometer, MacroFactor, Yazio, or other proprietary nutrition services is strictly prohibited.
- **No fabricated quality claims**: Community-sourced records (`OPEN_FOOD_FACTS`) are never labeled `VERIFIED`; unconfigured providers (`USDA` without an API key) return `CONFIG_REQUIRED` rather than silently substituting mocked data.
