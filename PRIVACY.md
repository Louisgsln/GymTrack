# Privacy & GDPR Architecture

Orbit enforces privacy-by-default across local SQLite, optional Supabase synchronization, social features, data exports, media storage, and telemetry.

## 1. Private-by-Default Data Domains

| Domain / Table                                         | Default Visibility | Lock & Sharing Rules                                                                                          |
| ------------------------------------------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------- |
| Nutrition Diary (`food_diary_entries`, `water_logs`)   | `PRIVATE`          | Shared only via explicit `diary_share_permissions` (`FRIENDS`, `ACCESS_LINK`, `PUBLIC`) with per-field opt-in |
| Private Food Notes (`food_notes` + diary `note`)       | Locked `PRIVATE`   | Never shareable socially (`shareNotes: false`), excluded from AI & exports by default                         |
| Progress Photos (`progress_photos`)                    | Locked `PRIVATE`   | Schema & PostgreSQL RLS restrict reads strictly to `owner_id = auth.uid()`, never exposed in social feeds     |
| Optional Medication & Side Effects (`optional_*_logs`) | Locked `PRIVATE`   | `visibility: 'PRIVATE'` literal enforced in Zod, SQLite, & PG; excluded from social, AI, and default exports  |
| Health Integrations (`health_connections`)             | Private            | `shareNutritionDefault` locked `false`; zero OAuth tokens stored in syncable entity payloads                  |

### GPS runs

Starting a run requests foreground location access. A timer and manual distance entry remain available without permission. A separate opt-in in a native build enables tracking during a run with the screen locked. Pausing, discarding or finishing stops location updates. Force-closing the app can interrupt an unsaved run.

The review screen lets the runner save just the activity totals or keep the GPS track on this device. The track and its planned workout are stored under the local account and activity ID in SQLite. They never enter the activity sync payload. Deleting the run locally or through sync, replacing its measurements, or clearing the account removes the local track. The default preview is drawn on the device. Opening the optional street map loads the displayed area through Apple Maps or Google Maps.

### Garmin running workouts

Workout export is initiated by the runner. The FIT file includes the workout name, a short matching code derived from the session or template ID, the individual steps and their targets. The share sheet stages it in the app cache. Older staged files are removed on the next export after 24 hours. Externally saved copies are managed by the recipient.

The runner can choose an original FIT or ZIP file. In development and Expo Go, a linked personal Garmin account also supports on-demand retrieval of the last seven days of runs and download of the chosen activity. The existing per-account key remains in secure storage. Automatic step updates do not fetch running activities.

Confirmation saves an activity summary to the account, including date, times, distance, label, energy if available, source and the event identifier. The original file is not sent to Orbit’s server. Heart rate, cadence, elevation and the optional GPS track are stored with the local run record and follow its deletion rules. GPS storage is off by default for each import.

### Phone step imports

Orbit asks for read access to step counts only when the user chooses the import in Profile. Apple Health (HealthKit) and Android 14+ Health Connect provide daily totals which may already include multiple devices. The app reads the last seven local calendar days. It stores the date, step count, source and normal record identifiers in `step_entries`. These records use the same account synchronization as manual step entries. Orbit does not write to either health service.

The import setting belongs to the current account on this installation. Stopping imports keeps past entries. The user can delete individual readings in Activity and revoke permission in the phone's health settings. A day without a reading never overwrites an existing count with zero. When there are overlapping totals, the phone health service takes precedence over direct Garmin imports, then manual entries.

## 2. Granular Diary Sharing & Revocable SHA-256 Links

Implemented in `src/services/diarySharing.ts`:

- **Granular Field Projection**: Owners explicitly opt into `shareCalories`, `shareMacros`, `shareFoods`, and `shareWater`. Attempting to enable `shareNotes: true` or `shareMedication: true` is rejected with `DomainError('SOCIAL_PRIVACY_DENIED')`. Body weight is never projected into shared diaries.
- **Hashed Share Tokens Only**: `createDiaryShareLink()` generates a high-entropy token (`gt_share_*`), returns the raw token **once** to the creator, and persists only the FIPS 180-4 SHA-256 hex digest (`tokenHash` via `hashShareToken()`) in `share_links`.
- **Immediate Cascade Revocation & Expiry**: `revokeDiaryShareLink()` immediately invalidates a link (`DIARY_SHARE_REVOKED`), `revokeDiarySharePermission()` atomically revokes both the permission and all child `share_links`, and expired links throw `SHARE_LINK_EXPIRED`.

## 3. Bidirectional Blocklist Isolation

- **SQLite Layer**: `blocks` records are checked bidirectionally (`hasPersistedBlockBetween()` in `src/services/diarySharing.ts`, plus `socialGraph.ts` and `socialFeed.ts`). Any blocked relationship raises `USER_BLOCKED` and strips blocked content from feeds, profiles, comments, groups, and shared diaries.
- **PostgreSQL RLS Layer**: Migration `202609190001_social_community_notifications.sql` defines `public.is_blocked_between(p_user_a uuid, p_user_b uuid)` (`SECURITY DEFINER`, `SET search_path = ''`), enforcing symmetric isolation in Row Level Security policies without leaking raw `blocks` rows to other users.

## 4. GDPR Consent Records & Retention Policy

Implemented in `src/services/gdpr.ts` and surfaced in `PrivacyCenterView`:

- **Versioned Consent Ledger (`consent_records`)**: `recordConsent()`, `revokeConsent()`, `listActiveConsents()`, `listConsentHistory()`, and `hasConsent()` track explicit grants and revocations across 7 consent types: `TERMS`, `PRIVACY`, `ANALYTICS`, `ERROR_TELEMETRY`, `AI_PROCESSING`, `HEALTH_SYNC`, and `MARKETING`.
- **Structured Retention Policy (`DATA_RETENTION_POLICY`, version `2026-09-v1`)**:
  - `TEMP_AI_IMAGES`: Auto-purged immediately after processing (15 min default TTL, 24h retention policy ceiling) unless explicitly kept.
  - `SYNC_QUEUE`: Compacted locally after server acknowledgment (7-day retention policy).
  - `PRIVATE_NOTES`, `OPTIONAL_MEDICATION`, `PROGRESS_PHOTOS`: Retained strictly privately until deleted by the user.
  - `CONSENT_AUDIT`: Retained until account deletion.

## 5. Default-Safe Exports, CSV Neutralization & HTML XSS Escaping

Implemented in `src/services/dataExport.ts`:

- **Structured JSON Export (`exportUserDataJson`)**: Exports schema-versioned user data across all 68 syncable tables, **strictly excluding** `optional_medication_logs`, `optional_side_effect_logs`, `food_notes`, and diary entry `note` fields by default unless the user explicitly enables `includeSensitiveHealth` / `includePrivateNotes`.
- **CSV Formula Injection Neutralization (`sanitizeCsvCell`)**: `exportDiaryCsv()` and `exportWorkoutsCsv()` produce RFC 4180 CSV while prefixing cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a single quote (`'`) to neutralize spreadsheet formula injection, and omit private notes.
- **Printable HTML Reports (`generatePrintableReportHtml`)**: Generates bilingual (FR/EN) print-ready summaries with `escapeHtml()` applied to every user-supplied string to prevent XSS, while strictly omitting `food_notes`, diary notes, and optional medication/side-effect logs.

## 6. Telemetry & Error PII Scrubbing

Implemented in `src/services/analyticsTelemetry.ts`:

- **Consent-Gated Analytics (`AnalyticsService`)**: Supports 13 fixed product events (`ANALYTICS_EVENTS`) and silently drops events unless an active unrevoked `ANALYTICS` consent record exists.
- **Sentry-Compatible Error Tracking (`ErrorTracker`)**: Respects `ERROR_TELEMETRY` consent and reports `CONFIG_REQUIRED` when no DSN/transport is configured.
- **Recursive Payload Scrubbing (`scrubTelemetryPayload`)**: Strips sensitive keys (emails, passwords, Bearer/JWT tokens, secrets, DSNs, notes, diary entries, food names/snapshots, medication/side-effect data, body weights/metrics) and redacts email/Bearer/JWT patterns inside free-text messages before anything can reach a sink.

## 7. Storage Security & Image EXIF Stripping

Implemented in `src/services/storageSecurity.ts` and mirrored in PostgreSQL table `public.storage_bucket_policies`:

- **6 Private Signed-URL Buckets**: `avatars`, `workout-media`, `progress-photos`, `meal-scan-temp`, `recipe-images`, and `community-media` — all configured `isPublic: false`, `requireOwnerPrefix: true`, and `requireExifStripped: true` with bounded signed URL TTLs (300s–3600s).
- **Path & Payload Hardening**: `buildOwnerStoragePath()` enforces `<bucket>/<ownerId>/<objectId>.<ext>` and blocks path traversal (`..`, `/`, `\`, null bytes, percent-encoded traversal) and active extensions (`.svg`, `.html`, `.js`, `.php`, etc.).
- **Magic-Byte, Polyglot & EXIF Validation (`validateSecureImagePayload`)**: Validates JPEG/PNG/WebP magic bytes against declared MIME type, rejects HTML/SVG/script polyglots, and detects unstripped EXIF metadata (`hasJpegExifMetadata` APP1 `Exif`, PNG `eXIf`, WebP `EXIF`) throwing `UNSAFE_IMAGE_PAYLOAD`.

## 8. Multi-Step Account Deletion

Implemented in `requestAccountDeletion()` (`src/services/gdpr.ts`) and `PrivacyCenterView`:

- Requires explicit two-step confirmation: `confirmed === true` **and** exact confirmation phrase `DELETE` (otherwise throws `DELETION_CONFIRMATION_REQUIRED`).
- Atomically deletes all owner-scoped rows across all 15 `LOCAL_OWNER_TABLES`, all 68 `SYNCABLE_ENTITY_ORDER` tables (in reverse FK-safe child-before-parent order), and owner-scoped `local_settings` keys, then records a local deletion receipt (`account-deletion:<ownerId>`).

## 9. Honest Cloud & Device Limits

- **Local SQLite Encryption at Rest**: SQLite files are not application-layer encrypted (e.g., SQLCipher) in this build; OS-level device encryption and backup exclusion policies should be verified before storing regulated clinical/medical records.
- **Cloud Account Purge**: Without an injected server-side `CloudAccountDeleter` / Supabase Edge Function, `requestAccountDeletion()` deletes all local data and honestly returns `cloudPurgeStatus: 'PENDING_CLOUD_CONFIG'`.
- **Cloud Storage & Live Telemetry**: `UnconfiguredSignedUrlProvider` and `ErrorTracker` without live Supabase Storage credentials or Sentry DSN honestly return `CONFIG_REQUIRED` rather than fabricating URLs or delivery status.
