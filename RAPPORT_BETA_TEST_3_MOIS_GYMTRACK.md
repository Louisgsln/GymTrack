# Rapport Maître de Bêta-Test Longitudinal (2–3 Mois) — GymTrack Orbit (`139d6dc`)

**Périmètre évalué** : Commit `139d6dc` (refonte visuelle **Orbit**, 924 démos 3D hors-ligne, recherche alimentaire française `Ciqual 2025` + `off-fr.json`, authentification locale `bcryptjs`, écosystème Watch/Widgets/Santé, Social, Web Companion & Admin, RGPD)  
**Méthodologie** : Simulation longitudinale de **90 jours** combinant **3 panels utilisateurs réalistes** (Lucas · Camille · Mehdi & Sarah) et un **stress-test réel SQLite v19 WAL sur disque** + batterie CI/build/bundles complète.  
**Verdict global** : **NO-GO pour ouverture bêta publique en l'état** — socle technique sain (**132/132** suites / **1 289/1 289** tests au vert, `expo-doctor` 20/20), mais **10 anomalies P0** (régressions de navigation `139d6dc`, intégrité données, duplication multi-appareils, social/Web inopérants) font chuter la rétention moyenne de **7,77/10 à J1** à **3,83/10 à J90**.

---

## 1. Synthèse Exécutive & Courbe de Rétention Bêta (J1 → J30 → J90)

### 1.1 Courbe de rétention du panel bêta

| Persona & profil d'usage                                                                                                 | Volume simulé sur 90 jours                                                             |     Note J1 |    Note J30 |    Note J90 | Delta J1→J90 | Point de décrochage principal                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- | ----------: | ----------: | ----------: | -----------: | --------------------------------------------------------------------------------------------------------------------------- |
| **Lucas** (28 ans, muscu 4–5×/sem, habitué Hevy/Strong, sous-sol hors-ligne, iPhone 375px & standard, Dark/Light, FR/EN) | 60 séances, 4 routines PPL/Upper, 924 exos, historique & stats 3M                      |  **8,0/10** |  **6,2/10** |  **5,0/10** |     **-3,0** | Séance #22 corrompue (`800 kg`) impossible à éditer/supprimer · planning rigide · stats FR cassées                          |
| **Camille** (31 ans, France, Sèche → Maintien, habituée Yazio/MFP/MacroFactor)                                           | 90 jours nutrition FR, 12 sem. plan repas/courses/garde-manger, 90 pesées, 12 photos   |  **7,8/10** |  **5,0/10** |  **3,5/10** |     **-4,3** | Mois 2 (-4 kg) : impossible de changer d'objectif (`GoalSettings` supprimé en `139d6dc`) · multi-ajout absent · bug `ml` ×2 |
| **Mehdi & Sarah** (binôme sport, iPhone + Apple Watch + PC Web, voyage + changement d'iPhone)                            | 90j Today, Apple Santé/Watch, Social à deux, 2e iPhone au Mois 2, Web Companion & RGPD |  **7,5/10** |  **4,5/10** |  **3,0/10** |     **-4,5** | Changement d'iPhone = **1 848 exercices en double** + 0 sync auto · Social mono-utilisateur · Web lecture seule             |
| **Moyenne du panel bêta**                                                                                                | **3 parcours longitudinaux complets + stress-test SQLite 90j**                         | **7,77/10** | **5,23/10** | **3,83/10** |    **-3,93** | **Décrochage massif au Mois 2–3 malgré un excellent effet waouh J1**                                                        |

### 1.2 Diagnostic honnête : pourquoi l'effet waouh J1 décroche au Mois 2–3

1. **Un premier contact réussi qui crée une attente élevée (J1 = 7,77/10)** : La refonte **Orbit** (bleu cobalt `#204DF4`, dark `#09132D`, typographie soignée), les **924 démos 3D 100 % hors-ligne** sans couper Spotify (`mixWithOthers`), la recherche alimentaire française embarquée (`Ciqual 2025` + `off-fr.json`) et la collecte native des pas Apple Santé (`OrbitSteps`) donnent immédiatement l'impression d'un produit mature rivalisant avec Hevy, Yazio et MacroFactor.
2. **Des coupes de navigation `139d6dc` qui transforment l'app en impasse au Mois 2** : Pour épurer les écrans principaux dans Orbit, `139d6dc` a supprimé le menu _Outils du journal_ (`ConnectedDiaryView`), le lien `/meal-plan`, le sélecteur de presets de repos (`RestTimerControls`) et le calculateur de disques (`PlateCalculator`). Résultat : au Mois 2, quand Camille perd 4 kg et veut passer de Sèche à Maintien, elle est **prisonnière de ses calories J1** ; ses repas enregistrés partent dans un « trou noir » ; le jeûne intermittent et le suivi GLP-1 sont 100 % inaccessibles.
3. **L'usure quotidienne (« Death by a Thousand Cuts ») entre J7 et J45** : Sur 90 jours, chaque micro-friction s'additionne : ~1 440 réouvertures de `FoodSearch` (1 ajout = fermeture), ~1 200 taps `+15s` sur le repos figé à `01:30`, absence de « Remplacer l'exercice » et de « Mettre à jour la routine », `PRÉC.` cassé sur 375px dès que RPE est activé, zéro portion ménagère sur `off-fr.json` / `Ciqual`, et un streak entraînement remis à **0 jour** à chaque jour de repos.
4. **La crise de confiance dès qu'un vrai événement de vie survient (erreur, changement de téléphone, binôme, PC)** : Une faute de frappe (`800 kg`) corrompt les PRs **à vie** faute d'édition/suppression post-séance ; changer d'iPhone **double les 924 exercices** sans jamais synchroniser automatiquement les séances ; inviter son binôme échoue systématiquement (Social mono-utilisateur) ; ouvrir le Web Companion sur PC renvoie `CONFIG_REQUIRED` et `405` ; et supprimer son compte laisse les données perso affichées sur les widgets et l'Apple Watch.

### 1.3 Top 10 des priorités absolues avant toute ouverture bêta publique

1. **Rétablir l'accès aux 6 modules nutrition/santé orphelins (`139d6dc`) & synchroniser `Profil` ↔ `nutrition_goals`** (`GoalSettings`, `SavedMeals/Recipes`, `Plan & Courses`, `Analytics`, `Fasting`, `GLP-1`).
2. **Permettre l'édition et la suppression des séances terminées** (avec recalcul propre des PRs et agrégats).
3. **Corriger le bug de calcul calorique `ml` / `grams === null`** qui double les calories à l'édition d'un liquide.
4. **Éliminer la duplication multi-appareils des 924 exercices / repas / mesures** (UUIDs déterministes ou catalogue local non syncé + pull initial avant seeding).
5. **Activer la synchronisation cloud automatique (batch) + invalidation complète des caches UI** après sync/conflit + bouton de reprise sur `MAX_RETRIES_EXCEEDED`.
6. **Sécuriser la suppression de compte RGPD de bout en bout** (vider App Group Watch/Widgets, tolérer 404 sur buckets Storage absents, supprimer `.db` et clés `orbit.steps.*`).
7. **Rendre l'écosystème Social et le Web Companion honnêtes ou réellement connectés** (soit câbler Supabase cross-users + écriture Web, soit masquer/labelliser « Bientôt disponible » les onglets factices).
8. **Supprimer les 4 plus gros irritants quotidiens** : multi-ajout `FoodSearch`, bouton inline `Copier hier`, presets de repos + retour `PlateCalculator`, et « Remplacer exercice » / « MAJ routine ».
9. **Corriger le streak entraînement** pour respecter les jours de repos (aligner `computeUserStreaks` sur la régularité hebdomadaire 13 sem. de `buildStatistics`) et intégrer `activity_entries` dans le budget calorique.
10. **Protéger la tenue 3–12 mois & les stores** : compaction/déduplication de `sync_queue` (8 705 ops / 25 Mo dès J90), correction du O(N²) dans `TrainingService`, `PRAGMA busy_timeout` dans `web/server.ts`, et renseignement de `ios.appleTeamId` + réduction du poids bundle mobile (82,76 Mo / 90 Mo).

---

## 2. Journal de Bord du Panel Bêta (Semaine 1 · Mois 1 · Mois 2–3)

### 2.1 Lucas — Pratiquant musculation régulier (60 séances, sous-sol hors-ligne, iPhone 375px)

- **Semaine 1 (Découverte & Setup — 8,0/10)** : Séduit d'emblée par Orbit (`#204DF4`), les 924 vidéos 3D fluides 100 % hors-ligne qui ne coupent pas Spotify (`mixWithOthers`) et la recherche par marques de machines (`Technogym`, `Hammer Strength`, `Gym80`). Premières réserves dès le setup : création de compte obligatoire sur `welcome.tsx` sans mode invité, sélection du matériel en onboarding jamais réutilisée (`availableEquipment` orphelin), et onglet _Séance_ aveugle au programme du jour et aux routines favorites.
  > _« Le relooking Orbit envoie du lourd visuellement. Par contre, dès que j'ai créé mes 4 routines PPL/Upper, j'ai halluciné de voir que l'onglet Séance ne propose même pas ma séance planifiée du jour ni mes routines favorites — juste un gros bouton "Séance libre". »_
- **Mois 1 (Séances 1 à 20 en salle, une main — 6,2/10)** : Le dark mode en séance et le tap `PRÉC.` plaisent, mais la fatigue s'installe sur les gestes répétés : repos bloqué à `01:30` sans presets, disparition du calculateur de disques (`139d6dc`), impossibilité de remplacer une machine occupée sans supprimer/réajouter/réordonner, zéro proposition de mettre à jour la routine en fin de séance, et colonne `PRÉC.` cassée sur iPhone 375px dès que RPE/RIR est activé.
  > _« Impossible de régler mon repos par défaut (bloqué à 01:30, obligé de marteler `+15s` six fois sur chaque série de squat !), le calculateur de disques a disparu dans `139d6dc`, et sur mon iPhone 375px avec RPE activé, la colonne `PRÉC.` saute sous chaque ligne et rend l'écran interminable. »_
- **Mois 2–3 (Séances 21 à 60, changement de split & bilan — 5,0/10)** : Le point de rupture survient à la séance #22 sur une faute de frappe (`800 kg` au lieu de `80 kg` au développé couché) : aucune édition ni suppression de séance terminée n'existe. Passer d'Upper/Lower à PPL mélange les deux programmes sur la semaine globale Mon–Sun, et chercher _« Développé couché »_ dans Statistiques d'entraînement (cachées sous `•••`) retourne 0 résultat car les libellés sont restés en anglais.
  > _« J'ai fait une faute de frappe `800 kg` au lieu de `80 kg` au développé couché sur ma séance #22 → impossible d'éditer OU de supprimer une séance terminée ! Mon PR 1RM à 1013 kg et mon graphe de volume sont détruits à vie. »_

### 2.2 Camille — Suivi nutrition FR & perte de poids (90 jours, Sèche → Maintien)

- **Semaine 1 (Découverte & petits-déjeuners — 7,8/10)** : Très bon ressenti sur le Journal Orbit (`DiaryView`), les anneaux macros, `QuickWeightSheet`, la tendance poids 7j (`WeightChart`) et la recherche alimentaire FR embarquée (`jambon blanc`, `skyr`, `pain complet`, `compote sans sucre` remontent `Madrange`, `Yoplait`, `Jacquet`, `Materne` instantanément hors-ligne). Mais dès J2–J5 : chaque ajout `+` ferme la recherche, aucune portion ménagère n'existe sur `off-fr.json` / `Ciqual` (`100 g`/`100 ml` uniquement), zéro tolérance aux fautes de frappe (`jamon blanc`, `yagourt` → 0 résultat), et son bol enregistré via _« Enregistrer comme repas »_ devient introuvable.
  > _« Camille clique sur "Enregistrer comme repas" pour son bol de skyr+flocons+myrtilles… et découvre qu'il n'y a aucun écran pour le retrouver ! En `139d6dc`, le menu Outils du journal a été supprimé. »_
- **Mois 1 (Routine quotidienne & calculs — 5,0/10)** : _« Même que la veille »_ reste planqué dans un titre cliquable sans icône sur créneau vide ; éditer un verre de lait de `250 ml` en `200 ml` double les calories à **305 kcal** au lieu de **122 kcal** ; 45 min de course (~400 kcal) saisies dans _Progrès → Activité_ ne bougent jamais le budget calorique ; l'eau et l'activité d'hier sont verrouillées ; le jeûne 16:8 n'est monté nulle part et Smart Log Photo renvoie `CONFIG_REQUIRED`.
- **Mois 2–3 (Passage Sèche → Maintien & Plan/Courses — 3,5/10)** : À **-4 kg** (64 → 60 kg), rupture totale : impossible d'ouvrir `GoalSettings` pour passer de 1 650 à ~1 950 kcal, et mettre à jour son profil ne recalcule jamais `nutrition_goals`. Sur `/meal-plan` (orphelin), le planificateur génère le **même menu 7 jours** de S1 à S12, les ingrédients des 64 recettes sont en anglais (soustraction garde-manger FR cassée), et le comparateur photos Avant/Après affiche _« Poids non renseigné »_ sans verrouillage biométrique.
  > _« En conditions réelles, Camille retourne sur Yazio / MacroFactor dès la semaine 5 : elle est prisonnière de son objectif calorique J1 pendant tout le Mois 2 et le Mois 3. »_

### 2.3 Mehdi & Sarah — Écosystème multi-appareils, Watch, Social à deux & PC Web

- **Semaine 1 (Découverte & duo — 7,5/10)** : Satisfait du lifting Orbit, de la carte Poids + sparkline et des pas Apple Santé (`OrbitSteps`). Dès J3, désillusion sur le mode binôme : l'annuaire exige un UUID brut de 36 caractères, le lien de partage de journal de Sarah échoue toujours chez Mehdi, le classement affiche 1/1 et la comparaison renvoie _« accès refusé »_. Sur Apple Watch, _Intégrations_ indique _« Indisponible »_ alors que la montre tourne (en lecture seule) avec l'ancien thème vert/ivoire Minéral.
- **Mois 1 (Fatigue écosystème — 4,5/10)** : Le streak d'entraînement tombe à **0 jour** à chaque jour de repos (4j/semaine), la carte de partage s'exporte en `.svg` illisible sur WhatsApp/Instagram, le Web Companion sur PC est déconnecté (`CONFIG_REQUIRED`) et 100 % lecture seule (`405`), la recherche globale perd tous les paramètres au tap, et les notifications PR/streak n'arrivent jamais (bus non câblé, heures silencieuses en UTC).
- **Mois 2–3 (Changement d'iPhone, voyage & RGPD — 3,0/10)** : Au changement d'iPhone, aucune sync auto des séances/journal ; au sync manuel, le nouvel appareil injecte 924 nouveaux exercices + 4 repas + 5 mesures avant le pull → **1 848 exercices en double** poussés 1-par-1 en HTTP et caches UI figés après le pull. En voyage (Wi-Fi instable), 1 conflit gèle toute la file FIFO et 10 échecs passent silencieusement en `MAX_RETRIES_EXCEEDED` sans bouton de reprise. Enfin, supprimer son compte laisse les données perso affichées sur l'écran verrouillé et l'Apple Watch (App Group non vidé).
  > _« Mehdi supprime son compte puis prête son téléphone : ses calories, son eau et sa séance restent visibles sur l'écran verrouillé iOS et l'Apple Watch ! »_

---

## 3. Résultats Chiffrés du Stress-Test Longitudinal 90 jours & CI (`#254`)

### 3.1 Batterie CI, dépendances & serveurs Web (`139d6dc`)

| Vérification                | Résultat                                         | Détails mesurés                                                                                                                                                                                                                                              |
| --------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm ci` / sync deps        | Attention (`EPERM` Windows) → PASS `npm install` | `npm ci` bloqué sur Windows par verrou `@rolldown` (processus `web/server.ts` PID 5080 actif) ; restauré proprement via `npm install` (0 diff `package-lock.json`, 915 paquets).                                                                             |
| `npm audit`                 | Attention (8 `moderate`)                         | **0 critical, 0 high, 8 moderate** (`glob` via `@bacons/apple-targets`, `minimatch` via `@expo/fingerprint` / `expo`, `css-what` / `css-select` via `react-native-svg`).                                                                                     |
| `npm run format:check`      | **PASS**                                         | Exit 0                                                                                                                                                                                                                                                       |
| `npm run lint`              | **PASS**                                         | Exit 0 (`--max-warnings=0`)                                                                                                                                                                                                                                  |
| `npm run typecheck`         | **PASS**                                         | Exit 0                                                                                                                                                                                                                                                       |
| `npm run typecheck:scripts` | **PASS**                                         | Exit 0                                                                                                                                                                                                                                                       |
| `npm test`                  | **PASS**                                         | **132/132 fichiers**, **1 289/1 289 tests** en 74,72 s (warning stderr Vitest dans `tests/train-hub.test.tsx`).                                                                                                                                              |
| `npm run build:web`         | **PASS**                                         | `web/dist/gymtrack.js` = **400,1 Ko** (1,51 s).                                                                                                                                                                                                              |
| `npx expo install --check`  | **PASS**                                         | Dépendances à jour.                                                                                                                                                                                                                                          |
| `npx expo-doctor`           | **PASS**                                         | **20/20 checks passed**.                                                                                                                                                                                                                                     |
| `npm run size:mobile`       | **PASS** (marge **7,2 Mo**)                      | 106,3 s — **iOS 82,76 Mo** / **Android 82,75 Mo** (plafond 90 Mo). Warning bloquant release iOS : `[bacons/apple-targets] missing ios.appleTeamId`.                                                                                                          |
| `web:companion` HTTP        | **PASS**                                         | `GET /` `200` (10,6 Ko, CSP=OK), `/assets/gymtrack.js` `200` (409,7 Ko), `/health` `200` (49 B).                                                                                                                                                             |
| `web:admin` HTTP            | **Crash concurrence DB** / PASS isolé            | **Crash `SQLITE_BUSY` (`database is locked`)** si lancé en même temps que `web:companion` sur la même DB (`web/server.ts:392` sans `busy_timeout`). Isolé : `/` sans auth → `401`, Bearer sans rôle → `403` (RBAC fail-closed), `/health` sans auth → `403`. |

### 3.2 Poids du dépôt, assets & bundles mobiles (`size:mobile`)

| Cible                                          |              Fichiers |            Taille exacte | Impact produit / CI / stores                                                                                                                                                                                      |
| ---------------------------------------------- | --------------------: | -----------------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Metro iOS export** (`artifacts/mobile-size`) | 2 809 assets + `.hbc` | **82,76 Mo** (78,93 MiB) | Hermes `.hbc` **16,00 Mo** (deflate 6,06 Mo) · **924 MP4 = 48,52 Mo** · images **17,75 Mo** · fonts 491 Ko. Plus ~35–55 Mo natifs → **~120–145 Mo** (seuil cellulaire iOS 200 Mo, OTA pénalisé par 2 809 assets). |
| **Metro Android export**                       | 2 809 assets + `.hbc` | **82,75 Mo** (78,92 MiB) | Hermes `.hbc` **15,99 Mo** (deflate 6,06 Mo) · **924 MP4 = 48,52 Mo** · images **17,74 Mo** · fonts 491 Ko. Proche de la limite **Play Store base AAB 150 Mo**.                                                   |
| `assets/orbit-training/` (Git)                 |                 2 836 |             **64,77 Mo** | 924 `.mp4` (46,28 Mo) + 1 894 `.jpg` (16,05 Mo) + 18 `.png` (2,45 Mo).                                                                                                                                            |
| `assets/exercises/` (Git)                      |                 1 718 |             **34,01 Mo** | **Poids mort** : 0 import dans `src/` ou `app/` (`src/data/exercisePhotos.ts` jamais importé), non bundlé par Metro.                                                                                              |
| `Maquettes/` (Git)                             |                   157 |            **172,82 Mo** | **Binaires design versionnés dans Git** (`206,83 Mo` cumulés avec `assets/exercises/` qui alourdissent clone & CI).                                                                                               |
| `src/data/`                                    |                    18 |              **6,05 Mo** | `off-fr.json` **3,98 Mo** + `freeExercises.json` 675 Ko + `ciqual2025.json` 547 Ko + `orbitCatalogClips.ts` 304 Ko (principaux responsables du `.hbc` à 16,00 Mo).                                                |

### 3.3 Stress-test longitudinal 90 jours (`2025-11-15` → `2026-02-12`, SQLite v19 WAL disque)

**Volume simulé** : 924 exercices · 50 séances (5 exos × 4 séries = **1 000 séries** complétées, supersets, PRs, notes) · **1 080 entrées alimentaires** + 15 recettes + 10 repas sauvés · 90 pesées · 30 mensurations · 180 logs eau (90j) · 60 logs activité + 60 pas · 45 jeûnes · 12 plans repas + 12 listes de courses (996 items) · 30 posts sociaux · 90 jours complétés.

#### Upgrade du catalogue `installExerciseCatalog` (SQLite v19)

| Scénario d'upgrade                    | Cold (ms) | Warm (ms) | Ops ajoutées en `sync_queue` | État post-upgrade                      |
| ------------------------------------- | --------: | --------: | ---------------------------: | -------------------------------------- |
| `0 → 924` (installation neuve)        | **57,72** |      0,89 |                     **+924** | 924 exos OK · DB initiale **9,33 MiB** |
| `11 → 924` (ancien starter)           | **55,40** |      0,56 |                     **+913** | 924 exos OK                            |
| `165 → 924` (catalogue intermédiaire) | **46,78** |      0,55 |                     **+759** | 924 exos OK                            |

#### Latences mesurées J1 vs J90 (Node 24 `node:sqlite`, WAL sur disque)

| Opération mesurée                                                  |      J1 (ms) |                      J90 (ms) | Ratio / Détails techniques à J90                                                  |
| ------------------------------------------------------------------ | -----------: | ----------------------------: | --------------------------------------------------------------------------------- |
| Écriture séance complète (5 exos × 4 séries)                       |    **62,87** |                    **190,54** | **×3,03** — dégradation **O(N²)** dans `TrainingService`                          |
| `training.state()` cold / warm                                     | 13,00 / 6,32 |             **14,25 / 13,13** | 924 exos + 50 workouts + 1 000 sets                                               |
| `history` (liste 90j + cal 42j + `dayCounts`)                      |         0,41 |                      **0,45** | 50 séances, 42 cases (stable)                                                     |
| `statistics` (`3M` + `buildMuscleStatistics`)                      |         1,66 |                      **3,15** | 460 750 kg cumulés, **13 sem.** de streak, 10 muscles                             |
| `nutritionCore.getDayDiary(J90)`                                   |         1,56 |                      **1,00** | Indexé `diary_owner_date` (O(1))                                                  |
| `getDateRangeCalendarSummary(31j)`                                 |            — |                     **13,58** | Lève **`INVALID_DATE_RANGE`** dès >31j (42j & 90j cassent)                        |
| `getRecentFoods(20)` / `getFrequentFoods(90j)`                     |            — |             **28,52 / 26,96** | Charge les 1 080 entrées via `repo.list`                                          |
| Recherche FR offline (`poulet` / `skyr` / `riz` / `pain`)          |      5,6–8,6 | **8,15 / 8,44 / 8,76 / 8,80** | Top 1 cohérents (`Blanc de poulet cuit`, `Skyr nature`, `Riz blanc cuit`, `Pain`) |
| `nutritionAdvanced` analytics 30j / 90j (4 vues)                   |            — |               **4,55 / 6,11** | Rapide en mémoire                                                                 |
| `today` dashboard complet (9 requêtes `Promise.all`)               |        11,03 |                      **2,80** | Rapide sur jour sans séance ; plus lourd si séance le jour J (`repo.list` sets)   |
| `computeUserStreaks(J90)`                                          |         0,97 |                     **27,96** | **×28,8** (4 `repo.list` complets)                                                |
| `buildProgressOverview(90j)`                                       |         2,58 |                     **73,01** | **×28,3** (double lecture & double validation Zod des 4 tables)                   |
| `rebuildAllDailyAggregates` / `recomputeTrainingAgg`               |            — |             **62,29 / 16,49** | 90 dates reconstruites                                                            |
| `buildWeeklyDigest(J90)`                                           |            — |                     **36,06** | 9 `repo.list` complets                                                            |
| `globalSearch` (`poulet` / `bench` / `squat` / `semaine` / `plan`) |        11,64 |               **10,11–12,44** | 7 domaines scannés en JS                                                          |
| Export RGPD JSON (sérialisé)                                       |            — |                     **47,41** | **7,14 Mo** (7 315 315 B)                                                         |
| Export CSV Diary / Workouts                                        |            — |             **30,78 / 13,45** | **113,4 Ko** (1 081 lignes) / **99,5 Ko** (1 001 lignes)                          |
| Export Rapport HTML imprimable (90j FR)                            |            — |                     **35,24** | **43,0 Ko** (compact & propre)                                                    |

#### Croissance SQLite, explosion `sync_queue`, streaks & `EXPLAIN QUERY PLAN`

- **Poids SQLite à J90 (utilisateur local/hors-ligne 3 mois)** : **24,79 MiB** (~25 Mo) avant checkpoint WAL (`.db` 20,07 MiB + `-wal` 4,68 MiB + `-shm` 32 Ko) ; **20,37 MiB** (`21,36 Mo`) après `PRAGMA wal_checkpoint(TRUNCATE)`.
- **Explosion `sync_queue` PENDING : 8 705 opérations (5,85 Mo de JSON brut)** :
  - `workout_sets` : **3 000 ops** (amplification **×3** par série : create + update + complete) ;
  - `workouts` : **1 150 ops** (amplification **×23** par séance à cause des sauvegardes `restEndsAt` à chaque série) ;
  - `food_diary_entries` : **1 080 ops** (1,87 Mo) · `grocery_items` : **996 ops** · `exercises` : **924 ops** (933 Ko dès J0) · `workout_exercises` : **350 ops** · `meal_plan_meals` : **336 ops**.
- **`local_settings` non purgée** : **1 324 entrées** (**213,7 Ko** de reçus d'idempotence `nutrition-op:*` / `health-op:*` accumulés sans ménage).
- **Streaks & transitions calendaires** : Fin de mois (`Nov→Déc`), fin d'année (`31 déc→1 jan`) et année bissextile (`28/29 fév→1 mar`) **OK** (calcul civil `Date.UTC`), mais **échec critique sur jour de repos** : avec 50 séances régulières (4×/semaine sur 13 semaines), `computeUserStreaks` renvoie **`training.currentDays = 0`, `longestDays = 2`** contre **`buildStatistics().currentStreak = 13` semaines**.
- **`EXPLAIN QUERY PLAN`** : **0 full-table `SCAN`** (index de la migration v19 efficaces), mais `USE TEMP B-TREE FOR ORDER BY` systématique sur tous les `repo.list()` (`exercises`, `workout_sets`, `food_diary_entries`, `activity_entries`) ainsi que sur le pull `sync_queue` (`ORDER BY created_at` non couvert par l'index `sync_pending(owner_id, status, next_attempt_at)`).

---

## 4. Matrice de Cohérence Visuelle « Orbit `139d6dc` vs Minéral / Prototype / Orphelins »

| Catégorie                                                       | Domaine                                    | Écrans / composants concernés                                                                                                                                                                                                                                                                             | Constat terrain & écarts précis                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **100 % Orbit (cohérents, lisibles, prêts prod)**               | Today & Nutrition principale               | `TodayDashboard`, `TodayWeightCard`, `DiaryView`, `DiaryEntryRow`, `NutritionSummary`, `FoodSearch`, `FoodResult`, `FoodDetails`, `FoodPortionEditor`, `BarcodeScannerModal`, `MealOrderSheet`                                                                                                            | Palette bleu cobalt `#204DF4` / dark `#09132D`, typographie et hiérarchie homogènes.                                                                                                                                                                                             |
| **100 % Orbit (cohérents, lisibles, prêts prod)**               | Progrès & Santé principale                 | `ProgressOverview`, `ProgressWeightCard`, `ProgressHighlights`, `ProgressTracking`, `WeightChart`, `QuickWeightSheet`, `WaterCard`, `WaterGlass`, `ActivityView`, `ActivitySummary`, `HealthUI`                                                                                                           | Cartes modernes et fluides (à l'exception de quelques fonds hardcodés côté entraînement).                                                                                                                                                                                        |
| **100 % Orbit avec réserves Dark/Light**                        | Entraînement principal                     | `ActiveWorkout`, `ExercisePicker`, `ExerciseDetails`, `TrainingHome`, `HistoryBrowser`                                                                                                                                                                                                                    | `app/(tabs)/train.tsx:17` force `<ThemeOverride mode="dark">` même en Light mode ; `ExercisePhoto.tsx:82` (`#e4edff`) et `ExerciseDemo.tsx:137` (`#e4ecff`) flashent en Dark mode ; `HistoryWorkout.tsx:246` affiche toujours une carte vide « Médias de séance · Aucun média ». |
| **Ancien style Minéral / Prototype (accessibles)**              | Entraînement & Stats secondaires           | `WorkoutStatistics.tsx`, `MuscleStatistics.tsx`, `PerformanceView.tsx:92-102`, `GroupEditor.tsx`, `WarmupCalculator.tsx`                                                                                                                                                                                  | Listes de `<Label>` texte brut et `<Button>` carrés sans cartes métriques Orbit.                                                                                                                                                                                                 |
| **Ancien style Minéral / Prototype (accessibles)**              | Nutrition & Progrès secondaires            | `BodyMetricsView.tsx`, `ProgressPhotosView.tsx`, `PhotoComparisonView.tsx`, `QuickAdd.tsx`, `FoodCreator.tsx`, bottom-sheet d'édition (`ConnectedDiaryView.tsx:1910-1998`)                                                                                                                                | Champs texte bruts `YYYY-MM-DD`, listes plates non graphées, modale d'édition déconnectée du langage Orbit.                                                                                                                                                                      |
| **Ancien style Minéral (hors-app mobile)**                      | Apple Watch, Wear OS & Widgets iOS/Android | `CompanionDisplay.swift:20-22,30,41,71`, `GymWidget.kt:47-49`, `DashboardActivity.java:78-79,145-148`, `shareCardFile.ts` / `personalization.ts:535-575`                                                                                                                                                  | Palette Minéral `#F5F4F0` / `#285B5F` / `#222B2B` + police `InstrumentSans` au lieu d'Orbit `#F0F5FF` / `#204DF4` / `#09132D` / `Manrope` ; Share Card figée en clair `.svg` ; Web Admin sans dark mode ; Web Companion imprime en fond `#09132D`.                               |
| **Orphelins / inaccessibles dans `139d6dc` (+ look prototype)** | Nutrition avancée & Planification          | `GoalSettings`, `SavedMealsView`, `RecipeEditor`, `BulkIngredientImport`, `MealScanView`, `VoiceLogView`, `NutrientDashboard`, `DailyNutrientView`, `FoodAnalysis`, `MacrosByMeal`, suite `/meal-plan` (`ConnectedPlanningView`, `MealPlannerView`, `GroceryListView`, `PantryView`, `RecipeLibraryView`) | **6 modules cœur débranchés** de la navigation lors de la suppression du menu _Outils du journal_ (`ConnectedDiaryView.tsx:1805-1849`, `app/(tabs)/diary.tsx:25-39`). En plus d'être inaccessibles, ils restent tous en style prototype dev.                                     |
| **Orphelins / supprimés dans `139d6dc`**                        | Santé opt-in & Calculateurs                | `FastingCard.tsx`, `MedicationTrackingView`, `SideEffectView`, `PlateCalculator.tsx` (supprimé), `ExerciseMedia` (`WorkoutMedia.tsx:35` code mort)                                                                                                                                                        | `FastingCard` (0 import), suivi GLP-1 non monté dans `ConnectedProgressView`, `PlateCalculator` (-622 lignes) et `plates.ts` (-145 lignes) supprimés sans remplaçant.                                                                                                            |

---

## 5. Top 15 Irritants Quotidiens (« Death by a Thousand Cuts » sur 90 jours)

|   # | Irritant quotidien                                                                | Persona       | Fréquence estimée sur 90 jours                                         | Friction vécue                                                                           | Correctif UX rapide                                                                                      |
| --: | --------------------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
|   1 | Fermeture de `FoodSearch` après chaque ajout (`+` ou fiche)                       | Camille       | **~1 440 réouvertures** (4×/repas × 4 repas × 90j)                     | 4× plus de taps qu'Yazio pour logger un petit-déjeuner de 4 aliments                     | Garder `FoodSearch` ouvert au tap `+` avec compteur de panier et bouton _« Terminer (4) »_               |
|   2 | Temps de repos bloqué à `01:30` sans presets ni défaut UI                         | Lucas         | **~1 200 taps `+15s`** (~100 taps/semaine sur séries lourdes)          | 6 taps `+15s` sur chaque série de squat/bench pour atteindre 3 min                       | Restaurer presets 1-tap (`60s · 90s · 120s · 180s`) + réglage défaut dans Préférences & par exercice     |
|   3 | Séries pré-remplies à `0` en séance libre + `showWeightSteps={false}`             | Lucas         | **~1 500 saisies / taps `PRÉC.`** (25×/séance × 60 séances)            | Retaper ou tapoter `PRÉC.` à chaque série au lieu d'ajuster de `±2,5 kg`                 | Pré-remplir avec la dernière charge complétée + passer `showWeightSteps={true}`                          |
|   4 | Zéro portion ménagère sur `off-fr.json` & `Ciqual` (`100 g`/`100 ml`)             | Camille       | **~900 conversions mentales** (~10 aliments/j × 90j)                   | Calculer mentalement combien pèse 1 pot de yaourt, 1 tranche de pain ou 1 c. à s.        | Injecter des portions par catégorie (yaourt 125 g, skyr 150 g, tranche 35 g, œuf 50 g) + parsing préfixe |
|   5 | « Même que la veille » caché sur un créneau repas vide                            | Camille       | **~180 taps superflus** (2 taps cachés × 90 petits-déjeuners)          | Icône `...` masquée sur créneau vide ; faut deviner que le titre est cliquable           | Afficher un pill inline 1-tap `↻ Copier hier` sur chaque créneau repas vide                              |
|   6 | Streak d'entraînement remis à `0` à chaque jour de repos                          | Mehdi & Lucas | **~39 remises à zéro** (3 jours de repos/sem × 13 sem.)                | Sentiment punitif alors que l'utilisateur suit parfaitement son plan 4j/sem              | Basculer sur streak hebdomadaire (`4/4 séances`) avec gel automatique les jours de repos                 |
|   7 | Onglet _Séance_ aveugle au programme du jour et aux routines                      | Lucas         | **~60 détours de navigation** (1× par séance)                          | Obligation de repasser par _Aujourd'hui_ ou `/plan` au lieu de lancer en 1 tap           | Afficher la carte « Séance planifiée du jour » + accès direct aux routines favorites dans `TrainingHome` |
|   8 | Aucun bouton « Remplacer l'exercice » en séance active                            | Lucas         | **~60–90 contournements** (1–1,5× par séance en heure de pointe)       | Machine prise = supprimer (Alert) + scroller en bas + Ajouter + Options → Organiser      | Ajouter l'action « Remplacer l'exercice » conservant position et nombre de séries                        |
|   9 | Aucune proposition « Mettre à jour la routine » en fin de séance                  | Lucas         | **~60 fins de séance** (3 mois de progression perdus sur les routines) | Charges/exercices modifiés en salle jamais répercutés dans la routine source             | Ajouter dans `WorkoutSummary` : « Mettre à jour les valeurs / la structure de la routine ? »             |
|  10 | Fiche exercice en séance sans onglet Historique ni PRs                            | Lucas         | **~180 consultations frustrées** (~3× par séance)                      | Taper sur l'exercice montre la vidéo débutant, jamais les 5 dernières perfs ni le PR     | Ajouter un onglet « Historique & PRs » (courbe 1RM + dernières séries) dans `ExerciseDetails`            |
|  11 | Recherche alimentaire sans tolérance aux fautes de frappe (`autoCorrect={false}`) | Camille       | **~90–150 recherches vides** (`jamon`, `yagourt`, `frommage`)          | La moindre coquille au clavier mobile renvoie 0 résultat                                 | Tolérance Levenshtein 1–2 caractères dans `matching.ts` + réactiver correction ou suggestions            |
|  12 | `PRÉC.` saute sous chaque ligne sur iPhone 375px avec RPE/RIR                     | Lucas         | **~60 séances dégradées** (100 % des séances sur 375px + RPE)          | `gridWidth = 307 < 310` double la hauteur de chaque série et crée un saut visuel au boot | Abaisser le seuil à `295` / compacter les paddings sur `375px` et initialiser `gridWidth`                |
|  13 | Sync manuelle cachée + caches UI figés après pull/conflit                         | Mehdi         | **~90 jours sans sauvegarde cloud** + redémarrages forcés              | L'utilisateur croit être synchronisé ; après sync manuelle, l'UI reste obsolète          | Sync auto debounce + foreground + invalidation globale des clés React Query après pull                   |
|  14 | Hydratation & Activité verrouillées sur Aujourd'hui (`J0` uniquement)             | Camille       | **~30–45 oublis irrécupérables** sur 90 jours                          | Impossible d'ajouter l'eau bue ou une marche d'hier soir (J-1)                           | Ajouter un sélecteur de date (`< Hier · Aujourd'hui >`) sur `WaterCard` et `ActivityView`                |
|  15 | Planning Lun–Dim rigide sans décalage d'un jour + Warmup enterré                  | Lucas         | **~15–20 reconfigurations manuelles** + Warmup introuvable             | Un mardi raté casse toute la semaine ; Warmup caché dans le numéro de série désactivé    | Ajouter « Décaler d'un jour » / rotation flexible + rendre Warmup visible dans le menu d'exercice        |

---

## 6. Catalogue Exhaustif des Bugs, Régressions `139d6dc` & Points Faibles (Dédupliqué)

**Décompte consolidé (zéro omission sur `#251`, `#252`, `#253`, `#254`)** : **10 P0 Bloquants** (+ 1 avertissement bloquant release iOS) · **26 P1 Majeurs** · **28 P2 Optimisations** · **17 P3 Souhaits Utilisateurs & Mineurs QA** = **81 entrées dédupliquées**.

### 6.1 P0 — Bloquants (Rétention, Intégrité Données, Multi-appareils, Régressions critiques `139d6dc`)

1. **[P0-01] Aucune édition ni suppression d'une séance terminée → PRs et stats corrompus à vie**
   - _Fichiers & lignes_ : `src/services/training.ts:81-85` (`active()` rejette toute mutation hors `status === 'ACTIVE'` avec `WORKOUT_CLOSED`), `src/features/history/HistoryWorkout.tsx:192-245`, `src/features/routines/HistoryRoutineActions.tsx:18-84`.
   - _Scénario réel_ : Séance #22, Lucas saisit `800 kg` au lieu de `80 kg` au développé couché (ou oublie le chrono 4 h) et enregistre. L'historique ne propose que _Partager_, _Répéter_, _Enregistrer en routine_ et _Copier_ : son PR `MAX_WEIGHT` / `MAX_ESTIMATED_1RM` (1 013 kg) et l'échelle de `WeeklyChart` restent faussés définitivement.
   - _Solution précise_ : Ouvrir un mode d'édition post-séance (charges, reps, séries, date, durée) et une action _Supprimer la séance_ (soft-delete synchronisé) avec recalcul automatique des PRs et des `daily_aggregates`.

2. **[P0-02] Régression `139d6dc` : suppression du menu `Outils du journal` → 6 modules cœur inaccessibles (`GoalSettings`, `SavedMeals/Recipes`, `SmartLog`, `Analytics`, `Sharing`, `/meal-plan`)**
   - _Fichiers & lignes_ : `src/features/nutrition/ConnectedDiaryView.tsx:398,1805-1849` (vs diff `139d6dc~1..139d6dc` supprimant les lignes 1808–1896), `app/(tabs)/diary.tsx:25-39` (suppression de `onOpenPlan={() => router.navigate('/meal-plan')}`), `src/services/applyOnboarding.ts:27,56`, `src/features/auth/ConnectedAccountView.tsx:240-258`, `app/(tabs)/index.tsx:137-144`, `src/features/nutrition/DiaryView.tsx:1249-1260`.
   - _Scénario réel_ : Au Mois 2 (-4 kg), Camille ne peut plus ouvrir `GoalSettings` pour passer de Sèche à Maintien, et modifier son profil ne recalcule jamais `nutrition_goals`. De plus, _« Enregistrer comme repas »_ écrit dans `saved_meals` sans qu'aucun écran ne permette de rouvrir `SavedMealsView`, et `GlobalSearchModal` route `RECIPES` / `MEAL_PLANS` vers `/plan` (musculation) au lieu de `/meal-plan`.
   - _Solution précise_ : Rétablir un point d'entrée Orbit propre dans l'en-tête du Journal (`Outils` → Objectifs, Mes repas & Recettes, Plan & Courses, Micro-nutriments, Partage), corriger le routage vers `/meal-plan` et proposer le recalcul de `nutrition_goals` quand le profil physique change.

3. **[P0-03] Jeûne intermittent (`FastingCard`) et suivi GLP-1 / Médicaments (`MedicationTrackingView` / `SideEffectView`) 100 % inaccessibles**
   - _Fichiers & lignes_ : `src/features/health/FastingCard.tsx` (0 import dans tout `app/` et `src/`), `src/features/today/ConnectedTodayView.tsx:162-163,201-213` (lit `getActiveFast()` sans jamais monter la carte), `src/features/progress/ConnectedProgressView.tsx:43,71-79` (`aiSmartHealth` non transmis, `ProgressSubTab` sans `'MEDICATION'`), `app/(tabs)/progress.tsx:10-17`, `src/features/history/HistoryScreen.tsx:48-54`.
   - _Scénario réel_ : Impossible d'activer, démarrer ou consulter un jeûne 16:8 ou un suivi opt-in GLP-1/médicaments alors que les services SQLite et les écrans existent.
   - _Solution précise_ : Monter `FastingCard` en option activable sur Today/Progrès et ajouter l'onglet opt-in `MEDICATION` + prop `aiSmartHealth` dans `ConnectedProgressView`.

4. **[P0-04] Corruption du calcul calorique à l'édition d'une entrée liquide (`ml`) ou sans `grams` (calories doublées)**
   - _Fichiers & lignes_ : `src/features/nutrition/ConnectedDiaryView.tsx:944-956` (`baseAmount = editingEntry.grams !== null && editingEntry.grams > 0 ? editingEntry.grams : 100; ratio = qty / baseAmount;` + sauvegarde `nextGrams = null` quand `editUnit === 'ml'`).
   - _Scénario réel_ : Camille logue `1 verre (250 ml)` de _Lait entier_ (`grams: null`, 152,5 kcal) puis l'édite en `200 ml` → `ratio = 200 / 100 = 2.0` → **305 kcal enregistrés au lieu de 122 kcal** (+150 % d'erreur), avec `grams = null` qui corrompt aussi chaque édition suivante.
   - _Solution précise_ : Persister `unitAmount` / `servingGrams` (ou parser le volume précédent réel depuis `editingEntry.quantity` / `servingLabel`) et calculer `ratio = nextQty / previousQty` sans jamais retomber sur un `100` arbitraire.

5. **[P0-05] Duplication massive des 924 exercices (+ 4 créneaux repas & 5 types de mesures) au changement de téléphone / 2e appareil + goulot HTTP 1-par-1**
   - _Fichiers & lignes_ : `src/services/bootstrap.ts:371-376`, `src/services/exerciseCatalog.ts:11-69` (notamment `L30-60`), `src/sync/coordinator.ts:407-422`, `src/sync/engine.ts:142-254`.
   - _Scénario réel_ : Sur un nouvel iPhone au Mois 2, `bootstrap` exécute `installExerciseCatalog` + `ensureDefaultMealSlots` + `ensureDefaultMeasurementTypes` **avant tout pull cloud**, créant 924 nouveaux UUIDs et 924 `UPSERT` en `sync_queue`. Au sync, `pushOutbox` pousse ces doublons 1-par-1 (`LIMIT 1`), puis `pullRemoteChanges` télécharge les 924 originaux → **1 848 exercices, 8 repas et 10 mesures** sur tous les appareils.
   - _Solution précise_ : Rendre le catalogue statique local non synchronisé (ne syncer que les exercices custom/modifiés) ou attribuer des UUIDv5 déterministes par clé canonique, exécuter le pull initial avant tout seeding par défaut, et passer le push en RPC batch (50–100 ops).

6. **[P0-06] Aucune synchronisation cloud automatique des données métier + caches UI non invalidés après sync/résolution de conflit**
   - _Fichiers & lignes_ : `src/providers/AppProvider.tsx:160-173` (ne sauvegarde que `user_profiles`), `src/features/auth/ConnectedAccountView.tsx:238-261, 412-445` (`handleSyncNow` et `handleResolveConflict` n'invalident que `['authSync', ownerId]`), `src/services/authSync.ts:140-150` (`restoreProfile` ne pull que `user_profiles`).
   - _Scénario réel_ : Pendant 2 mois, aucune séance/repas/pesée n'est envoyée au cloud tant que l'utilisateur n'ouvre pas manuellement _Profil → Gérer mon compte → Sync → Synchroniser_. Après un pull ou `KEEP_REMOTE`, Today/Journal/Train/Progrès restent figés sur l'ancien cache jusqu'au redémarrage.
   - _Solution précise_ : Déclencher une sync automatique au passage au premier plan + debounce après mutations locales, déclencher un pull complet à la reconnexion sur un nouvel appareil, et invalider tous les domaines React Query après pull/conflit.

7. **[P0-07] Écosystème Social & Partage Journal inutilisable entre deux vrais comptes (bac à sable mono-utilisateur)**
   - _Fichiers & lignes_ : `src/features/social/ConnectedSocialView.tsx:674-704` (pas d'annuaire distant, UUID brut requis), `L882-910` (`viewSharedDiary` lit `ownerRepo: social.repo`, la base locale de l'appelant), `L973-982` (`peer.comparisonOptIn: false` hardcodé → `SOCIAL_PRIVACY_DENIED`), `L1041-1063` (`participants` hardcodé à `[social.ownerId]` → toujours 1/1).
   - _Scénario réel_ : Sarah envoie son jeton de journal `gt_share_...` à Mehdi : l'ouverture échoue systématiquement car l'app cherche le jeton dans la table locale de Mehdi. Aucun post, groupe, suivi ou comparaison de Sarah n'apparaît jamais.
   - _Solution précise_ : Câbler les RPC/endpoints Supabase cross-users (recherche `@username`, résolution serveur `share_links` par `tokenHash`, feed/classements/comparaisons soumis à RLS + `blocks` + `optIn`) — ou masquer/labelliser honnêtement _« Bientôt disponible »_ les fonctions multi-utilisateurs avant la bêta.

8. **[P0-08] Perte silencieuse cloud après 10 erreurs réseau (`MAX_RETRIES_EXCEEDED`) + blocage FIFO complet sur 1 seul conflit**
   - _Fichiers & lignes_ : `src/sync/engine.ts:154-165, 177-186, 224-233`, `src/sync/coordinator.ts:216-222`.
   - _Scénario réel_ : En voyage sur Wi-Fi instable, 10 échecs réseau basculent une séance/repas en `status='ERROR', error_code='MAX_RETRIES_EXCEEDED'`. `SyncEngine` l'ignore définitivement alors que l'UI continue d'afficher « En attente » sans bouton de reprise (perte cloud définitive). Par ailleurs, 1 seul conflit gèle toute la file FIFO derrière lui.
   - _Solution précise_ : Isoler les conflits par entité (ne pas bloquer le reste de la file), afficher distinctement les éléments en échec permanent, et exposer un bouton _« Réessayer les éléments en échec »_ qui réinitialise `retry_count` / `status`.

9. **[P0-09] Web Companion 100 % lecture seule et déconnecté du cloud (`CONFIG_REQUIRED` / `405`)**
   - _Fichiers & lignes_ : `web/server.ts:668-671` (`authConfig: { url: undefined, anonKey: undefined }`, `isOnline: () => false`), `web/server.ts:1153-1164` (tous les `POST` renvoient `405 METHOD_NOT_ALLOWED`), `web/companion/WebCompanionApp.tsx:318-329`, `package.json:39-40` (`@supabase/ssr` et `@supabase/supabase-js` non importés dans le repo).
   - _Scénario réel_ : Mehdi ouvre le Web Companion sur PC pour préparer son programme Mois 2 : impossible de se connecter au cloud, aucune écriture possible, zéro sync avec son iPhone.
   - _Solution précise_ : Câbler l'authentification Supabase réelle (`@supabase/ssr` ou supprimer les dépendances inutilisées) et ouvrir les routes d'écriture authentifiées pour routines, programmes, recettes et rapports (ou retirer la promesse Web Companion de la bêta initiale).

10. **[P0-10] Suppression de compte RGPD fragile et incomplète (fuite App Group/Widgets + crash `500` si bucket absent + résidus locaux)**
    - _Fichiers & lignes_ : `src/features/platform/CompanionSync.tsx:63-66`, `modules/gymtrack-companions/ios/GymTrackCompanionsModule.swift:32-37` (aucune purge de `group.app.gymtrack.mobile` / `gymtrack.snapshot`), `src/services/gdpr.ts:365-393` (regex `:` rate `orbit.steps.<source>.<ownerId>`, réécrit un reçu `account-deletion:<ownerId>` en SQLite, fichier `gymtrack-<id>.db` jamais supprimé), `supabase/functions/account-delete/index.ts:189-191, 389-393` (un bucket Storage manquant sur les 6 fait échouer toute la purge en `500 DELETION_FAILED`).
    - _Scénario réel_ : Après suppression de compte, les calories/eau/séances restent visibles sur l'écran verrouillé iOS et l'Apple Watch, et la purge serveur échoue en `500` si un seul bucket n'a pas encore été provisionné.
    - _Solution précise_ : Purger `group.app.gymtrack.mobile` + `gymtrack-<id>.db` + clés `orbit.steps.*` au sign-out/delete, et ignorer proprement les `404` de buckets Storage inexistants dans `account-delete`.

> [!WARNING]
> **Gate Release iOS (QA `#254`)** : `ios.appleTeamId` est absent de la configuration Expo, déclenchant l'avertissement `[bacons/apple-targets] missing ios.appleTeamId — iOS builds may fail until this is corrected`. À renseigner impérativement avant tout build EAS / TestFlight.

---

### 6.2 P1 — Majeurs (Ergonomie quotidienne, Perf longitudinale J90, Confiance écosystème, Régressions `139d6dc`)

#### Entraînement, Planning & Statistiques

1. **[P1-01] Régression `139d6dc` : sélection des presets de repos & durée par défaut supprimée de l'UI + ignorée par `completeSet`**
   - _Fichiers & lignes_ : `src/services/restTimer.ts:6` (`restPresets` orphelin), `src/services/training.ts:69-80, 394-395` (`saveDefaultRestSeconds` jamais appelé ; `item.restSeconds ?? exercise.defaultRestSeconds` ignore `readRestSettings`), `src/features/training/RestTimerControls.tsx:119-223`, `app/preferences.tsx:198-206`, `src/data/catalog.ts:138,189`.
   - _Impact & solution_ : Repos auto figé à `90 s` (~100 taps `+15s`/semaine). Restaurer les presets 1-tap dans la barre de repos, exposer le réglage défaut dans Préférences et faire lire `readRestSettings()` dans `completeSet`.

2. **[P1-02] Régression `139d6dc` : suppression complète du Calculateur de disques (`PlateCalculator`)**
   - _Fichiers & lignes_ : `git show --stat 139d6dc` : `src/features/calculators/PlateCalculator.tsx` (-622 lignes) et `plates.ts` (-145 lignes) supprimés sans remplaçant.
   - _Impact & solution_ : Plus aucun calculateur de charge à la barre (102,5 kg, 137,5 kg…) en séance ni dans `WarmupCalculator`. Restaurer un composant `PlateCalculator` compact au style Orbit, accessible depuis la saisie poids et l'échauffement.

3. **[P1-03] Recherche & libellés d'exercices cassés en FR dans `WorkoutStatistics` et les PRs d'Historique**
   - _Fichiers & lignes_ : `src/features/statistics/WorkoutStatistics.tsx:75-79, 214, 250, 293`, `src/features/training/PerformanceView.tsx:96-98` (utilisé par `HistoryWorkout.tsx:247-250`), vs `ProvisionalRecords:196`.
   - _Impact & solution_ : Filtrage et affichage sur `e.name` (anglais canonique `Barbell Bench Press`) → taper _« Développé couché »_ renvoie 0 résultat. Utiliser `exerciseDisplayName(e, locale)` partout (recherche et affichage).

4. **[P1-04] Sur iPhone 375px + RPE/RIR activé, la colonne `PRÉC.` casse et saute sous chaque ligne**
   - _Fichiers & lignes_ : `src/components/ui.tsx:229-241` (`Page` 36px + `Card` 32px = 68px → `gridWidth = 307px` sur 375px), `src/features/training/ActiveWorkout.tsx:314, 485-487` (`gridWidth >= (effort === 'OFF' ? 264 : 310)` → `307 < 310` ⇒ `showPrevious = false` + `gridWidth` initialisé à `0`), `src/features/training/SetRow.tsx:372`.
   - _Impact & solution_ : Doublement de hauteur de chaque ligne + flash au premier `onLayout`. Compacter les marges de grille sur `<390px`, abaisser le seuil à `295` et estimer la largeur initiale via `useWindowDimensions()`.

5. **[P1-05] Perte du `PRÉC.` dès qu'une série change de type (`FAILURE` / `DROP_SET` / `BACKOFF`) ou si une série antérieure a été sautée**
   - _Fichiers & lignes_ : `src/features/training/performance.ts:92-97` (filtre strict `s.type === set.type` et indexe `priorSets[ordinal]` avant de filtrer `s.completedAt`).
   - _Impact & solution_ : Passer sa 4e série en `FAILURE` fait disparaître le repère de surcharge progressive (`—`). Filtrer `completedAt` d'abord et traiter `WORKING`/`FAILURE` (ou fallback par ordinal de série de travail) dans la même continuité.

6. **[P1-06] Navigation Calendrier Historique désynchronisée de la liste sous-jacente**
   - _Fichiers & lignes_ : `src/features/history/HistoryBrowser.tsx:213-225` (`onMonth` met à jour `month` mais ne filtre pas `workouts` quand `filter === 'ALL'` et `day === null`).
   - _Impact & solution_ : Reculer en octobre continue d'afficher décembre en dessous. Filtrer la liste sur le mois affiché (avec chip _« Tout l'historique »_ explicite).

7. **[P1-07] Planning quotidien `139d6dc` : aucun « programme actif » + `repeatWorkout` casse le badge « Fait »**
   - _Fichiers & lignes_ : `src/services/programs.ts:100-118` (`writeDay` écrit sur une semaine globale Mon–Sun partagée entre tous les programmes), `src/services/workoutTemplates.ts:146` (`fromWorkout` met `routineId: null`), `src/features/today/ConnectedTodayView.tsx:235-241`.
   - _Impact & solution_ : Créer _PPL_ à côté d'_Upper/Lower_ produit un planning hybride involontaire, et répéter une séance depuis l'Historique laisse la routine du jour marquée « non faite ». Introduire un `activeProgramId` unique et propager `routineId` dans `fromWorkout`.

8. **[P1-08] Statistiques d'entraînement & Carte musculaire quasi introuvables (enterrées dans `•••`)**
   - _Fichiers & lignes_ : `src/features/history/HistoryScreen.tsx:122-198`, `src/features/progress/ProgressOverview.tsx:237-243`.
   - _Impact & solution_ : Aucun accès direct depuis l'onglet _Progrès_. Ajouter des cartes/onglets dédiés _Force & Volume_ et _Carte musculaire_ dans _Progrès_.

#### Nutrition FR & Planification / Courses

9. **[P1-09] Planificateur repas sur 12 semaines : « Jour de la marmotte » (même menu S1→S12) + bouton placebo « Utiliser dans le plan »**
   - _Fichiers & lignes_ : `src/services/mealPlanner.ts:571,843-933` (tri déterministe par `id`, `usageCounts` vierge, ignore plans précédents & `pantry_items`), `src/features/planning/ConnectedPlanningView.tsx:368-379` (`handleUseRecipeInPlan`), `src/data/recipeLibrary.ts`, `src/data/recipeCatalogExtended.ts`.
   - _Impact & solution_ : 12 semaines identiques et bouton _« Utiliser dans le plan »_ qui n'insère rien. Pénaliser les recettes des 2–3 dernières semaines, pondérer par `pantry_items`, et ouvrir un sélecteur jour/repas réel sur `handleUseRecipeInPlan`.

10. **[P1-10] Liste de courses & Garde-manger cassés en français : ingrédients 100 % anglais + soustraction garde-manger inopérante + TheMealDB EN uniquement**
    - _Fichiers & lignes_ : `src/data/recipeLibrary.ts:141-200`, `src/data/recipeCatalogExtended.ts`, `src/services/groceryList.ts:679-748` (`pantryPool.get(key)`), `src/services/externalRecipeDb.ts:21,220-249,385,518`.
    - _Impact & solution_ : Liste FR en franglais (`Céréales : Rolled oats — 490 g`), garde-manger FR (`Flocons d'avoine`) jamais déduit, TheMealDB retourne 0 sur `poulet`/`saumon` (force `totalServings = 2` et macros approximées). Traduire/normaliser le lexique d'ingrédients en FR canonique partagé avec `pantry_items` et signaler clairement la source externe.

11. **[P1-11] Incohérence budget calorique & Net Carbs : `activity_entries` ignorées par l'objectif du jour + `NET_CARBS` muet dans le Journal**
    - _Fichiers & lignes_ : `src/services/nutritionGoals.ts:428-457` (`resolveDailyNutritionGoal` ignore `activity_entries`, contrairement à `src/services/dailyAggregates.ts:153-160`), `src/features/nutrition/DiaryView.tsx:743-751`, `src/features/nutrition/ConnectedDiaryView.tsx:1855-1865`, `src/features/nutrition/goals.ts:885` (`computeDisplayedCarbs` jamais appelé).
    - _Impact & solution_ : 45 min de running (~400 kcal) ne créditent jamais le budget calorique, et l'option `Glucides nets` ne change rien visuellement. Inclure `activity_entries` (avec déduplication `workout`), afficher `Base + Activité` et brancher `computeDisplayedCarbs()` sur `NutritionSummary`.

12. **[P1-12] Smart Logging Photo & Voix inopérants en prod + fuite de fichiers images temporaires + recherche catalogue sans `country: 'fr'`**
    - _Fichiers & lignes_ : `src/services/bootstrap.ts:395-398` (aucun `mealVisionProvider`, `speechProvider` ni `tempImageFileCleaner`), `src/features/nutrition/ConnectedDiaryView.tsx:1635-1643` (`'local://voice-capture-unconfigured'`), `src/providers/smartLogging.ts:595-599`.
    - _Impact & solution_ : Scan photo toujours en `CONFIG_REQUIRED`, voix factice, fichiers temp jamais supprimés du disque, fallback texte sans `country: 'fr'`. Câbler un `tempImageFileCleaner` natif, passer `country: 'fr'`, et masquer les entrées Photo/Voix tant qu'aucun provider n'est configuré.

13. **[P1-13] Recherche alimentaire française (`139d6dc`) : 5 faiblesses vérifiées empiriquement**
    - _Fichiers & lignes_ : `src/features/nutrition/ConnectedDiaryView.tsx:1277-1286` (oubli `country: 'fr'` dans `handleSearchCatalogForPicker`), `src/features/nutrition/providers/matching.ts:24,80-124` (0 tolérance typo), `src/features/nutrition/FoodSearch.tsx:329` (`autoCorrect={false}`), `src/features/nutrition/providers/frProducts.ts:27-48`, `src/data/ciqual.ts:55-64`, `src/features/nutrition/providers/internal.ts:171,237,273,436,618`.
    - _Constats mesurés_ : (1) `off-fr.json` absent lors de la création de recettes/repas ; (2) `jamon blanc` / `yagourt` / `frommage blanc` → **0 résultat** ; (3) 0 portion ménagère sur OFF-FR & Ciqual ; (4) 0 parsing quantité+unité (`1 yaourt` → `1/2 écrémé`/`1kg`, `2 tranches pain complet` → `x12 tranches`, `1 cuillere a soupe` → 0) ; (5) `oeuf` classe `Oeuf (Intermarché)` (score 2300, 100g) avant `Oeuf entier` (`50 g`, score 1874, alias pluriel `'Oeufs'`), `pomme` place `Pomme (Carrefour)` à **352 kcal/100 g** dans le top 3, et le catalogue starter manque d'accents (`Jambon blanc degraisse`, `Steak hache`, `Pates completes cuites`).
    - _Solution précise_ : Propager `country: 'fr'`, ajouter tolérance Levenshtein 1–2 chars + parsing préfixe quantité/unité, injecter des portions ménagères par catégorie, ajouter l'alias singulier `'oeuf'`, filtrer les anomalies caloriques OFF-FR et corriger les accents starter.

#### Santé, Streaks, Wearables & Social

14. **[P1-14] Streaks d'entraînement brisés par tout jour de repos (`current=0, longest=2` pour 50 séances / 13 sem.) + absents de Today** _(fusion `#252` + `#254`)_
    - _Fichiers & lignes_ : `src/features/progress/overview.ts:67-121, 190-226`, `src/features/statistics/model.ts:176-187`, `src/features/today/ConnectedTodayView.tsx:140-219`, `app/(tabs)/index.tsx:228-232`.
    - _Impact & solution_ : `computeStreakFromDates` exige `diff === 1` jour calendaire consécutif, donnant `currentDays = 0` sur un programme 4j/semaine parfait (vs `13 semaines` dans `buildStatistics`). Aligner la streak entraînement sur l'objectif hebdomadaire avec gel automatique des jours de repos et l'exposer sur Today.

15. **[P1-15] Recherche globale : perte totale des paramètres au tap, mauvais routage et scan complet JS**
    - _Fichiers & lignes_ : `app/(tabs)/index.tsx:136-152`, `src/services/globalSearch.ts:216-516` (`L430` : `titleEn` même en FR ; 7 tables scannées via `repo.list` toutes les 200 ms ; `RECIPES`/`MEAL_PLANS` → `/plan`, `WORKOUTS` → `/train`, `frProducts`/`off-fr.json` absents).
    - _Impact & solution_ : Taper un résultat atterrit sur un onglet générique vide. Transmettre les `params`, corriger les routes (`/history`, `/meal-plan`), afficher `titleFr`, inclure `frProducts` et indexer via SQLite FTS5.

16. **[P1-16] Intégrations Santé & Wearables (`139d6dc`) : statut faux Watch/Wear OS, Android ≤ 13 exclu, Garmin DEV-only, pas d'import séances/calories réelles**
    - _Fichiers & lignes_ : `src/features/platform/ConnectedEcosystemView.tsx:142-155` (`APPLE_WATCH`/`WEAR_OS` dérivés d'adapters non configurés → toujours _« Indisponible »_), `modules/orbit-steps/android/.../OrbitStepsModule.kt:75-80` (bloque API < 34), `src/services/garminSync.ts:17-29` (`supportsPersonalGarmin()` = `false` en prod), `src/providers/healthIntegration.ts:138-259, 654` (`baseCalories = 2000` codé en dur, workouts/calories en stubs), `src/features/health/activity.ts:178, 195-215` (pas manuels écrasés à 0 ; `externalEventId` divergent `orbit:steps:...` vs `apple_health:steps:...`), `src/services/phoneStepSync.ts:163-164` (fenêtre 7j → jours 8–10 d'un voyage perdus).
    - _Solution précise_ : Dériver le statut Watch/Wear OS du bridge compagnon réel, supporter Health Connect SDK Jetpack Android 9–13, étendre la fenêtre pas à 30j, unifier `externalEventId` et ne pas écraser une saisie manuelle par `0`.

17. **[P1-17] Régression visuelle Orbit sur Watch & Widgets + vidage total à minuit + dump SQLite complet permanent**
    - _Fichiers & lignes_ : `targets/_shared/CompanionDisplay.swift:20-22, 30, 41, 71`, `modules/gymtrack-companions/android/.../GymWidget.kt:47-49`, `wear/.../DashboardActivity.java:78-79, 145-148`, `src/features/platform/CompanionSync.tsx:24, 52-55, 92-99`, `src/services/wearablesWidgets.ts:183-200, 320-342`.
    - _Impact & solution_ : Watch/Widgets restés en Minéral (`#F5F4F0`/`#285B5F`/`#222B2B`/`InstrumentSans`), réinitialisés à `— Ouvrir Orbit` à 00h01 (effaçant le streak), et chaque invalidation React Query relit 4 tables entières (dont 924 exos). Migrer en palette Orbit, conserver le streak + état « Hier » après minuit, et ne régénérer le snapshot compagnon que sur les mutations pertinentes (debounced).

18. **[P1-18] Notifications : bus jamais branché, heures silencieuses en UTC, pas de filtrage des bloqués, pas de deep-link**
    - _Fichiers & lignes_ : `src/services/bootstrap.ts` (`wireEventBus` jamais appelé), `src/services/notifications.ts:111` (`getUTCHours()` → +1h/+2h décalé à Paris), `L518-535` (textes PR/streak en anglais), `src/features/social/ConnectedSocialView.tsx:235-237` (sans `blockedIds`), `src/features/social/NotificationsView.tsx:37-39, 263-267` (horodatages UTC bruts, tap inactif).
    - _Solution précise_ : Appeler `wireEventBus` au bootstrap, évaluer les heures silencieuses et l'affichage en heure locale, localiser FR/EN, filtrer `blockedIds` et router chaque tap vers sa cible.

#### Sync, Auth, RGPD, Perf J90 & Bundles/Web

19. **[P1-19] Compte « Appareil uniquement » (`bcryptjs`, `139d6dc`) : cul-de-sac sans récupération ni migration vers Cloud + OAuth Apple/Google cassé**
    - _Fichiers & lignes_ : `src/providers/deviceAuth.ts:153-155` (oubli mot de passe = verrouillage définitif), `src/features/auth/guestDatabase.ts:22` (migration lit uniquement `gymtrack.db`, jamais `gymtrack-<deviceAccountId>.db`), `src/features/auth/ConnectedAccountView.tsx:321-328`, `src/providers/supabaseAuth.ts:670-673` (OAuth appelé sans `idToken` → `CONFIG_REQUIRED`).
    - _Solution précise_ : Permettre la migration de `gymtrack-<deviceAccountId>.db` vers un compte cloud, offrir une récupération/réinitialisation biométrique locale, et câbler le flux `idToken` natif Apple/Google (ou masquer les boutons OAuth non câblés).

20. **[P1-20] Export/Import RGPD sur 3 mois : JSON incomplet + import mobile inutilisable & destructif + dates CSV UTC**
    - _Fichiers & lignes_ : `src/services/dataExport.ts:70-102, 276` (omet `local_settings`, préférences notifs/eau, historique recherche, photos/avatar ; `exportWorkoutsCsv` coupe `startedAt.slice(0,10)` en UTC), `src/features/privacy/ExportImportView.tsx:612-614, 667-678` (aperçu HTML brut ; import mobile par copier-coller de 1–2 Mo dans `TextInput`), `src/features/platform/ConnectedEcosystemView.tsx:316-331` (import JSON ignore routines, programmes, poids, mesures, eau, pas, objectifs, recettes).
    - _Solution précise_ : Ajouter `expo-document-picker` sur mobile, restaurer 100 % des domaines à l'import, basculer les dates CSV en heure locale et rendre l'aperçu HTML dans une WebView ou résumé natif.

21. **[P1-21] Sécurité & exploitation Admin Web (`web/server.ts`)**
    - _Fichiers & lignes_ : `web/server.ts:256-261` (`Secure` repose sur `x-forwarded-proto`), `L288-291` (cookie accepte le token brut en plus du HMAC), `L914-920` (un seul `actorId` statique + 1 seul `authToken` partagé ruinant l'imputabilité d'audit), `L923-980` (0 rate-limit `/api/auth/session`, 0 CSRF `/api/auth/logout`), `L1048-1130` (`/api/health` et `/assets/gymtrack.js` exposés avant auth), `L1334-1450` (compare `pathname` au lieu de `normalizedPath` → slash final = `405`).
    - _Solution précise_ : Authentification individuelle par administrateur, rejet du token brut en cookie, rate-limiting login + protection CSRF logout, comparaison sur `normalizedPath` et politique claire sur les endpoints publics.

22. **[P1-22] Contradiction Abonnements / Feature Flags + bug webhook RevenueCat**
    - _Fichiers & lignes_ : `src/providers/billing.ts:65-109`, `src/features/subscriptions/SubscriptionView.tsx:320-352, 469-554`, `supabase/functions/billing-webhook/index.ts:156-163`.
    - _Impact & solution_ : `isFeatureEnabled` n'est appelé nulle part (l'écran Abonnement dit _« Désactivé (PRO requis) »_ sur des fonctions accessibles gratuitement), et le webhook mappe `REVENUECAT` en dur sur `APP_STORE` même pour Android Play Store. Harmoniser les feature flags avec l'UI et lire `store` depuis le payload RevenueCat.

23. **[P1-23] Explosion `sync_queue` (8 705 ops / 5,85 Mo à J90, DB 25 Mo) sans compaction ni garde-fou local** _(QA `#254`)_
    - _Fichiers & lignes_ : `src/repositories/entities.ts:77-90`, `src/services/training.ts:412`, `src/services/exerciseCatalog.ts:54`.
    - _Impact & solution_ : Amplification **×23** sur `workouts` (`restEndsAt` enfile une op à chaque série), **×3** sur `workout_sets` et **924 ops** catalogue dès J0. Coalescer les `UPSERT` par `(entity_type, entity_id)` dans `sync_queue`, sortir `restEndsAt` de la sync cloud (état éphémère local), et ne pas enfiler le catalogue statique.

24. **[P1-24] Dégradation O(N²) en écriture entraînement (×3,03 dès J90 : 62,87 → 190,54 ms)** _(QA `#254`)_
    - _Fichiers & lignes_ : `src/services/training.ts:167, 197, 403-407` (`appendExercise`, `newSet`, `completeSet` superset).
    - _Impact & solution_ : Appellent `repo.list('workout_sets' / 'workout_exercises')` complet alors que les index SQL v19 par `workout_id` / `workout_exercise_id` existent déjà. Passer sur des requêtes filtrées SQL (`WHERE workout_id = ?`) pour obtenir du O(1) constant sur 12+ mois.

25. **[P1-25] Poids du bundle mobile proche des plafonds stores & OTA (82,76 Mo Metro / marge 7,2 Mo)** _(QA `#254`)_
    - _Fichiers & lignes_ : `scripts/mobile-size.mjs`, `assets/orbit-training/` (924 MP4 = 48,52 Mo + 1 894 JPG = 16,05 Mo), `src/data/` (`off-fr.json` 3,98 Mo gonflant `.hbc` à 16,00 Mo).
    - _Impact & solution_ : Avec ~35–55 Mo natifs, le binaire atteint **~120–145 Mo** (limite Play Store base AAB 150 Mo) et pénalise `expo-updates` (2 809 assets). Déplacer `off-fr.json` / `ciqual2025.json` en asset SQLite/JSON chargé à la demande (hors `.hbc`) et évaluer le téléchargement CDN + cache local (ou pack Play Asset Delivery / ODR iOS) pour les 924 MP4.

26. **[P1-26] Crash concurrence SQLite `web:companion` + `web:admin` (`database is locked`)** _(QA `#254`)_
    - _Fichiers & lignes_ : `web/server.ts:392-394` (`openNodeSqlite` omet `PRAGMA busy_timeout = 5000;`).
    - _Impact & solution_ : Lancer les deux serveurs sur `./gymtrack-demo.sqlite` crashe `web:admin` en `ERR_SQLITE_ERROR: database is locked`. Ajouter `PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;` à l'ouverture.

---

### 6.3 P2 — Optimisations (Cohérence Orbit, Qualité de vie, Hygiène Repo/DB)

#### Entraînement & Interface Orbit

1. **[P2-01] Aucun debounce dans `RoutineEditor`, `RoutineExerciseEditor` (`debounceMs={0}`) et `ProgramEditor`** (`RoutineEditor.tsx:144-162`, `RoutineExerciseEditor.tsx:123-151,185`, `ProgramEditor.tsx:82-96`) : écriture SQLite + blocage `pending = true` + invalidation de 4 queries à chaque frappe.
2. **[P2-02] `training.state()` recharge 5 tables complètes + recalcule `buildPerformance` à chaque coche de série** (`src/services/training.ts:27-55`, `ActiveWorkout.tsx:41`, `useSetEdits.ts:35-44`) : 1 440 séries + 924 exos relus à chaque `completeSet`/`addSet`.
3. **[P2-03] Incréments rapides `-2,5 / +2,5 kg` désactivés en séance** (`SetTargetFields.tsx:610-662`, `SetRow.tsx:231` : `showWeightSteps={false}`).
4. **[P2-04] Créer un exercice perso en séance ne l'ajoute pas à la séance** (`ExercisePicker.tsx:53-67, 237` ouvre `ExerciseDetails` sans prop `onAdd`).
5. **[P2-05] Synchronisation `MuscleMap` ↔ champ recherche cassée** (`MuscleStatistics.tsx:162-178` ne passe pas `selectedMuscle` → le muscle reste surligné après effacement).
6. **[P2-06] Graphiques `WeeklyChart` non interactifs et tronqués à 12 barres sur `3M`** (`WeeklyChart.tsx:39, 138-153` : semaine 1 coupée en page 2, barres non tappables, échelle forcée à 0 écrasant une progression 1RM).
7. **[P2-07] Écrans entraînement hors charte Orbit, flash Dark mode & code mort onboarding** (`WorkoutStatistics.tsx`, `MuscleStatistics.tsx`, `PerformanceView.tsx:92-102`, `GroupEditor.tsx`, `WarmupCalculator.tsx`, `ExercisePhoto.tsx:82` `#e4edff`, `ExerciseDemo.tsx:137` `#e4ecff`, `app/(tabs)/train.tsx:17` `<ThemeOverride mode="dark">`, `HistoryWorkout.tsx:246` carte _« Aucun média »_ systématique, `WorkoutMedia.tsx:35` `ExerciseMedia` mort, `OnboardingFlow.tsx:1222-1252` `availableEquipment` inutilisé).

#### Nutrition, Planification & Progression

8. **[P2-08] Multi-ajout impossible dans `FoodSearch` / `FoodDetails`** (`DiaryView.tsx:486-490, 536-540` appelle `exitSearch()` après chaque ajout → ~1 440 réouvertures sur 90j).
9. **[P2-09] « Même que la veille » caché sur créneau repas vide** (`DiaryView.tsx:1015-1019, 1062-1074, 1226-1236`).
10. **[P2-10] Hydratation (`WaterCard`) & Activité (`ActivityView`) verrouillées sur Aujourd'hui** (`ConnectedProgressView.tsx:96, 533-555`).
11. **[P2-11] Performance & périmètre faussé de `ConnectedProgressView` sur 90j** (`ConnectedProgressView.tsx:108-168` : 11 requêtes complètes dont 1 000+ entrées journal à chaque verre d'eau + `buildFoodGroupInsights` ignore la fenêtre `7D / 30D / 90D`).
12. **[P2-12] Ergonomie supermarché à une main & boucle Courses ↔ Garde-manger incomplète** (`GroceryListView.tsx:458-488, 580-600`, `groceryList.ts:871-898`, `ConnectedPlanningView.tsx:486` : bouton supprimer `36×36` sans confirmation/Undo, cochés non déplacés en bas, doublons manuels non fusionnés, 12 listes empilées sans bouton supprimer, pas de transfert achats → garde-manger).
13. **[P2-13] Photos de progression : poids non pré-rempli + zéro protection vie privée** (`ConnectedProgressView.tsx:455, 562-570`, `ProgressPhotosView.tsx`, `photoNative.ts:139` : EXIF bien strippés, mais `latestWeightKg` non transmis → « Poids non renseigné » dans Avant/Après, et aucun floutage / verrouillage FaceID/PIN).

#### Écosystème, Today, Social & Web

14. **[P2-14] Double en-tête + double bouton Fermer sur 3 modales Today + état non réinitialisé à l'annulation** (`app/(tabs)/index.tsx:156-254`, `HomePersonalizationSheet.tsx:49-57` : `GlobalSearchModal`, `HomePersonalizationSheet`, `ShareCardModal` encapsulés dans `<Sheet>`).
15. **[P2-15] Carte de partage Today exportée en `.svg` + thème clair forcé** (`src/features/platform/shareCardFile.ts:8-15`, `src/services/personalization.ts:535-575` : rejetée par Instagram Stories / Apple Photos, `palettes.light` en Dark mode).
16. **[P2-16] Incohérence `dayType` sur Today** (`src/features/today/TodayDashboard.tsx:717-722` : affiche « Jour d'entraînement » même si le budget calorique calculé est en mode `REST`).
17. **[P2-17] Saisie d'expiration brute ISO dans `DiarySharingView` + sélection impossible de la permission cible** (`src/features/social/DiarySharingView.tsx:83, 98, 507-512`).
18. **[P2-18] Perf à l'ouverture de la cloche Notifications au Mois 3** (`src/features/social/ConnectedSocialView.tsx:238-247, 289-296, 399-408` : recharge séances/séries/924 exos + recalcule tous les PRs + N+1 requêtes commentaires).
19. **[P2-19] Bloc Garmin affiché dans `PhoneStepsRow` aux utilisateurs sans Garmin** (`src/features/integrations/PhoneStepsRow.tsx:67-72, 172-188`).
20. **[P2-20] Web Companion & Admin : finitions UX & impression** (`web/browser.tsx:421-435` double chargement SSR + `/api/snapshot` + `createRoot`, `web/server.ts:640` `todayUtc`, `web/companion/render.ts:320-325` vs `web/mineralCss.ts:46` fond `#09132D` à l'impression Dark Mode, pas de sélecteur de période sur `/reports`, `web/admin/AdminWebApp.tsx` sans dark mode).
21. **[P2-21] `ConflictResolver` cryptique pour un non-développeur** (`src/features/sync/ConflictResolver.tsx:130-183` : expose noms SQL `food_diary_entries`, UUIDs et JSON brut).
22. **[P2-22] Route morte profil invité + `nowDate` UTC dans l'onboarding** (`app/(tabs)/profile.tsx:169-182` pointe vers `/account/login` bloqué par `app/_layout.tsx:44-53` ; `ConnectedAccountView.tsx:529` utilise `now().slice(0,10)` UTC).

#### Hygiène DB, Perf J90 & Repo (`#254`)

23. **[P2-23] Double lecture & double validation Zod dans `buildProgressOverview` (73,01 ms à J90, ×28,3)** (`src/features/progress/overview.ts:342-370` : appelle `computeUserStreaks()` en parallèle de ses propres `repo.list()`, relisant 2× 4 tables).
24. **[P2-24] `getDateRangeCalendarSummary` limité en dur à 31j** (`src/services/nutritionCore.ts:125`, `src/services/nutritionDiary.ts:354` → lève `INVALID_DATE_RANGE` sur une grille 42j ou 90j).
25. **[P2-25] Export RGPD JSON à 7,14 Mo dès J90** (`src/services/dataExport.ts:70-102` : embarque les 924 exos statiques + 1 080 `foodSnapshot` complets + indentation 2 espaces).
26. **[P2-26] 206,83 Mo de binaires morts/design dans Git** : `assets/exercises/` (34,01 Mo, 1 718 fichiers + `src/data/exercisePhotos.ts` mort) + `Maquettes/` (172,82 Mo, 157 fichiers).
27. **[P2-27] Purge manquante de `local_settings` (1 324 reçus / 213,7 Ko à J90) + `USE TEMP B-TREE`** sur `repo.list()` et `sync_queue` (`ORDER BY created_at` non couvert par `sync_pending`).
28. **[P2-28] Fragilité de l'upgrade catalogue par index `ids.length`** (`src/services/exerciseCatalog.ts:31` : suppose que l'ordre des 924 items ne changera jamais entre versions ; passer sur un set de clés canoniques).

---

### 6.4 P3 — Souhaits Utilisateurs (Mois 2–3) & Mineurs QA

#### Souhaits utilisateurs consolidés (Lucas, Camille, Mehdi & Sarah)

1. **[P3-01] Pondération paramétrable (0,5×) du volume secondaire en mode Combiné** (`src/features/statistics/muscles.ts:90-97` actuellement à 100 %, surestimant triceps/delts antérieurs).
2. **[P3-02] Bannière flottante de séance réduite informative** (`app/(tabs)/_layout.tsx:32-85` : afficher chrono écoulé + décompte du repos en cours).
3. **[P3-03] Signal sonore / chime de fin de repos en premier plan** (`RestTimer.tsx:78`, `restTimer.ts:25` : uniquement haptique aujourd'hui).
4. **[P3-04] Mode invité/offline à l'entrée même quand le cloud est configuré** (`app/welcome.tsx:134-175`, `app/account/[mode].tsx:451`).
5. **[P3-05] Boucle d'entraînement pro en séance** : onglet _« Historique & PRs »_ dans `ExerciseDetails` (`L105-136`), bouton _« Remplacer l'exercice »_ (`ActiveWorkout.tsx:489-568`), proposition _« Mettre à jour la routine »_ et gestion active des séries non cochées dans `WorkoutSummary` (`WorkoutSummaryMetrics.tsx:169-184`).
6. **[P3-06] Planification muscu avancée & recherche Historique** : programmes en rotation (PPL indépendant du jour fixe), gestion multi-semaines / déload, bouton _« Décaler le planning »_ (`WeeklyPlan.tsx`), et filtrage par exercice ou titre dans `HistoryBrowser.tsx`.
7. **[P3-07] Modifier un aliment personnalisé depuis `Mes aliments`** (`FoodCreator` supporte déjà `initialFood`, à exposer depuis `FoodSearch` / `FoodDetails`).
8. **[P3-08] Graphe d'évolution des mensurations** (`src/features/progress/BodyMetricsView.tsx:625-718` : courbe + delta Mois 1 → Mois 3 pour taille/hanches).
9. **[P3-09] Adhérence calorique 7j/30j + suggestion d'ajustement TDEE (type MacroFactor)** croisant la tendance poids `WeightChart` et la moyenne calorique réelle.
10. **[P3-10] Liste de courses partagée/collaborative ou export checklist structuré** (au-delà du `.txt` statique).
11. **[P3-11] Actions rapides interactives sur Apple Watch / Wear OS** (cocher une série, lancer/ajuster le repos, +250 ml d'eau depuis le poignet).
12. **[P3-12] Streaks intelligents avec gel manuel/automatique sur jours de repos & vacances** (au-delà du correctif P1-14).
13. **[P3-13] Édition de routines, programmes et bilans mensuels/trimestriels avec graphiques dans le Web Companion** connecté Supabase.
14. **[P3-14] Invitation binôme simple (lien / QR / `@pseudo`)** pour partager séances, routines et repas sans jamais manipuler d'UUID.

#### Mineurs QA / CI (`#254`)

15. **[P3-15] 8 vulnérabilités `npm audit` `moderate`** (dépendances transitives dev/build : `glob`, `minimatch`, `css-what`/`css-select`).
16. **[P3-16] `web:admin` `GET /health` renvoie `403` sans auth** (contrairement à `web:companion` `200`, gênant pour les probes d'exploitation).
17. **[P3-17] Warning stderr Vitest dans `tests/train-hub.test.tsx`** (`Functions are not valid as a React child` sur `<Pressable>{children}</Pressable>`).

---

## 7. Plan d'Action Post-Bêta en 4 Vagues

```mermaid
flowchart LR
  V1["Vague 1 - Urgence Beta P0\nModules orphelins, Edit/Del seance,\nFix ml x2, Sync/924 exos, RGPD"]
  V2["Vague 2 - Retention Quotidienne P1\nMulti-ajout, Copier hier, Portions FR,\nPresets repos, PlateCalc, Streak hebdo"]
  V3["Vague 3 - Tenue 3-12 mois P1/P2\nCompaction sync_queue, Fix O(N2),\nBundles 82 Mo, Busy timeout, Orbit Watch"]
  V4["Vague 4 - Fidelisation P2/P3\nHistorique ExerciseDetails, Rotation PPL,\nPlan non repetitif FR, TDEE, Watch/Web"]
  GO["Ouverture Beta Publique\nCible retention J90 > 7,5/10"]

  V1 --> V2 --> V3 --> GO
  V3 --> V4
```

### Vague 1 — Urgence Bêta (P0 Bloquants — Prérequis strict avant bêta publique)

- **Débloquer la rétention Mois 2 & les 6 modules orphelins (`139d6dc`)** : rétablir le menu _Outils du journal_ (`GoalSettings`, `SavedMeals/Recipes`, `/meal-plan`, `Analytics`, `Sharing`), synchroniser `Profil` ↔ `nutrition_goals`, monter `FastingCard` & suivi GLP-1 opt-in, et corriger le routage `GlobalSearchModal` (`RECIPES`/`MEAL_PLANS` → `/meal-plan`).
- **Intégrité des données entraînement & nutrition** : activer l'édition et la suppression des séances terminées avec recalcul PRs/agrégats (**P0-01**), et corriger le calcul calorique `ml` / `grams === null` (**P0-04**).
- **Fiabilité multi-appareils & sync cloud** : supprimer la duplication des 924 exercices / repas / mesures via UUIDs déterministes ou catalogue non syncé + pull initial avant seeding (**P0-05**), activer la sync auto + invalidation complète des caches UI (**P0-06**), débloquer la file FIFO et ajouter la reprise `MAX_RETRIES_EXCEEDED` (**P0-08**).
- **RGPD, Social & Web honnêtes** : purger App Group Watch/Widgets + `.db` + clés `orbit.steps.*` et tolérer les `404` Storage dans `account-delete` (**P0-10**) ; statuer pour la bêta entre câblage backend ou masquage honnête des onglets Social cross-users (**P0-07**) et du Web Companion (**P0-09**) ; renseigner `ios.appleTeamId`.

### Vague 2 — Rétention Quotidienne (P1 UX — Éliminer les frictions J7→J45)

- **Nutrition FR fluide** : multi-ajout sans fermeture dans `FoodSearch` (**P2-08**), pill inline 1-tap `↻ Copier hier` sur créneau vide (**P2-09**), portions ménagères + tolérance typo Levenshtein + `country: 'fr'` en Recettes/Repas + nettoyage ranking/accents (**P1-13**), inclusion de `activity_entries` dans `resolveDailyNutritionGoal` + branchement `NET_CARBS` (**P1-11**).
- **Entraînement à une main** : restaurer les presets de repos 1-tap & durée par défaut (**P1-01**), réintégrer `PlateCalculator` (**P1-02**), corriger les libellés FR dans `WorkoutStatistics`/PRs (**P1-03**), fixer le saut `PRÉC.` sur iPhone 375px + RPE (**P1-04**) et la continuité `PRÉC.` sur `FAILURE`/`DROP_SET` (**P1-05**), ajouter _« Remplacer l'exercice »_ et _« Mettre à jour la routine »_, exposer _Séance du jour_ dans `TrainingHome` et les stats hors de `•••` (**P1-08**).
- **Confiance & régularité** : remplacer le streak journalier punitif par une régularité hebdomadaire respectant les jours de repos (**P1-14**), câbler `params`/routes de `GlobalSearchModal` (**P1-15**), brancher `wireEventBus` + heures silencieuses locales (**P1-18**), et corriger le calendrier Historique (**P1-06**) + `activeProgramId` (**P1-07**).

### Vague 3 — Tenue 3–12 Mois, Poids & Écosystème (P1/P2 Perf, Taille, Sécurité & Orbit)

- **Performance SQLite & Sync à l'échelle** : coalescer/dédupliquer `sync_queue` et exclure `restEndsAt` + catalogue statique (**P1-23**, visant <1 000 ops à J90 au lieu de 8 705), éliminer le O(N²) de `TrainingService` via filtres SQL indexés (**P1-24**), supprimer la double lecture dans `buildProgressOverview` (**P2-23**), scinder les requêtes `ConnectedProgressView` (**P2-11**), purger `local_settings` + ajouter les index composites manquants (**P2-27**), lever la limite 31j de `getDateRangeCalendarSummary` (**P2-24**), et compacter l'export RGPD JSON (**P2-25**).
- **Poids Repo & Bundles Stores** : supprimer `assets/exercises/` mort (**34,01 Mo**) et sortir `Maquettes/` (**172,82 Mo**) hors Git (**P2-26**), sortir les JSON FR du `.hbc` (16 Mo) et définir une stratégie CDN/ODR/Play Asset Delivery pour les **924 MP4 (48,52 Mo)** afin de sécuriser la marge stores (**P1-25**).
- **Serveurs Web, Auth, Santé & Harmonisation Orbit** : ajouter `PRAGMA busy_timeout = 5000` dans `web/server.ts` (**P1-26**), durcir Admin Web (**P1-21**), aligner Abonnements/Feature Flags + webhook RevenueCat Android (**P1-22**), fixer migration compte local + import RGPD fichier (**P1-19**, **P1-20**), étendre `OrbitSteps` à Android 9–13 + fenêtre 30j + badge Watch réel (**P1-16**), et basculer Apple Watch, Widgets, Share Cards PNG et écrans secondaires sur la charte **Orbit** (**P1-17**, **P2-07**, **P2-15**).

### Vague 4 — Fidélisation Long Terme (P2/P3 — Parité Hevy / MacroFactor / Yazio)

- **Entraînement avancé** : onglet _Historique & PRs_ dans `ExerciseDetails`, programmes en rotation flexible + déload + _« Décaler le planning »_, recherche par exercice dans l'Historique, bannière séance réduite avec chrono/repos, chime fin de repos et pondération secondaire 0,5×.
- **Nutrition & Planification intelligentes** : planificateur repas non répétitif avec mémoire 2–3 semaines + pondération garde-manger + ingrédients des 64 recettes traduits en FR canonique (**P1-09**, **P1-10**), transfert achats cochés → garde-manger (**P2-12**), courbe mensurations (**P3-08**), protection biométrique photos + pré-remplissage `latestWeightKg` (**P2-13**), et adhérence 7j/30j + suggestion TDEE dynamique (**P3-09**).
- **Écosystème étendu** : actions rapides interactives sur Apple Watch / Wear OS (**P3-11**), Web Companion connecté Supabase avec édition routines/programmes et rapports multi-périodes (**P3-13**), et invitation binôme simple par lien / QR / `@pseudo` (**P3-14**).
