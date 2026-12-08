# Guide de Déploiement Supabase — GymTrack

Runbook de mise en production du backend Supabase (Base PostgreSQL, 19 migrations SQL, 5 Edge Functions, 6 buckets Storage privés, OAuth Apple/Google).

---

## 1. Prérequis

- **Supabase CLI** (`supabase --version` >= 2.x)
- **Node.js** >= 22.13.0
- Un projet Supabase créé (région UE recommandée pour la conformité RGPD)
- Les identifiants de projet (`PROJECT_REF`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)

```bash
supabase login
```

---

## 2. Liaison au projet Supabase

Depuis la racine du dépôt `GymTrack` :

```bash
supabase link --project-ref <PROJECT_REF>
```

---

## 3. Application des 19 migrations SQL

Toutes les tables utilisateur utilisent Row-Level Security (RLS) avec isolation stricte `owner_id = auth.uid()`, et les RPC de synchronisation exposent **62 tables pushables / 64 tables pullables** (`subscriptions` et `entitlements` étant strictement pull-only).

```bash
supabase db push
```

Liste des **19 migrations** appliquées dans l'ordre (`supabase/migrations/`) :

1. `202609050001_training_sync.sql` — Tables training initiales & RPC sync
2. `202609060001_routines.sql` — Routines, exercices et séries de routine
3. `202609060002_supersets.sql` — Groupes de supersets
4. `202609060003_routine_folders.sql` — Dossiers de routines
5. `202609060004_programs.sql` — Programmes multi-semaines
6. `202609080001_workout_media.sql` — Médias de séances
7. `202609090001_workout_summary.sql` — Résumés et métriques de fin de séance
8. `202609090002_exercise_media.sql` — Médias d'exercices personnalisés
9. `202609120001_exercise_catalog.sql` — Catalogue d'exercices enrichi
10. `202609130001_nutrition_core.sql` — Aliments, créneaux, notes et signalements
11. `202609140001_meals_recipes_goals.sql` — Repas enregistrés, recettes et objectifs nutritionnels
12. `202609150001_health_progress.sql` — Eau, activité, pas, poids, mensurations, jeûne
13. `202609160001_auth_onboarding_bidirectional_sync.sql` — Profils, onboarding et sync bidirectionnelle
14. `202609170001_planning_and_progress_photos.sql` — Planificateur de repas, courses, garde-manger, photos de progrès
15. `202609180001_ai_smart_logging_glp1.sql` — Smart logging et suivi médicamenteux / GLP-1 isolé
16. `202609190001_social_community_notifications.sql` — Réseau social, groupes, partages, notifications
17. `202609200001_ecosystem_subscriptions_gdpr.sql` — Intégrations santé, abonnements/entitlements serveur, consentements RGPD, file de suppression, index FTS, politiques des 6 buckets
18. `202609210001_admin_rbac_audit_log.sql` — RBAC administrateur et journal d'audit
19. `202609220001_remove_ai_coach.sql` — Suppression définitive des tables AI Coach & nettoyage des 10 feature flags

Vérifier l'état des migrations :

```bash
supabase migration list
```

---

## 4. Configuration des secrets serveur

> **Règle de sécurité absolue** : aucun secret serveur ne doit jamais être préfixé par `EXPO_PUBLIC_` ni embarqué dans le bundle mobile/web.

Définir les secrets dans le coffre Supabase :

```bash
supabase secrets set \
  USDA_API_KEY="<CLE_USDA_FDC>" \
  SMART_LOG_PROVIDER_URL="https://<FOURNISSEUR_SMART_LOG>/v1/analyze" \
  SMART_LOG_API_KEY="<CLE_SMART_LOG>" \
  BILLING_WEBHOOK_SECRET="<SECRET_HMAC_64_CHARS>"
```

Notes :

- `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont injectés automatiquement par Supabase Edge Runtime.
- Si `USDA_API_KEY`, `SMART_LOG_PROVIDER_URL`/`SMART_LOG_API_KEY` ou `BILLING_WEBHOOK_SECRET` ne sont pas configurés, les fonctions concernées renvoient proprement `503 CONFIG_REQUIRED`.

---

## 5. Déploiement des 5 Edge Functions

Les 5 fonctions utilisent exclusivement des API Web standard (aucune dépendance externe fragile) :

```bash
# Fonctions authentifiées par JWT Bearer utilisateur
supabase functions deploy usda-proxy
supabase functions deploy recipe-import
supabase functions deploy smart-logging
supabase functions deploy account-delete

# Webhook serveur-à-serveur (RevenueCat / Stripe) : authentifié par signature HMAC-SHA256
# dans l'en-tête `x-gymtrack-signature` (pas de JWT utilisateur)
supabase functions deploy billing-webhook --no-verify-jwt
```

Résumé des endpoints :

| Fonction          | Méthode | Auth                           | Rôle                                                      |
| ----------------- | ------- | ------------------------------ | --------------------------------------------------------- |
| `usda-proxy`      | `GET`   | Bearer JWT                     | Proxy sécurisé USDA FoodData Central (`?q=` / `?fdcId=`)  |
| `recipe-import`   | `POST`  | Bearer JWT                     | Import JSON-LD `schema.org/Recipe` avec garde SSRF + 2 Mo |
| `smart-logging`   | `POST`  | Bearer JWT                     | Analyse repas/voix (confirmation + purge éphémère forcés) |
| `billing-webhook` | `POST`  | HMAC `x-gymtrack-signature`    | Vérification serveur + idempotence des entitlements       |
| `account-delete`  | `POST`  | Bearer JWT + phrase `"DELETE"` | Suppression RGPD : audit + purge 6 buckets + cascade DB   |

---

## 6. Checklist des 6 buckets Storage privés

Créer dans **Supabase Dashboard -> Storage** les **6 buckets strictement privés** (`Public bucket = OFF`) correspondant à `public.storage_bucket_policies` :

- [ ] `avatars` — Privé · max **5 Mo** · `image/jpeg, image/png, image/webp` · URL signée TTL **3600 s**
- [ ] `workout-media` — Privé · max **100 Mo** · `image/jpeg, image/png, image/webp, video/mp4, video/quicktime` · URL signée TTL **900 s**
- [ ] `progress-photos` — Privé · max **15 Mo** · `image/jpeg, image/png, image/webp` · URL signée TTL **300 s**
- [ ] `meal-scan-temp` — Privé · max **10 Mo** · `image/jpeg, image/png, image/webp` · URL signée TTL **300 s** (purge automatique 24 h max)
- [ ] `recipe-images` — Privé · max **10 Mo** · `image/jpeg, image/png, image/webp` · URL signée TTL **3600 s**
- [ ] `community-media` — Privé · max **15 Mo** · `image/jpeg, image/png, image/webp` · URL signée TTL **900 s**

Politiques RLS obligatoires sur `storage.objects` pour chacun des 6 buckets :

- [ ] Préfixe propriétaire strict : `(storage.foldername(name))[1] = auth.uid()::text`
- [ ] Métadonnées EXIF supprimées côté client avant tout upload
- [ ] Accès en lecture uniquement par URL signée à durée limitée (aucun bucket public)
- [ ] Purge complète par préfixe `${ownerId}/` exécutée par `account-delete`

---

## 7. Checklist OAuth (Apple Sign-In & Google Sign-In)

Dans **Supabase Dashboard -> Authentication -> URL Configuration** :

- [ ] **Site URL** : `gymtrack://`
- [ ] **Redirect URLs** : `gymtrack://auth/callback`, ainsi que l'URL HTTPS du compagnon web (`https://<VOTRE_DOMAINE>/auth/callback`)
- [ ] Confirmation d'e-mail activée (`enable_confirmations = true`)

### Apple Sign-In

- [ ] Activer **Sign in with Apple** sur l'App ID dans Apple Developer Portal
- [ ] Créer un **Services ID** (pour Web/Android) et une **clé privée (.p8)**
- [ ] Renseigner `Client ID` (Bundle ID iOS + Services ID), `Team ID`, `Key ID` et la clé secrète dans **Authentication -> Providers -> Apple**
- [ ] Vérifier le support des nonces et de l'e-mail relais privé Apple

### Google Sign-In

- [ ] Créer des identifiants OAuth 2.0 dans Google Cloud Console (iOS, Android, Web)
- [ ] Ajouter l'URI de redirection Supabase : `https://<PROJECT_REF>.supabase.co/auth/v1/callback`
- [ ] Renseigner `Client ID` et `Client Secret` dans **Authentication -> Providers -> Google**
- [ ] Configurer l'écran de consentement OAuth en mode Production

### Variables client publiques (mobile & web)

Dans `.env` / EAS Secrets (uniquement les valeurs publiques) :

```bash
EXPO_PUBLIC_SUPABASE_URL=https://<PROJECT_REF>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<CLE_PUBLIQUE_ANON>
```

---

## 8. Vérification post-déploiement (Smoke tests)

```bash
# Doit renvoyer 401 UNAUTHORIZED sans Bearer JWT
curl -i "https://<PROJECT_REF>.supabase.co/functions/v1/usda-proxy?q=chicken"

# Doit renvoyer 401 INVALID_SIGNATURE sans en-tête HMAC valide
curl -i -X POST "https://<PROJECT_REF>.supabase.co/functions/v1/billing-webhook" \
  -H "Content-Type: application/json" \
  -d '{"eventId":"smoke"}'
```

### Comptes dans l’application mobile

Dans Supabase Auth, autoriser les redirections `gymtrack://account/login` et `gymtrack://account/recovery`. Activer la connexion par e-mail et configurer l’expéditeur des e-mails de confirmation et de récupération. Appliquer les migrations du dépôt et déployer la fonction `account-delete` sur ce même projet.

Définir `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_ANON_KEY` dans l’environnement EAS `production` avant de compiler. La seconde variable accepte la clé publique publishable ou anon du projet. Les aperçus GitHub Actions lisent ces deux noms dans les variables ou les secrets du dépôt.
