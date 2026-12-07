# Sécurité GYMTRACK

## Garanties implémentées et vérifiées (Lots 1–29, SQLite v17 / PostgreSQL #18)

- **Isolation des propriétaires et des bases** : UUID de propriétaire local persistant ; chaque compte connecté dispose de sa propre base SQLite (`gymtrack-<accountId>.db`) et aucune association implicite n’est jamais réalisée sans confirmation explicite (`accountMigration.ts`, `confirmed: true`).
- **SQL paramétré & RPC à listes blanches** : seuls les noms de tables internes d’une union fermée sont interpolés. Les RPC PostgreSQL utilisent `SECURITY DEFINER`, `set search_path = ''`, contrôle strict de `auth.uid()` et listes blanches strictes (**66** tables pushables dans `apply_local_operation`, **68** tables pullables dans `pull_owner_changes`/`get_remote_entity`).
- **RLS & clés étrangères composites** : toutes les tables personnelles ont RLS `owner_read` et écritures directes révoquées ; les tables sociales communautaires appliquent une RLS sensible à la visibilité et au blocage bidirectionnel (`public.is_blocked_between`). Les relations parent/enfant imposent des FK composites `(parent_id, owner_id)`.
- **Abonnements & facturation vérifiés serveur (§158–§160)** : `subscriptions` et `entitlements` sont strictement `PULL_ONLY_ENTITY` côté PostgreSQL, exclus de `accountMigration.ts`, écrits sans `sync_queue` et protégés par `assertServerVerifiedGrant` (`BILLING_SERVER_VERIFICATION_REQUIRED`).
- **Confidentialité stricte des données sensibles** : journal nutritionnel `PRIVATE` par défaut, `shareNotes = false` & `shareMedication = false` verrouillés en Zod/SQLite/PG, `progress_photos` / `optional_medication_logs` / `optional_side_effect_logs` verrouillés `PRIVATE`, `health_connections.shareNutritionDefault = false` avec zéro jeton OAuth stocké, liens de partage hachés SHA-256 révocables, et `temp_ai_images` purgées automatiquement après scan / TTL.
- **Sécurité des images, exports & télémétrie (§178, §182–§183, §195–§196, §226)** : 6 buckets Storage privés avec préfixe propriétaire anti-traversée, validation magic-bytes + rejet polyglot SVG/HTML/script + rejet EXIF (`validateSecureImagePayload`), neutralisation des injections de formules CSV, échappement HTML anti-XSS dans les rapports imprimables, exports JSON excluant médicaments et notes privées par défaut, scrubbing récursif PII/tokens/santé dans `AnalyticsService`/`ErrorTracker` et consentement GDPR obligatoire pour l’analytique.
- **Anti-abus & RBAC Admin immuable (§185–§188, §225)** : rate-limiting local (`rate_limit_buckets`) + RPC serveur `public.check_rate_limit`, RBAC à 4 rôles (`SUPPORT`, `MODERATOR`, `CONTENT_ADMIN`, `SUPER_ADMIN`), 5 RPC admin `SECURITY DEFINER` écrivant atomiquement dans `admin_audit_logs`, et triggers inconditionnels bloquant tout `UPDATE`/`DELETE` avec `AUDIT_LOG_IMMUTABLE` en SQLite v17 et PostgreSQL #18.
- **Hygiène des secrets & logs** : seules `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_ANON_KEY` (publiques) sont lues côté mobile ; zéro clé secrète fournisseur/LLM/service-role dans le bundle. `reportError` journalise uniquement des codes catégoriels.

## Limites explicites

- SQLite n’est pas chiffré applicativement (chiffrement disque/sauvegarde OS iOS/Android à évaluer avant déploiement production).
- Les migrations PostgreSQL #1–#18 et leurs politiques RLS sont vérifiées sous PGlite embarqué ; le déploiement sur un projet Supabase live, les buckets Storage distants, les proxies OAuth/LLM/Billing serveur et les audits sur appareils physiques restent à exécuter sur l’environnement cible.
- Voir également [PRIVACY.md](PRIVACY.md), [AI.md](AI.md) et [FOOD_DATA.md](FOOD_DATA.md).

## Dépendances

L’override ciblé `xcode → uuid 11.1.1` conserve l’API CommonJS v4 utilisée par xcode et corrige GHSA-w5hq-g745-h8pq. Les vérifications `expo install --check` et `expo-doctor` (20/20) passent ; l’historique de validation figure dans [TESTING.md](TESTING.md).
