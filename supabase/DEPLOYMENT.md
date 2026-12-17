# Guide de Déploiement Supabase — Orbit

Runbook de mise en production du backend Supabase (Base PostgreSQL, 25 migrations SQL dont les 6 buckets Storage privés + RLS + index FK, 5 Edge Functions, OAuth Apple/Google).

---

## 1. Prérequis

- **Supabase CLI v3** via `npx supabase@3`
- **Node.js** >= 22.13.0
- Un projet Supabase créé (région UE recommandée pour la conformité RGPD)
- La référence, l’URL et la clé publique du projet. Les secrets serveur restent dans Supabase.

```bash
npx supabase@3 login
```

---

## 2. Liaison au projet Supabase

Depuis la racine du dépôt `GymTrack` :

```bash
npx supabase@3 link <PROJECT_REF>
```

---

## 3. Application des 25 migrations SQL

Toutes les tables utilisateur utilisent Row-Level Security (RLS) avec isolation stricte `owner_id = auth.uid()`, et les RPC de synchronisation exposent **62 tables pushables / 64 tables pullables** (`subscriptions` et `entitlements` étant strictement pull-only).

```bash
npx supabase@3 db push --remote --dry-run
# Contrôler la ligne Target et les migrations proposées avant de valider.
npx supabase@3 db push --remote
```

Liste des **25 migrations** appliquées dans l'ordre (`supabase/migrations/`) :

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
20. `202609230001_sprint0_gdpr_billing_hardening.sql` — Journal de suppression de compte et traitement transactionnel des événements de facturation.
21. `202612120001_restrict_client_access.sql` — Retrait des privilèges sur la table historique des profils et isolation des fonctions internes utilisées par les politiques de sécurité.
22. `20261214230350_profile_training_interest.sql` — Ajout du champ `trainingInterest` (`strength` / `running` / `both`) dans le schéma `user_profiles`.
23. `20261216213247_meal_slot_visibility.sql` — Ajout de la visibilité calendaire des créneaux de repas (`hiddenDates`, `visibleFrom`, `hiddenFrom`) avec validation stricte `gymtrack_private.valid_meal_slot_dates`.
24. `202612170001_storage_buckets_rls.sql` — Création automatique idempotente des 6 buckets Storage privés (`avatars`, `workout-media`, `progress-photos`, `meal-scan-temp`, `recipe-images`, `community-media`) et des politiques RLS préfixe propriétaire sur `storage.objects`.
25. `202612170002_rls_initplan_and_fk_indexes.sql` — Optimisation RLS InitPlan `(select auth.uid())` sur 56 politiques et ajout des 39 index B-tree couvrants sur les clés étrangères.

Vérifier l’état des migrations

```bash
npx supabase@3 migration list --remote
```

---

## 4. Configuration des secrets serveur

> **Règle de sécurité absolue** : aucun secret serveur ne doit jamais être préfixé par `EXPO_PUBLIC_` ni embarqué dans le bundle mobile/web.

Définir les secrets dans le coffre Supabase :

```bash
npx supabase@3 secrets set \
  USDA_API_KEY="<CLE_USDA_FDC>" \
  SMART_LOG_PROVIDER_URL="https://<FOURNISSEUR_SMART_LOG>/v1/analyze" \
  SMART_LOG_API_KEY="<CLE_SMART_LOG>" \
  BILLING_WEBHOOK_SECRET="<SECRET_HMAC_64_CHARS>"
```

Notes :

- `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont injectés automatiquement par Supabase Edge Runtime.
- Pour le scan repas photo natif **OpenAI GPT-6 Luna (`gpt-6-luna`, `reasoning.effort = max`)**, il suffit de définir `OPENAI_API_KEY` (optionnellement `SMART_LOG_MODEL` et `SMART_LOG_REASONING_EFFORT`). `SMART_LOG_PROVIDER_URL` + `SMART_LOG_API_KEY` restent supportés pour un webhook personnalisé ou un endpoint OpenAI `/v1/responses`.
- Si `USDA_API_KEY`, `OPENAI_API_KEY` / `SMART_LOG_*` ou `BILLING_WEBHOOK_SECRET` ne sont pas configurés, les fonctions concernées renvoient proprement `503 CONFIG_REQUIRED`.

---

## 5. Déploiement des 5 Edge Functions

Les 5 fonctions utilisent exclusivement des API Web standard (aucune dépendance externe fragile) :

```bash
# Fonctions authentifiées par JWT Bearer utilisateur
npx supabase@3 functions deploy usda-proxy
npx supabase@3 functions deploy recipe-import
npx supabase@3 functions deploy smart-logging
npx supabase@3 functions deploy account-delete

# Webhook serveur-à-serveur (RevenueCat / Stripe) : authentifié par signature HMAC-SHA256
# dans l'en-tête `x-gymtrack-signature` (pas de JWT utilisateur)
npx supabase@3 functions deploy billing-webhook --no-verify-jwt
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

## 7. Authentification par e-mail, Apple et Google

### Expéditeur SMTP pour les confirmations et la récupération de compte

Les messages partent de Supabase Auth. La clé SMTP reste dans le [tableau de bord Supabase](https://supabase.com/dashboard/project/_/auth/smtp). Ne la placez ni dans Expo ni dans un fichier versionné.

Pour un essai sans domaine, [vérifiez une adresse que vous contrôlez chez Brevo](https://app.brevo.com/senders). Vérifiez aussi que Brevo a activé l’envoi transactionnel. Dans [SMTP et API → SMTP](https://app.brevo.com/settings/keys/smtp), créez une clé dédiée à Orbit. Dans le projet Supabase cible, activez **Enable custom SMTP** et enregistrez les champs suivants.

| Champ Supabase | Valeur                             |
| -------------- | ---------------------------------- |
| Sender email   | Adresse vérifiée dans Brevo        |
| Sender name    | Orbit                              |
| Host           | `smtp-relay.brevo.com`             |
| Port           | `587`                              |
| Username       | Identifiant SMTP affiché par Brevo |
| Password       | Clé SMTP dédiée à Orbit            |

Conservez la confirmation des adresses. Testez une inscription avec une adresse de test autorisée par son propriétaire et extérieure à l’équipe Supabase. Vérifiez la réception, la confirmation et la connexion dans Orbit. Vérifiez aussi le parcours de récupération de mot de passe. En cas d’échec, comparez les journaux Auth et les journaux transactionnels de Brevo. Ne partagez aucun lien de confirmation ni code de récupération.

Pour une diffusion publique, authentifiez le domaine d’envoi. [Brevo peut réécrire une adresse gratuite](https://help.brevo.com/hc/en-us/articles/14925263522578). Consultez la [configuration SMTP de Brevo](https://help.brevo.com/hc/fr/articles/7924908994450) et les [limites d’envoi Supabase](https://supabase.com/docs/guides/auth/auth-smtp).

### Liens de retour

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

Dans `.env.local` à la racine du projet ou dans l’environnement EAS, renseignez les valeurs publiques.

```bash
EXPO_PUBLIC_SUPABASE_URL=https://<PROJECT_REF>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<CLE_PUBLIQUE_SB_PUBLISHABLE>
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

Dans Supabase Auth, autoriser les redirections `gymtrack://account/login` et `gymtrack://account/recovery`. Dans Expo Go, le schéma personnalisé `gymtrack://` nécessite une application native dédiée pour tester le retour automatique. Après confirmation d’adresse, rouvrir manuellement Expo Go et se connecter si nécessaire. Activer la connexion par e-mail et configurer l’expéditeur des e-mails de confirmation et de récupération. Appliquer les migrations du dépôt et déployer la fonction `account-delete` sur ce même projet.

La clé publique seule permet de contacter Supabase Auth. Si la fonction SQL `pull_owner_changes` est absente, l’application signale que le profil restera sur l’appareil. Après déploiement, ouvrir **Profil → Gérer mon compte → Synchronisation** et synchroniser le compte. Une erreur de droits ne doit jamais être interprétée comme un profil vide.

Définir `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_ANON_KEY` dans l’environnement EAS `production` avant de compiler. La seconde variable accepte la clé publique publishable ou anon du projet. Les aperçus GitHub Actions lisent ces deux noms dans les variables ou les secrets du dépôt.
