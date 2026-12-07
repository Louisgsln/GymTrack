# Food Data Sources & Licensing

GymTrack uses an offline-first, multi-provider food architecture with strict legal provenance and honest quality labeling.

## Authorized Data Sources

| Provider ID       | Source                                                                             | License / Terms                                                                           | Quality Label                                                             | Network Requirement                                                                      |
| ----------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `INTERNAL`        | GymTrack original starter catalog (`src/features/nutrition/providers/internal.ts`) | Original GymTrack reference data                                                          | `VERIFIED`                                                                | Offline (bundled)                                                                        |
| `CUSTOM`          | User-created private foods (`user_foods` table)                                    | User-owned private data (`visibility: 'PRIVATE'` by default)                              | `PERSONAL`                                                                | Offline-first (optional user-scoped sync)                                                |
| `OPEN_FOOD_FACTS` | [Open Food Facts API v2](https://world.openfoodfacts.org)                          | **Open Database License (ODbL 1.0)** for database; CC BY-SA 3.0 for individual content    | `COMMUNITY`                                                               | Online with local SQLite `food_cache`                                                    |
| `USDA`            | [USDA FoodData Central API v1](https://fdc.nal.usda.gov)                           | **CC0 1.0 Public Domain** (U.S. Department of Agriculture, Agricultural Research Service) | `VERIFIED` (Foundation / SR Legacy / Survey FNDDS) or `TRUSTED` (Branded) | Online with user/app API key (`CONFIG_REQUIRED` when absent) + local SQLite `food_cache` |

## Attribution Requirements

- **Open Food Facts**: Whenever Open Food Facts data is displayed or exported, attribute `Open Food Facts` under the **ODbL 1.0** license (`https://opendatacommons.org/licenses/odbl/`). Requests identify the client with an explicit `User-Agent` header and respect API rate limits (`429` surfaces as `RATE_LIMITED`).
- **USDA FoodData Central**: Attribute `U.S. Department of Agriculture, Agricultural Research Service, FoodData Central` (`https://fdc.nal.usda.gov`). Public domain data; requires a valid `data.gov` API key configured by the deployment.
- **GymTrack Internal Starter Catalog**: Authored directly in-repo with standard nutritional reference profiles and bilingual (FR/EN) names and household servings. Contains zero scraped records.
- **User Custom Foods**: Strictly private to `owner_id` by default. Never shared with third-party services or other users without explicit future opt-in.

## Caching & Offline Provenance

- Remote lookup and search results are persisted locally in the non-synced `food_cache` SQLite table with explicit `provider`, `external_id`, `last_synced_at`, and `expires_at` metadata.
- Stale cache entries remain usable offline with an explicit `isStale: true` flag so users are never blocked without connectivity and always see honest freshness state.
- Logged diary entries store immutable nutrient snapshots (`foodSnapshot` + `nutrients`), preserving historical accuracy even if cache entries expire or custom foods are later edited.

## Prohibited Practices

- **No scraping of proprietary databases**: HTML scraping, reverse-engineering private mobile APIs, or copying datasets from MyFitnessPal, FatSecret, Cronometer, MacroFactor, Yazio, or other proprietary nutrition services is strictly prohibited.
- **No fabricated quality claims**: Community-sourced records (`OPEN_FOOD_FACTS`) are never labeled `VERIFIED`; unconfigured providers (`USDA` without an API key) return `CONFIG_REQUIRED` rather than silently substituting mocked data.
