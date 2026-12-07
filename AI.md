# AI Architecture & Safety Boundaries

GymTrack implements an offline-first, privacy-bounded **Smart Logging** architecture (Photo Meal Scan & Voice/Text Meal Parsing) with mandatory human confirmation gates, ephemeral local image TTL, server-side secret isolation (`supabase/functions/smart-logging`), and honest provider reporting.

## 1. Product Decision — Removal of Conversational AI Coach (§125–§132, §173, §236)

By explicit product decision (Lot 29 / Wave 10), the conversational **AI Coach** module (§125–§132, §173, §236) has been cleanly removed from the mobile/web application, service layer, feature flags (`10` flags), home cards (`7` cards), SQLite schema (migration `v18` in `src/database/removeAiCoachMigration.ts`), and PostgreSQL schema (migration `#19` in `supabase/migrations/202609220001_remove_ai_coach.sql`):

- Dropped tables: `ai_conversations`, `ai_messages`, `ai_generated_drafts`, `ai_permissions`.
- Removed `coach_tone` from `home_preferences` and `AI_COACH` from `feature_flags` / `entitlements`.
- Updated sync pipeline to **64 syncable entities (62 pushable / 64 pullable)**.
- **Preserved intact**: Smart Logging (§76–§81, §179 `temp_ai_images`) and Optional Medication/GLP-1 Tracking (§133–§136).

## 2. Smart Logging (Meal Scan & Voice/Text Parsing)

Smart Logging (`src/services/mealScan.ts`, `src/services/voiceLogging.ts`, `src/providers/smartLogging.ts`) uses pluggable `MealVisionProvider`, `SpeechProvider`, and `FoodParsingProvider` interfaces (with `localFoodTextParser` working 100% offline against the catalog):

- **Zero Client-Side AI Keys**: Mobile and web client bundles never embed or read `EXPO_PUBLIC_` vision or speech-to-text API keys (see `.env.example`). Remote provider credentials (`SMART_LOG_PROVIDER_URL`, `SMART_LOG_API_KEY`) live exclusively server-side in `supabase/functions/smart-logging/index.ts`.
- **Mandatory Review Gate**: Both `scanMealPhoto()` / `transcribeAndParseVoiceMeal()` and the Edge Function `supabase/functions/smart-logging` always return proposals with `requiresConfirmation: true`, `isEstimate: true`, and `autoLogged: false`, and never write directly to `food_diary_entries` or `sync_queue`.
- **Explicit Confirmation & Idempotency**: `confirmMealScanProposal()` and `confirmVoiceLogProposal()` delegate to `commitSmartLogProposalItems()`, enforcing `confirmed: true` (`SMART_LOG_CONFIRMATION_REQUIRED`), non-empty selected items (`SMART_LOG_EMPTY_SELECTION`), immutable `foodSnapshot` creation, and idempotent `smart-log:<ownerId>:<requestId>` receipts.
- **Temporary AI Images (`temp_ai_images`, §179)**: Meal scan images are tracked in a **local-only** SQLite table (`temp_ai_images`, never added to `sync_queue`) with a default 15-minute TTL (`DEFAULT_TEMP_AI_IMAGE_TTL_MINUTES = 15`, policy ceiling 24h). Unless the user explicitly sets `keepExplicit: true`, `scanMealPhoto()` marks the record `PROCESSED` and immediately purges both the local file (via injectable `TempAiImageFileCleaner`) and database row — including inside its `catch` error path. On the server side, `supabase/functions/smart-logging` always reports `ephemeralMediaDeleted: true`.

## 3. Non-Medical & Allergen Boundaries

- Explicit non-medical disclaimers are displayed on `GoalSettings` (`calculateEnergyGoal`), `FastingCard`, and optional GLP-1/medication views (`MedicalDisclaimerBanner`).
- Live allergen warnings (`FoodDetails`, `MealPlannerView`, `RecipeLibraryView`) always display the mandatory non-guarantee disclaimer reminding users to check product packaging directly.
- GymTrack never diagnoses conditions, prescribes or adjusts medication dosages, or claims clinical validation.

## 4. Honest Limits

- **Meal Vision & Speech-to-Text**: Default `unconfiguredMealVisionProvider` and `unconfiguredSpeechProvider` (and `supabase/functions/smart-logging` when `SMART_LOG_PROVIDER_URL`/`SMART_LOG_API_KEY` are unset) honestly report `503 CONFIG_REQUIRED` until a server-side vision or STT backend is configured; manual text parsing (`localFoodTextParser`) remains usable offline.
- **No Automated Medical/Allergen Guarantees**: Smart-logged meals and catalog records remain user-verified estimates; users with allergies or medical dietary needs must verify product packaging directly.
