# Audit Complet Utilisateur, UX & Ingénierie — GymTrack (`19d0926`, refonte Minéral)

> **Périmètre** : Application mobile React Native / Expo (`app/`, `src/`), extensions natives iOS Watch/Widgets & Android/Wear OS (`modules/`, `targets/`, `wear/`, `plugins/`), backend Supabase & Edge Functions (`supabase/`), applications Web Companion & Admin (`web/`), chaîne de build/CI/tests.
> **Commit audité** : `19d0926` (refonte visuelle **Minéral**, post-correctif deep-link `1ef4c54`).
> **Méthodologie** : Consolidation sans omission de 4 audits indépendants : Test Utilisateur & UX Cœur/Entraînement (`#188`), Audit Staff/Principal Engineer (`#189`), Test Utilisateur & UX Nutrition/Santé/Social/Web (`#190`), et Vérifications Réelles Runtime/Build/Tests/Serveurs (`#191`).

---

## 1. Synthèse Exécutive & Scorecard Global (`19d0926`)

### Verdict honnête : Prêt pour des utilisateurs réels / App Store / Google Play ?

**NON — Non prêt pour une mise en production ou une soumission App Store / Google Play en l'état.**

Le projet dispose d'un **socle technique et esthétique très prometteur**, mais souffre d'une **fracture nette entre la vitrine et l'usage réel**, aggravée par des **bloquants critiques (P0)** sur quatre fronts : utilisation en salle (iOS/Android), parcours Nutrition/RGPD, sécurité backend/web et conformité Stores.

**Forces solides déjà acquises :**

- **Direction artistique Minéral réussie sur la vitrine** : palette Light/Dark (Ivoire, Porcelaine, Brume, Graphite, Pétrole) aux contrastes texte WCAG AA validés (ratio >= 4,5:1), typographie `Instrument Sans` + `IBM Plex Mono` (`tabular-nums`), écrans d'accueil, Profil, Préférences, Today (en-tête & hero) et Web Companion CSS (`mineralCss.ts`) soignés.
- **Discipline qualité de code & CI locale exemplaire** : `0` `any`, `0` `@ts-ignore` / `eslint-disable`, `0` `catch {}` vide, `npm run format:check` 100 % conforme, `npx eslint --max-warnings=0 .` à 0 erreur / 0 warning, `npm run typecheck` à 0 erreur, `104/104` fichiers / `810/810` tests Vitest passés, `expo-doctor` `20/20`, `expo export` iOS & Android fonctionnel.
- **Architecture offline-first ambitieuse** : persistance SQLite WAL + file FIFO + gestion explicite des conflits, couverture fonctionnelle très large (entraînement, nutrition, planification, santé/GLP-1, social, RGPD, Watch/Widgets/Wear OS).

**Bloquants P0 qui interdisent la sortie en l'état :**

- **En salle (mobile)** : verrouillage définitif de « Terminer la séance » après un tap `✓` à 0 répétition, `<Modal>` React Native imbriqués sur 2 à 3 niveaux (gel/crash iOS garanti), 3 deadlocks `submitted = true` sur échec d'action, impossible de supprimer un exercice ajouté par erreur.
- **Nutrition, Smart Log, RGPD & Admin** : recherche alimentaire distante (Open Food Facts / USDA) coupée par défaut, import bulk/JSON-LD enregistrant tous les ingrédients à `0 kcal`, bouton Scan photo mort et micro vocal non câblé, export RGPD mobile qui **jette** le fichier généré, console Web Admin 100 % en lecture seule.
- **Sécurité Backend, Sync & Web** : 3 Edge Functions sans vérification JWT Bearer (consommation libre des quotas payants + proxy HTTPS ouvert), `account-delete` condamné à un crash HTTP 500 100 % garanti en prod (violation FK `23503`), `billing-webhook` no-op sur `subscriptions`/`entitlements`, deadlock FIFO permanent sur erreur 4xx/401, strip EXIF jamais exécuté sur les photos de progression, `vite` en `devDependencies` cassant tout déploiement Web `--omit=dev`, serveur Web sans auth HTTP tout en autorisant `--host=0.0.0.0`.
- **Rejet quasi certain App Store / Google Play** : APK Wear OS signé avec `debug.keystore` + `SCHEDULE_EXACT_ALARM` restreint Android 14+ ; absence de `ios.privacyManifests` (`CA92.1` pour `UserDefaults` App Groups), `ITSAppUsesNonExemptEncryption`, `associatedDomains`/App Links, `APPLE_TEAM_ID` et localisation des permissions iOS.

---

### Scorecard Consolidé (`19d0926`)

| Dimension / Sous-bloc                                   | Note / Statut                  | Diagnostic synthétique                                                                                                                                                                               |
| ------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **UX Cœur & Entraînement (Moyenne)**                    | **5,1 / 10**                   | Vitrine Minéral crédible, mais bascule en prototype + 4 bloquants P0 dès l'entrée en séance ou dans Routines/Historique.                                                                             |
| · 1. Entrée & Compte (`welcome`, `account/[mode]`)      | **5,5 / 10**                   | Fidèle à Minéral, mais onboarding 6 étapes jamais lancé au 1er démarrage, pas de choix de langue, double UI auth, migration locale cassée.                                                           |
| · 2. Navigation & Shell Mobile                          | **6,5 / 10**                   | Contraste & typo réussis, mais double `SafeAreaView` sur Stack natif, Modals imbriqués iOS, zéro haptique, zéro skeleton, `Sheet` sans poignée.                                                      |
| · 3. Aujourd'hui (`TodayDashboard`)                     | **6,0 / 10**                   | Hero + `MetricRing` lisibles, mais 3 pseudo-modales inline en `<Card>`, `onOpenRoutines` mort, badge non-lus caché, bug `metricHeadlineCompact` (39 px).                                             |
| · 4. Entraînement actif (Salle 1 main)                  | **4,0 / 10**                   | Services solides, mais 4 P0 salle, suppression d'exercice absente, `SetRow` très loin du `setGrid` Minéral 1-ligne, contraste `✓` 1,02:1.                                                            |
| · 5. Routines, Programmes, Historique & Stats           | **3,5 / 10**                   | UI prototype dev (murs de 8 boutons, triple `<Card>`, double header, drag & drop bloquant le scroll, `MuscleMap` non accessible).                                                                    |
| **UX Nutrition, Santé, Social, Profil & Web (Moyenne)** | **4,9 / 10**                   | Coquille Minéral soignée (~8/10), mais profondeur métier et sous-vues au stade prototype (~4/10) avec 5 P0 fonctionnels.                                                                             |
| · 1. Nutrition cœur & Journal                           | **5,5 / 10**                   | Shell `DiaryView` réussi, mais recherche OFF/USDA coupée, édition d'entrée absente, import bulk à 0 kcal, création de repas sauvegardé absente.                                                      |
| · 2. Smart Logging & Planification                      | **4,0 / 10**                   | Bouton Scan mort, `VoiceLog` sans micro, formulaire planificateur toujours déplié (~1 200 px) ignorant objectifs et allergènes du profil.                                                            |
| · 3. Progression, Santé & Vie Privée                    | **6,0 / 10**                   | `ProgressOverview` propre et mentions médicales/Privé exemplaires, mais 4 modules cachés dans `...`, slider photo écrasant l'image, timer jeûne figé.                                                |
| · 4. Social, Communauté & Notifications                 | **3,5 / 10**                   | 100 % prototype surchargé : 6 sous-onglets, UUID bruts à la place des pseudos, aucune recherche d'amis, `ReportModal` hors écran, classements mono-joueur.                                           |
| · 5. Profil, Sync, Intégrations, RGPD & Web             | **5,5 / 10**                   | Profil/Préférences/Web Companion CSS réussis, mais Export RGPD mobile jette le fichier, Admin Web lecture seule, Intégrations toujours « Indisponible ».                                             |
| **Ingénierie Pro Mobile & Backend (Moyenne)**           | **5,2 / 10**                   | Code TypeScript propre, mais 7 P0 Sécurité/GDPR/Sync/Stores et goulots de perf RN critiques.                                                                                                         |
| · 1. Performance RN & Cold Start                        | **4,5 / 10**                   | Double open/migrate DB, `useAction` invalide 100 % du cache sans debounce, `TrainingService.state()` lit tout sous verrou, 0 `FlatList`, N+1 30 queries.                                             |
| · 2. Navigation, Deep Links & Lifecycle                 | **6,0 / 10**                   | `INVALID_DEEP_LINK` corrigé en `1ef4c54`, mais 0 `BackHandler`, lacunes `+native-intent.tsx`, timers actifs en background, 2 deadlocks UI.                                                           |
| · 3. Offline-First, SQLite & Sync                       | **5,5 / 10**                   | Socle WAL/FIFO solide, mais `PERMANENT_ERROR` inatteignable, mutex `SyncEngine` cassé, 14+ tables sans index `owner_id`, `reader` sans `busy_timeout`.                                               |
| · 4. Sécurité, Vie Privée & Backend                     | **4,0 / 10**                   | 3 Edge Functions sans JWT, `account-delete` crash FK 100 %, `billing-webhook` no-op, EXIF non strippé, `SecureStore` vulnérable, Web sans auth.                                                      |
| · 5. Qualité Logicielle & Maintenabilité                | **6,5 / 10**                   | 0 `any` / 0 `@ts-ignore`, mais top 10 monolithes 1 215–2 237 L, 508 casts `as`, 86 `catch {`, 66/108 tests mockés masquant des P0.                                                                   |
| · 6. Prêt Production Stores & CI                        | **4,5 / 10**                   | CI solide, mais Wear OS signé `debug.keystore`, `SCHEDULE_EXACT_ALARM`, pas de `privacyManifests` / `ITSAppUsesNonExemptEncryption`, 83,76 MiB `Maquettes/`.                                         |
| **Build, Tests & Runtime CI (`#191`)**                  | **CI Verte / Release Bloquée** | `npm ci`, Prettier, ESLint (`0`), Typecheck (`0`), `810/810` Vitest, `expo-doctor` (`20/20`), `expo export` PASS ; mais 3 P0 (Wear OS, `vite` prod, Web auth), 9 CVE `npm audit`, 404 Web Companion. |

---

### Top 12 Priorités Absolues (Bloquants P0 & Quick Wins à plus fort ROI)

| Rang   | Sévérité | Priorité / Action clé                                                                                                                                                                                                                       | Impact immédiat                                                                                                 |
| ------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **1**  | **P0**   | Vérifier le JWT Bearer dans les 3 Edge Functions (`recipe-import`, `smart-logging`, `usda-proxy`) + rate-limiting + anti-SSRF DNS                                                                                                           | Stoppe l'abus libre des quotas payants et la faille proxy ouvert.                                               |
| **2**  | **P0**   | Corriger `account-delete` (retirer FK `ON DELETE CASCADE` sur `account_deletion_requests` + pagination storage > 1 000 objets) et rendre `billing-webhook` transactionnel sur `subscriptions`/`entitlements`                                | Débloque la conformité RGPD (supprime le crash 500 100 %) et la monétisation.                                   |
| **3**  | **P0**   | Corriger le deadlock FIFO Sync (`PERMANENT_ERROR` atteignable dans `accountSync.ts` / `engine.ts` + singleton `SyncEngine`)                                                                                                                 | Évite qu'une seule requête 4xx/401 ne gèle la sync d'un compte à vie.                                           |
| **4**  | **P0**   | Débloquer la salle mobile : fix verrou `useAction`/0-rep sur « Terminer la séance », supprimer les `<Modal>` imbriqués iOS, déplacer `setSubmitted(false)` en `finally` (3 fichiers), ajouter `removeExercise`                              | Rend l'enregistrement d'une vraie séance fiable sur iOS et Android.                                             |
| **5**  | **P0**   | Activer `includeRemoteSearch={true}` dans `diary.tsx` + calculer les vrais nutriments dans `handleConfirmImportedRecipe`                                                                                                                    | Rend la recherche alimentaire (OFF/USDA) et l'import de recettes réellement utilisables (Quick Win ROI énorme). |
| **6**  | **P0**   | Câbler l'export de fichiers RGPD mobile (`expo-file-system` + `expo-sharing`/`expo-print`) et le strip EXIF réel + `validateSecureImagePayload` sur les photos                                                                              | Assure la conformité RGPD Art. 20 et protège la géolocalisation/vie privée.                                     |
| **7**  | **P0**   | Rendre l'app conforme Stores : keystore release Wear OS, retrait/justification `SCHEDULE_EXACT_ALARM`, ajout `privacyManifests` (`CA92.1`), `ITSAppUsesNonExemptEncryption: false`, `APPLE_TEAM_ID`, `associatedDomains`, `locales` FR/EN   | Lève tous les motifs de rejet automatique Apple App Store & Google Play.                                        |
| **8**  | **P0**   | Sécuriser et rendre déployable le Web : pré-bundler `web/` (retirer dépendance runtime `vite`), verrouiller loopback `127.0.0.1` sans auth HTTP, câbler endpoints mutations Admin RBAC                                                      | Évite le crash `npm ci --omit=dev` et l'exposition ouverte des données santé.                                   |
| **9**  | **P0**   | Câbler `onPickOrScanPhoto` & `onRecordVoice` dans `ConnectedDiaryView` (ou masquer proprement les contrôles inactifs sans provider)                                                                                                         | Supprime les boutons morts sur Smart Logging.                                                                   |
| **10** | **P1**   | Stopper l'effondrement de perf en séance : debouncer `SetTargetFields`/`ActiveWorkout`, passer des `queryKeys` ciblées à `useAction`, sortir `TrainingService.state()` de `BEGIN IMMEDIATE`, isoler l'horloge 1 s, virtualiser (`FlatList`) | Élimine les janks 60 fps, la saturation SQLite et les freezes sur longs historiques.                            |
| **11** | **P1**   | Refondre la ligne de série (`SetRow` -> `setGrid` Minéral 1-ligne, contraste `✓` fort, tap `PRÉC.`) + barre repos 1-ligne (`workoutFooter`) + passer les pseudo-modales (`Today`, `CompleteDayModal`, `ReportModal`) en `<Sheet>`           | Transforme l'ergonomie à 1 main en salle et supprime les modales invisibles hors écran.                         |
| **12** | **P1**   | Sortir `Maquettes/` (83,76 MiB / 91,37 % du repo) de Git + ajouter `metro.config.js` + corriger l'override `@bacons/xcode > uuid` (`npm audit`) + charger `expo-notifications` en lazy import                                               | Allège instantanément clone/CI/EAS, sécurise les dépendances et nettoie Expo Go.                                |

---

## 2. Matrice de Parité « Refonte Minéral vs Prototype »

### État d'avancement visuel et structurel (fusion `#188` & `#190`)

| Niveau de parité                       | Écrans & Composants                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Écarts concrets constatés vs Maquettes Minéral (`Direction-artistique.html` / `GymTrack.html`)                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Refondu Minéral (75–90 %)**          | `src/theme/*`, `AppText.tsx`, `MetricRing.tsx`, `EmptyArtwork.tsx` (90 %) · `app/(tabs)/train.tsx` état repos (85 %) · `app/welcome.tsx`, `app/account/[mode].tsx`, `app/(tabs)/profile.tsx`, `app/preferences.tsx`, `web/mineralCss.ts` (80 %) · `app/(tabs)/_layout.tsx`, `src/components/mobile.tsx` (75 %)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Palette, surfaces `c.soft`/`c.surface` et typo `IBM Plex Mono` fidèles. Restent manquants : skeletons (`skeleton()`), grabber `34×4` + fond `c.surface` + séparateur sur `Sheet`, harmonisation du champ mot de passe (`account/[mode].tsx:327-379`), sélecteur de langue à l'accueil.                                                                                                                                                                                                                                                           |
| **Partiel / Hybride (35–65 %)**        | `app/(tabs)/index.tsx` & `TodayDashboard.tsx` (65 %) · `DiaryView.tsx` (vue principale), `ProgressOverview.tsx`, `WeightChart.tsx`, `WebCompanionApp.tsx` (55–65 %) · `HistoryScreen.tsx` (shell seul, 45 %) · `ActiveWorkout.tsx`, `SetRow.tsx`, `SetTargetFields.tsx`, `RestTimer.tsx` (35 %)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Coquilles/en-têtes alignés Minéral (`Heading`, `Group`, `MenuRow`, `WorkoutHero`, `MetricRing`), mais les sections secondaires (`Hydration`, `Activity`, `Streaks`, `Progress`), les popups Today et les sous-vues retombent sur des `<Card>`/`<Button>` empilés. En séance active, 3 séries occupent > 700 px contre ~280 px sur la maquette (`setGrid` 1-ligne 51 px + `workoutFooter` 42 px). `HistoryScreen.tsx:114-122` omet les icônes sur 6 `MenuRow` sur 10.                                                                             |
| **Prototype dev / Surchargé (0–30 %)** | **Entraînement sous-vues (15–25 %)** : `ExercisePicker`, `ExerciseLibrary`, `ExerciseDetails`, `GroupEditor`, `WorkoutSummary`, `PlateCalculator`, `WarmupCalculator`, `WorkoutMedia`, `MediaViewer` · **Auth/Onboarding (20 %)** : `AuthScreen`, `LocalMigrationPrompt`, `OnboardingFlow` · **Routines & Historique (10–20 %)** : `app/plan.tsx`, `src/features/routines/*`, `src/features/programs/*`, `HistoryBrowser`, `HistoryCalendar`, `HistoryWorkout`, `WorkoutShare`, `WorkoutStatistics`, `MuscleStatistics`, `WeeklyChart` · **Nutrition sous-vues (0–15 %)** : `FoodSearch`, `BarcodeScannerModal`, `FoodDetails`, `FoodCreator`, `QuickAdd`, `SavedMealsView`, `RecipeEditor`, `BulkIngredientImport`, `GoalSettings`, `NutrientDashboard`, `DailyNutrientView`, `MacrosByMeal`, `FoodAnalysis` · **Smart Log & Planification (0 %)** : `MealScanView`, `VoiceLogView`, `ConnectedPlanningView`, `MealPlannerView`, `RecipeLibraryView`, `GroceryListView`, `PantryView` · **Santé & Progrès (0–15 %)** : `BodyMetricsView`, `WaterCard`, `ActivityView`, `FastingCard`, `ProgressPhotosView`, `PhotoComparisonView`, `CompleteDayModal`, `MedicationTrackingView`, `SideEffectView` · **Social (0 %)** : `ConnectedSocialView` + 11 sous-vues · **Écosystème & Admin (0–15 %)** : `SyncStatusCard`, `ConflictResolver`, `IntegrationsView`, `SubscriptionView`, `PrivacyCenterView`, `ExportImportView`, `GlobalSearchModal`, `HomePersonalizationSheet`, `ShareCardModal`, `AdminWebApp` | Symptômes récurrents de code orienté tests unitaires : murs de boutons pleins 48 px (`Row` + `Button`), triple-imbrication `<Card>`, boutons « Fermer/Retour » stylés en CTA primaire plein, titres de boutons pollués par le nom d'entité ou un UUID (`"Retirer des favoris · Poulet"`, `"Révoquer 8f3a2c"`, `"Supprimer · 2026-12-08"`), cases ASCII `[x]` / `[ ]`, saisie manuelle de dates `YYYY-MM-DD` / `HH:MM`, formulaires monolithiques de 800 à 1 200 px sans accordéons, faux modals rendus inline en haut ou en bas de `ScrollView`. |

---

### Architecture de navigation, profondeurs & coût en taps

La barre inférieure compte 5 onglets : `Aujourd'hui`, `Journal`, `Entraînement`, `Progrès`, `Profil`. `app/(tabs)/plan.tsx` a été sorti des onglets vers `app/plan.tsx` (qui embarque routines + un switch redondant vers `Plan repas`, doublonnant `app/meal-plan.tsx`).

| Parcours utilisateur (depuis `Today`)                               | Chemin réel dans `19d0926`                                                                                                                               | Coût mesuré              | Benchmark cible & friction clé                                                                       |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------- |
| **Logger un aliment connu (portion défaut)**                        | `Journal` (1) -> `+` sur repas (2) -> tap champ recherche (3, sans `autoFocus`) -> saisie -> `+` Quick Log (4)                                           | **4 taps**               | Cible : 2–3 taps (MyFitnessPal / MacroFactor) avec `autoFocus`.                                      |
| **Logger un aliment avec ajustement portion**                       | Chemin ci-dessus (4) -> tap fiche aliment (5) -> ajustement -> **scroll obligatoire sous 15 à 35 lignes de micronutriments** -> `Ajouter au journal` (6) | **6 taps + long scroll** | CTA non collant ; micros devraient être repliés en accordéon.                                        |
| **Logger un aliment via FAB `+` Today**                             | `+` (1) -> `Enregistrer un aliment` (2, ouvre `Diary` et non `FoodSearch`) -> `+` repas (3) -> tap champ (4) -> `+` (5)                                  | **5 taps**               | `LOG_FOOD` (`ConnectedTodayView.tsx:247`) devrait ouvrir directement `FoodSearch` (`action=search`). |
| **Quick Add calories/macros**                                       | `+` Today (1) -> `Ajout rapide` (2, arrive directement sur `QuickAdd`) -> saisie + `Ajouter` (3)                                                         | **3 taps**               | Parcours le plus fluide ; à étendre au scan code-barres.                                             |
| **Scanner un code-barres**                                          | `Journal` (1) -> `+` repas (2) -> `Scanner` (3)                                                                                                          | **3 taps**               | Aucun raccourci 1-tap dans le header `Journal` ni dans le FAB `+` de `Today`.                        |
| **Démarrer une séance libre / routine**                             | Séance libre : `Entraînement` (1) -> `Démarrer` (2) ; depuis une routine : `Entraînement` (1) -> `Routines` (2) -> `Démarrer` (3)                        | **2–3 taps**             | `onOpenRoutines` n'est jamais branché sur la carte Today (`TodayDashboard.tsx`).                     |
| **Smart Log / Recettes / Objectifs / Analytique / Partage journal** | `Journal` (1) -> menu `...` (2) -> outil (3) -> sous-onglet interne (4, ex. `Analytique` -> `Par repas`)                                                 | **3–4 taps**             | Outils majeurs cachés dans un menu overflow générique.                                               |
| **Plan repas / Courses / Garde-manger**                             | `Journal` (1) -> `...` (2) -> `Plan repas` (`/meal-plan`) (3) -> `Courses` ou `Garde-manger` (4)                                                         | **3–4 taps**             | Aussi dupliqué dans `Entraînement` -> `Routines` -> switch `Plan repas` (`app/plan.tsx`).            |
| **Jeûne / Activité / Photos / GLP-1**                               | `Progrès` (1) -> `...` (2) -> section (3) -> sous-onglet `Effets secondaires` (4)                                                                        | **3–4 taps**             | **Aucune entrée visible** sur l'écran `Progrès` pour ces 4 modules ; `MenuRow` sans icônes.          |
| **Communauté / Groupes / Classements / Profil social**              | `Profil` (1) -> `Communauté` (`/preferences?section=social`) (2) -> 6 sous-onglets horizontaux (3) -> détail groupe (4)                                  | **3–4 taps**             | 6 onglets tassés en horizontal, 100 % prototype.                                                     |
| **Export RGPD / Consentements / Intégrations / Abonnement**         | `Profil` (1) -> `Confidentialité et données` ou `Intégrations et outils` (2) -> sous-page `/preferences?section=...` (3)                                 | **3 taps**               | Profondeur acceptable, mais fonctionnalités cassées derrière.                                        |
| **Synchronisation cloud**                                           | `Profil` (1) -> `Gérer mon compte` (2) -> `Synchronisation` (3)                                                                                          | **3 taps**               | Invisible en mode invité / non configuré.                                                            |

---

## 3. Résultats des Vérifications Réelles (Runtime, Build, Bundles & Serveurs)

Toutes les vérifications ci-dessous ont été réellement exécutées sur le commit `19d0926` sous **Windows / Node v24.14.0 / npm 11.9.0**, avec un dépôt propre (`git status --short` vide avant et après).

### Tableau des exécutions réelles (`#191`)

| Vérification                                        | Statut           | Durée                  | Métriques exactes & sortie clé                                                                                                                                                                                                                                             |
| --------------------------------------------------- | ---------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`                                            | **PASS (0)**     | 37,28 s                | 909 paquets installés / 910 audités ; 4 warnings `deprecated` (`@xmldom/xmldom@0.7.13`, `uuid@8.3.2`, `glob@10.5.0`, `eslint@9.39.5`) ; **9 vulnérabilités `npm audit` (1 high, 8 moderate)**.                                                                             |
| `npm run format:check`                              | **PASS (0)**     | 8,77 s                 | 100 % conforme Prettier.                                                                                                                                                                                                                                                   |
| `npx eslint --max-warnings=0 .`                     | **PASS (0)**     | 30,64 s                | 0 erreur, 0 warning.                                                                                                                                                                                                                                                       |
| `npm run typecheck`                                 | **PASS (0)**     | 8,79 s                 | 0 erreur (`tsc --noEmit`), mais `scripts/*.ts` et `supabase/functions/**` sont hors scope `tsconfig.json`.                                                                                                                                                                 |
| `npm test` (Vitest 5.1.2)                           | **PASS (0)**     | 20,00 s (21,35 s wall) | **104/104 fichiers**, **293 suites**, **810/810 tests passés**, 0 échoué, 0 skippé.                                                                                                                                                                                        |
| `npx expo install --check`                          | **PASS (0)**     | < 5 s                  | `Dependencies are up to date`.                                                                                                                                                                                                                                             |
| `npx expo-doctor`                                   | **PASS (0)**     | ~7 s                   | `20/20 checks passed`.                                                                                                                                                                                                                                                     |
| `npx expo export --platform ios --platform android` | **PASS (0)**     | 25,80 s                | Warning `[bacons/apple-targets] missing ios.appleTeamId` ; Android : `1 887 modules` (`12,35 s`, **7,06 MiB / 7 232 725 B `.hbc`**) ; iOS : `1 891 modules` (`21,86 s`, **7,07 MiB / 7 240 429 B `.hbc`**) ; 44 assets (`dist/` = 14,51 MiB, gitignored).                  |
| `npm run seed` (DB temporaire)                      | **PASS (0)**     | 1,15 s / 1,16 s        | DB de 1,59 MB ; idempotent (`seeded: true` puis `alreadySeeded: true`). Chemin par défaut `./gymtrack-demo.sqlite` **non ignoré** par `.gitignore`.                                                                                                                        |
| `npm run web:companion` (port 4373)                 | **PASS partiel** | boot 1,47 s            | `GET /` et `/?route=*` = 200, `/api/health` = 200, `/api/snapshot` = 236 KB, `/assets/gymtrack.js` = 386 KB (124 ms cold / 2 ms cached), 0 stack trace. **Mais** `/train`, `/nutrition`, `/progress`, `/profile`, `/health` -> **404**, et `/?route=xyz` -> **200 Login**. |
| `npm run web:admin` (ports 4374–4376)               | **PASS partiel** | boot 1,45 s            | Sans `--actor` : `/` et `/api/audit-logs` -> **403** (deny-by-default). Avec `--actor` (`SUPER_ADMIN`, `MODERATOR`) : 5 onglets et `/api/audit-logs` -> **200**, params invalides -> **400**, `POST /` -> **405** (lecture seule).                                         |

### Détails de la suite Vitest (performances & bruit stderr)

- **Top 5 fichiers les plus lents** : `tests/web-server.test.ts` (8 131 ms, 5 tests), `tests/routines-ui.test.tsx` (5 476 ms, 14 tests), `tests/custom-exercises-ui.test.tsx` (5 018 ms, 10 tests), `tests/postgres.test.ts` (3 930 ms, 24 tests), `tests/statistics-ui.test.tsx` (3 529 ms, 9 tests).
- **Top 4 tests unitaires les plus lents** : `tests/web-server.test.ts` CLI seed+companion (5 571 ms) et CLI admin (2 133 ms), `tests/auth-sync-integration.test.tsx` (1 533 ms), `tests/nutrition-integration.test.tsx` (1 163 ms).
- **Warnings émis sur `stderr`** :
  - **237×** `react-test-renderer is deprecated` (aggravé par le décalage `@types/react-test-renderer@19.1.0` vs `react-test-renderer@19.3.0`).
  - **73×** `Node ExperimentalWarning: SQLite is an experimental feature`.
  - **20×** `console.warn` `[GYMTRACK] ...` issus de tests d'erreur attendus (`mutation OPERATION_FAILED` 5×, `rest-notifications` 2×, `media-cleanup` 2×, `workout-summary` 2×, `warmup-calculator` 2×, plus 7 autres à 1×).
  - **4×** `[MODULE_TYPELESS_PACKAGE_JSON]` sur `src/features/history/dates.ts`.
  - **0×** React `act(...)` warning.
  - Note workers : 104 workers isolés (~231 ms/worker) ; activer `isolate: false` ferait gagner >= 1,95 s.

### Poids du dépôt Git & impact `Maquettes/`

- **`Maquettes/` pèse 83,76 MiB (87,83 MB) sur 24 fichiers trackés**, soit **91,37 %** du poids total du dépôt (`91,67 MiB`, 618 fichiers ; `.git/objects` = `85,63 MiB`), incluant **3 archives `.zip` redondantes (36,06 MiB)**.
- Aucun `metro.config.js` n'existe : le `blockList` par défaut de Metro ne bloque **ni** `Maquettes/`, **ni** `artifacts/`, **ni** `dist/` (surveillés/crawlés par Metro, alors que Prettier/ESLint/TS les ignorent bien).

### Matrice des écarts Plateformes (Expo Go · iOS · Android · Watch · Widgets · Wear OS)

| Plateforme / Cible                               | État actuel dans `19d0926`                                                                                                                                                            | Écarts & prérequis critiques                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Expo Go (iOS / Android)**                      | Utilisable en démo locale. `CompanionSync.tsx:12-14` se désactive proprement (`requireOptionalNativeModule('GymTrackCompanions') === null`). `INVALID_DEEP_LINK` résolu en `1ef4c54`. | Import statique de `expo-notifications` au cold start (`bootstrap.ts:11-14`, `restNotificationsNative.ts:1-13`) déclenchant le warning/erreur Android SDK 53+ sur Expo Go. Aucun sync Watch/Widgets.                                                                                                                      |
| **Dev Build / Standalone iOS + Watch + Widgets** | App Group `group.app.gymtrack.mobile` bien aligné entre `app.config.ts`, `GymTrackWidgets` et `GymTrackCompanionsModule.swift`.                                                       | Requiert `APPLE_TEAM_ID` pour `@bacons/apple-targets` (warning à l'export) ; absence `ios.privacyManifests` (`CA92.1`), `ITSAppUsesNonExemptEncryption: false`, `associatedDomains` ; titres des 4 widgets (`GymTrackWidgets.swift:60-78`) et permissions caméra/photos (`app.config.ts:44,57`) codés en dur en français. |
| **Android + Widgets + Wear OS**                  | Module `GymTrackCompanionsModule.kt`, 4 `AppWidgetProvider` (`GymWidget.kt`) et Wear OS (`DashboardActivity`/`SnapshotListener`) bien branchés via `plugins/with-companions.js`.      | **Bloquant Play Store** : `wear/build.gradle:12-13` signe la release Wear OS avec `signingConfigs.debug` (`app/debug.keystore`) et fige `versionCode 1` / `versionName '0.1.0'`. Permission `SCHEDULE_EXACT_ALARM` (`app.config.ts:77`) restreinte Android 14+. Aucun `intentFilters` pour App Links.                     |

---

## 4. Test Utilisateur Complet — Ce qu'il faut corriger, optimiser et changer (UX & Produit)

### 4.1 Parcours Cœur & Entraînement (`#188`)

#### P0 — Bloquants (empêchent de finir un parcours ou cassent l'app en salle)

1. **Verrouillage définitif de « Terminer la séance » après un tap `✓` sur une série à 0 rep**
   - **Preuves** : `src/features/training/SetRow.tsx:62-69`, `src/hooks/useAction.ts:10-35`, `src/services/training.ts:183,242-262`, `src/features/training/ActiveWorkout.tsx:136,269`, `src/features/training/setInput.ts:21`.
   - **Scénario réel** : L'utilisateur ajoute un exercice (1re série initialisée à `0 kg / 0 reps`) et tape machinalement `✓`. `setInput.ts:21` accepte `0` (`valid = true`), `completeSet` rejette avec `INVALID_SET`, `useAction` empile l'échec sous une clé unique `action-1` dans `failed.current` et passe `error = true`. Même après avoir corrigé à `10 reps` (`action-2`) ou supprimé la série (auquel cas « Réessayer » échoue en boucle sur `NOT_FOUND`), `action-1` reste bloqué dans `failed.current`. Résultat : **`Terminer la séance` (`disabled={blocked || error}`) est verrouillé pour toute la séance**, et le bandeau d'erreur générique est hors écran tout en bas (`ActiveWorkout.tsx:269`).
   - **Solution** : (a) Désactiver `✓` ou afficher une validation inline « Saisissez >= 1 rép. » avant d'appeler `completeSet` ; (b) passer une clé stable `complete-${set.id}` à `run()` et purger ses erreurs sur `deleteSet`/`updateSet` ; (c) ne jamais désactiver « Terminer la séance » à cause d'une erreur transitoire de série.

2. **Modals React Native imbriqués sur 2 et 3 niveaux — crash/gel UI garanti sur iOS**
   - **Preuves** : `src/components/mobile.tsx:215` (`Sheet` = `<Modal>`), `src/features/training/ActiveWorkout.tsx:255-268,270-347`, `app/(tabs)/train.tsx:32-46`, `src/features/training/ExerciseLibrary.tsx:304`, `src/features/training/ExercisePicker.tsx:219`, `src/features/training/ExerciseDetails.tsx:60`, `src/features/calculators/PlateCalculator.tsx:59`, `src/features/training/WorkoutSummary.tsx:45`, `src/features/media/MediaViewer.tsx:41`.
   - **Scénario réel** :
     - _3 niveaux_ : `ActiveWorkout` -> `Sheet` (Modal #1) -> `ExercisePicker` -> détails exercice -> `ExerciseDetails` (Modal #2) -> média -> `MediaViewer` (Modal #3).
     - _2 niveaux_ : `ActiveWorkout` -> `Sheet` Options (Modal #1) -> `PlateCalculator` (Modal #2) ou `WorkoutSummary` si 0 exercice (Modal #2) ; ou `WorkoutSummary` (Modal #1) -> `WorkoutMedia` -> `MediaViewer` (Modal #2).
     - Sur iOS UIKit, présenter un `<Modal>` alors qu'un parent `<Modal>` est ouvert échoue silencieusement ou fige la couche tactile.
   - **Solution** : Utiliser des routes modales Expo Router (`presentation: 'modal'` / `'formSheet'`) ou un gestionnaire unique de couches non imbriqué (fermer le `Sheet` parent avant d'ouvrir la sous-vue).

3. **Deadlocks permanents `submitted = true` après échec d'action (`RestTimer`, `ExerciseLibrary`, `ExercisePicker`)**
   - **Preuves** : `src/features/training/RestTimer.tsx:47-57`, `src/features/training/ExerciseLibrary.tsx:99-111,257`, `src/features/training/ExercisePicker.tsx:187-212`.
   - **Scénario réel** : Dans ces 3 composants, `setSubmitted(true)` est exécuté avant `try`, mais `setSubmitted(false)` est placé **dans le `try` et non dans un `finally`**. Au moindre rejet de mutation, `locked = pending || submitted` reste `true` **à vie** jusqu'au démontage : tous les boutons (`-15 s`, `+15 s`, `Passer`, `Play`, ajout d'exercice, favoris, création) sont définitivement gelés (et `ExerciseLibrary:257` invite même à réessayer alors que tout est désactivé).
   - **Solution** : Déplacer `setSubmitted(false)` dans un bloc `finally` (avec garde `mounted`) dans les 3 fichiers.

4. **Impossible de supprimer un exercice ajouté par erreur en séance active**
   - **Preuves** : `src/features/training/ActiveWorkout.tsx:156-242`, `src/services/training.ts` (aucune méthode `removeExercise`/`deleteExercise`).
   - **Scénario réel** : L'utilisateur ajoute « Squat avant » au lieu de « Squat barre ». Même en supprimant toutes les séries une à une, la carte vide reste coincée dans la séance jusqu'à la fin.
   - **Solution** : Ajouter `TrainingService.removeExercise(workoutExerciseId)` (avec dissolution propre d'un éventuel superset) + action « Retirer l'exercice » dans un menu `...` sur l'en-tête de chaque carte exercice.

#### P1 — Majeurs (ergonomie mobile / salle / cohérence)

5. **Onboarding 6 étapes jamais déclenché au 1er démarrage & perte des unités choisies**
   - **Preuves** : `app/welcome.tsx:39-40`, `app/account/[mode].tsx:198-200`, `app/preferences.tsx:127-129`, `src/features/onboarding/OnboardingFlow.tsx:640-780`, `src/features/auth/ConnectedAccountView.tsx:45-62`.
   - **Scénario réel** : Après « Créer mon compte » ou « Continuer sans compte », l'utilisateur arrive directement sur `Today` sans objectifs caloriques ni profil sportif (l'onboarding est caché dans `Profil > Mon profil sportif`). En outre, choisir `lb`/`in` à l'étape 0 d'`OnboardingFlow` ne met pas à jour `usePreferences.weightUnit` et l'étape 1 impose toujours `heightCm`/`weightKg`/`targetWeightKg` en cm/kg.
   - **Solution** : Proposer l'onboarding (skippable en 1 tap) après 1re entrée / inscription, synchroniser `weightUnit` avec `usePreferences`, et convertir/adapter les libellés de l'étape 1.

6. **Double `SafeAreaView` top, double titre et incohérence de headers sur les routes Stack (`/plan`, `/history`, `/meal-plan`, `/notifications`)**
   - **Preuves** : `app/_layout.tsx:44-53`, `src/components/ui.tsx:22-24`, `app/plan.tsx:26`, `app/history.tsx:3`, `app/preferences.tsx:104-112`, `src/features/history/HistoryScreen.tsx:64,76`, `src/features/routines/RoutineLibrary.tsx:49`, `src/features/statistics/MuscleStatistics.tsx:57`.
   - **Scénario réel** : `/plan` et `/history` combinent un header natif (`headerShown: true`) et `<Page>` (`SafeAreaView edges={['top','left','right']}`), créant 47 à 59 px de vide mort sous le header sur iPhone à encoche + un doublon de titre (« Mes routines » / « Historique », et dans `MuscleStatistics:57` sous `HistoryScreen:76`). De plus, `preferences.tsx` utilise un header Minéral custom tandis que `plan`, `meal-plan`, `history`, `notifications` gardent la barre native, et `app/plan.tsx` duplique `app/meal-plan.tsx`.
   - **Solution** : Ajouter `insetTop?: boolean` sur `Page` (ou unifier tous les écrans Stack sur `headerShown: false` + `CircleAction` retour comme `preferences.tsx`), supprimer les titres redondants et retirer la duplication `Plan repas` dans `app/plan.tsx`.

7. **Ergonomie `SetRow` / `SetTargetFields` inadaptée à la salle à 1 main & overflow 320–375 px**
   - **Preuves** : `src/features/training/SetRow.tsx:37-71`, `src/features/training/SetTargetFields.tsx:126-151`, `src/components/ui.tsx:137-159`, `src/components/Icon.tsx:55`, `src/features/training/ActiveWorkout.tsx:133-139,229-240`.
   - **Scénario réel** :
     - Avec `effort='RPE'` (défaut `preferences.ts:14`), 3 `<Field>` (`minWidth: 72`, libellé « Répétitions ») + `IconButton` (44 px) >= 292 px pour 252–307 px utiles sur 320–375 px -> le bouton `✓` passe à la ligne et se désaligne.
     - Contraste entre série validée (`c.soft #E3ECE8`) et non validée (`c.raised #ECECE6`) = **1,02:1**, avec icône `c.text` figée (`Icon.tsx:55`) -> quasi illisible en salle.
     - `PreviousSet` est un texte passif (pas de tap-to-copy comme `setGrid()` dans `GymTrack.html`), un textarea `Notes d'exercice` reste ouvert en permanence sur chaque exercice, le CTA primaire « Terminer la séance » est tout en haut (risque de tap accidentel), et il manque une barre `OK / Suivant` (`InputAccessoryView`) sur les claviers numériques iOS.
   - **Solution** : Implémenter la grille `setGrid` Minéral (en-têtes de colonnes une fois par exercice, 1 ligne 51 px par série, tap sur `PRÉC.` pour copier charge/reps, bouton `✓` plein `c.accent`/`c.success` + icône `c.accentText`, notes repliables, « Terminer » dans l'en-tête compact ou en pied de séance, `InputAccessoryView` iOS).

8. **Barre sticky `RestTimer` explosant en 2–3 lignes (~140–170 px) sur 320–375 px**
   - **Preuves** : `src/features/training/RestTimer.tsx:72-154`.
   - **Scénario réel** : Sur 320–375 px, `Label large` (« Repos · 1:25 ») + 3 `<Button>` de 48 px (`-15 s`, `+15 s`, `Passer`) + `IconButton` Play + `CircleAction` Settings wrappent sur 2 à 3 rangées, mangeant ~30 % de l'écran. En outre, modifier le repos par défaut dans « Réglages du repos » (`setDraft`) ne le persiste pas tant qu'on n'appuie pas sur Play.
   - **Solution** : Adopter le `workoutFooter` Minéral (1 seule ligne compacte 42–44 px `[⏱ 01:30] [-15] [+15] [Passer] [⚙]` avec zones tactiles >= 44×44 px) et sauvegarder immédiatement le réglage de durée par défaut.

9. **Pseudo-modales Today rendues inline en `<Card>` + `onOpenRoutines` mort + bug `metricHeadlineCompact` (39 px)** _(consolidé `#188` & `#190`)_
   - **Preuves** : `app/(tabs)/index.tsx:87-155,157-197,217-225`, `src/features/today/TodayDashboard.tsx:89-110,253-291,608-609,848-850`, `src/features/today/ConnectedTodayView.tsx:320`, `src/features/platform/GlobalSearchModal.tsx:136`, `src/features/platform/HomePersonalizationSheet.tsx:122`, `src/features/platform/ShareCardModal.tsx:85`.
   - **Scénario réel** :
     - Ouvrir Recherche, Personnaliser ou Partager depuis Today injecte une grande `<Card>` au sommet de la `ScrollView` (décalant toute la page hors viewport et cassant le bouton Retour Android), y compris pendant le chargement/erreur de `ShareCardModal` (`index.tsx:139-154`).
     - `onOpenRoutines` est passé par `index.tsx:225` -> `ConnectedTodayView:320` mais **jamais destructuré ni utilisé** dans `TodayDashboard.tsx`.
     - En mode compact (`compactMode: true`), `TodayDashboard.tsx:609` applique `metricHeadlineCompact` (`fontSize: typography.title` = **39 px**) sur `streakValue` (normalement 22 px) : le mode compact **agrandit** les tuiles !
     - Le badge `unreadCount` n'apparaît pas sur le bouton `...` du header (`index.tsx:217-221`).
   - **Solution** : Envelopper Recherche/Personnalisation/Partage dans `<Sheet>`, afficher une pastille/cloche dédiée sur le header, exposer un accès « Routines » sur la carte entraînement Today, et ramener `metricHeadlineCompact` à `18 px`.

10. **Migration des données locales (invité -> compte) cassée / absente du parcours réel** _(consolidé `#188` & `#190 #32`)_
    - **Preuves** : `app/account/[mode].tsx:195-201`, `app/(tabs)/profile.tsx:120-130`, `app/preferences.tsx:127-132`, `src/features/auth/ConnectedAccountView.tsx:197-205`, `src/features/auth/AuthScreen.tsx:195-199`.
    - **Scénario réel** : Un utilisateur invité qui enregistre 5 séances puis se connecte via `Profil > Me connecter` (`/account/login`) bascule via `reloadAccount()` sur la base isolée du compte : ses 5 séances disparaissent visuellement sans aucun prompt `LocalMigrationPrompt` ni avertissement. Pire, `section='account'` n'est jamais ouvert depuis `preferences.tsx` et `onMigrateLocalData` n'est jamais injecté -> confirmer lève systématiquement `CONFIG_REQUIRED`. De plus, `AuthScreen.tsx:196` expose le nom technique du fichier SQLite (`auth.databaseLabel`).
    - **Solution** : Brancher un vrai service de copie local -> compte dans `AppProvider`/`preferences`, déclencher `LocalMigrationPrompt` dès qu'un compte se connecte avec `hasUnmigratedLocalData`, et retirer l'affichage du nom technique de base SQLite.

11. **Overflow `ExerciseLibrary` dans `Sheet` + non-fermeture après ajout**
    - **Preuves** : `src/features/training/ActiveWorkout.tsx:255-268`, `src/features/training/ExercisePicker.tsx:39`, `src/features/training/ExerciseLibrary.tsx:278-344`.
    - **Scénario réel** : `ExercisePicker` imbrique une `<Card>` dans `<Sheet>` (72 px de padding horizontal perdus) puis place 3 `CircleAction` (144 px) à droite -> sur 320 px, il ne reste que **104 px** pour le nom d'exercice (4 à 5 lignes). Taper `+` en mode simple ne ferme pas le `Sheet`, obligeant à viser la croix en haut à droite.
    - **Solution** : Supprimer le wrapper `<Card>` dans `ExercisePicker`, rendre toute la ligne tappable pour ajouter (fermeture auto en mode simple, ou CTA collant bas « Ajouter (N) » en mode multiple), et alléger favori/détails.

12. **Écrans Routines / Programmes / Historique / Stats en prototype + triple `<Card>` + conflit Drag & Drop**
    - **Preuves** : `src/features/routines/RoutineLibrary.tsx:137-210`, `RoutineEditor.tsx:94-131`, `RoutineExerciseEditor.tsx:25,60`, `FolderDragBoard.tsx:52,128-135`, `HistoryBrowser.tsx:76-161`, `HistoryWorkout.tsx:52-126`, `WorkoutStatistics.tsx:76-196`, `MuscleStatistics.tsx:57-146`, `WorkoutSummary.tsx:48-52`, `ExerciseDetails.tsx:65-69`, `PlateCalculator.tsx:62`, `WarmupCalculator.tsx:45`.
    - **Scénario réel** : `RoutineEditor` imbrique `Card` -> `Card` -> `Card` (**132 px** de padding horizontal perdus sur 320 px, laissant 188 px aux champs numériques) ; `RoutineLibrary` étale 8 boutons par carte ; `FolderDragBoard.tsx:128-134` (`onStartShouldSetResponder={() => !pending}` pleine largeur) bloque le scroll vertical du `ScrollView` parent et `measureInWindow` ne suit pas le scroll ; les boutons « Fermer / Retour » de 4 écrans secondaires sont stylés en **CTA primaire plein** en haut de page.
    - **Solution** : Migrer Routines/Historique/Stats/Calculateurs sur `mobile.tsx` (`Group`/`MenuRow`, actions secondaires dans `<Sheet>`, header `CircleAction`), aplatir les `<Card>`, et restreindre le drag dossier à une poignée grip dédiée ou `delayLongPress`.

#### P2 — Optimisations (ergonomie, petits écrans, i18n, accessibilité)

13. **Zéro retour haptique dans toute l'application** : 0 occurrence d'`expo-haptics` / `Vibration` dans `app/` et `src/`. Ajouter `impactAsync(Light)` (validation série, `-15/+15`) et `notificationAsync(Success)` (fin de repos, PR, fin de séance) avec option dans les préférences.
14. **Incohérences UX dans `app/account/[mode].tsx` & `app/welcome.tsx`** (`account/[mode].tsx:112-129,233,301-385`, `welcome.tsx:103,141-153`) : icône `eye` fixe même mot de passe visible (pas d'`eye-off`), incohérence visuelle entre `<Field>` email (48 px, label muted 13 px) et mot de passe manuel (52 px, label bold 14 px), `KeyboardAvoidingView` Android sans `automaticallyAdjustKeyboardInsets`, absence de sélecteur `FR / EN` à l'accueil, liens `welcome-guest`/`TextAction` sans feedback `pressed`, état busy ni `accessibilityState={{ disabled }}`.
15. **Tab Bar sur 361–375 px (iPhone SE / mini)** (`app/(tabs)/_layout.tsx:20,48`) : seuil `compact` à `<= 360`, donc à 375 px le 1er onglet affiche **`Aujourd’hui`** (11 car.) dans 75 px au lieu d'`Accueil` (comme sur `Direction-artistique.html`). Adopter `Accueil` / `Today` ou relever le seuil à `<= 390`.
16. **Zones tactiles < 44 px & accessibilité incomplète** : `OnboardingFlow.tsx:1286` (`Chip` 40 px), `GlobalSearchModal.tsx:279-284` (puces ~24–26 px), `HistoryCalendar.tsx:89-90` (`width: 14.28%` = 40,5 px sur 320 px), `MuscleMap.tsx:37,47-50` (`Svg accessible={false}` et zones cliquables ~10 px sans rôles/labels), `src/components/ui.tsx:188` (bordure `TextInput` à 1,41:1 en light / 2,01:1 en dark, sous WCAG 1.4.11 >= 3:1).
17. **Incohérences i18n FR/EN & ton éditorial** :
    - Tutoiement **`"Réessaie."`** dans `ShareCardModal.tsx:183` contre vouvoiement partout ailleurs (`"Réessayez"`).
    - Champ d'export libellé `t('importContent')` (« Contenu à importer ») dans `RoutineShare.tsx:31`.
    - **58 ternaires `locale === 'fr' ? ... : ...` codés en dur** hors `src/i18n/*` (`profile.tsx` ×17, `preferences.tsx` ×11, `welcome.tsx` ×6, `TodayDashboard.tsx` ×5, `train.tsx` ×4, `index.tsx` ×3, etc.).
    - Espacement `:` incohérent (`ShareCardModal` sans espace, `WorkoutStatistics` avec espace même en anglais !).
    - `app/(tabs)/index.tsx:93` enregistre toujours le domaine `'FOOD'` en dur dans `recordHistory`, même pour un exercice ou une routine.
18. **Friction de saisie dates, calculateurs et états de chargement** : dates `YYYY-MM-DD` tapées à la main (`OnboardingFlow:706-716`, `HistoryBrowser:126-141`), `PlateCalculator.tsx:26-35` sans preset olympique 20 kg / 45 lb (12 champs vides au 1er lancement), `RoutineEditor.tsx:32-37` & `ProgramEditor.tsx:34-39` affichant « Réessayer » même en chargement normal (`!isError`), `TaxonomyPicker.tsx:49` répétant son titre dans chaque bouton, `QuickActionSheet.tsx:35-48` hors composant `Sheet` (pas de fermeture au backdrop, pas de `SafeAreaView` bas, pas de poignée).

#### P3 — Nice-to-have (calibre Hevy / Apple Fitness)

19. **États Skeleton Minéral** (`skeleton()` de `GymTrack.html`) à la place des textes nus « Chargement… ».
20. **Schéma visuel de la barre chargée** dans `PlateCalculator` + **graphique compact** dans `WeeklyChart` (au lieu de 12 barres texte verticales prenant 2 écrans).
21. **Swipe-to-delete** sur `SetRow` et **raccourcis `+2,5 kg / -2,5 kg`** sur le clavier en séance.
22. **Grabber (`34×4`) + swipe-to-dismiss** sur `src/components/mobile.tsx:Sheet`.
23. **Bannière flottante « Continuer la séance »** au-dessus de la tab bar quand l'utilisateur quitte l'onglet `Entraînement` pendant une séance active.

---

### 4.2 Parcours Nutrition, Smart Logging, Planification, Santé, Social, Profil & Web (`#190`)

#### P0 — Bloquants (fonctionnalité cassée ou non conforme)

1. **[Nutrition] Recherche alimentaire distante (Open Food Facts / USDA) coupée par défaut**
   - **Preuves** : `src/features/nutrition/ConnectedDiaryView.tsx:197,392`, `app/(tabs)/diary.tsx:18-22`.
   - **Scénario réel** : L'utilisateur cherche « Nutella », « Skyr » ou « Banane ». `includeRemoteSearch` vaut `false` par défaut et n'est jamais passé à `true` par `diary.tsx` -> seul le micro-catalogue local est interrogé.
   - **Solution** : Passer `includeRemoteSearch={true}` par défaut hors tests et afficher un badge source clair (Local / OFF / USDA).

2. **[Nutrition] Import bulk & JSON-LD de recettes enregistrant tous les ingrédients à `0 kcal`**
   - **Preuves** : `src/features/nutrition/ConnectedDiaryView.tsx:800-815`, `src/services/recipes.ts:681-723`.
   - **Scénario réel** : `matchBulkIngredients` résout correctement `matchedFood` et ses nutriments, mais `handleConfirmImportedRecipe` les jette et force `nutrients: { energy_kcal: { value: 0, unit: 'kcal' } }` -> chaque recette importée affiche `0 kcal / 0 g P / 0 g G / 0 g L`.
   - **Solution** : Scaler les nutriments depuis `proposal.matchedFood` (`gramWeight / baseQuantity`) et signaler les lignes `UNMATCHED` avant validation.

3. **[Smart Logging] Scan photo de repas inopérant (bouton mort) & Journal vocal sans micro**
   - **Preuves** : `src/features/nutrition/ConnectedDiaryView.tsx:1132-1148`, `src/features/smartLogging/MealScanView.tsx:339`.
   - **Scénario réel** : `onPickOrScanPhoto` n'est jamais transmis par `ConnectedDiaryView` (`disabled={busy || !onPickOrScanPhoto}` reste bloqué en permanence) ; `onRecordVoice` n'est jamais câblé dans `VoiceLogView`.
   - **Solution** : Câbler `expo-image-picker` / caméra et capture audio, ou afficher un état vide honnête si le provider n'est pas configuré avec raccourci vers recherche/scan code-barres.

4. **[RGPD] Export de données mobile (JSON / CSV / Rapport HTML) jetant le fichier généré**
   - **Preuves** : `src/features/privacy/ExportImportView.tsx:103-122,325-345`, `src/features/platform/ConnectedEcosystemView.tsx:379-389`.
   - **Scénario réel** : En exerçant son droit à la portabilité (RGPD Art. 20), l'utilisateur obtient « Export prêt (14 238 caractères) », mais `ExportImportView` ne lit que `output.length` et **jette le contenu** (aucune sauvegarde, aucun partage OS) ; le rapport HTML n'affiche que 240 caractères de source HTML brut.
   - **Solution** : Écrire dans un fichier temporaire (`expo-file-system`) et déclencher la feuille de partage (`expo-sharing` / `expo-print`), comme sur `web/browser.tsx:23-38`.

5. **[Web Admin] Console Admin 100 % en lecture seule dans le navigateur + modération aliments vide**
   - **Preuves** : `web/browser.tsx:10-15`, `web/server.ts:409-418,633-643`, `web/admin/AdminWebApp.tsx:481,509,550,622,647,773`.
   - **Scénario réel** : `browser.tsx` hydrate `<AdminWebApp {...props} />` sans aucun callback de mutation (`onVerifyFood`, `onDisableFood`, `onModerateAbuseReport`, `onSuspendUser`, `onAssignAdminRole`), `web/server.ts` rejette tout hors `GET/HEAD` (`405`), et `foods` n'est jamais injecté (`No food items loaded.`).
   - **Solution** : Exposer des endpoints `POST` authentifiés/CSRF-protégés avec RBAC serveur, injecter `foods`, ou afficher explicitement un bandeau « Mode lecture seule ».

#### P1 — Majeurs (frictions sévères, incohérences fonctionnelles ou visuelles)

**Bloc 1 — Nutrition cœur & Journal**

6. **Édition d'entrée impossible** (`ConnectedDiaryView.tsx:1067-1112`, `DiaryView.tsx:87,1211`) : `onEditEntry` jamais transmis (oblige à supprimer et ressaisir pour ajuster une quantité).
7. **Création / édition de Repas sauvegardés impossible** (`ConnectedDiaryView.tsx:1175-1180`, `SavedMealsView.tsx:21-22`) : `onCreateSavedMeal`/`onEditSavedMeal` jamais câblés et aucune action « Enregistrer ce repas » sur les créneaux de `DiaryView`.
8. **Log de repas sauvegardés & recettes forcé sur le créneau 1 (Petit-déjeuner) sans confirmation** (`ConnectedDiaryView.tsx:746-759,783-796`) : `defaultSlot = dayQuery.data?.slots[0]`, aucun choix de créneau ni toast (risque de double-log).
9. **`RecipeEditor` sans sélecteur d'aliment catalogue** (`src/features/nutrition/RecipeEditor.tsx:394-451`) : saisie manuelle obligatoire de toutes les macros pour chaque ingrédient.
10. **~20 micronutriments sur 35 en clés techniques `snake_case` dans `FoodDetails`** (`FoodDetails.tsx:56-71,618-634`) : `vitamin_b12`, `monounsaturated_fat`, `cholesterol` affichés bruts au lieu d'utiliser `nutrientLabelKey` (`src/i18n/nutrientAnalytics.ts`).
11. **CTA « Ajouter au journal » enterré sous 15 à 35 lignes de micronutriments dans `FoodDetails`** (`FoodDetails.tsx:594-737`) : passer le CTA en pied collant (`Page footer`) et les micros en accordéon replié.
12. **Encombrement extrême de `FoodSearch` + flash d'erreur caméra dans `BarcodeScannerModal`** :
    - `FoodSearch.tsx:254-367` : ~500 px d'en-tête (champ sans `autoFocus`, champ code-barres, 2 boutons, 5 gros onglets wrappés) avant le 1er résultat ; bouton favori verbeux (`FoodSearch.tsx:428-439`, `"Retirer des favoris · Poulet..."`).
    - `BarcodeScannerModal.tsx:615` : initialise `UNAVAILABLE_CAMERA_ADAPTER` avant l'import dynamique d'`expo-camera` -> flash d'erreur « Caméra indisponible ».
13. **Mode Bulk & Copie de repas pénibles et buggés** (`DiaryView.tsx:853-913,1077-1088,1173-1183`) : saisie manuelle de date `YYYY-MM-DD`, aucun sélecteur de créneau cible (`bulkTargetSlotId` figé sur le slot 0), et gros bouton `"Sélectionner · <Nom>"` écrasant la ligne sur 320–375 px.
14. **Tableau 5 colonnes de `DailyNutrientView` illisible sur 320–375 px** (`DailyNutrientView.tsx:120-161,384-397`) : ~220 px utiles -> collision des valeurs ; passer à une carte 2 lignes.
15. **Mode `CUSTOM` de `NutrientDashboard` non configurable + bugs `GoalSettings`** (`ConnectedDiaryView.tsx:1287-1296`, `GoalSettings.tsx:407-428,1062-1077`) : aucune UI pour choisir les nutriments suivis en mode `CUSTOM` ; « Appliquer » Mifflin-St Jeor en mode `GRAMS` réutilise des pourcentages potentiellement périmés ; « Enregistrer » n'affiche aucun feedback de succès.

**Bloc 2 — Smart Logging & Planification**

16. **Formulaire Planificateur toujours déplié (~1 200 px) + objectifs & allergènes du profil ignorés** (`ConnectedPlanningView.tsx:305-316`, `MealPlannerView.tsx:154-174,346-499,570-577`) : `initialTargets` non transmis (figé à 2 200 kcal / 150P / 230C / 70F), `allergensExcluded` **non pré-coché** avec `userAllergens` (risque sanitaire/allergènes !), formulaire jamais replié après génération, suppression sans confirmation, `defaultStartDate` hardcodé à `'2026-09-15'`.
17. **Bibliothèque de recettes passive + fuite d'enums bruts** (`ConnectedPlanningView.tsx:320-325`, `RecipeLibraryView.tsx:171,419-420`) : `onUseInPlan` jamais passé, enums `(MEAT_FISH)` / `(DAIRY)` affichés bruts, répétition « Tous les créneaux » en titre + bouton.
18. **Liste de courses : cases ASCII `[x]`/`[ ]`, partage OS absent, carte partenaire en haut** (`GroceryListView.tsx:185-194,293-309,345,360-399`, `ConnectedPlanningView.tsx:365-378`) : `onShareChecklist` jamais câblé, carte `CONFIG_REQUIRED` placée avant les 9 catégories, ligne non cliquable remplacée par 3 gros boutons verbeux (`"Cocher Poulet"`, `"En stock Poulet"`, `"Supprimer Poulet"`).
19. **Smart Logging sans choix de créneau repas (`mealSlotId`)** (`ConnectedDiaryView.tsx:1132-1150`) : ni `MealScanView` ni `VoiceLogView` ne permettent de cibler le repas.

**Bloc 3 — Progression, Santé & Vie Privée**

20. **`CompleteDayModal` non modale — rendue hors écran tout en bas de `Today`** (`CompleteDayModal.tsx:88-167`, `ConnectedTodayView.tsx:333-343`) : envelopper dans `<Sheet>` Minéral.
21. **Comparateur photo Slider non draggable et image « Avant » écrasée** (`PhotoComparisonView.tsx:226-277`) : pas de `PanResponder`, et `sliderFullImage` (`width: '100%'`) dans un conteneur `width: sliderPercent` déforme l'image au lieu de la clipper.
22. **Timer de jeûne figé + piège opt-in non sauvegardé** (`FastingCard.tsx:99-108,164-189,232-242`, `ConnectedProgressView.tsx:541`) : aucun `setInterval` pour rafraîchir le temps écoulé/restant ; « Démarrer » se débloque dès la coche en mémoire avant sauvegarde du plan.
23. **4 modules Santé/Progrès cachés dans `...` sans icônes + rappels sans feedback** (`ProgressOverview.tsx:152-158,400-426`, `HistoryScreen.tsx:114-122`) : Activité, Jeûne, Photos, GLP-1 invisibles sur `Progrès` ; la sauvegarde des rappels ne ferme ni le `Sheet` ni n'affiche de confirmation.
24. **Poids & Mesures : pas de choix de date, suppression sans confirmation, moyenne 7j absente du graphe** (`BodyMetricsView.tsx:174,225,372,451`, `WeightChart.tsx:33-72`).
25. **GLP-1 / Médicaments & Activité : décalage UTC forcé, écran blanc au chargement, `reminderStatus` manquant, enum brut** (`MedicationTrackingView.tsx:256,423`, `SideEffectView.tsx:107`, `ConnectedProgressView.tsx:561,578`, `ActivityView.tsx:365,399`) : suffixe `Z` forcé sur heure locale (`08:00` -> `08:00Z`), écran vide pendant chargement, `reminderStatus` non transmis, enum brut `MANUAL_CARDIO`.

**Bloc 4 — Social, Communauté & Notifications**

26. **`ReportModal` non modale — rendue hors écran en bas du fil** (`ReportModal.tsx:121-233`, `ConnectedSocialView.tsx:1057-1067`) : envelopper dans `<Sheet>`.
27. **Impossible de trouver/suivre/bloquer des utilisateurs + UUID bruts partout** (`ConnectedSocialView.tsx:776,795,1014-1055`, `SocialFeedView.tsx:125-130`, `GroupDetailView.tsx:110-111`) : `authorNames` jamais transmis (`a3f9c012`), aucune recherche d'amis, `isOwnProfile` toujours `true`.
28. **Partage de journal ami : erreur effrayante par défaut, pas de Copier/Partager, UUID sur Révoquer** (`ConnectedSocialView.tsx:582-589,901-908`, `DiarySharingView.tsx:364,380-400,476`) : `FriendDiaryViewer` affiche « Accès refusé / journal privé » avant toute saisie, pas de bouton Copier/Partager sur le token, boutons `"Révoquer 8f3a2c"`.
29. **Classements mono-utilisateur & consentement du pair auto-coché** (`ConnectedSocialView.tsx:617,718-729,976-984`) : seul `social.ownerId` (« Vous ») est passé au leaderboard ; la comparaison laisse le viewer cocher `peerOptIn` pour un `'peer-comparison-target'` fictif.
30. **Fil social enterré sous ~900 px de formulaires + double réactions + suppression/ban sans confirmation** (`SocialFeedView.tsx:404-542,646-754`, `GroupDetailView.tsx:558-566`) : cartes « Partager une séance » & « Créer un post » toujours ouvertes ; bouton `J'aime` redondant avec les 4 réactions ; suppression/ban en 1 clic sans confirmation.
31. **`/notifications` mélange 6 onglets sociaux sous un titre fixe + notifications non cliquables** (`app/notifications.tsx:1-9`, `NotificationsView.tsx:266-277`) : taper une notification ne l'ouvre pas ; il faut cliquer `"Marquer comme lu · <Titre>"`.

**Bloc 5 — Profil, Sync, Intégrations, Abonnements, RGPD & Web** _(note : Migration locale traitée en 4.1 #10)_

32. **`IntegrationsView` toujours « Indisponible » + `exerciseCalorieMode: 'OFF'` en dur** (`ConnectedEcosystemView.tsx:169,331-339`, `IntegrationsView.tsx:88-91,98`) : `availability` n'est jamais transmis -> badge `UNAVAILABLE`/`CONFIG_REQUIRED` permanent même sur appareil compatible.
33. **Incohérence de suppression de compte (1 clic vs case `[ ]` + `DELETE` anglais)** (`app/(tabs)/profile.tsx:36-46,179-183` vs `PrivacyCenterView.tsx:128-135` & `src/i18n/privacy.ts:47`) : depuis `Profil > Gérer mon compte`, 1 clic supprime définitivement ; depuis `Confidentialité`, case ASCII + mot anglais `DELETE` exigé en français.
34. **`SubscriptionView` exposant des enums techniques et une matrice de feature flags dev** (`SubscriptionView.tsx:252,269-270,446-546`) : affiche `FREE · Gratuit`, `Actif (ACTIVE)`, `KILL_SWITCH`, `TIER_DEFAULT_FREE`. Remplacer par un comparatif clair des bénéfices Gratuit / Pro / Pro+.
35. **Web Companion : écran d'accueil `login` bloquant, pas de Dark/Light ni sélecteur de date, fuites EN en FR** (`web/companion/WebCompanionApp.tsx:547,589-596,711-726,893,1298,1321,1478`, `web/server.ts:315-318`) : arrive sur `login` avec bandeau rouge `CONFIG_REQUIRED`, formulaire toujours en erreur et UUID `activeOwnerId` ; aucun toggle Dark/Light (seulement `?theme=dark`), aucun sélecteur de date sur `/diary` ; en FR, affiche `P / C / F`, `UNCONFIGURED`, `MEDIUM`, `dairy, gluten`, `PRIVACY` et perd la langue sur `popstate`.
36. **Admin Web Console 100 % anglais + piège `foodReason` pré-rempli** (`web/admin/render.ts:300`, `web/admin/AdminWebApp.tsx:223-225,507-533`) : aucune localisation FR ; `foodReason` pré-rempli avec `"Verified against nutrition label"`, envoyé par erreur si l'admin clique `Disable` sans le vider.

#### P2 — Optimisations (`#190`, dédupliquées avec 4.1 pour faux modals Today & headers Stack)

- **Boutons « sélecteurs de test » partout** : retirer noms d'entités / dates / UUID concaténés dans les labels visibles (utiliser `testID` + `accessibilityLabel`) dans **18 fichiers** : `FoodSearch.tsx:431`, `DiaryView.tsx:856,1176`, `SavedMealsView.tsx:173-202`, `RecipeEditor.tsx:386`, `MealPlannerView.tsx:716-728`, `RecipeLibraryView.tsx:382-398`, `GroceryListView.tsx:363-393`, `PantryView.tsx:241-260`, `ProgressPhotosView.tsx:296,468-487`, `WaterCard.tsx:251`, `ActivityView.tsx:369,404`, `MedicationTrackingView.tsx:666`, `SideEffectView.tsx:308`, `GroupsView.tsx:374-389`, `GroupDetailView.tsx:360-559`, `NotificationsView.tsx:269`, `DiarySharingView.tsx:364,476`, `HomePersonalizationSheet.tsx:161-177`.
- **Cibles tactiles < 44 pt (WCAG / Apple HIG)** : chips à `minHeight: 36` dans `NutrientDashboard.tsx:310`, `DailyNutrientView.tsx:336`, `FoodAnalysis.tsx:248`, `PhotoComparisonView.tsx:459` ; chips à `minHeight: 40` dans `DiarySharingView.tsx:507`, `LeaderboardsView.tsx:257`, `ExportImportView.tsx:492` (et ~26 px dans `GlobalSearchModal.tsx:279-284`).
- **Saisie manuelle de dates/heures ISO (`YYYY-MM-DD` / `HH:MM`)** sur 9 écrans : `DiaryView`, `MealPlannerView`, `PantryView`, `ProgressOverview` (rappels), `ProgressPhotosView`, `MedicationTrackingView`, `SideEffectView`, `NotificationsView`, `ExportImportView`.
- **Actions async `try { ... } finally { ... }` sans `catch` (erreurs silencieuses / rejets non gérés)** dans **9 fichiers** : `BodyMetricsView.tsx:148-229`, `WaterCard.tsx:79-120`, `ActivityView.tsx:110-172`, `FastingCard.tsx:129-209`, `GroupsView.tsx:112-151`, `GroupDetailView.tsx:123-171`, `NotificationsView.tsx:85-163`, `DiarySharingView.tsx:93-126`, `SubscriptionView.tsx:189-225`.
- **Objectif d'hydratation (`dailyGoalMl`) non éditable** dans `WaterCard.tsx` (seule l'unité `ml/oz/cup` est modifiable).
- **Photos de progression : galerie uniquement** (`src/features/progress/photoNative.ts:187-198`) : ajouter la prise de photo caméra (`launchCameraAsync`).
- **Doublon bouton Fermer** dans `ConnectedDiaryView.tsx:992 & 1155` (flèche retour + gros bouton `Fermer`) et raccourci `LOG_FOOD` (`ConnectedTodayView.tsx:247`) à pointer vers `FoodSearch` (`action=search`).

#### P3 — Nice-to-have (calibre MyFitnessPal / MacroFactor / Strava)

- **Raccourci 1-tap `scan-barcode`** dans le header `DiaryView` et dans le FAB `+` de `Today`.
- **Courbe moyenne mobile 7 jours** en pointillés superposée sur `WeightChart.tsx`.
- **Ergonomie Web** : toggle Thème Clair/Sombre dans le header Web Companion & Admin, sélecteur de date dans `/diary` web, export direct depuis les cartes, navigation clavier & `aria-label`.
- **Import mobile par fichier** (`expo-document-picker`) dans `ExportImportView` et `BulkIngredientImport`.
- **Uniformiser les états vides avec `EmptyArtwork`** sur `SavedMealsView`, `MealPlannerView`, `SocialFeedView`, `GroupsView`, `NotificationsView`.

---

## 5. Audit Pro Développeur App Mobile & Backend (Architecture, Perf, Sync, Sécurité, Stores)

Synthèse consolidée par sévérité des 6 axes techniques (`#189`) et des anomalies build/runtime (`#191`).

### P0 — Bloquants Production (Sécurité, Intégrité, Rejet Stores, Crash Runtime)

1. **[Sécurité Backend] 3 Edge Functions ne vérifient jamais le JWT Bearer + risque SSRF DNS rebinding**
   - **Preuves** : `supabase/functions/recipe-import/index.ts:360-367`, `supabase/functions/smart-logging/index.ts:147-154`, `supabase/functions/usda-proxy/index.ts:267-274`, `supabase/functions/_shared/http.ts:14`.
   - **Impact** : Seul `extractBearerToken()` (regex non vide) est vérifié (contrairement à `account-delete/index.ts:72-97` qui valide via `/auth/v1/user`). `Authorization: Bearer x` suffit pour drainer `SMART_LOG_API_KEY` et `USDA_API_KEY`, ou abuser de `recipe-import` en proxy HTTPS ouvert (`assertSafePublicHttpsUrl` ne résout pas le DNS -> DNS rebinding). De plus, `_shared/http.ts:14` renvoie `Access-Control-Allow-Origin: *` avec 0 rate-limiting.
   - **Correctif** : Mutualiser `verifySupabaseJwt(token, env)` dans `_shared/http.ts`, restreindre CORS aux origines autorisées, ajouter un rate-limiting par `ownerId` + IP, et valider l'IP résolue avant `fetch` dans `recipe-import`.

2. **[GDPR / Crash Prod 100 %] `account-delete` échoue systématiquement (FK `23503`) + purge storage plafonnée à 1 000 objets**
   - **Preuves** : `supabase/migrations/202609200001_ecosystem_subscriptions_gdpr.sql:230-236` (`account_deletion_requests.owner_id REFERENCES auth.users(id) ON DELETE CASCADE`) + `supabase/functions/account-delete/index.ts:151-155,340-352`.
   - **Impact** : Ligne 340 supprime `auth.users` (ce qui cascade-supprime `account_deletion_requests`), puis ligne 346 tente un `POST` `COMPLETED` avec l'`owner_id` supprimé -> violation FK `23503` -> HTTP 500 `DELETION_FAILED` à 100 % des suppressions réelles (masqué par les mocks en tests). De plus, `createDefaultPurgeStorageBucket` ne liste que `limit: 1000, offset: 0` sans pagination ni récursion -> médias orphelins > 1 000 objets.
   - **Correctif** : Retirer la FK `ON DELETE CASCADE` (`owner_id_hash` ou `ON DELETE SET NULL`) et paginer `storage/v1/object/list` jusqu'à épuisement avant la suppression utilisateur.

3. **[Monétisation & Médias éphémères] `billing-webhook` no-op sur `subscriptions`/`entitlements`, `.env.example` désynchronisé, `smart-logging` ne purge jamais le stockage**
   - **Preuves** : `supabase/functions/billing-webhook/index.ts:258-298,316`, `supabase/functions/smart-logging/index.ts:197-198,273`, `.env.example:8,11`.
   - **Impact** : `persistViaSupabaseRest` n'insère que dans `subscription_events` et ignore `input.subscription` et `input.entitlements` (aucun abonné n'obtient jamais Pro/Pro+). `.env.example` documente `AI_PROVIDER_KEY` et `REVENUECAT_WEBHOOK_SECRET`, alors que le code lit `SMART_LOG_PROVIDER_URL`/`SMART_LOG_API_KEY` et `BILLING_WEBHOOK_SECRET`. `smart-logging` renvoie `ephemeralMediaDeleted: true` sans jamais appeler Storage DELETE sur `storageObjectPath`.
   - **Correctif** : Créer une RPC SQL transactionnelle `service_role` (insert `subscription_events` + upsert `subscriptions` + upsert `entitlements`), supprimer réellement l'objet `meal-scan-temp` dans `smart-logging`, et aligner `.env.example`.

4. **[Sync Outbox Deadlock] `PERMANENT_ERROR` inatteignable + blocage FIFO infini sur 4xx/401**
   - **Preuves** : `supabase/migrations/202609220001_remove_ai_coach.sql:113-157`, `src/providers/accountSync.ts:46-49`, `src/sync/engine.ts:72-85`, `src/sync/coordinator.ts:286-306`.
   - **Impact** : `apply_local_operation` lève des exceptions SQL (`PULL_ONLY_ENTITY`, `INVALID_PAYLOAD`, `OPERATION_ID_REUSED`, contraintes CHECK) ; `accountSync.ts` convertit tout `!response.ok` en `SYNC_TRANSPORT`/`AUTH_SESSION_EXPIRED` ; `engine.ts` attrape tout en `status='PENDING', error_code='TRANSPORT'` sans plafond de retries -> une seule opération invalide bloque toute la file FIFO de l'utilisateur à vie (boucle toutes les 5 min) et la branche `PERMANENT_ERROR` est code mort en prod.
   - **Correctif** : Mapper HTTP 400/403/422 et codes PG `23514`/`42501` vers `'PERMANENT_ERROR'`, stopper proprement sur `AUTH_SESSION_EXPIRED` sans incrémenter `retry_count`, et borner le backoff avec jitter + plafond de retries sur 5xx/réseau.

5. **[Rejet Google Play] Wear OS signé `debug.keystore` + permission restreinte `SCHEDULE_EXACT_ALARM`**
   - **Preuves** : `wear/build.gradle:9,12-13` (`signingConfig signingConfigs.debug`, `versionCode 1` / `versionName '0.1.0'` figés), `app.config.ts:77` (`android.permission.SCHEDULE_EXACT_ALARM`).
   - **Impact** : Rejet automatique Google Play de tout binaire release signé debug et rejet/restriction sur Android 14+ hors apps horloge/calendrier.
   - **Correctif** : Configurer un `signingConfig` release piloté par variables d'env/keystore CI pour `:gymtrackWear`, synchroniser `versionCode`/`versionName`, et retirer `SCHEDULE_EXACT_ALARM` (fallback notifications standards / alarme inexacte ou opt-in dédié).

6. **[Rejet App Store] Privacy Manifest iOS, Export Compliance, `APPLE_TEAM_ID`, Universal Links & permissions FR en dur**
   - **Preuves** : `app.config.ts:41-69`, `modules/gymtrack-companions/ios/GymTrackCompanionsModule.swift:33` (`UserDefaults(suiteName: "group.app.gymtrack.mobile")`).
   - **Impact** : Absence de `ios.privacyManifests` (`NSPrivacyAccessedAPITypes` raison `CA92.1` pour `UserDefaults` App Groups), absence d'`ITSAppUsesNonExemptEncryption: false` (bloque chaque soumission TestFlight/App Store), `APPLE_TEAM_ID` absent (warning `[bacons/apple-targets]`), permissions `photosPermission`/`cameraPermission` uniquement en français sans `locales`, absence de `ios.associatedDomains: ['applinks:gymtrack.app']` et `android.intentFilters` alors que `+native-intent.tsx` et `parseDeepLink` gèrent `https://gymtrack.app`.
   - **Correctif** : Compléter `app.config.ts` (`privacyManifests`, `ITSAppUsesNonExemptEncryption: false`, `locales` FR/EN, `associatedDomains`, `android.intentFilters`, `extra.eas.projectId`), rendre `APPLE_TEAM_ID` obligatoire sur le profil iOS release et ajouter le bloc `submit` dans `eas.json`.

7. **[Vie Privée / Photos] `validateSecureImagePayload` & strip EXIF jamais exécutés sur les photos de progression**
   - **Preuves** : `src/services/storageSecurity.ts:66,481`, `src/services/ecosystemPlatform.ts:253`, `src/features/progress/photoNative.ts:124,194`.
   - **Impact** : `photoNative.ts` fait un `copy` brut du fichier en se fiant à `ImagePicker` `exif: false` (qui omet seulement l'objet JS `exif`, **sans supprimer les métadonnées GPS/EXIF du binaire JPEG/PNG**).
   - **Correctif** : Ré-encoder l'image (`expo-image-manipulator`) ou stripper les segments APP1/EXIF avant persistance, et appeler `validateSecureImagePayload` dans `photoNative.ts` et `media/native.ts`.

8. **[Release Web Runtime] `vite` importé à l'exécution alors qu'il est en `devDependencies`** (`#191`)
   - **Preuves** : `scripts/run-ts.mjs:4`, `web/browser-assets.ts:1`, `package.json:76`.
   - **Impact** : Tout déploiement production (`npm ci --omit=dev`) plante immédiatement au démarrage de `web:companion` et `web:admin`.
   - **Correctif** : Ajouter un script `build:web` pré-bundlant `web/browser.tsx` et compilant `web/server.ts` (ou sortir les dépendances runtime de `devDependencies`).

9. **[Sécurité Web Prod] Serveur Web sans auth HTTP tout en acceptant `--host=0.0.0.0` + CSP incomplète** (`#189` & `#191`)
   - **Preuves** : `web/server.ts:95,376,403-709`, `web/browser.tsx:13`.
   - **Impact** : `web:companion` sert `/api/snapshot` (236 KB) et `/api/export/json` / CSV sans aucune authentification tout en acceptant `--host=0.0.0.0` ; `web:admin` repose uniquement sur un `--actor=<uuid>` statique au boot (`POST` -> 405) ; la CSP omet `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'` et autorise `style-src 'unsafe-inline'`.
   - **Correctif** : Interdire tout bind hors `127.0.0.1` sans auth HTTP/JWT Supabase vérifiée côté serveur + protection CSRF, câbler les endpoints POST/PATCH Admin avec vérification RBAC serveur, et durcir CSP / HSTS / Permissions-Policy.

---

### P1 — Majeurs (Performance RN, Stabilité, Auth, Navigation, SQLite/Sync, Dépôt & Dépendances)

1. **[Perf RN] `useAction.ts:17` invalide 100 % du cache à chaque frappe sans debounce**
   - **Preuves** : `src/hooks/useAction.ts:17` (`invalidateQueries()` sans `queryKey`), appelé sur `onChangeText` sans debounce dans `ActiveWorkout.tsx:234-239,284-305` et `SetTargetFields.tsx:122,146` -> `SetRow.tsx:79-84`.
   - **Impact** : Chaque caractère saisi déclenche 2+ transactions `BEGIN IMMEDIATE` (`PRAGMA synchronous=FULL`), empile 1 opération `sync_queue`, appelle `restNotifications.reconcile()`, invalide toutes les queries (`['training']`, `['today']`, `['social-unread-notifications']`, etc.) et déclenche `CompanionSync`.
   - **Correctif** : Debouncer la persistance (300–500 ms + flush `onBlur`) et passer des `queryKeys` ciblées à `useAction`.

2. **[Perf RN / SQLite] `TrainingService.state()` & `EntityRepository.list()` chargent et Zod-parsent tout l'historique sous verrou d'écriture**
   - **Preuves** : `src/services/training.ts:25-54` (`BEGIN IMMEDIATE` pour lire 5 tables complètes + `buildPerformance`), `src/repositories/entities.ts:38-49` (`JSON.parse` + `schemas[kind].parse` ligne à ligne), `src/services/restNotifications.ts:90-99` déclenché sur **chaque** écriture DB (`bootstrap.ts:164-166`), `src/features/today/ConnectedTodayView.tsx:99-123` (écrit en DB via `recomputeDailyAggregate` dans un `useQuery` !).
   - **Impact** : Dégradation linéaire O(N) jusqu'au freeze du thread JS sur 500+ séances / 10k+ séries et contention SQLite permanente.
   - **Correctif** : Requêtes SQL ciblées sur colonnes générées (`WHERE status = 'ACTIVE'`, `WHERE workout_id = ?`, `LIMIT`), lectures hors `BEGIN IMMEDIATE`, ne réconcilier `restNotifications` que sur mutation `workouts`/`local_settings`, et supprimer toute écriture DB dans `todayQuery`.

3. **[Perf RN] Re-render global 1 Hz en séance + 0 liste virtualisée + N+1 de 30 queries `ExerciseLibrary`**
   - **Preuves** : `ActiveWorkout.tsx:45` (`setInterval(1000)` sur le parent englobant tous les `<SetRow>` + `data.exercises.find` en O(E×S×Ex)), **0 `FlatList`/`FlashList`/`SectionList`** contre **21 `ScrollView`** (dont `Page` dans `ui.tsx:26`), `ExerciseLibrary.tsx:26-63` (`ExerciseThumbnail` lance 30 `useQuery(['exerciseMedia', id])` par page).
   - **Correctif** : Isoler `<ElapsedClock />` et `<RestCountdown />` en feuilles, mémoïser des maps `exercisesById`/`setsByWeId`, migrer les listes longues (`ExerciseLibrary`, `History`, `DiaryView`, `SocialFeedView`, `RecipeLibraryView`) vers `FlatList`/`FlashList`, et batcher les miniatures (`WHERE exercise_id IN (...)`).

4. **[Stabilité React] `setState` en plein render + deadlocks `submitted`**
   - **Preuves** : `src/features/training/SetTargetFields.tsx:89` (`setDrafts(nextDrafts)` directement dans le corps du render) + `RestTimer.tsx:45-58`, `ExerciseLibrary.tsx:96-112`, `ExercisePicker.tsx:187-212` (cf. 4.1 P0 #3).
   - **Correctif** : Convertir le pruning de `SetTargetFields` en état dérivé ou `useEffect` ; placer `setSubmitted(false)` en `finally`.

5. **[Sécurité Auth] `refreshSession()` sans verrou single-flight + limites `SecureStore`**
   - **Preuves** : `src/services/auth.ts:235-258`, `src/providers/supabaseAuth.ts:91`, `src/features/auth/passwordRecovery.ts:72-75`.
   - **Impact** : Deux rafraîchissements concurrents avec `refresh_token_rotation` Supabase déclenchent la détection de réutilisation et **révoquent toute la session**. `SecureStore.setItemAsync` omet `keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY` (backup iCloud possible) et sérialise de gros JSON dépassant potentiellement la limite native de **2 048 octets** (notamment dans `passwordRecovery.ts`).
   - **Correctif** : Partager une promesse `refreshing: Promise<AuthState> | null` dans `AuthService`, passer `WHEN_UNLOCKED_THIS_DEVICE_ONLY` et découper les clés stockées pour rester strictement sous 2 048 octets.

6. **[Navigation / Deep Links] 0 `BackHandler` sur sous-navigations `useState` + lacunes résiduelles `+native-intent.tsx`**
   - **Preuves** : 0 occurrence de `BackHandler` malgré des sous-navigations `useState` profondes (`app/plan.tsx:19-20`, `HistoryScreen`, `ConnectedDiaryView`, `ConnectedSocialView`, `OnboardingFlow`). Le warning `[GYMTRACK] deep-link INVALID_DEEP_LINK` de `1854b1b` (URL `exp://` passée à `parseDeepLink`) a bien été corrigé en `1ef4c54`, mais 3 lacunes persistent dans `app/+native-intent.tsx` : ligne 35 redirige `gymtrack://account/register` vers `/account/login` ; lignes 37–43 transmettent `url.search` brut sans valider `date`/`section` ni couvrir `progress`, `history`, `notifications`, `meal-plan` ; lignes 44–62 jettent `entityId` (ex. `gymtrack://diary/<id>`).
   - **Correctif** : Migrer les sous-écrans en routes Expo Router (ou enregistrer `BackHandler`), corriger `account/register`, valider les query params et transmettre `entityId`.

7. **[SQLite & Sync] 14+ tables sans index `owner_id`, `reader` sans `busy_timeout`, mutex `SyncEngine` cassé**
   - **Preuves** : Full table scans sur 14+ tables sans index mené par `owner_id` (`workout_exercises`, `workout_sets`, `routine_exercises`, `routine_sets`, `program_routines`, `meal_plan_days`, `grocery_items`, `group_members`, `group_posts`, `group_comments`, `comments`, `notification_preferences`, etc.) ; `src/database/expo.ts:26,40` (`PRAGMA busy_timeout = 5000` absent sur le `reader` et `ROLLBACK` susceptible de masquer l'erreur originale) ; `src/sync/coordinator.ts:295,357` (instancie un nouveau `SyncEngine` par appel -> casse le mutex single-flight, et met à jour `lastSyncedAt` même si le push échoue) ; `src/sync/engine.ts:50` (horloge client sur `next_attempt_at`) ; index `sync_queue(owner_id, entity_type, entity_id, status)` manquant et `compactSyncedOperations` non planifié.
   - **Correctif** : Migration SQLite v19 (index `owner_id` + `sync_queue`), appliquer `busy_timeout = 5000` & `foreign_keys = ON` sur le `reader`, sécuriser `ROLLBACK` en `try/catch`, maintenir un singleton `SyncEngine` par compte, et n'avancer `lastSyncedAt` qu'en cas de cycle sans erreur transport.

8. **[Repo & Metro] `Maquettes/` (83,76 MiB / 91,37 % du repo) tracké dans Git + absence de `metro.config.js`** (`#189` & `#191`)
   - **Preuves** : 24 fichiers suivis dont 3 `.zip` redondants (36,06 MiB), aucun `metro.config.js` pour bloquer `Maquettes/`, `artifacts/`, `dist/`, `web/`, `supabase/`.
   - **Correctif** : Sortir `Maquettes/` du dépôt (Drive/Figma/Release ou Git LFS + exclusion `.easignore`) et ajouter un `metro.config.js` avec `blockList`.

9. **[Expo Go / Notifications] Import statique `expo-notifications` au cold start** (`#191`)
   - **Preuves** : `src/services/bootstrap.ts:11-14,163-167`, `src/features/training/restNotificationsNative.ts:1-13`.
   - **Correctif** : Charger `expo-notifications` en import dynamique paresseux et détecter Expo Go (`Constants.executionEnvironment === 'storeClient'`) pour éviter les warnings/erreurs Android SDK 53+.

10. **[Sécurité Dépendances] 9 vulnérabilités `npm audit --omit=dev` + override `uuid` mal ciblé** (`#191`)
    - **Preuves** : 1 high (`@xmldom/xmldom <=0.8.14`) et 8 moderate (`glob`, `minimatch`, `uuid`) via `@bacons/apple-targets` / `@bacons/xcode` / `@expo/fingerprint` ; `package.json:5-9` surcharge `overrides.xcode.uuid` mais pas `@bacons/xcode > uuid` (laissant `uuid@8.3.2` vulnérable).
    - **Correctif** : Corriger l'override vers `@bacons/xcode`, mettre à jour `@bacons/apple-targets` et surcharger `@xmldom/xmldom` dès compatibilité validée.

11. **[Routage Web Companion] 404 sur chemins propres & 200 Login sur route inconnue** (`#191`)
    - **Preuves** : `web/server.ts:480-585` (`/train`, `/nutrition`, `/progress`, `/profile`, `/health` -> `404 NOT_FOUND`, tandis que `/?route=xyz` renvoie `200 Login`).
    - **Correctif** : Supporter les chemins propres (`/diary`, `/progress`, `/profile`, `/health` ou redirections 301) et renvoyer `404` sur `?route=` inconnu.

---

### P2 — Optimisations (Cold Start, Timers, Dépendances, Monolithes, CI & Bundles)

1. **[Cold Start] Cascade séquentielle, double open/migrate DB & SplashScreen masqué trop tôt** : `app/_layout.tsx:60-63` masque le SplashScreen dès `useFonts` (flash « Chargement… ») ; `src/services/bootstrap.ts:58-167` ouvre/migre `gymtrack.db` puis le ferme pour ouvrir/migrer `gymtrack-<id>.db` et lance séquentiellement 8 tâches (catalogues + 4 récupérations médias). **Correctif** : lire SecureStore avant d'ouvrir SQLite, différer les récupérations médias via `InteractionManager.runAfterInteractions`, et maintenir le SplashScreen jusqu'à `services` prêt.
2. **[Re-renders & Timers background]** : `SessionContext` (`AppProvider.tsx:119`) recrée `{ enter, reloadAccount }` à chaque render ; `ActiveWorkout.tsx:45`, `CompanionSync.tsx:71` (60 s) et `useStatisticsClock.ts:8` (60 s) tournent toujours quand `AppState !== 'active'` ; `app/preferences.tsx:26` appelle `usePreferences()` sans sélecteur. **Correctif** : mémoïser le contexte, pauser les intervalles en arrière-plan, utiliser des sélecteurs atomiques.
3. **[Dépendances mortes & risques versions (`package.json`)]** : 7 packages **0× importés en prod** (`react-native-reanimated@4.7.1`, `react-native-worklets@0.13.0`, `@supabase/supabase-js@^2.115.0`, `react-native-url-polyfill@^4.0.0`, `expo-linking`, `expo-constants`, `expo-system-ui`) + `src/providers/supabase.ts` 100 % code mort + `zustand` utilisé pour 4 clés (15 lignes). Stack très avancée/risquée (`expo@^58.1.1`, `react@19.3.0`, `react-native@0.88.1`, `typescript@~6.0.3`, `vitest@^5.0.0`, `vite@^8.4.1`), décalage `@types/react-test-renderer@19.1.0` vs `19.3.0`, override `overrides.xcode.uuid`. **Correctif** : supprimer `src/providers/supabase.ts` et les 7 packages morts, aligner `@types/react-test-renderer`.
4. **[Maintenabilité, Monolithes & Couverture Tests]** :
   - **Top 10 des plus gros fichiers** : `src/data/recipeLibrary.ts` (2 237 L), `src/services/nutritionDiary.ts` (1 509 L), `web/companion/WebCompanionApp.tsx` (1 463 L), `src/features/nutrition/DiaryView.tsx` (1 346 L), `src/services/mealPlanner.ts` (1 273 L), `src/features/nutrition/ConnectedDiaryView.tsx` (1 256 L), `src/features/nutrition/providers/internal.ts` (1 251 L), `src/features/onboarding/OnboardingFlow.tsx` (1 239 L), `src/i18n/messages.ts` (1 223 L), `src/services/groceryList.ts` (1 215 L) — suivis de `web/admin/AdminWebApp.tsx` (1 192 L) et `src/services/adminService.ts` (1 125 L).
   - **Dette transversale** : `508` casts `as Type`, `86` blocs `catch {` nus, `58` ternaires FR/EN en dur, et `66/108` fichiers de tests mockés masquant les P0 backend/sync (`account-delete`, `billing-webhook`, `accountSync`).
   - **Correctif** : découper les vues > 800 L par sous-domaine, rapatrier les chaînes Minéral dans `messages.ts`, ajouter des tests d'intégration PGlite / Edge Functions non mockés.
5. **[Hygiène Git & Seed]** (`#191`) : `scripts/seed.ts:452` écrit `./gymtrack-demo.sqlite` non ignoré par `.gitignore:8-10` (qui n'ignore que `*.db*`). Ajouter `*.sqlite`, `*.sqlite-wal`, `*.sqlite-shm` dans `.gitignore`.
6. **[CI & Typecheck]** (`#191`) : passer `"lint": "eslint --max-warnings=0 ."` dans `package.json:20`, inclure `scripts/*.ts` et `supabase/functions` (via tsconfig dédié / `deno check`) dans la CI, et planifier `.github/workflows/native-build.yml` en nightly/tag (actuellement `workflow_dispatch` seul).
7. **[Perf & Bundles Mobile/Web]** (`#191`) : `DevCommandPalette` (`ConnectedEcosystemView.tsx:22,310`) reste inclus dans le bundle `.hbc` prod (7,06–7,07 MiB) car filtré au runtime (`isDev`) -> conditionner derrière `if (__DEV__)`. Côté Web, `/assets/gymtrack.js` (386 KB) et `/?route=reports` (172 KB) sont servis sans compression gzip/brotli et en `Cache-Control: no-store` -> ajouter compression + cache immutable hashé sur `/assets/*`.
8. **[Bruit & Dépréciation Tests UI]** (`#191`) : planifier la migration des 237 warnings `react-test-renderer` vers `@testing-library/react-native` v13+ avant React 20, réduire le bruit `ExperimentalWarning: SQLite` (73×) et `MODULE_TYPELESS_PACKAGE_JSON` (4×), évaluer `isolate: false`.

---

### P3 — Nice-to-have (Finition Technique & Plateformes)

- **`web/admin/render.ts:312`** : échapper `\u2028`/`\u2029` dans le `<script type="application/json">` SSR (en plus de `<`).
- **Lazy-loading catalogues statiques** : extraire `src/data/recipeLibrary.ts` et `src/features/nutrition/providers/internal.ts` en JSON chargés à la demande (~91 Ko de source statique).
- **Isolation Web / Mobile** : sortir `react-dom` des `dependencies` mobiles (ou passer `web/` en workspace dédié) puisque `app.config.ts:18` ne cible que `['ios', 'android']`.
- **Versioning & documentation** : passer `app.config.ts` `version` de `0.1.0` à `1.0.0` avant soumission Stores et aligner `.env.example` sur les vraies variables Edge Functions.
- **i18n natif & Maestro** : localiser `app.config.ts:44,57` et les 4 titres de `targets/GymTrackWidgets/GymTrackWidgets.swift:60-78` via `ios.locales`/`Localizable.strings`, et ajouter un smoke Maestro en `en_US`.
- **Durcissement mineur `web/server.ts`** : appliquer `SECURITY_HEADERS` sur `/favicon.ico` (`web/server.ts:436`) et ne pas exposer `/api/health` / `/assets/gymtrack.js` sur `web:admin` en état `403`.

---

## 6. Feuille de Route d'Exécution Priorisée (P0 -> P1 -> P2 -> P3)

```mermaid
flowchart LR
  S0["Sprint 0 - P0 Securite Backend, Salle, RGPD et Stores"] --> S1["Sprint 1 - P1 UX Coeur Salle, Nutrition et Perf Critique"]
  S1 --> S2["Sprint 2 - P1/P2 Unification Mineral, Sync SQLite et Web/Repo"]
  S2 --> S3["Sprint 3 - P2/P3 Finition Stores, Accessibilite et Polish"]
  S0 -. "Validation CI + Tests Integration Reels" .-> S1
  S1 -. "Test Reel iOS/Android en Salle" .-> S2
  S2 -. "Audit Perf 60fps + Soumission TestFlight/Play" .-> S3
```

### Sprint 0 — Sécurité Backend, Bloquants Salle/RGPD & Conformité Stores (P0)

- **Backend & Sync** : mutualiser `verifySupabaseJwt` dans `supabase/functions/_shared/http.ts` (`recipe-import`, `smart-logging`, `usda-proxy`) + rate-limiting + validation IP anti-SSRF ; corriger `account-delete` (FK `account_deletion_requests` + pagination storage > 1 000 objets) ; rendre `billing-webhook` atomique sur `subscriptions`/`entitlements` et supprimer réellement `meal-scan-temp` dans `smart-logging` ; rendre `PERMANENT_ERROR` atteignable dans `accountSync.ts`/`engine.ts` + singleton `SyncEngine`.
- **Mobile Salle** : corriger le verrou `useAction` / 0-rep sur « Terminer la séance », éliminer les `<Modal>` imbriqués iOS, déplacer `setSubmitted(false)` en `finally` (`RestTimer`, `ExerciseLibrary`, `ExercisePicker`), ajouter `TrainingService.removeExercise`.
- **Nutrition, Smart Log & RGPD** : activer `includeRemoteSearch={true}` dans `diary.tsx`, calculer les vrais nutriments dans `handleConfirmImportedRecipe`, câbler `onPickOrScanPhoto`/`onRecordVoice` (ou masquer proprement sans provider), câbler `expo-file-system` + `expo-sharing`/`expo-print` sur l'export RGPD mobile, brancher le strip EXIF réel + `validateSecureImagePayload` dans `photoNative.ts`.
- **Stores & Web Prod** : keystore release + `versionCode` dynamique sur Wear OS, retrait/adaptation `SCHEDULE_EXACT_ALARM`, `privacyManifests` (`CA92.1`), `ITSAppUsesNonExemptEncryption: false`, `APPLE_TEAM_ID`, `associatedDomains`/`intentFilters`, `locales` FR/EN ; pré-bundler `web/` (retirer `vite` du runtime prod) et verrouiller `web/server.ts` sur `127.0.0.1` tant qu'une auth HTTP/JWT n'est pas en place.

### Sprint 1 — UX Cœur Salle, Flux Nutrition Cassés & Performance Critique (P1)

- **Performance RN & SQLite** : debouncer `SetTargetFields`/`ActiveWorkout`, cibler `queryKeys` dans `useAction`, sortir `TrainingService.state()` de `BEGIN IMMEDIATE` avec requêtes SQL ciblées, conditionner `restNotifications.reconcile()`, retirer l'écriture DB de `todayQuery`, isoler les horloges 1 Hz (`ActiveWorkout`), migrer les listes longues en `FlatList`, batcher les miniatures `ExerciseLibrary`, corriger `setDrafts` en render (`SetTargetFields.tsx:89`).
- **Ergonomie Salle & Today** : refondre `SetRow`/`SetTargetFields` en `setGrid` Minéral 1-ligne (contraste `✓` fort, tap `PRÉC.`, `InputAccessoryView` iOS) et `RestTimer` en `workoutFooter` 1-ligne ; envelopper les 3 outils Today, `CompleteDayModal` et `ReportModal` dans `<Sheet>` ; corriger `metricHeadlineCompact` (39 px -> 18 px), `onOpenRoutines` et le badge notifications ; corriger double `SafeAreaView` `/plan` & `/history` ; déclencher l'onboarding au 1er lancement et brancher la migration locale invité -> compte.
- **Flux Nutrition, Planification & Santé cassés** : câbler `onEditEntry`, création/édition `SavedMealsView`, sélecteur de créneau sur repas sauvegardés/recettes/Smart Log/bulk copy, recherche catalogue dans `RecipeEditor`, traduire les 35 micros (`FoodDetails`) + CTA collant ; pré-remplir objectifs et **allergènes** du profil dans `MealPlannerView` et replier le formulaire ; câbler `onUseInPlan`, `onShareChecklist` ; corriger le slider `PhotoComparisonView`, le timer `FastingCard`, l'heure UTC `MedicationTrackingView`, `availability` sur `IntegrationsView`, la suppression de compte unifiée, et `RefreshSession` single-flight + `SecureStore` `WHEN_UNLOCKED_THIS_DEVICE_ONLY`.

### Sprint 2 — Unification Minéral, Architecture Sync/SQLite & Hygiène Repo/Web (P1/P2)

- **Unification visuelle Minéral** : refondre Routines/Programmes/Historique/Stats/Calculateurs, `FoodSearch`, `DailyNutrientView` (2 lignes), `GroceryListView`, `SubscriptionView` et l'écosystème Social (recherche utilisateurs, vrais pseudos, suppression formulaires permanents, confirmations avant suppression/ban, notifications cliquables) sur `mobile.tsx` ; supprimer les 18 écrans de boutons « sélecteurs de test » et ajouter `catch` sur les 9 vues async silencieuses.
- **SQLite, Sync & Navigation** : migration SQLite v19 (index `owner_id` sur 14+ tables + `sync_queue`), `PRAGMA busy_timeout = 5000` sur le `reader`, `lastSyncedAt` conditionné au succès push, `BackHandler` sur sous-navigations `useState` et correctifs `+native-intent.tsx` (`account/register`, validation params, `entityId`).
- **Hygiène Repo, Dépendances & Web** : sortir `Maquettes/` (83,76 MiB) de Git + créer `metro.config.js` + ajouter `*.sqlite*` à `.gitignore` ; supprimer les 7 packages morts + `src/providers/supabase.ts` ; corriger les 9 vulnérabilités `npm audit` ; lazy-loader `expo-notifications` (Expo Go) ; activer les routes propres + mutations RBAC authentifiées sur Web Companion & Admin, supprimer l'écran `login` bloquant par défaut en local et traduire Admin/Web Companion FR.
- **Cold Start & Tests d'intégration** : lire SecureStore avant SQLite, différer les récupérations médias post-render, maintenir le SplashScreen jusqu'au bootstrap, ajouter des tests d'intégration réels (PGlite + Edge Functions non mockés) et rapatrier les 58 ternaires FR/EN dans `src/i18n/messages.ts`.

### Sprint 3 — Finition Stores, Accessibilité WCAG, Polish Produit & CI (P2/P3)

- **Accessibilité & Petits écrans** : passer toutes les zones tactiles à >= 44 pt, renforcer les bordures `TextInput` (WCAG >= 3:1), rendre `MuscleMap` accessible, remplacer les `TextInput` `YYYY-MM-DD`/`HH:MM` par des date/time pickers ou raccourcis, corriger `Aujourd’hui` -> `Accueil` sur 375 px, ajouter les presets `PlateCalculator` et `launchCameraAsync` sur les photos de progression.
- **Polish calibre Hevy / MacroFactor** : intégrer `expo-haptics`, déployer les skeletons Minéral et `EmptyArtwork` partout, ajouter grabber + swipe-to-dismiss sur `Sheet`, bannière flottante « Continuer la séance », courbe moyenne 7j sur `WeightChart`, schéma visuel de barre sur `PlateCalculator`, raccourci scan 1-tap, import fichier `expo-document-picker`, toggle Dark/Light Web.
- **Durcissement CI & Bundles** : passer `lint` en `--max-warnings=0`, couvrir `scripts/*.ts` et `supabase/functions` en typecheck/CI, planifier `native-build.yml`, conditionner `DevCommandPalette` derrière `__DEV__`, activer gzip/brotli + cache immutable Web, localiser les Widgets iOS + smoke Maestro EN, et amorcer la migration hors `react-test-renderer`.
