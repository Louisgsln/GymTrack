# Food Data Architecture

GymTrack implements an offline-first, multi-provider nutrition data layer built around a unified canonical food model, lossless unit conversions, immutable diary snapshots, honest quality scoring, and RBAC-audited admin governance.

For legal attribution, open-data licensing, and prohibited practices, see [FOOD_DATA_LICENSING.md](FOOD_DATA_LICENSING.md).

## 1. Unified Canonical Model (`CanonicalFoodItem`)

All nutrition sources (`INTERNAL`, `CUSTOM`, `OPEN_FOOD_FACTS`, `USDA`, `RESTAURANT`) normalize into `CanonicalFoodItem` (`src/types/nutrition.ts`):

- **Identity & Provenance**: `id`, `provider`, optional `externalId`, `barcode`, `brand`, `category`, `country`, `language`, `verifiedSource`.
- **Canonical Reference Basis**: `baseQuantity` + `baseUnit` (`g`, `ml`, or `serving`) paired with structured `servings` (`FoodServingOption[]` with `gramWeight` / `mlVolume` / `isDefault`).
- **Safety & Quality Metadata**: `qualityScore` (`0..100`), `qualityLabel`, optional `allergens` and `dietaryTags` (non-guarantee informational metadata).

## 2. 35-Nutrient Canonical Registry & Lossless Conversions

Defined in `NUTRIENT_REGISTRY` (`src/features/nutrition/nutrients.ts`):

- **Energy (2)**: `energy_kcal` (`kcal`), `energy_kj` (`kJ`).
- **Macronutrients & Carbohydrate Breakdown (7)**: `protein`, `carbohydrates`, `fat`, `fiber`, `sugars`, `added_sugars`, `sugar_alcohols` (all `g`).
- **Fat Breakdown & Cholesterol (5)**: `saturated_fat`, `monounsaturated_fat`, `polyunsaturated_fat`, `trans_fat` (`g`), `cholesterol` (`mg`).
- **Minerals (8)**: `sodium` (`mg`), `salt` (`g`), `potassium`, `calcium`, `iron`, `magnesium`, `zinc`, `phosphorus` (`mg`).
- **Vitamins (13)**: `vitamin_a`, `vitamin_b7`, `vitamin_b9`, `vitamin_b12`, `vitamin_d`, `vitamin_k` (`µg`); `vitamin_b1`, `vitamin_b2`, `vitamin_b3`, `vitamin_b5`, `vitamin_b6`, `vitamin_c`, `vitamin_e` (`mg`).

### Precision & Unknown-Value Rules

- **Lossless Conversions (No Premature Rounding)**:
  - Energy: `kcal <-> kJ` using exact `KCAL_TO_KJ_FACTOR = 4.184` (`kcalToKj`, `kjToKcal`).
  - Sodium/Salt: `sodium(mg) <-> salt(g)` using EU/Codex `SODIUM_MG_PER_SALT_G = 400` (`sodiumMgToSaltG`, `saltGToSodiumMg`).
  - Mass: `g <-> mg <-> µg` via exact powers of 10 (`convertMassUnit`); ounce servings use `28.349523125 g/oz`.
- **Unknown Micronutrient Preservation**: Missing or unreported nutrients stay strictly `undefined` across `scaleNutrients()`, `computeServingNutrients()`, `buildFoodSnapshot()`, and `nutrientTotals()`. GymTrack never coerces unknown micronutrients to `0`.

## 3. Immutable Diary Snapshots

When a food is logged into `food_diary_entries`, `buildFoodSnapshot()` persists an immutable `foodSnapshot` alongside scaled `nutrients`. Subsequent edits to a user's `user_foods` record, restaurant catalog updates, or `food_cache` expirations never retroactively alter historical diary entries.

## 4. Quality Scoring & Plausibility Checks

Implemented in `src/features/nutrition/quality.ts` (`deriveFoodQualityLabel`, `computeFoodQuality`):

| Quality Label | Source Grounding                                                                  | Baseline Score |
| ------------- | --------------------------------------------------------------------------------- | -------------- |
| `VERIFIED`    | `INTERNAL` curated starter catalog; `USDA` Foundation / SR Legacy / Survey FNDDS  | 85             |
| `TRUSTED`     | `USDA` Branded foods; authorized `RESTAURANT` datasets (`verifiedSource` tracked) | 75             |
| `PERSONAL`    | User-created `CUSTOM` private foods (`user_foods`)                                | 65             |
| `COMMUNITY`   | `OPEN_FOOD_FACTS` (never inflated to `VERIFIED`)                                  | 60             |

Non-blocking plausibility checks attach structured `FoodQualityWarning` flags (`MISSING_ENERGY`, `MISSING_MACROS`, `ATWATER_ENERGY_MISMATCH` honoring both US total-carb and EU fiber-adjusted conventions, `MACROS_EXCEED_BASE_QUANTITY`, `SATURATED_FAT_EXCEEDS_FAT`, `TRANS_FAT_EXCEEDS_FAT`, `SUGARS_EXCEED_CARBS`, `ADDED_SUGARS_EXCEED_SUGARS`, `SODIUM_SALT_MISMATCH`) and adjust the integer `0..100` score accordingly.

## 5. Authorized Sources & Zero-Scraping Policy

Only legally authorized sources are integrated (details in [FOOD_DATA_LICENSING.md](FOOD_DATA_LICENSING.md)):

- `INTERNAL` (bundled offline reference catalog), `CUSTOM` (private `user_foods`), `OPEN_FOOD_FACTS` (ODbL 1.0, rate-limit aware), `USDA` (CC0 1.0, honestly returns `CONFIG_REQUIRED` when no API key is configured), and `RESTAURANT` (`RestaurantProvider` accepts only explicitly authorized datasets — zero HTML scraping, zero private API reverse-engineering, zero fabricated menus).

## 6. SQLite `food_cache` TTL & Offline Stale Fallback

Implemented in `src/services/foodCache.ts` and `src/services/foodCatalog.ts`:

- **Local-Only Cache**: `food_cache` is never written to `sync_queue`. Entries are keyed by `provider:externalId` with `last_synced_at`, `provider_revision`, and `expires_at` (`DEFAULT_FOOD_CACHE_TTL_MS = 14 days`).
- **Offline Stale Fallback**: When offline (or when remote providers are unavailable), `searchFoods()` and `lookupBarcode()` serve expired `food_cache` rows with `isStale: true` / `stale: true` so logging never blocks without connectivity while honestly signaling cache freshness.
- **Deterministic Search & Deduplication**: `searchFoods()` combines `CUSTOM`, `INTERNAL`, `food_cache`, and optional online providers with accent-insensitive matching (`normalizeFoodSearchText`), favorite/recent/custom/quality score boosts, cross-provider barcode deduplication (preserving user `CUSTOM` foods), and strict `limit`/`offset` pagination.

## 7. GS1 Barcode Validation & Lookup Pipeline

Implemented in `src/features/nutrition/providers/types.ts` and `lookupBarcode()` (`src/services/foodCatalog.ts`):

- **Supported Formats**: `EAN_13` (13 digits), `UPC_A` (12 digits), `EAN_8` (8 digits), and `UPC_E` (8 digits expanded to 12-digit UPC-A via `expandUpcEToUpcA()`).
- **Check-Digit Enforcement**: `parseBarcode()` strips whitespace/hyphens and verifies the GS1 mod-10 check digit, throwing `DomainError('INVALID_BARCODE')` on malformed inputs.
- **Lookup Order**: Private `CUSTOM` foods -> fresh SQLite `food_cache` -> online barcode-capable remote providers (caching hits into `food_cache`) -> stale `food_cache` fallback.

## 8. Search Indexing & Pluggable Search Backends

- **PostgreSQL Full-Text Search**: Migration `202609200001_ecosystem_subscriptions_gdpr.sql` defines GIN index `user_foods_fts_idx` on `public.user_foods` using `to_tsvector('simple', coalesce(payload->>'name', '') || ' ' || coalesce(payload->>'brand', ''))` for active non-deleted rows.
- **Pluggable Engine Abstraction**: `SearchEngineProvider` (`src/services/globalSearch.ts`) decouples `SqliteGlobalSearchProvider` from future external engines (e.g., Meilisearch / Typesense) with `AbortSignal` cancellation and bounded per-domain result caps.

## 9. Food Reports & RBAC-Audited Admin Overrides

- **User Correction Reports (`food_reports`)**: Users submit inaccuracies (`submitFoodReport()` in `src/services/foodCatalog.ts`) with reason, optional normalized barcode, and suggested nutrients.
- **RBAC Governance & Immutable Audit Trail (SQLite v17 — `src/database/adminAuditMigration.ts`, `src/types/adminAudit.ts`)**:
  - Roles (`SUPPORT`, `MODERATOR`, `CONTENT_ADMIN`, `SUPER_ADMIN` in `admin_roles`) map to explicit food capabilities (`FOOD_INSPECT`, `FOOD_RESOLVE_REPORT`, `FOOD_VERIFY`, `FOOD_MERGE`, `FOOD_DISABLE`).
  - Admin overrides (`admin_food_overrides`) track `ACTIVE | VERIFIED | DISABLED | MERGED` status and `merged_into_food_id` pointers without deleting historical diary snapshots.
  - Every admin action (`RESOLVE_FOOD_REPORT`, `MERGE_DUPLICATE_FOODS`, `VERIFY_FOOD`, `DISABLE_FOOD`, `MANAGE_RESTAURANT_DATASET`, etc.) is recorded in append-only `admin_audit_logs`, guarded by database triggers (`admin_audit_logs_no_update`, `admin_audit_logs_no_delete`) that raise `AUDIT_LOG_IMMUTABLE` on any modification attempt.
