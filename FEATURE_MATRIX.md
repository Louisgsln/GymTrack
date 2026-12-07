# Matrice contractuelle GYMTRACK

Source de vérité : [cahier des charges](<Prompt maître — application complète Training + Nutrition type Hevy × MyFitnessPal.md>).

Statuts : NOT_STARTED, IN_PROGRESS, BLOCKED, DONE, TESTED. Un statut global ne certifie jamais des sous-fonctions non implémentées. Tous les critères originaux sont conservés ci-dessous, sans exclusion de périmètre. Les validations détaillées des lots sont dans TESTING.md.

## État initial — 2026-09-05

Dépôt sans code : seul le cahier des charges existe. Aucun package, écran, asset, environnement, test, historique Git ou migration. KEEP : cahier des charges. CREATE : application et infrastructure. Rien à refactorer/supprimer.

## Index

| ID  | Domaine                     | Exigence                                                      | Statut      |
| --- | --------------------------- | ------------------------------------------------------------- | ----------- |
| 0   | Fondations                  | RÈGLE ABSOLUE : PARITÉ FONCTIONNELLE, PAS COPIE PROPRIÉTAIRE  | IN_PROGRESS |
| 1   | Fondations                  | NOM DU PRODUIT                                                | DONE        |
| 2   | Fondations                  | OBJECTIF PRODUIT                                              | IN_PROGRESS |
| 3   | Fondations                  | PRINCIPES NON NÉGOCIABLES                                     | IN_PROGRESS |
| 4   | Fondations                  | STACK MOBILE                                                  | IN_PROGRESS |
| 5   | Fondations                  | STOCKAGE LOCAL                                                | IN_PROGRESS |
| 6   | Fondations                  | BACKEND                                                       | IN_PROGRESS |
| 7   | Fondations                  | ARCHITECTURE DU CODE                                          | IN_PROGRESS |
| 8   | Fondations                  | DESIGN SYSTEM                                                 | IN_PROGRESS |
| 9   | Fondations                  | NAVIGATION                                                    | IN_PROGRESS |
| 10  | Compte et Today             | AUTHENTIFICATION                                              | IN_PROGRESS |
| 11  | Compte et Today             | ONBOARDING GLOBAL                                             | DONE        |
| 12  | Compte et Today             | DASHBOARD TODAY                                               | DONE        |
| 13  | Training                    | MOTEUR D'ENTRAÎNEMENT                                         | IN_PROGRESS |
| 14  | Training                    | DÉMARRAGE WORKOUT                                             | DONE        |
| 15  | Training                    | EXERCISE DATABASE                                             | DONE        |
| 16  | Training                    | MUSCLES                                                       | DONE        |
| 17  | Training                    | ÉQUIPEMENTS                                                   | DONE        |
| 18  | Training                    | EXERCICES PERSONNALISÉS                                       | DONE        |
| 19  | Training                    | EXERCISE PICKER                                               | DONE        |
| 20  | Training                    | SÉRIES                                                        | DONE        |
| 21  | Training                    | TYPES DE SÉRIES                                               | DONE        |
| 22  | Training                    | SET OPERATIONS                                                | DONE        |
| 23  | Training                    | RPE / RIR                                                     | DONE        |
| 24  | Training                    | SUPERSETS                                                     | DONE        |
| 25  | Training                    | REST TIMER                                                    | DONE        |
| 26  | Training                    | NOTES WORKOUT                                                 | DONE        |
| 27  | Training                    | PREVIOUS PERFORMANCE                                          | DONE        |
| 28  | Training                    | PERSONAL RECORDS                                              | DONE        |
| 29  | Training                    | WORKOUT SUMMARY                                               | DONE        |
| 30  | Training                    | ROUTINES                                                      | DONE        |
| 31  | Training                    | DOSSIERS DE ROUTINES                                          | DONE        |
| 32  | Training                    | PROGRAMMES                                                    | DONE        |
| 33  | Training                    | WORKOUT HISTORY                                               | DONE        |
| 34  | Training                    | WORKOUT STATISTICS                                            | DONE        |
| 35  | Training                    | MUSCLE STATISTICS                                             | DONE        |
| 36  | Training                    | PLATE CALCULATOR                                              | DONE        |
| 37  | Training                    | WARMUP CALCULATOR                                             | DONE        |
| 38  | Nutrition                   | DÉBUT DU MODULE NUTRITION                                     | DONE        |
| 39  | Nutrition                   | FOOD DIARY                                                    | DONE        |
| 40  | Nutrition                   | NAVIGATION JOURNAL                                            | DONE        |
| 41  | Nutrition                   | RÉSUMÉ JOURNAL                                                | DONE        |
| 42  | Nutrition                   | FOOD ENTRY                                                    | DONE        |
| 43  | Nutrition                   | FOOD MODEL                                                    | DONE        |
| 44  | Nutrition                   | MACRONUTRIMENTS                                               | DONE        |
| 45  | Nutrition                   | MICRONUTRIMENTS                                               | DONE        |
| 46  | Nutrition                   | FOOD SERVINGS                                                 | DONE        |
| 47  | Nutrition                   | NORMALISATION ALIMENTAIRE                                     | DONE        |
| 48  | Nutrition                   | FOOD PROVIDER ABSTRACTION                                     | DONE        |
| 49  | Nutrition                   | SOURCE DES DONNÉES                                            | IN_PROGRESS |
| 50  | Nutrition                   | FOOD CACHE                                                    | DONE        |
| 51  | Nutrition                   | FOOD SEARCH                                                   | DONE        |
| 52  | Nutrition                   | RECENT FOODS                                                  | DONE        |
| 53  | Nutrition                   | FREQUENT FOODS                                                | DONE        |
| 54  | Nutrition                   | FAVORITES                                                     | DONE        |
| 55  | Nutrition                   | QUICK LOG                                                     | DONE        |
| 56  | Nutrition                   | FOOD DETAILS                                                  | DONE        |
| 57  | Nutrition                   | BARCODE SCANNER                                               | DONE        |
| 58  | Nutrition                   | FOOD CREATION                                                 | DONE        |
| 59  | Nutrition                   | FOOD QUALITY SYSTEM                                           | DONE        |
| 60  | Nutrition                   | FOOD CORRECTIONS                                              | DONE        |
| 61  | Nutrition                   | QUICK ADD                                                     | DONE        |
| 62  | Nutrition                   | MULTI-DAY LOGGING                                             | DONE        |
| 63  | Nutrition                   | COPY MEAL                                                     | DONE        |
| 64  | Nutrition                   | COPY PREVIOUS MEAL                                            | DONE        |
| 65  | Nutrition                   | MOVE FOOD                                                     | DONE        |
| 66  | Nutrition                   | BULK OPERATIONS                                               | DONE        |
| 67  | Nutrition                   | FOOD TIMESTAMPS                                               | DONE        |
| 68  | Nutrition                   | FOOD NOTES                                                    | DONE        |
| 69  | Nutrition                   | MY FOODS                                                      | DONE        |
| 70  | Nutrition                   | SAVED MEALS                                                   | DONE        |
| 71  | Nutrition                   | RECIPES                                                       | DONE        |
| 72  | Nutrition                   | RECIPE SERVINGS                                               | DONE        |
| 73  | Nutrition                   | BULK INGREDIENT IMPORT                                        | DONE        |
| 74  | Nutrition                   | RECIPE IMPORT FROM WEB                                        | IN_PROGRESS |
| 75  | Nutrition                   | RESTAURANT FOODS                                              | IN_PROGRESS |
| 76  | Nutrition                   | MEAL SCAN                                                     | IN_PROGRESS |
| 77  | Nutrition                   | RÈGLE MEAL SCAN                                               | DONE        |
| 78  | Nutrition                   | MEAL SCAN PROVIDER                                            | IN_PROGRESS |
| 79  | Nutrition                   | VOICE LOGGING                                                 | IN_PROGRESS |
| 80  | Nutrition                   | VOICE LOG REVIEW                                              | DONE        |
| 81  | Nutrition                   | VOICE PROVIDER                                                | IN_PROGRESS |
| 82  | Nutrition                   | NUTRITION GOALS                                               | DONE        |
| 83  | Nutrition                   | MACRO GOALS BY GRAM                                           | DONE        |
| 84  | Nutrition                   | MACRO GOALS BY PERCENTAGE                                     | DONE        |
| 85  | Nutrition                   | DIFFERENT GOALS BY DAY                                        | DONE        |
| 86  | Nutrition                   | TRAINING-AWARE NUTRITION                                      | DONE        |
| 87  | Nutrition                   | GOALS BY MEAL                                                 | DONE        |
| 88  | Nutrition                   | ENERGY GOAL ENGINE                                            | DONE        |
| 89  | Nutrition                   | EXERCISE CALORIE SETTINGS                                     | DONE        |
| 90  | Nutrition                   | ANTI DOUBLE-COUNTING                                          | DONE        |
| 91  | Nutrition                   | NET CARBS                                                     | DONE        |
| 92  | Nutrition                   | NUTRIENT DASHBOARD                                            | DONE        |
| 93  | Nutrition                   | DAILY NUTRIENT VIEW                                           | DONE        |
| 94  | Nutrition                   | FOOD ANALYSIS                                                 | DONE        |
| 95  | Nutrition                   | MACROS BY MEAL                                                | DONE        |
| 96  | Santé et progression        | WATER                                                         | DONE        |
| 97  | Santé et progression        | WATER HISTORY                                                 | DONE        |
| 98  | Santé et progression        | ACTIVITY MODULE                                               | DONE        |
| 99  | Santé et progression        | CARDIO EXERCISE                                               | DONE        |
| 100 | Santé et progression        | STEPS                                                         | IN_PROGRESS |
| 101 | Santé et progression        | CALORIE ADJUSTMENT                                            | DONE        |
| 102 | Santé et progression        | INTERMITTENT FASTING                                          | DONE        |
| 103 | Santé et progression        | WEIGHT TRACKING                                               | DONE        |
| 104 | Santé et progression        | MEASUREMENTS                                                  | DONE        |
| 105 | Santé et progression        | PROGRESS PHOTOS                                               | DONE        |
| 106 | Santé et progression        | PHOTO COMPARISON                                              | DONE        |
| 107 | Santé et progression        | PROGRESS OVERVIEW                                             | DONE        |
| 108 | Santé et progression        | WEEKLY DIGEST                                                 | DONE        |
| 109 | Santé et progression        | FOOD GROUP INSIGHTS                                           | DONE        |
| 110 | Santé et progression        | COMPLETE DAY                                                  | DONE        |
| 111 | Santé et progression        | STREAKS                                                       | DONE        |
| 112 | Santé et progression        | LOGGING REMINDERS                                             | IN_PROGRESS |
| 113 | Planification               | MEAL PLANNER                                                  | DONE        |
| 114 | Planification               | MEAL PLANNER INPUTS                                           | DONE        |
| 115 | Planification               | MEAL PLAN GENERATION                                          | DONE        |
| 116 | Planification               | SWAP MEAL                                                     | DONE        |
| 117 | Planification               | LOG FROM PLAN                                                 | DONE        |
| 118 | Planification               | RECIPE LIBRARY                                                | DONE        |
| 119 | Planification               | GROCERY LIST                                                  | DONE        |
| 120 | Planification               | GROCERY NORMALIZATION                                         | DONE        |
| 121 | Planification               | PANTRY                                                        | DONE        |
| 122 | Planification               | GROCERY CATEGORIES                                            | DONE        |
| 123 | Planification               | GROCERY SHARING                                               | DONE        |
| 124 | Planification               | SHOPPING PROVIDER                                             | IN_PROGRESS |
| 125 | IA                          | AI NUTRITION COACH                                            | NOT_STARTED |
| 126 | IA                          | QUESTIONS COACH                                               | NOT_STARTED |
| 127 | IA                          | UNIFIED FITNESS COACH                                         | NOT_STARTED |
| 128 | IA                          | AI CONTEXT PERMISSIONS                                        | NOT_STARTED |
| 129 | IA                          | AI ACTION SAFETY                                              | NOT_STARTED |
| 130 | IA                          | AI ROUTINE CREATION                                           | NOT_STARTED |
| 131 | IA                          | AI MEAL CREATION                                              | NOT_STARTED |
| 132 | IA                          | AI PROVIDER ABSTRACTION                                       | NOT_STARTED |
| 133 | Santé sensible              | SUIVI MÉDICAMENT OPTIONNEL                                    | DONE        |
| 134 | Santé sensible              | GLP-1 REMINDERS                                               | DONE        |
| 135 | Santé sensible              | SIDE EFFECT TRACKING                                          | DONE        |
| 136 | Santé sensible              | HEALTH DATA SECURITY                                          | DONE        |
| 137 | Social                      | SOCIAL NETWORK                                                | IN_PROGRESS |
| 138 | Social                      | FOLLOW SYSTEM                                                 | IN_PROGRESS |
| 139 | Social                      | WORKOUT FEED                                                  | IN_PROGRESS |
| 140 | Social                      | NUTRITION PRIVACY                                             | DONE        |
| 141 | Social                      | DIARY SHARING                                                 | DONE        |
| 142 | Social                      | COPY FRIEND MEAL                                              | DONE        |
| 143 | Social                      | COMMUNITY FEED                                                | IN_PROGRESS |
| 144 | Social                      | GROUPS                                                        | IN_PROGRESS |
| 145 | Social                      | GROUP POSTS                                                   | IN_PROGRESS |
| 146 | Social                      | BLOCKING                                                      | DONE        |
| 147 | Social                      | REPORTING                                                     | DONE        |
| 148 | Social                      | LEADERBOARDS                                                  | DONE        |
| 149 | Social                      | USER COMPARISON                                               | DONE        |
| 150 | Social                      | NOTIFICATIONS                                                 | IN_PROGRESS |
| 151 | Intégrations                | APPLE HEALTH                                                  | IN_PROGRESS |
| 152 | Intégrations                | HEALTH CONNECT                                                | IN_PROGRESS |
| 153 | Intégrations                | PARTNER INTEGRATIONS                                          | IN_PROGRESS |
| 154 | Intégrations                | STRAVA                                                        | IN_PROGRESS |
| 155 | Intégrations                | WEAR OS                                                       | IN_PROGRESS |
| 156 | Intégrations                | APPLE WATCH                                                   | IN_PROGRESS |
| 157 | Intégrations                | WIDGETS                                                       | IN_PROGRESS |
| 158 | Abonnements                 | SUBSCRIPTIONS                                                 | DONE        |
| 159 | Abonnements                 | FEATURE FLAGS                                                 | DONE        |
| 160 | Abonnements                 | BILLING                                                       | IN_PROGRESS |
| 161 | Données et sécurité         | OFFLINE-FIRST NUTRITION                                       | IN_PROGRESS |
| 162 | Données et sécurité         | OFFLINE-FIRST WORKOUT                                         | IN_PROGRESS |
| 163 | Données et sécurité         | SYNC QUEUE                                                    | IN_PROGRESS |
| 164 | Données et sécurité         | IDENTIFIANTS                                                  | TESTED      |
| 165 | Données et sécurité         | CONFLICT RESOLUTION                                           | IN_PROGRESS |
| 166 | Données et sécurité         | FOOD HISTORY IMMUTABILITY                                     | TESTED      |
| 167 | Données et sécurité         | DATABASE AUTH                                                 | IN_PROGRESS |
| 168 | Données et sécurité         | DATABASE TRAINING                                             | IN_PROGRESS |
| 169 | Données et sécurité         | DATABASE NUTRITION                                            | IN_PROGRESS |
| 170 | Données et sécurité         | DATABASE PLANNING                                             | DONE        |
| 171 | Données et sécurité         | DATABASE HEALTH                                               | DONE        |
| 172 | Données et sécurité         | DATABASE SOCIAL                                               | DONE        |
| 173 | Données et sécurité         | DATABASE AI                                                   | NOT_STARTED |
| 174 | Données et sécurité         | DATABASE SUBSCRIPTIONS                                        | DONE        |
| 175 | Données et sécurité         | INDEXES                                                       | IN_PROGRESS |
| 176 | Données et sécurité         | FOOD SEARCH ENGINE                                            | DONE        |
| 177 | Données et sécurité         | RLS                                                           | IN_PROGRESS |
| 178 | Données et sécurité         | STORAGE                                                       | IN_PROGRESS |
| 179 | Données et sécurité         | TEMPORARY AI IMAGES                                           | DONE        |
| 180 | Données et sécurité         | GDPR                                                          | DONE        |
| 181 | Données et sécurité         | ACCOUNT DELETE                                                | IN_PROGRESS |
| 182 | Données et sécurité         | DATA EXPORT                                                   | DONE        |
| 183 | Données et sécurité         | PRINTABLE REPORT                                              | DONE        |
| 184 | Données et sécurité         | WEB COMPANION                                                 | IN_PROGRESS |
| 185 | Plateformes et exploitation | ADMIN WEB                                                     | DONE        |
| 186 | Plateformes et exploitation | ADMIN FOOD                                                    | DONE        |
| 187 | Plateformes et exploitation | ADMIN CONTENT                                                 | DONE        |
| 188 | Plateformes et exploitation | AUDIT LOG                                                     | DONE        |
| 189 | Plateformes et exploitation | I18N                                                          | IN_PROGRESS |
| 190 | Plateformes et exploitation | LOCALES                                                       | IN_PROGRESS |
| 191 | Plateformes et exploitation | ALLERGENS ET DIETARY PREFERENCES                              | DONE        |
| 192 | Plateformes et exploitation | SEARCH HISTORY                                                | DONE        |
| 193 | Plateformes et exploitation | PERFORMANCE                                                   | IN_PROGRESS |
| 194 | Plateformes et exploitation | ACCESSIBILITY                                                 | IN_PROGRESS |
| 195 | Plateformes et exploitation | ANALYTICS                                                     | DONE        |
| 196 | Plateformes et exploitation | ERROR TRACKING                                                | IN_PROGRESS |
| 197 | Plateformes et exploitation | NOTIFICATION SCHEDULING                                       | IN_PROGRESS |
| 198 | Plateformes et exploitation | ENV VARIABLES                                                 | IN_PROGRESS |
| 199 | Plateformes et exploitation | SECRETS                                                       | IN_PROGRESS |
| 200 | Plateformes et exploitation | CI                                                            | DONE        |
| 201 | Plateformes et exploitation | BUILD                                                         | IN_PROGRESS |
| 202 | Validation                  | TESTS UNITAIRES TRAINING                                      | TESTED      |
| 203 | Validation                  | TESTS UNITAIRES NUTRITION                                     | TESTED      |
| 204 | Validation                  | FOOD SNAPSHOT TEST                                            | TESTED      |
| 205 | Validation                  | OFFLINE TEST                                                  | TESTED      |
| 206 | Validation                  | E2E TRAINING                                                  | DONE        |
| 207 | Validation                  | E2E NUTRITION MANUAL                                          | DONE        |
| 208 | Validation                  | E2E BARCODE                                                   | DONE        |
| 209 | Validation                  | E2E UNKNOWN BARCODE                                           | DONE        |
| 210 | Validation                  | E2E VOICE                                                     | DONE        |
| 211 | Validation                  | E2E MEAL SCAN                                                 | DONE        |
| 212 | Validation                  | E2E RECIPE                                                    | DONE        |
| 213 | Validation                  | E2E MEAL PLAN                                                 | DONE        |
| 214 | Validation                  | E2E SOCIAL                                                    | DONE        |
| 215 | Validation                  | E2E DIARY SHARING                                             | DONE        |
| 216 | Validation                  | E2E INTEGRATION                                               | DONE        |
| 217 | Qualité et infrastructure   | COMPONENTS                                                    | IN_PROGRESS |
| 218 | Qualité et infrastructure   | NUMBER INPUT WORKOUT                                          | IN_PROGRESS |
| 219 | Qualité et infrastructure   | NUMBER INPUT NUTRITION                                        | IN_PROGRESS |
| 220 | Qualité et infrastructure   | UX FOOD LOGGING                                               | IN_PROGRESS |
| 221 | Qualité et infrastructure   | UX ACTIVE WORKOUT                                             | IN_PROGRESS |
| 222 | Qualité et infrastructure   | SEARCH DEBOUNCE                                               | DONE        |
| 223 | Qualité et infrastructure   | OPTIMISTIC UPDATES                                            | DONE        |
| 224 | Qualité et infrastructure   | SECURITY                                                      | IN_PROGRESS |
| 225 | Qualité et infrastructure   | ABUSE PREVENTION                                              | DONE        |
| 226 | Qualité et infrastructure   | IMAGE SECURITY                                                | DONE        |
| 227 | Qualité et infrastructure   | MEDICAL SAFETY                                                | DONE        |
| 228 | Qualité et infrastructure   | DATA CONSISTENCY                                              | DONE        |
| 229 | Qualité et infrastructure   | PRECISION                                                     | DONE        |
| 230 | Qualité et infrastructure   | DELETIONS                                                     | DONE        |
| 231 | Qualité et infrastructure   | EVENT SYSTEM                                                  | DONE        |
| 232 | Qualité et infrastructure   | BACKGROUND JOBS                                               | DONE        |
| 233 | Qualité et infrastructure   | DAILY AGGREGATES                                              | DONE        |
| 234 | Qualité et infrastructure   | TRAINING AGGREGATES                                           | DONE        |
| 235 | Qualité et infrastructure   | HOME PERSONALIZATION                                          | DONE        |
| 236 | Qualité et infrastructure   | COACH PERSONALIZATION                                         | NOT_STARTED |
| 237 | Qualité et infrastructure   | FEATURE DISCOVERY                                             | DONE        |
| 238 | Qualité et infrastructure   | DATA IMPORT                                                   | DONE        |
| 239 | Qualité et infrastructure   | SHARE CARDS                                                   | DONE        |
| 240 | Qualité et infrastructure   | DEEP LINKS                                                    | DONE        |
| 241 | Qualité et infrastructure   | SEARCH GLOBAL                                                 | DONE        |
| 242 | Qualité et infrastructure   | COMMAND PALETTE DE DÉVELOPPEMENT                              | DONE        |
| 243 | Qualité et infrastructure   | DOCUMENTATION                                                 | DONE        |
| 244 | Qualité et infrastructure   | README                                                        | DONE        |
| 245 | Qualité et infrastructure   | SEED DATA                                                     | DONE        |
| 246 | Qualité et infrastructure   | MIGRATIONS                                                    | DONE        |
| 247 | Qualité et infrastructure   | DEVELOPMENT PRINCIPLE                                         | IN_PROGRESS |
| 248 | Qualité et infrastructure   | NO FAKE COMPLETION                                            | IN_PROGRESS |
| 249 | Phases et acceptation       | PHASE 0 — AUDIT                                               | DONE        |
| 250 | Phases et acceptation       | PHASE 1 — FOUNDATION                                          | IN_PROGRESS |
| 251 | Phases et acceptation       | PHASE 2 — AUTH                                                | IN_PROGRESS |
| 252 | Phases et acceptation       | PHASE 3 — TRAINING CORE                                       | IN_PROGRESS |
| 253 | Phases et acceptation       | PHASE 4 — NUTRITION CORE                                      | IN_PROGRESS |
| 254 | Phases et acceptation       | PHASE 5 — BARCODE                                             | IN_PROGRESS |
| 255 | Phases et acceptation       | PHASE 6 — MEALS & RECIPES                                     | IN_PROGRESS |
| 256 | Phases et acceptation       | PHASE 7 — PROGRESS                                            | IN_PROGRESS |
| 257 | Phases et acceptation       | PHASE 8 — ACTIVITY                                            | IN_PROGRESS |
| 258 | Phases et acceptation       | PHASE 9 — SMART LOGGING                                       | IN_PROGRESS |
| 259 | Phases et acceptation       | PHASE 10 — MEAL PLANNER                                       | IN_PROGRESS |
| 260 | Phases et acceptation       | PHASE 11 — SOCIAL                                             | IN_PROGRESS |
| 261 | Phases et acceptation       | PHASE 12 — AI                                                 | IN_PROGRESS |
| 262 | Phases et acceptation       | PHASE 13 — REPORTING                                          | IN_PROGRESS |
| 263 | Phases et acceptation       | PHASE 14 — SUBSCRIPTIONS                                      | IN_PROGRESS |
| 264 | Phases et acceptation       | PHASE 15 — WATCH / WIDGETS                                    | IN_PROGRESS |
| 265 | Phases et acceptation       | PHASE 16 — WEB                                                | IN_PROGRESS |
| 266 | Phases et acceptation       | PHASE 17 — ADMIN                                              | IN_PROGRESS |
| 267 | Phases et acceptation       | PHASE 18 — HARDENING                                          | IN_PROGRESS |
| 268 | Phases et acceptation       | PROCESS À CHAQUE PHASE                                        | IN_PROGRESS |
| 269 | Phases et acceptation       | NE PAS DEMANDER À L'UTILISATEUR DE FAIRE LE TRAVAIL TECHNIQUE | IN_PROGRESS |
| 270 | Phases et acceptation       | CONDITIONS DE QUALITÉ — TRAINING                              | DONE        |
| 271 | Phases et acceptation       | CONDITIONS DE QUALITÉ — NUTRITION                             | DONE        |
| 272 | Phases et acceptation       | CONDITIONS ADVANCED NUTRITION                                 | DONE        |
| 273 | Phases et acceptation       | CONDITIONS INTÉGRATION TRAINING × NUTRITION                   | DONE        |
| 274 | Phases et acceptation       | SCÉNARIO PRODUIT COMPLET                                      | DONE        |
| 275 | Phases et acceptation       | DERNIÈRE RÈGLE                                                | IN_PROGRESS |
| 276 | Phases et acceptation       | PREMIÈRE ACTION                                               | IN_PROGRESS |

## Lot 1 — preuves et limites

État historique au 2026-09-05 ; les changements suivants sont consignés dans le lot 2.

Statuts de sous-fonctions uniquement : TESTED signifie vérification métier/intégration ci-dessous, pas validation native de toute la section. Les sections composites restent IN_PROGRESS tant que tous leurs critères ne sont pas livrés.

| Sous-fonction                                                                     | Statut      | Preuve / limite                                                                           |
| --------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------- |
| Audit exhaustif, cahier lu, 277 sections conservées                               | TESTED      | Inventaire initial et tests/contract.test.ts                                              |
| Expo 55, RN 0.83, Router, TS strict, configuration npm verrouillée                | TESTED      | typecheck, lint et exports Hermes Android/iOS                                             |
| Thème clair/sombre/système, FR/EN, réglages persistés                             | DONE        | UI réelle ; clés FR/EN vérifiées, pas de test visuel natif                                |
| Migrations SQLite, WAL, transactions, outbox atomique                             | TESTED      | tests/training.test.ts : migration répétée et rollback sur panne                          |
| UUID locaux et une seule séance active                                            | TESTED      | Tests de démarrages concurrents                                                           |
| Démarrage vide et reprise de séance                                               | TESTED      | Repository réel, fermeture/réouverture d’un fichier SQLite                                |
| Exercices personnels poids × reps et ajout à la séance                            | TESTED      | Tests métier ; formulaire mobile présent                                                  |
| Charge, reps, RPE/RIR, validation, duplication, suppression, dévalidation         | TESTED      | Tests de séries et isolation ; UI présente                                                |
| Notes de séance persistées                                                        | TESTED      | Réouverture du fichier ; notes conservées                                                 |
| Minuteur à échéance persistée, +15/−15/Skip                                       | IN_PROGRESS | Reprise/calcul testés ; notifications OS manquantes                                       |
| Fin de séance, historique et résumé de volume                                     | TESTED      | Tests métier ; liste UI paginée et détail présents                                        |
| kg/lb et estimation Epley                                                         | TESTED      | tests/calculations.test.ts ; détection PR non livrée                                      |
| Quick Add kcal/macros, suppression, journal par date                              | TESTED      | tests/nutrition.test.ts ; formulaire UI présent                                           |
| Portions fractionnaires et snapshots extensibles                                  | TESTED      | Calculs et scénario 100 → 120 kcal sans changement historique                             |
| Queue FIFO, reprise SYNCING, retry et réponse ambiguë                             | TESTED      | tests/sync.test.ts ; transport de panne uniquement en tests                               |
| Migration PostgreSQL, RPC idempotente, RLS et FK propriétaires                    | TESTED      | PostgreSQL embarqué ; pas de serveur Supabase distant                                     |
| Provider Supabase et stockage SecureStore                                         | IN_PROGRESS | Transport réel et configuration ; pas de session live vérifiée                            |
| Connexion à une instance Supabase et validation cloud réelle                      | BLOCKED     | URL/clé publique/projet absent ; auth UI et raccordement sync restent aussi à implémenter |
| Tests sur appareil iOS/Android et builds signés                                   | BLOCKED     | Aucun appareil/émulateur pilotable ni compte EAS/signatures disponibles                   |
| Synchronisation bidirectionnelle, conflits interactifs, migration du propriétaire | NOT_STARTED | L’outbox reste locale ; aucun succès cloud simulé                                         |
| Routines, supersets, PR, performances précédentes                                 | NOT_STARTED | Prochaine tranche Training après identité/sync                                            |
| CI GitHub Actions                                                                 | DONE        | Workflow créé, contrôles locaux exécutés ; run hébergé non observé                        |

## Lot 2 — routines et réutilisation des séances — 2026-09-06

État historique avant le lot 3 ; consulter le lot suivant pour les performances et les PR.

Les sections 14, 26 et 30 passent à DONE : leurs parcours locaux sont implémentés. Les preuves automatisées ci-dessous ne remplacent pas une validation native sur appareil. La section 33 reste IN_PROGRESS : la conversion historique → routine est livrée, mais calendrier, filtres avancés, PR, médias et partage de workout restent à réaliser. Les 277 sections contractuelles sont conservées intégralement.

| Sous-fonction                                                   | Statut  | Preuve / limite                                                                                                                                          |
| --------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Créer, modifier, dupliquer et supprimer une routine             | TESTED  | tests/routines.test.ts et tests/routines-ui.test.tsx ; confirmation avant suppression                                                                    |
| Réordonner routines, exercices et séries                        | TESTED  | Permutations complètes validées ; boutons monter/descendre accessibles ; dossiers et drag-and-drop §31 non livrés                                        |
| Démarrer une routine hors ligne                                 | TESTED  | Copie indépendante notes/repos/cibles, garde de séance active, réouverture SQLite et rollback intégral                                                   |
| Répéter/copier une séance terminée et enregistrer comme routine | TESTED  | Nouveaux UUID, complétions remises à zéro, historique source inchangé ; supersets refusés explicitement tant que §24 absent                              |
| Notes de séance, exercice de séance et exercice de routine      | TESTED  | Persistance et indépendance entre modèle et séance ; notes visibles dans l’historique                                                                    |
| Cibles poids/reps, durée/distance, RPE/RIR et types de séries   | TESTED  | Parseur commun avec la séance active ; unités canoniques ; test de démarrage/validation durée-distance                                                   |
| Export/import portable de routines                              | TESTED  | JSON versionné sans identifiants personnels ; prévisualisation sans écriture ; confirmation avant import et appel Share ; validation stricte et rollback |
| Partage natif vers une autre application                        | BLOCKED | Appel Share et annulation testés avec doublure ; réception effective à vérifier sur téléphone                                                            |
| Migration SQLite v1 → v2 et nouvelles tables PostgreSQL         | TESTED  | Base existante préservée ; outbox locale appliquée dans PostgreSQL embarqué, RLS/FK et tombstones contrôlés                                              |
| Lectures SQLite avec l’appareil déclaré hors ligne              | TESTED  | Fabrique TanStack Query en networkMode always ; chargement à froid et modification via le véritable écran Plan                                           |
| Authentification et synchronisation cloud réelle                | BLOCKED | Configuration Supabase absente ; raccordement app, identité et synchronisation bidirectionnelle encore à réaliser                                        |
| Validation globale du lot                                       | TESTED  | 43 tests dans 9 fichiers ; format, ESLint, TypeScript, compatibilité Expo et exports Hermes Android/iOS                                                  |

Documentation détaillée : [ROUTINES.md](ROUTINES.md), [TESTING.md](TESTING.md), [ROADMAP.md](ROADMAP.md). Dossiers, programmes, performances précédentes et détection PR restent dans leurs statuts antérieurs. L’onglet Plan héberge ici les routines ; le meal planner §113 n’est pas implémenté.

## Lot 3 — performances précédentes et PR — 2026-09-06

Les sections 27 et 28 passent à DONE pour les parcours locaux implémentés. §29 et §33 restent IN_PROGRESS : les records sont visibles dans le détail d’historique, mais le bilan complet, médias, calendrier et filtres restent à réaliser. Les tables matérialisées et agrégats des sections 168/234 ne sont pas certifiés par cette projection locale.

| Sous-fonction                                                   | Statut  | Preuve / limite                                                                                                                                        |
| --------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Précédente performance avant chaque série                       | TESTED  | Identité d’exercice, occurrence, type et rang ; exclusion des séances abandonnées/ultérieures, gestion des trous et états vides                        |
| Charge, reps, RPE et unités d’affichage                         | TESTED  | Parcours Training réel sous hôtes React Native simulés, bascule kg/lb sans écriture SQLite                                                             |
| Cinq PR par exercice                                            | TESTED  | Maximum charge/reps/volume de série/1RM estimé/volume d’exercice dans une séance ; formule Epley injectable, première référence, égalités et tolérance |
| Recalcul après correction, dévalidation, suppression ou abandon | TESTED  | Projection pure des sources SQLite ; records actifs provisoires et reconstruction des records historiques suivants                                     |
| Affichage des records dans l’historique                         | TESTED  | Parcours UI validation → dévalidation → clôture confirmée → détail History                                                                             |
| Reprise hors ligne et isolation                                 | TESTED  | Réouverture SQLite, propriétaire isolé et absence d’écriture outbox lors des lectures ; chargement UI hors ligne                                       |
| Validation native et cloud                                      | BLOCKED | Aucun téléphone/émulateur accessible ; configuration Supabase toujours absente                                                                         |

54 tests dans 10 fichiers. Les règles exactes, y compris les métriques applicables aux différents types d’exercice, sont documentées dans [TRAINING_CALCULATIONS.md](TRAINING_CALCULATIONS.md). Les records de charge ne traitent jamais l’assistance comme un poids soulevé et n’inventent pas de masse corporelle. Les critères originaux ci-dessous restent intacts.

## Lot 4 — supersets et réorganisation — 2026-09-06

Les sections 22 et 24 passent à DONE pour les parcours locaux. Les séries se réordonnent dans la séance active ; superset, tri-set et giant set possèdent un modèle durable, des repères, un parcours guidé et un repos par tour. §25 reste IN_PROGRESS : notifications et validation du cycle de vie sur appareil ne sont pas livrées. §168 reste partiel malgré l’ajout de `superset_groups`.

| Sous-fonction                                                 | Statut  | Preuve / limite                                                                                                                              |
| ------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Groupe durable avec parent routine ou séance                  | TESTED  | SQLite v3, propriétaire/parent exclusif, création et dissociation atomiques, refus des membres invalides                                     |
| Superset / tri-set / giant set, repères A1/A2/A3              | TESTED  | Groupes de 2/3/4+ membres ; commandes d’interface et fonctions de navigation                                                                 |
| Réorganisation blocs, membres et séries                       | TESTED  | Permutations complètes, groupes contigus et positions persistées ; boutons accessibles sans dépendance de drag-and-drop                      |
| Mode guidé et repos de fin de tour                            | TESTED  | A1 → A2 → A3 → A1, séries en nombres inégaux, dévalidation et reprise d’une base fichier                                                     |
| Routines, copies de séance et partages conservent les groupes | TESTED  | Nouveaux UUID, repos indépendant ; format v2 prévisualisé et validé ; import v1 sans groupes conservé                                        |
| Résistance aux pannes de copies/modifications                 | TESTED  | Graphe et outbox annulés ensemble ; sources incohérentes refusées sans perte silencieuse de groupe                                           |
| Extension PostgreSQL/RPC/RLS                                  | TESTED  | Troisième migration et outbox réelle jusqu’aux copies/tombstones ; contrainte parent/propriétaire, idempotence et absence d’écriture directe |
| Contrôle global                                               | TESTED  | 68 tests, 11 fichiers ; TypeScript, ESLint et formatage                                                                                      |
| Validation native et cloud réelle                             | BLOCKED | Téléphone/émulateur et instance Supabase non vérifiés ; notification de repos toujours absente                                               |

Voir [SUPERSETS.md](SUPERSETS.md), [TESTING.md](TESTING.md) et [ROADMAP.md](ROADMAP.md). Les critères originaux des 277 sections restent intacts. Les mentions de supersets futurs/refusés dans le journal des lots précédents décrivent leur état historique ; le lot 4 les remplace.

## Lot 5 — dossiers de routines — 2026-09-06

La section 31 passe à DONE : `RoutineFolder`, classement et glisser-déposer sont implémentés localement. Les programmes §32 restent NOT_STARTED. Les mentions de dossiers futurs dans les lots précédents décrivent leur état historique ; les 277 sections contractuelles restent intactes.

| Sous-fonction                                                 | Statut  | Preuve / limite                                                                                                                                       |
| ------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Créer, renommer et classer les dossiers                       | TESTED  | Service SQLite transactionnel, ordre persistant et formulaire réel                                                                                    |
| Déplacer/insérer les routines dans un dossier ou Sans dossier | TESTED  | Positions par dossier, ancrage par UUID, permutations complètes et concurrence sérialisée                                                             |
| Glisser-déposer et commandes équivalentes                     | TESTED  | Événements grant/move/release/terminate dans le composant réel ; géométrie native simulée, annulations sans écriture ; boutons pour cibles hors écran |
| Suppression de dossier sans perte                             | TESTED  | Confirmation UI, routines ajoutées à la racine, graphes et séances conservés, rollback sur panne                                                      |
| Bibliothèque filtrée et retour de l’éditeur                   | TESTED  | Création dans le dossier courant et sélection conservée entre écrans                                                                                  |
| Migration et reprise hors ligne                               | TESTED  | SQLite v4, ancienne ligne sans folderId et outbox conservées ; réouverture fichier, isolation du propriétaire                                         |
| PostgreSQL / RPC / RLS                                        | TESTED  | Quatrième migration, vraie outbox jusqu’au tombstone, FK composite et idempotence                                                                     |
| Vérification native/cloud                                     | BLOCKED | Mesures/gestes physiques et serveur Supabase réel non vérifiés ; protocole testé en PostgreSQL embarqué                                               |

82 tests dans 12 fichiers ; détails dans [ROUTINE_FOLDERS.md](ROUTINE_FOLDERS.md) et [TESTING.md](TESTING.md). La duplication conserve le dossier source ; les imports et conversions depuis l’historique sont rangés dans Sans dossier. Le partage ne transmet pas l’organisation privée des dossiers.

## Lot 6 — programmes — 2026-09-08

La section §32 est livrée. Les programmes regroupent des occurrences ordonnées de routines, avec répétition possible. Voir [PROGRAMS.md](PROGRAMS.md).

| Fonction                                                | Statut  | Preuve / limite                                                                                                   |
| ------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------- |
| Composition, édition, ordre, duplication et suppression | TESTED  | Références partagées aux routines, UUID distincts des occurrences et copies                                       |
| Démarrage d’une occurrence                              | TESTED  | Snapshot indépendant avec groupes, refus des routines vides et d’un second workout actif                          |
| Suppression de routine ou programme                     | TESTED  | Liens retirés atomiquement ; routines conservées lors de la suppression du programme, séances toujours conservées |
| Persistance locale et reprise                           | TESTED  | SQLite v5, upgrade v4 sans réécriture des payloads/queues, rollback et réouverture                                |
| PostgreSQL / RPC / RLS                                  | TESTED  | Cinquième migration, outbox réelle, idempotence, FK propriétaire et écritures directes interdites                 |
| Interface hors ligne                                    | TESTED  | Création, édition, composition, démarrage, duplication et suppression avec hôtes natifs simulés                   |
| Vérification native/cloud                               | BLOCKED | Exécution sur téléphone et serveur Supabase réel non vérifiés                                                     |

94 tests passent dans 13 fichiers. Les sections globales Training et base de données restent partielles ; les programmes ne livrent pas la planification calendaire ou la progression automatique.

## Maintenance — compatibilité Expo Go SDK 57 — 2026-09-08

Socle migré de SDK 55 vers 56 puis 57, avec React Native 0.86.3 et dépendances natives alignées. 94 tests, TypeScript, lint, formatage, 21 contrôles Expo Doctor et exports Hermes Android/iOS validés. Commande `npm run go` ajoutée. Aucun statut fonctionnel supplémentaire n’est déclaré terminé par cette migration ; l’exécution sur téléphone reste non vérifiée. Voir [TESTING.md](TESTING.md).

## Lot 7 — calendrier et filtres d’historique — 2026-09-08

La tranche Calendar/List et week/month/year/custom de §33 est livrée. Le détail respecte maintenant les types de suivi durée/distance/assistance et l’ordre des séries. [HISTORY.md](HISTORY.md) fixe les règles de dates et de navigation.

| Fonction                                     | Statut      | Preuve / limite                                                                                        |
| -------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------ |
| Calendrier, liste et pagination              | TESTED      | Comptages par jour, sélection/désélection, navigation mensuelle et pages bornées après actualisation   |
| Semaine, mois, année et dates personnalisées | TESTED      | Périodes civiles, bornes inclusives, dates invalides refusées, pagination réinitialisée                |
| Fuseaux et changements d’heure               | TESTED      | Date locale de début ; processus Node dédiés à Paris, Los Angeles et Kiritimati, jours de 23/25 heures |
| Détail des sept types de suivi               | TESTED      | Durée, distance, assistance, répétitions, kg/lb, RPE/RIR, notes et records conservés                   |
| Parcours hors ligne et reprise               | TESTED      | Vrais hooks/services/SQLite, réouverture, autres propriétaires exclus, aucune outbox de navigation     |
| Médias et partage de séance §33              | NOT_STARTED | Restent contractuels ; seuls répétition, copie et sauvegarde comme routine sont disponibles            |
| Exécution sur téléphone                      | BLOCKED     | Hôtes natifs simulés ; exports Hermes vérifiés, pas de test tactile ou lecteur d’écran réel            |

107 tests passent dans 15 fichiers. §33 reste IN_PROGRESS. Aucune migration ni dépendance supplémentaire.

## Lot 8 — partage textuel de séance — 2026-09-08

L’action share de §33 est livrée avec prévisualisation et feuille système. Les médias restent à livrer, donc §33 conserve IN_PROGRESS. Les cartes graphiques §239, liens hébergés §240 et publications sociales ne sont pas inclus. Voir [WORKOUT_SHARING.md](WORKOUT_SHARING.md).

| Fonction                                | Statut      | Preuve / limite                                                                                                                                  |
| --------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Texte de séance terminé, FR/EN et kg/lb | TESTED      | Sept types de suivi, groupes, types/ordre de séries, durée, répétitions, RPE/RIR et records actuels                                              |
| Notes et charges sur choix explicite    | TESTED      | Options indépendantes désactivées à l’ouverture ; charge, volume et records pondérés exclus ensemble                                             |
| Isolation et absence d’écriture         | TESTED      | Autres propriétaires/séances exclus, aucun identifiant ajouté, séances actives/abandonnées refusées, reprise SQLite et outbox inchangée          |
| Prévisualisation exacte et échecs       | TESTED      | Texte affiché transmis sans reconstruction, anciennes réponses ignorées, double appui bloqué, annulation, erreur/retry et limite sans troncature |
| Feuille système et réception réelle     | BLOCKED     | Appel Share testé avec doublure ; transfert vers une autre app à vérifier sur appareil                                                           |
| Médias de séance §33                    | NOT_STARTED | Prochaine tranche ; restent contractuels                                                                                                         |

117 tests passent dans 16 fichiers ; formatage, lint, TypeScript et exports Hermes Android/iOS validés. Aucune migration ni dépendance supplémentaire.

## Lot 9 — médias de séance — 2026-09-08

§33 passe à DONE pour ses parcours locaux : calendrier/liste, filtres, détail avec médias et actions sont implémentés. Ce statut ne certifie pas les gestes/lecteurs natifs sur téléphone ni la synchronisation cloud. Le bilan §29 reste IN_PROGRESS ; les buckets et transferts de fichiers §178 restent NOT_STARTED. Voir [WORKOUT_MEDIA.md](WORKOUT_MEDIA.md).

| Fonction                                | Statut      | Preuve / limite                                                                                                                             |
| --------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Photos/vidéos privées dans l’historique | DONE        | Sélecteur de photothèque, copie durable, légende explicite, lecture et suppression confirmée ; FR/EN                                        |
| Validation et isolation                 | TESTED      | Signature et taille réelle, limites images/vidéos, propriétaire, séance terminée, chemins UUID, aucune URI/EXIF dans l’outbox               |
| Transactions et reprise locale          | TESTED      | Journal STAGED/READY/DELETE_PENDING, rollback copie/outbox, nettoyage réessayable, fichier manquant, réouverture SQLite et upgrade v5→v6    |
| Reprise de sélection Android            | TESTED      | Adaptateur simulé et marqueur durable de séance/import ; idempotence après commit avant effacement du marqueur                              |
| Interface hors ligne                    | TESTED      | Annulation, erreur/retry, double appui, légende explicite, image en erreur/rechargement, vidéo sans autoplay et confirmation de suppression |
| Métadonnées PostgreSQL                  | TESTED      | Migration/RPC/RLS embarquées, contraintes, relation propriétaire/séance, rejets de chemins, idempotence et tombstones                       |
| Lecture et sélecteur sur téléphone      | BLOCKED     | Hôtes natifs simulés ; appareil/émulateur indisponible pour cette validation                                                                |
| Fichiers cloud et buckets §178          | NOT_STARTED | Métadonnées prêtes pour le protocole ; aucun upload/download ou bucket livré                                                                |

135 tests passent dans 19 fichiers. Formatage, ESLint, TypeScript, Expo Doctor (21/21) et exports Hermes Android/iOS validés. Les 277 critères contractuels restent intacts.

## Lot 10 — statistiques d’entraînement — 2026-09-08

§34 passe à DONE pour ses parcours locaux. Historique → Statistiques affiche les cinq mesures globales, les cinq mesures par exercice et les graphes 1M/3M/6M/1Y/ALL. Les règles de périodes, de continuité et d’applicabilité sont explicites dans [TRAINING_STATISTICS.md](TRAINING_STATISTICS.md). §35 et les agrégats matérialisés §234 restent NOT_STARTED.

| Fonction                                 | Statut  | Preuve / limite                                                                                                                                            |
| ---------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tableau de bord et graphes hebdomadaires | DONE    | Séances/semaine, séries/semaine, volume, temps et continuité ; moyennes avec dénominateur et semaines vides                                                |
| Statistiques par exercice                | TESTED  | Charge, Epley, volume, reps, fréquence distincte ; occurrences réunies par identité, sept types de suivi et métriques indisponibles                        |
| Calendrier et continuité                 | TESTED  | Mois glissants, fins de mois/bissextiles, semaines lundi/dimanche, semaines partielles, changement d’année, semaine courante ouverte et contexte antérieur |
| Dates locales et durée réelle            | TESTED  | Europe/Paris (23/25 heures), UTC−7 et UTC+14 ; attribution au début, exclusion des données futures                                                         |
| Lecture locale et isolation              | TESTED  | Projection sans mutation, propriétaire/relations, exclusion active/abandonnée/supprimée/non validée, correction et reprise SQLite sans nouvelle outbox     |
| Parcours UI hors ligne                   | TESTED  | Périodes, métriques, sélection/recherche d’exercice, valeurs et kg/lb/FR/EN, pagination des graphes, état vide, erreur/retry et retour au premier plan     |
| Rendu et accessibilité sur téléphone     | BLOCKED | Composants natifs simulés ; appareil/émulateur indisponible pour cette validation                                                                          |

156 tests passent dans 21 fichiers ; formatage, ESLint, TypeScript et exports Hermes Android/iOS validés. Aucune dépendance ou migration supplémentaire. Les 277 critères contractuels restent intacts.

## Lot 11 — statistiques musculaires — 2026-09-08

§35 passe à DONE pour ses parcours locaux. Historique → Muscles propose séries, volume mesurable et fréquence sur 7D/30D/3M/1Y, avec rôles principaux, secondaires et combinés. Les règles précises sont dans [MUSCLE_STATISTICS.md](MUSCLE_STATISTICS.md). Le champ de création de muscles secondaires est également disponible ; §16 et §18 restent IN_PROGRESS pour leurs autres exigences, et les agrégats matérialisés §234 restent NOT_STARTED.

| Fonction                               | Statut  | Preuve / limite                                                                                                                                        |
| -------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mesures musculaires et quatre périodes | DONE    | Séries de travail, volume couvert et séances distinctes ; recherche, tri et pagination ; FR/EN et kg/lb                                                |
| Muscles secondaires et rôles combinés  | TESTED  | Attribution unitaire sans coefficient, doublons/Unicode, exclusion du principal parmi les secondaires, union des séances entre rôles                   |
| Types de suivi et volume partiel       | TESTED  | Sept types pour séries/fréquence ; volume WEIGHT_REPS seulement, couverture affichée, zéro mesuré distinct d’indisponible                              |
| Dates, exclusions et isolation         | TESTED  | Bornes inclusives, mois glissants, bissextiles, 7 jours civils sur changements d’heure, propriétaire/relations, séries/séances non admissibles exclues |
| Lecture durable et corrections         | TESTED  | Réouverture SQLite, correction des muscles/séries et reconstruction sans nouvelle outbox                                                               |
| Parcours UI hors ligne                 | TESTED  | Quatre périodes, rôles, recherche, pagination bornée après correction, FR/EN/kg/lb, état vide, erreur/retry et premier plan                            |
| Création d’exercice avec secondaires   | TESTED  | Champ facultatif, validation 80 caractères, séparateurs, normalisation/déduplication, écriture existante atomique et remise à zéro du brouillon        |
| Validation tactile et lecteur d’écran  | BLOCKED | Composants natifs simulés ; appareil/émulateur indisponible pour cette validation                                                                      |

176 tests passent dans 22 fichiers ; formatage, ESLint, TypeScript et exports Hermes Android/iOS validés. Aucune dépendance ni migration supplémentaire. Les 277 critères contractuels restent intacts.

## Lot 12 — calculateur de disques — 2026-09-08

§36 passe à DONE pour son parcours local. Training → Calculateur de disques accepte cible, barre et quantités disponibles, puis restitue les deux côtés. Configurations kg/lb séparées et sauvegardées explicitement. Voir [PLATE_CALCULATOR.md](PLATE_CALCULATOR.md). Le calculateur d’échauffement §37 reste NOT_STARTED.

| Fonction                               | Statut  | Preuve / limite                                                                                                                                           |
| -------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Montage symétrique et inventaire borné | TESTED  | Paires identiques, quantités limitées, doublons regroupés avant appariement, impairs inutilisés et minimum de disques                                     |
| Calcul exact et cible impossible       | TESTED  | Solutions non gloutonnes, meilleure charge inférieure sans dépasser, écart explicite, barre seule et cible sous la barre                                  |
| Précision et validation                | TESTED  | Millièmes entiers, virgule/point, kg/lb, limites explicites ; 300 inventaires confrontés à une recherche exhaustive et cas dense aux limites              |
| Configuration locale                   | TESTED  | Documents versionnés par propriétaire/unité, reprise SQLite, corruption refusée, échec d’écriture sans perte et aucune outbox ajoutée                     |
| Interface et séance active             | TESTED  | Résultat retiré après édition, profils/brouillons distincts, FR/EN, erreurs/retry, double sauvegarde bloquée ; séance et validation des champs préservées |
| Validation sur téléphone               | BLOCKED | Hôtes natifs simulés ; appareil/émulateur indisponible pour cette validation                                                                              |

191 tests passent dans 24 fichiers ; formatage, ESLint, TypeScript et exports Hermes Android/iOS validés. Aucune dépendance ni migration supplémentaire. Les 277 critères contractuels restent intacts.

## Lot 13 — calculateur d’échauffement — 2026-09-09

§37 passe à DONE pour le calcul depuis une série poids + répétitions. Pourcentages, répétitions, nombre de paliers et pas de charge configurables, aperçu explicite puis insertion locale avant la série de travail. Voir [WARMUP_CALCULATOR.md](WARMUP_CALCULATOR.md). L’aperçu reste disponible dans les groupes ; leur insertion est refusée pour conserver les tours guidés.

| Fonction                 | Statut  | Preuve / limite                                                                                                                     |
| ------------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Progression configurable | TESTED  | 2 à 8 paliers, kg/lb, arrondi inférieur, charges positives croissantes sous la charge de travail, grille impossible refusée         |
| Ajout et reprise locale  | TESTED  | WARMUP non validées, positions et valeurs de travail conservées, transaction séries/outbox/réglages/reçu, reprise SQLite            |
| Concurrence et erreurs   | TESTED  | Aperçus périmés et concurrents refusés, double appui, perte de réponse, réessai idempotent et rollback complet sur erreur           |
| Interface hors ligne     | TESTED  | FR/EN, virgule, paramètres invalides, aperçu retiré après modification, annulation, reprise des réglages et erreur/retry            |
| Protocole distant        | TESTED  | Vraie outbox rejouée par RPC dans PostgreSQL embarqué, positions, WARMUP, idempotence et isolation RLS ; transport cloud non activé |
| Validation sur téléphone | BLOCKED | Hôtes natifs simulés ; appareil/émulateur indisponible                                                                              |

208 tests passent dans 26 fichiers ; formatage, ESLint, TypeScript et exports Hermes Android/iOS validés. Aucune dépendance ni migration supplémentaire. Les 277 critères contractuels restent intacts ; §29 reste IN_PROGRESS.

## Lot 14 — bilan de fin de séance — 2026-09-09

§29 passe à DONE pour le parcours local. Terminer ouvre une revue des métriques, PR, muscles, photos et vidéos, puis permet de modifier titre, notes, confidentialité et calories manuelles facultatives avant confirmation. Voir [WORKOUT_SUMMARY.md](WORKOUT_SUMMARY.md).

| Fonction                       | Statut  | Preuve / limite                                                                                                                                                   |
| ------------------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bilan et métriques             | TESTED  | Durée figée, séries/exercices distincts, volume couvert, sept types de suivi, muscles dédupliqués et records ; séance vide et séries non validées explicites      |
| Métadonnées finales            | TESTED  | Titre, notes, PRIVATE/FRIENDS/PUBLIC et calories facultatives, validation FR/EN, virgule, distinction zéro/inconnu ; aucune publication ni ajustement alimentaire |
| Sauvegarde et concurrence      | TESTED  | Transaction finale/outbox/reçu, rollback, double appui, perte de réponse, réouverture SQLite, propriétaire et revue périmée                                       |
| Médias avant clôture           | TESTED  | Photos/vidéos sur séance active, conservation après finalisation, sélection en cours bloquant la fermeture, tombstones et nettoyage après abandon                 |
| Migration et protocole distant | TESTED  | SQLite v6→v7 sans réécriture ; septième migration PostgreSQL, calories bornées, RPC idempotente et RLS propriétaire                                               |
| Validation sur téléphone       | BLOCKED | Hôtes natifs simulés ; appareil/émulateur indisponible                                                                                                            |

223 tests passent dans 28 fichiers ; formatage, ESLint, TypeScript et exports Hermes Android/iOS validés. Aucun package supplémentaire. Les 277 critères contractuels restent intacts ; auth, sync et publication sociale restent à livrer.

## Lot 15 — exercices personnalisés — 2026-09-09

§18 passe à DONE pour les parcours locaux. Création avec les sept types de suivi, muscles, équipement, instructions, repos par défaut et médias facultatifs après enregistrement. La fiche est accessible depuis la bibliothèque, les séances, les routines et l’historique. Voir [CUSTOM_EXERCISES.md](CUSTOM_EXERCISES.md). Le catalogue §15 et le sélecteur avancé §19 restent IN_PROGRESS.

| Fonction                          | Statut  | Preuve / limite                                                                                                                   |
| --------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Définition et sept types de suivi | TESTED  | Formulaire FR/EN, limites, champs applicables, complétion et repos ; mêmes entités et moteur Training                             |
| Routines et partage portable      | TESTED  | Cibles, instructions, type et repos conservés ; import indépendant sans pièces jointes ni URI privés                              |
| Création et réessais              | TESTED  | UUID stable, perte de réponse après commit sans doublon, conflit de définition, propriétaire et réouverture SQLite                |
| Photos et vidéos d’exercice       | TESTED  | Fiche, légendes, suppression, fichiers séparés des séances, pannes/outbox, récupération Android idempotente et fermeture protégée |
| Migration et protocole distant    | TESTED  | SQLite v7→v8 sans réécriture des définitions/outbox ; huitième migration PostgreSQL, contraintes, RPC et RLS propriétaire         |
| Validation sur téléphone          | BLOCKED | Hôtes natifs simulés ; appareil/émulateur indisponible                                                                            |

248 tests passent dans 30 fichiers ; formatage, ESLint sans avertissement, TypeScript et exports Hermes Android/iOS validés. Aucune nouvelle dépendance. Les 277 critères originaux restent intacts ; le transfert cloud des fichiers reste à livrer.

## Lot 16 — sélecteur d’exercices — 2026-09-12

§19 passe à DONE pour la bibliothèque locale. Recherche instantanée, filtres combinés, favoris durables, récents issus des séances, cartes avec miniature et sélection multiple ordonnée sont disponibles dans Training et les routines. Voir [EXERCISE_PICKER.md](EXERCISE_PICKER.md). Le catalogue natif §15 reste IN_PROGRESS ; le filtre Personnalisés reflète les définitions créées ou importées actuellement disponibles.

| Fonction                 | Statut  | Preuve / limite                                                                                                                                                   |
| ------------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recherche et filtres     | TESTED  | Casse/accents/espaces normalisés, muscles secondaires, équipement, type, favoris/récents/personnalisés combinés, vide et réinitialisation                         |
| Favoris et récents       | TESTED  | SQLite par propriétaire, réouverture, écriture idempotente, pannes et corruption sans effacement ; usages dédupliqués hors séances abandonnées/futures/étrangères |
| Cartes et pagination     | TESTED  | Nom, muscle, équipement, photo locale et remplacement sans photo, erreur/rechargement ; 30 résultats par page, homonymes distincts                                |
| Sélection multiple       | TESTED  | Ordre conservé entre filtres/pages, retrait, remise à zéro, ajout en séance et routine, une série initiale par exercice                                           |
| Atomicité et réessais    | TESTED  | Enfants/outbox/reçu atomiques, échecs intermédiaires et du reçu, double appui, réponse perdue, réouverture et absence de résurrection                             |
| Protocole distant        | TESTED  | Vraie outbox des deux destinations, RPC/RLS PostgreSQL existantes, ordre et répétitions ; favoris/reçus locaux                                                    |
| Validation sur téléphone | BLOCKED | Hôtes natifs simulés ; appareil/émulateur indisponible                                                                                                            |

266 tests passent dans 32 fichiers. Aucun package ni migration supplémentaire : SQLite v8 et huit migrations PostgreSQL. Les 277 critères originaux restent intacts ; favoris cloud et catalogue prérempli ne sont pas déclarés livrés.

## Lot 17 — minuteur de repos — 2026-09-12

§25 passe à DONE pour le parcours local implémenté. Sept préréglages, durée personnalisée, +15/-15/Skip et notification locale avec activation explicite sont disponibles dans la séance. L’échéance SQLite conserve le temps restant pendant les interruptions ; le système prend en charge l’alerte programmée. Voir [REST_TIMER.md](REST_TIMER.md) pour les garanties et limites de livraison native.

| Fonction                       | Statut  | Preuve / limite                                                                                                                       |
| ------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Réglages et actions            | TESTED  | Sept préréglages, personnalisé 1–3600 secondes, ajustements bornés, arrêt, réglage durable par propriétaire                           |
| Atomicité et réessais          | TESTED  | Échéance/outbox/réglage/reçu atomiques ; rollback, réponse perdue, double appui, fermeture de séance et isolation                     |
| Reprise et arrière-plan        | TESTED  | Calcul depuis l’échéance UTC, retour au premier plan, réouverture SQLite, absence de prolongation ou reprogrammation après expiration |
| Programmation locale           | TESTED  | Adaptateur Expo simulé, canal Android, permission explicite, FR/EN, inventaire système, remplacement et annulation, erreur/réessai    |
| Intégration Training           | TESTED  | Observation après commit, tours de superset, bilan final, clôture pendant programmation, regroupement des demandes et reprise         |
| Protocole distant              | TESTED  | Échéances et Skip par la RPC workout existante, répétitions et RLS ; réglages/notifications/reçus locaux                              |
| Livraison réelle sur téléphone | BLOCKED | Appareil/émulateur indisponible ; permissions, écran verrouillé, restrictions système et précision des alarmes à vérifier             |

292 tests passent dans 35 fichiers ; formatage, ESLint sans avertissement, TypeScript, compatibilité Expo et exports Hermes Android/iOS validés. SQLite reste en v8 avec huit migrations PostgreSQL. Module `expo-notifications` ajouté et correctifs Expo SDK 57 alignés. Les 277 critères originaux restent intacts ; aucune notification push distante ni garantie de livraison native non testée n’est annoncée.

## Lot 18 — saisie des séries et effort — 2026-09-12

§20, §21 et §23 passent à DONE pour leurs parcours locaux. La saisie conserve les brouillons lors des changements de mode/unité, expose les choix rapides RPE/RIR et permet de réessayer une préférence de profil non sauvegardée. Les huit types de séries sont vérifiés jusqu’au redémarrage et à la copie en routine. Voir [SET_ENTRY.md](SET_ENTRY.md).

| Fonction                 | Statut  | Preuve / limite                                                                                                                                                     |
| ------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Champs et saisie rapide  | TESTED  | Numéro, précédent, mesures, effort et complétion ; clavier numérique direct déclaré, décimales, saisies rapprochées et sauvegarde canonique                         |
| Brouillons et validation | TESTED  | Invalides sans écriture, conservation kg/lb et RPE/RIR/OFF, blocage des champs visibles, conversion sans réinterprétation et source actualisée après perte de focus |
| Types de séries          | TESTED  | NORMAL/WARMUP/DROP_SET/FAILURE et AMRAP/BACKOFF/MYO_REP/CUSTOM ; sélection UI, réouverture SQLite, copie en routine, échauffements hors volume de travail           |
| RPE et RIR               | TESTED  | RPE 6–10 par demi-point, RIR 0–10 entier, choix rapide, effacement nullable et indépendance des valeurs                                                             |
| Profil et précédent      | TESTED  | Préférence durable RPE/RIR/OFF, échec sans faux succès et réessai ; précédent adapté au mode, aucune charge fictive poids du corps                                  |
| Validation sur téléphone | BLOCKED | Hôtes natifs simulés ; ouverture réelle du clavier, gestes, lecteurs d’écran et vitesse perçue à vérifier                                                           |

308 tests passent dans 37 fichiers ; formatage, ESLint sans avertissement, TypeScript et exports Hermes Android/iOS validés. Aucune nouvelle dépendance ni migration. Les 277 critères originaux restent intacts ; les fonctionnalités de catalogue, d’authentification et de synchronisation complète gardent leurs statuts propres.

## Lot 19 — muscles et équipements — 2026-09-12

§16 et §17 passent à DONE pour leurs parcours locaux. Les 19 muscles et 13 équipements contractuels disposent d’identifiants stables, de libellés FR/EN et de listes recherchables dans la création et les filtres. Les extensions libres restent possibles. §15 reste IN_PROGRESS pour le catalogue initial, les alias et la provenance. Voir [TRAINING_TAXONOMY.md](TRAINING_TAXONOMY.md).

| Fonction                  | Statut  | Preuve / limite                                                                                                     |
| ------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------- |
| Référentiels extensibles  | TESTED  | 32 entrées, correspondances FR/EN/identifiants, accents et valeurs personnelles                                     |
| Création et rôles         | TESTED  | Choix principal, secondaires multiples/désélection, exclusion du principal et déduplication entre langues           |
| Recherche et présentation | TESTED  | Filtres combinés sur les deux rôles et l’équipement, changement de langue, fiches, bilan et statistiques localisés  |
| Compatibilité             | TESTED  | Lectures sans réécriture des exercices/outbox ; routine exportée/importée avec identifiants et extensions conservés |
| Statistiques              | TESTED  | Comptage principal/secondaire/combiné conservé ; aucune fusion rétroactive des synonymes                            |
| Validation sur téléphone  | BLOCKED | Hôtes natifs simulés ; rendu, gestes et lecteurs d’écran à vérifier sur appareil                                    |

315 tests passent dans 39 fichiers ; formatage, ESLint, TypeScript et exports Hermes Android/iOS validés. Aucune nouvelle dépendance ni migration. Les 277 critères originaux restent intacts.

## Lot 20 — bibliothèque d’exercices (§15) — 2026-09-12

§15 passe à DONE pour le catalogue local, les alias et la provenance. Un catalogue initial original de 11 exercices (couvrant les sept types de suivi, avec instructions FR/EN et alias français) est installé de manière atomique et idempotente par propriétaire. Les alias personnalisés, la provenance (`CUSTOM | GYMTRACK | IMPORTED`) et l’export portable de routine v3 sont intégrés sans réécrire les anciennes données. Voir [EXERCISE_CATALOG.md](EXERCISE_CATALOG.md).

| Fonction                      | Statut  | Preuve / limite                                                                                                                                              |
| ----------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Catalogue initial original    | TESTED  | 11 exercices originaux, 7 types de suivi, taxonomie canonique §16–17, instructions FR/EN, alias français, provenance GYMTRACK, aucun média ni dataset tiers  |
| Installation atomique/reprise | TESTED  | Reçu `exercise_catalog:<ownerId>:v1`, concurrence, réouverture SQLite, isolation propriétaire, rollback complet, reçu corrompu refusé et homonymes préservés |
| Alias et provenance           | TESTED  | Normalisation/déduplication, limite 20 alias × 120 caractères, recherche par alias, filtre Personnalisés excluant GYMTRACK, affichage FR/EN dans les fiches  |
| Partage de routine v3         | TESTED  | Alias et provenance conservés en v3, compatibilité v1/v2 vérifiée, rejet des champs v3 en v2 et provenance IMPORTED à l’import                               |
| Migration PostgreSQL et RPC   | TESTED  | Neuvième migration (`valid_exercise_aliases`, `exercise_catalog_metadata`), payloads historiques acceptés, valeurs invalides refusées, idempotence et RLS    |
| Validation téléphone et cloud | BLOCKED | Hôtes natifs simulés et PostgreSQL embarqué ; appareil/émulateur et synchronisation cloud réelle non vérifiés ; aucun média prérempli inclus                 |

325 tests passent dans 41 fichiers ; formatage, ESLint sans avertissement, TypeScript et exports Hermes Android/iOS validés. SQLite reste en v8 avec neuf migrations PostgreSQL ; aucune nouvelle dépendance. Les 277 critères originaux restent intacts.

## Lot 21 — Nutrition Core (§38–§56, §58–§69) — 2026-09-13

§38–§40, §42–§48, §50–§56 et §58–§69 passent à `DONE` pour leurs parcours locaux hors ligne et leur protocole synchronisable. §41 reste `IN_PROGRESS` (consommé, macros, fibres/micros et total partiel livrés ; objectif/restant dépendent des objectifs §82–§87), §49 reste `IN_PROGRESS` (licences documentées dans [FOOD_DATA_LICENSING.md](FOOD_DATA_LICENSING.md) et adaptateurs USDA/OFF testés avec HTTP simulé uniquement ; appels réseau réels non exécutés) et §57 reste `IN_PROGRESS` (validation GS1 EAN-8/EAN-13/UPC-A/UPC-E, lookup manuel Custom→Cache→Remote et création d’aliment préremplie testés ; le scan caméra natif requiert `expo-camera` et un test sur appareil). Voir [NUTRITION_CALCULATIONS.md](NUTRITION_CALCULATIONS.md) et [FOOD_DATA_LICENSING.md](FOOD_DATA_LICENSING.md).

| Fonction                              | Statut      | Preuve / limite                                                                                                                                                                                                      |
| ------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nutriments, portions et normalisation | TESTED      | 35 clés canoniques + `extraMicros`, conversions sans perte (`kcal↔kJ`, `g↔mg↔µg`, `sodium↔sel`), portions fractionnaires/libres, inconnus préservés (`undefined`/`—`) et snapshots immuables vérifiés                |
| Qualité et signalements (§59–§60)     | TESTED      | Score 0–100, vérifications de plausibilité Atwater/macros, étiquettes honnêtes (`VERIFIED\|TRUSTED\|COMMUNITY\|PERSONAL`) et persistance/sync des signalements `food_reports`                                        |
| Providers, cache et recherche         | TESTED      | 32 aliments originaux FR/EN (`InternalFoodProvider`), aliments privés (`user_foods`), cache SQLite local (`food_cache` TTL + fallback périmé hors ligne), recherche classée/paginée, OFF/USDA simulés (0 scraping)   |
| Journal, créneaux et opérations       | TESTED      | 4 créneaux par défaut (seed idempotent au démarrage) + créneaux illimités, date/semaine/calendrier, récents/fréquents/favoris, Quick Log, Quick Add étendu, multi-jours, copie/comme hier, move, bulk, notes privées |
| Interface raccordée hors ligne        | TESTED      | `DiaryView`/`ConnectedDiaryView` intégré dans `app/index.tsx` (plafond 5 onglets conservé), 166 clés FR/EN paritaires, test E2E hors ligne sur fichier SQLite avec fermeture/réouverture                             |
| SQLite v9 et PostgreSQL #10           | TESTED      | Tables `user_foods`, `meal_slots`, `food_notes`, `food_reports`, `food_cache` (local), métadonnées additives sur `food_diary_entries`, upgrade non destructif v8→v9, RPC `apply_local_operation`, FK composites, RLS |
| Caméra code-barres (§57) & réseau     | IN_PROGRESS | Lookup manuel/checksum testé ; scan caméra `expo-camera`, appels live USDA/OFF, haptique/rendu natif sur appareil et transport cloud actif non encore vérifiés                                                       |

364 tests passent dans 45 fichiers ; formatage, ESLint sans avertissement, TypeScript et exports Hermes Android (1648 modules) / iOS (1512 modules) validés. SQLite passe en v9 avec dix migrations PostgreSQL et aucune nouvelle dépendance. Les 277 critères originaux restent intacts.

## Lot 22 — repas, recettes, objectifs et analytique nutritionnelle (§41, §70–§75, §82–§95) — 2026-09-14

§41, §70–§73 et §82–§95 passent à `DONE` pour leurs parcours locaux hors ligne et leur protocole synchronisable. §74 reste `IN_PROGRESS` (parser JSON-LD `schema.org/Recipe` hors ligne + confirmation explicite testés ; le fetch HTTP d’une URL distante via proxy serveur reste à brancher) et §75 reste `IN_PROGRESS` (`RestaurantFoodProvider` sans scraping et état `CONFIG_REQUIRED` testés ; aucun dataset restaurant tiers licencié n’est encore chargé). Voir [NUTRITION_CALCULATIONS.md](NUTRITION_CALCULATIONS.md).

| Fonction                              | Statut      | Preuve / limite                                                                                                                                                                                                  |
| ------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repas enregistrés & recettes (§70–72) | TESTED      | CRUD, multiplicateur, total/par portion/pour 100 g sans fabriquer de zéros, snapshots immuables et reçus d’idempotence sur SQLite v10 + UI `SavedMealsView` / `RecipeEditor`                                     |
| Import bloc & JSON-LD (§73–§74)       | TESTED      | Parsing texte FR/EN, JSON-LD/HTML `schema.org/Recipe`, matching catalogue en lecture seule et porte de confirmation explicite (`confirmed: true`) ; fetch URL distant serveur non branché (§74 `IN_PROGRESS`)    |
| Provider Restaurant (§75)             | IN_PROGRESS | `RestaurantFoodProvider` injectable (0 scraping, `CONFIG_REQUIRED` sans dataset autorisé, `TRUSTED` avec dataset) ; datasets externes licenciés à fournir                                                        |
| Objectifs, Training-Aware & Énergie   | TESTED      | Grammes ↔ pourcentages (100 % ±0,01 Zod/SQLite/PG), jours de semaine, auto-détection `workouts`, objectifs par repas, Mifflin-St Jeor non médical, déduplication calories d’exercice, net carbs US/EU            |
| Analytique & Résumé (§41, §92–§95)    | TESTED      | Résumé consommé/objectif/restant sur Diary, tableau de bord 5 modes, vue des 35 nutriments, contributeurs neutres et macros par repas, inconnus conservés (`—`) et intégrés dans `ConnectedDiaryView`            |
| SQLite v10 et PostgreSQL #11          | TESTED      | 6 nouvelles tables synchronisables (`saved_meals`, `saved_meal_items`, `recipes`, `recipe_ingredients`, `nutrition_goals`, `daily_nutrition_overrides`), FK composites, checks pourcentages, RLS et RPC 24 types |
| Validation appareil & réseau          | BLOCKED     | Hôtes React Native simulés et PostgreSQL embarqué ; rendu/gestes sur téléphone, proxy web §74 et transport cloud actif non vérifiés                                                                              |

418 tests passent dans 51 fichiers ; formatage, ESLint sans avertissement, TypeScript et exports Hermes Android (1665 modules) / iOS (1533 modules) validés. SQLite passe en v10 avec onze migrations PostgreSQL et aucune nouvelle dépendance. Les 277 critères originaux restent intacts.

## Lot 23 — santé, activité, progression, agrégats et Today (§12, §96–§112, §231, §233–§234) — 2026-09-15

§12, §96–§99, §101–§104, §107–§111, §231 et §233–§234 passent à `DONE` pour leurs parcours locaux hors ligne et leur protocole synchronisable. §100 (`STEPS`) reste `IN_PROGRESS` (saisie manuelle/importée et garde anti-fabrication testées ; la synchronisation podomètre Apple Health / Health Connect n’est pas connectée), §112 (`LOGGING REMINDERS`) reste `IN_PROGRESS` (préférences, heures calmes et adaptateur de planification testés ; livraison OS sur téléphone non encore vérifiée) et §105–§106 (`PROGRESS PHOTOS` / `PHOTO COMPARISON`) restent `NOT_STARTED`.

| Fonction                                 | Statut      | Preuve / limite                                                                                                                                                                                                   |
| ---------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Eau, activité, pas & jeûne (§96–§102)    | TESTED      | Hydratation canonique ml (`ml\|L\|oz`), reçus `health-op`, cardio + MET non médical, déduplication §90, ajustement calorique, pas manuels sans fabrication, jeûne optionnel non médical (`one_active_fast`)       |
| Poids, mensurations & progrès (§103–111) | TESTED      | Poids canonique kg + moyenne mobile 7 j (`7D\|30D\|90D\|1Y\|ALL`), 9 types de mensurations par défaut + custom, vue Progression, bilan hebdomadaire, groupes alimentaires neutres, clôture de journée, 4 streaks  |
| Événements & agrégats (§231, §233–§234)  | TESTED      | `domain_events`, `daily_aggregates` et `training_aggregates` strictement locaux (hors `sync_queue`), transactionnels, reconstructibles après purge complète, alignés sur `epley` / `buildPerformance` / §90       |
| Today unifié & Progression (§12, §9)     | TESTED      | `ConnectedTodayView` + `QuickActionSheet` + `CompleteDayModal` dans `app/index.tsx` (`Aujourd’hui \| Nutrition`) et `ConnectedProgressView` dans `app/history.tsx` (`Progression`) ; plafond 5 onglets préservé   |
| SQLite v11 et PostgreSQL #12             | TESTED      | 9 nouvelles tables synchronisables + 3 tables locales dérivées, FK composites, index `(owner_id, source, externalEventId)` (§175), `one_active_fast`, RLS `owner_read`, RPC étendue aux 33 tables synchronisables |
| Podomètre natif & rappels OS (§100, 112) | IN_PROGRESS | Apple Health / Health Connect non branchés ; livraison des notifications OS sur téléphone et rendu natif appareil non encore vérifiés                                                                             |

462 tests passent dans 58 fichiers ; formatage, ESLint sans avertissement, TypeScript et exports Hermes Android (1700 modules) / iOS (1564 modules) validés. SQLite passe en v11 avec douze migrations PostgreSQL et aucune nouvelle dépendance. Les 277 critères originaux restent intacts.

## Lot 24 — auth, onboarding, isolation des comptes et synchronisation bidirectionnelle (§10, §11, §163–§165, §167) — 2026-09-16

§11 (`ONBOARDING GLOBAL`) passe à `DONE` pour ses parcours locaux hors ligne et son protocole synchronisable. §10 (`AUTHENTIFICATION`) passe de `NOT_STARTED` à `IN_PROGRESS` (client GoTrue REST injectable, `SecureSessionStore`, isolation des bases par compte `gymtrack-<uuid>.db`, migration explicite confirmée des données locales et UI `AuthScreen`/`LocalMigrationPrompt` livrés et testés ; les identifiants Supabase live, les SDK OAuth natifs Apple/Google sur appareil, la vérification e-mail réelle et la suppression de compte §181 restent ouverts). §163 (`SYNC QUEUE`), §165 (`CONFLICT RESOLUTION`) et §167 (`DATABASE AUTH`) restent honnêtement `IN_PROGRESS` malgré la livraison et les tests 2-appareils PGlite du moteur bidirectionnel, des curseurs keyset, du compactage sûr et de la résolution explicite des conflits (`KEEP_LOCAL` / `KEEP_REMOTE` / `MERGED`).

| Fonction                                        | Statut  | Preuve / limite                                                                                                                                                                                                           |
| ----------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transport Auth GoTrue & stockage session (§10)  | TESTED  | `createSupabaseAuthTransport` (refus explicite `CONFIG_REQUIRED` sans clés, 0 fausse auth, mapping d’erreurs HTTP GoTrue), `createExpoSecureSessionStore` + fallback mémoire, `AuthService` (e-mail, mot de passe, reset) |
| Isolation par compte & migration locale (§167)  | TESTED  | `databaseNameForAccount` (`gymtrack-<uuid>.db`), inspection des 34 tables, migration atomique parent-avant-enfant uniquement si `confirmed: true`, reçu d’idempotence, rollback complet, `gymtrack.db` préservé intact    |
| Onboarding progressif 6 étapes (§11)            | TESTED  | `OnboardingFlow` + `src/services/onboarding.ts` : 6 étapes optionnelles/skippables, équipement canonique §17, allergènes/régimes, aperçu Mifflin-St Jeor non médical, reprise sur disque SQLite v12 et synchronisation    |
| Sync bidirectionnelle & curseurs (§163)         | TESTED  | `pullRemoteChanges` sur les 34 tables `SYNCABLE_ENTITY_ORDER` en pagination keyset `(updated_at, id)`, garde anti-écrasement local, `PERMANENT_ERROR`, compactage sûr des seules opérations `SYNCED`                      |
| Résolution explicite des conflits (§165)        | TESTED  | Table locale `sync_conflicts`, détection push/pull sans LWW silencieux, résolution atomique `KEEP_LOCAL` / `KEEP_REMOTE` / `MERGED` (champ par champ) + UI `SyncStatusCard` & `ConflictResolver` dans `app/profile.tsx`   |
| SQLite v12 & PostgreSQL #13 (2 appareils)       | TESTED  | `user_profiles` (unicité active, owner immutable, checks JSONB, RLS `owner_read`), `sync_cursors`, `sync_conflicts`, `apply_local_operation` (34 tables), `pull_owner_changes` & `get_remote_entity` vérifiés 2-appareils |
| Instance Supabase live, OAuth natif & appareils | BLOCKED | Aucune instance Supabase distante configurée ; SDK natifs Sign in with Apple / Google Sign-In, flux e-mail réel, suppression de compte §181, exécution sur téléphone et stress réseau multi-appareils non vérifiés        |

514 tests passent dans 65 fichiers ; formatage, ESLint sans avertissement, TypeScript et exports Hermes Android (1725 modules) / iOS (1589 modules) validés. SQLite passe en v12 avec treize migrations PostgreSQL (34 tables synchronisables) et aucune nouvelle dépendance. Les 277 critères originaux restent intacts.

## Lot 25 — photos de progression, planification de repas, bibliothèque de recettes, courses et garde-manger (§105–§106, §113–§124, §170) — 2026-09-17

§105 (`PROGRESS PHOTOS`), §106 (`PHOTO COMPARISON`), §113–§123 (`MEAL PLANNER`, `MEAL PLANNER INPUTS`, `MEAL PLAN GENERATION`, `SWAP MEAL`, `LOG FROM PLAN`, `RECIPE LIBRARY`, `GROCERY LIST`, `GROCERY NORMALIZATION`, `PANTRY`, `GROCERY CATEGORIES`, `GROCERY SHARING`) et §170 (`DATABASE PLANNING`) passent à `DONE` pour leurs parcours hors ligne complets, leurs contrats SQLite v13 et leur réplication PostgreSQL #14 validée en PGlite. §124 (`SHOPPING PROVIDER`) passe à `IN_PROGRESS` : l’abstraction `GroceryProvider` et `GroceryProviderRegistry` sont livrées et testées, avec `UnconfiguredGroceryProvider` renvoyant honnêtement `CONFIG_REQUIRED` tant qu’aucune API marchand autorisée n’est configurée (zéro scraping, zéro faux checkout). Le plafond de cinq onglets dans `app/_layout.tsx` est préservé : `PHOTOS` s’intègre dans `ConnectedProgressView.tsx` et la planification (Plan repas, Recettes, Courses, Garde-manger) s’intègre via bascule `Entraînement | Plan repas` dans `app/plan.tsx`.

| Fonction                                                          | Statut      | Preuve / limite                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Photos de progression privées & comparaison (§105–§106)           | TESTED      | `ProgressPhotoService` + `photoNative.ts` (`visibility: 'PRIVATE'` verrouillé Zod/SQLite/PG, `PHOTO_PRIVACY_VIOLATION`, journal local `progress_photo_files`, `recover()` au boot, `ProgressPhotosView` + `PhotoComparisonView` côte à côte & slider)    |
| Bibliothèque de 24 recettes originales FR/EN (§118)               | TESTED      | `RECIPE_LIBRARY_ITEMS` (24 recettes originales couvrant 4 créneaux, 3 budgets, 5–45 min, nutriments recalculés depuis les ingrédients), `filterRecipeLibrary` avec exclusion stricte des allergènes FR/EN, `RecipeLibraryView`                           |
| Planificateur de repas, swap & log 1-clic (§113–§117)             | TESTED      | `generateMealPlan` (1–14 j, 1–6 repas, scaling 0,5–3,0× par pas 0,25, boost jours d’entraînement, recalcul intégral depuis ingrédients + recettes perso), `swapMealPlanMeal`, `logMealFromPlan` (snapshot immuable + reçu `plan-log`), `MealPlannerView` |
| Liste de courses, normalisation, catégories & partage (§119–§123) | TESTED      | `generateGroceryListFromMealPlan` (fusion `500g+1kg→1.5kg`, `250ml+1l→1.25l`, préservation des unités incompatibles, 9 catégories, soustraction garde-manger `Already have`), export texte & JSON portable v1 sans IDs perso + import validé             |
| Garde-manger / Pantry (§121)                                      | TESTED      | `listPantryItems`, `upsertPantryItem`, `adjustPantryQuantity`, `deletePantryItem`, `listExpiringPantryItems`, `PantryView` (badges expiré / expire bientôt / stock bas, contrôles +/-)                                                                   |
| Abstraction `GroceryProvider` (§124)                              | IN_PROGRESS | `GroceryProvider`, `GroceryProviderRegistry` & `UnconfiguredGroceryProvider` (`CONFIG_REQUIRED`, zéro scraping) ; aucun fournisseur marchand/livraison live autorisé configuré                                                                           |
| SQLite v13 & PostgreSQL #14 (41 tables synchronisables, §170)     | TESTED      | `planningPhotosMigration.ts` + `202609170001_planning_and_progress_photos.sql` : 7 tables synchronisables, FK composites, `visibility='PRIVATE'`, RLS `owner_read`, RPC étendues à 41 tables, `progress_photo_files` strictement SQLite                  |
| Stockage cloud photos & exécution appareil réel                   | BLOCKED     | Aucun bucket Storage cloud distant (§178) ni vérification caméra/photothèque physique sur iOS/Android                                                                                                                                                    |

554 tests passent dans 71 fichiers ; formatage, ESLint sans avertissement, TypeScript et exports Hermes Android (1635 modules, 5,7 Mo) / iOS (1640 modules, 5,7 Mo) validés. SQLite passe en v13 avec quatorze migrations PostgreSQL (41 tables synchronisables) et aucune nouvelle dépendance. Les 277 critères originaux restent intacts.

## Lot 26 — Smart Logging, Coach IA unifié et suivi santé sensible optionnel (§76–§81, §125–§136, §171, §173, §179, §227) — 2026-09-18

§77 (`RÈGLE MEAL SCAN`), §80 (`VOICE LOG REVIEW`), §128–§131 (`AI CONTEXT PERMISSIONS`, `AI ACTION SAFETY`, `AI ROUTINE CREATION`, `AI MEAL CREATION`), §133–§136 (`SUIVI MÉDICAMENT OPTIONNEL`, `GLP-1 REMINDERS`, `SIDE EFFECT TRACKING`, `HEALTH DATA SECURITY`), §171 (`DATABASE HEALTH`), §173 (`DATABASE AI`), §179 (`TEMPORARY AI IMAGES`) et §227 (`MEDICAL SAFETY`) passent à `DONE` pour leurs parcours hors ligne complets, leurs verrous de confirmation et de confidentialité et leur réplication PostgreSQL #15 validée en PGlite. §76 (`MEAL SCAN`), §78 (`MEAL SCAN PROVIDER`), §79 (`VOICE LOGGING`), §81 (`VOICE PROVIDER`), §125–§127 (`AI NUTRITION COACH`, `QUESTIONS COACH`, `UNIFIED FITNESS COACH`) et §132 (`AI PROVIDER ABSTRACTION`) passent honnêtement à `IN_PROGRESS` : les interfaces fournisseur, le parseur NLP FR/EN hors ligne, le coach analytique déterministe local et les revues de confirmation sont livrés et testés, mais aucune clé API Vision/STT/LLM cloud live (proxy serveur) ni capture micro/caméra physique n’est configurée. Le plafond de cinq onglets dans `app/_layout.tsx` reste strictement préservé (`TODAY | NUTRITION | COACH` dans `app/index.tsx`, `SMART_LOG` dans `ConnectedDiaryView.tsx`, `MEDICATION` dans `ConnectedProgressView.tsx`).

| Fonction                                                                | Statut      | Preuve / limite                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Smart Logging Meal Scan & Voice Log + revue obligatoire (§76–§81, §179) | TESTED      | `LocalFoodTextParser` FR/EN, `scanMealPhoto`, `transcribeAndParseVoiceMeal`, revue éditable (`requiresConfirmation: true`, `SMART_LOG_CONFIRMATION_REQUIRED`, reçu `smart-log`), purge auto/TTL `temp_ai_images` sauf `keepExplicit`, `MealScanView` & `VoiceLogView` |
| Coach IA unifié, permissions & brouillons confirmés (§125–§132)         | TESTED      | `LocalAnalyticsCoachProvider`, `getAiPermissions`/`saveAiPermissions` (photos, notes privées & médicament OFF par défaut), `buildPermissionedAiContext` filtré, `proposeRoutineDraft`/`proposeMealDraft` recalculé depuis catalogue, `confirmAiDraft` atomique        |
| Suivi médicament/GLP-1 optionnel, effets & sécurité (§133–§136, §227)   | TESTED      | Désactivé par défaut, porte d’acceptation non médicale (`MEDICATION_MEDICAL_ACK_REQUIRED`), `MedicalDisclaimerBanner`, `visibility: 'PRIVATE'` verrouillé Zod/SQLite/PG, effets secondaires 1–5, rappels utilisateur opt-in annulés à la désactivation                |
| SQLite v14 & PostgreSQL #15 (47 tables synchronisables, §171, §173)     | TESTED      | `aiSmartHealthMigration.ts` + `202609180001_ai_smart_logging_glp1.sql` : 6 tables synchronisables, FK composites, `visibility='PRIVATE'`, `one_active_ai_permissions`, RLS `owner_read`, RPC 47 tables ; `temp_ai_images` strictement SQLite                          |
| Providers cloud Vision / STT / LLM & micro/caméra physiques             | IN_PROGRESS | `UnconfiguredMealVisionProvider`, `UnconfiguredSpeechProvider` & `UnconfiguredRemoteAiProvider` renvoient honnêtement `CONFIG_REQUIRED` (zéro clé `EXPO_PUBLIC_` secrète) ; capture audio/caméra physique iOS/Android non vérifiée                                    |

598 tests passent dans 77 fichiers ; formatage, ESLint sans avertissement, TypeScript et exports Hermes Android (1656 modules, 6 Mo) / iOS (1661 modules, 6 Mo) validés. SQLite passe en v14 avec quinze migrations PostgreSQL (47 tables synchronisables) et aucune nouvelle dépendance. Les 277 critères originaux restent intacts.

## Lot 27 — réseau social, confidentialité nutrition, partage de journal, groupes, modération et notifications (§137–§150, §172, §225) — 2026-09-19

§140 (`NUTRITION PRIVACY`), §141 (`DIARY SHARING`), §142 (`COPY FRIEND MEAL`), §146 (`BLOCKING`), §147 (`REPORTING`), §148 (`LEADERBOARDS`), §149 (`USER COMPARISON`), §172 (`DATABASE SOCIAL`) et §225 (`ABUSE PREVENTION`) passent à `DONE` pour leurs services hors ligne complets, leurs garanties strictes de confidentialité (partage nutritionnel `PRIVATE` par défaut, notes alimentaires privées et suivi médicament/GLP-1 jamais partageables, liens hachés SHA-256 révocables, blocage bidirectionnel atomique, classements et comparaisons strictement opt-in), leurs interfaces React Native FR/EN, leur schéma SQLite v15 et leur réplication PostgreSQL #16 validée en PGlite (62 tables synchronisables + RPC serveur `check_rate_limit`). §137 (`SOCIAL NETWORK`), §138 (`FOLLOW SYSTEM`), §139 (`WORKOUT FEED`), §143 (`COMMUNITY FEED`), §144 (`GROUPS`), §145 (`GROUP POSTS`) et §150 (`NOTIFICATIONS`) passent honnêtement à `IN_PROGRESS` : les flux sociaux locaux, groupes modérés, notifications granulaires à 14 types et politiques RLS PostgreSQL sensibles au blocage sont implémentés et testés, mais aucun backend social multi-utilisateurs hébergé en direct ni passerelle push APNs/FCM n’est configuré. Le plafond de cinq onglets dans `app/_layout.tsx` reste strictement préservé (`PROFILE | SOCIAL` dans `app/profile.tsx`, section `SHARING` dans `ConnectedDiaryView.tsx`, badge notifications dans `app/index.tsx`).

| Fonction                                                                              | Statut      | Preuve / limite                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Graphe social, blocage bidirectionnel, feed & signalements (§137–139, §143, §146–147) | TESTED      | `socialGraph.ts`, `socialFeed.ts`, `SocialFeedView`, `SocialProfileView`, `FollowRequestsView`, `ReportModal` : blocage annule follows/demandes, `hideWeights`, réactions optimistes avec rollback sur échec (§223), anti-doublon signalement                                          |
| Confidentialité nutrition, partage journal & copie repas (§140–§142)                  | TESTED      | `diarySharing.ts`, `DiarySharingView`, `FriendDiaryViewer` : `PRIVATE` par défaut, `shareNotes=false` & `shareMedication=false` verrouillés Zod/SQLite/PG, liens SHA-256 révocables, copie repas ami en nouvelles `DiaryEntry` indépendantes + reçu idempotent `friend_copy`           |
| Classements opt-in & comparaison sécurisée (§148–§149)                                | TESTED      | `leaderboards.ts`, `LeaderboardsView`, `UserComparisonView` : opt-in obligatoire (`leaderboardOptIn`/`comparisonOptIn` OFF par défaut), blocage respecté, zéro fuite de poids/calories/nutrition/médicaments                                                                           |
| Groupes communautaires, modération, notifications & anti-abus (§144–145, §150, §225)  | TESTED      | `communityGroups.ts`, `notifications.ts`, `abusePrevention.ts`, `GroupsView`, `GroupDetailView`, `NotificationsView` : rôles `OWNER`/`MODERATOR`/`MEMBER`, file de modération, 14 types de notifications + heures silencieuses, `rate_limit_buckets` local + RPC PG `check_rate_limit` |
| SQLite v15 & PostgreSQL #16 (62 tables synchronisables, §172)                         | TESTED      | `socialMigration.ts` + `202609190001_social_community_notifications.sql` : 15 tables synchronisables, FK composites, RLS sensible à la visibilité et aux blocages (`is_blocked_between`), RPC 62 tables ; `notification_preferences` & `rate_limit_buckets` exclus du sync             |
| Backend social temps réel multi-comptes & push APNs/FCM                               | IN_PROGRESS | Aucun déploiement temps réel Supabase hébergé ni jeton push natif APNs/FCM actif ; tout le modèle local, les politiques RLS et la synchronisation PGlite sont vérifiés                                                                                                                 |

638 tests passent dans 83 fichiers ; formatage, ESLint sans avertissement, TypeScript et exports Hermes Android (1681 modules, 6,4 Mo) / iOS (1686 modules, 6,4 Mo) validés. SQLite passe en v15 avec seize migrations PostgreSQL (62 tables synchronisables) et aucune nouvelle dépendance. Les 277 critères originaux restent intacts.

## Lot 28 — intégrations, abonnements/feature flags, RGPD/exports/imports et UX plateforme (§151–§160, §174, §176, §178, §180–§183, §191–§192, §195–§197, §222–§223, §226, §232, §235–§242, §245) — 2026-09-20

§158–§159 (`SUBSCRIPTIONS`, `FEATURE FLAGS`), §174 (`DATABASE SUBSCRIPTIONS`), §176 (`FOOD SEARCH ENGINE`), §180 (`GDPR`), §182–§183 (`DATA EXPORT`, `PRINTABLE REPORT`), §191–§192 (`ALLERGENS ET DIETARY PREFERENCES`, `SEARCH HISTORY`), §195 (`ANALYTICS`), §222–§223 (`SEARCH DEBOUNCE`, `OPTIMISTIC UPDATES`), §226 (`IMAGE SECURITY`), §232 (`BACKGROUND JOBS`), §235–§242 (`HOME PERSONALIZATION`, `COACH PERSONALIZATION`, `FEATURE DISCOVERY`, `DATA IMPORT`, `SHARE CARDS`, `DEEP LINKS`, `SEARCH GLOBAL`, `COMMAND PALETTE DE DÉVELOPPEMENT`) et §245 (`SEED DATA`) passent à `DONE` pour leurs moteurs hors ligne complets, leurs garanties strictes de sécurité (abonnements/entitlements strictement `PULL_ONLY_ENTITY` côté PostgreSQL et refus `BILLING_SERVER_VERIFICATION_REQUIRED` côté client, `shareNutritionDefault = false` verrouillé Zod/SQLite/PG, zéro jeton OAuth en base, validation magic-bytes/EXIF des images, exports JSON excluant médicaments et notes privées par défaut, CSV protégé contre l’injection de formules, rapport HTML échappé XSS, imports atomiques avec prévisualisation, télémétrie soumise au consentement et purgée de tout PII/santé), leur schéma SQLite v16 et leur dix-septième migration PostgreSQL validée en PGlite (66 tables push / 68 tables pull + index FTS `user_foods` + 6 politiques de buckets Storage). §151–§157 (`APPLE HEALTH`, `HEALTH CONNECT`, `PARTNER INTEGRATIONS`, `STRAVA`, `WEAR OS`, `APPLE WATCH`, `WIDGETS`), §160 (`BILLING`), §178 (`STORAGE`), §181 (`ACCOUNT DELETE`), §196 (`ERROR TRACKING`) et §197 (`NOTIFICATION SCHEDULING`) passent honnêtement à `IN_PROGRESS` : les adaptateurs, modèles de snapshots, suppression locale intégrale, politiques Storage et façades de suivi sont livrés et testés, mais aucun pont natif HealthKit/Health Connect/Watch/Widgets compilé sur appareil, aucun proxy OAuth partenaire/billing App Store/Play Store/Stripe live, aucun bucket Storage Supabase distant, aucune purge cloud active ni DSN Sentry n’est configuré. Le plafond de cinq onglets dans `app/_layout.tsx` reste strictement préservé (`PROFILE | SOCIAL | MORE` dans `app/profile.tsx` via `ConnectedEcosystemView`, modals `GlobalSearchModal` / `HomePersonalizationSheet` / `ShareCardModal` dans `app/index.tsx`, écouteur deep-link dans `AppProvider.tsx`).

| Fonction                                                                                                                                          | Statut      | Preuve / limite                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Intégrations santé, partenaires, montres & widgets (§151–§157)                                                                                    | IN_PROGRESS | `healthIntegration.ts`, `partnerIntegration.ts`, `wearablesWidgets.ts`, `IntegrationsView` : adaptateurs `UNAVAILABLE`/`CONFIG_REQUIRED` honnêtes, déduplication anti-double-comptage + `activity_adjustments`, `shareNutritionDefault=false`, zéro jeton OAuth, snapshots Watch & 4 Widgets                  |
| Abonnements, 11 feature flags & billing vérifié serveur (§158–§160, §174)                                                                         | TESTED      | `billing.ts`, `subscriptions.ts`, `SubscriptionView` : `FREE/PRO/PRO_PLUS`, `BILLING_SERVER_VERIFICATION_REQUIRED`, `PULL_ONLY_ENTITY` PG, `feature_flags_cache` kill-switch + rollout déterministe ; provider store live `CONFIG_REQUIRED` (§160 `IN_PROGRESS`)                                              |
| Sécurité Storage/Images, RGPD, suppression, exports & imports (§178, §180–§183, §226, §238)                                                       | TESTED      | `storageSecurity.ts`, `gdpr.ts`, `dataExport.ts`, `dataImport.ts`, `PrivacyCenterView`, `ExportImportView` : 6 buckets privés + EXIF/magic-bytes, consentements, wipe local 68 tables (`DELETE`), JSON/CSV sécurisé, HTML XSS-safe, imports atomiques ; Storage/purge cloud `IN_PROGRESS`                     |
| Recherche globale, historique, debounce, télémétrie, jobs, personnalisation & seed (§176, §191–§192, §195–§197, §222–§223, §232, §235–§242, §245) | TESTED      | `globalSearch.ts`, `analyticsTelemetry.ts`, `backgroundJobs.ts`, `personalization.ts`, `GlobalSearchModal`, `ShareCardModal`, `HomePersonalizationSheet`, `DevCommandPalette` (`__DEV__`), `scripts/seed.ts` (`npm run seed`) ; DSN Sentry & planification OS native `IN_PROGRESS`                            |
| SQLite v16 & PostgreSQL #17 (66 push / 68 pull, FTS & 6 buckets Storage)                                                                          | TESTED      | `ecosystemPlatformMigration.ts` + `202609200001_ecosystem_subscriptions_gdpr.sql` : 6 tables sync + 3 locales, `PULL_ONLY_ENTITY` sur `subscriptions`/`entitlements`, `user_foods_fts_idx`, `storage_bucket_policies` (6 buckets privés), `subscription_events`, `feature_flags`, `account_deletion_requests` |

692 tests passent dans 91 fichiers ; formatage, ESLint sans avertissement, TypeScript et exports Hermes Android (1710 modules, 6,7 Mo) / iOS (1715 modules, 6,7 Mo) validés. SQLite passe en v16 avec dix-sept migrations PostgreSQL (68 tables synchronisables dont 2 pull-only) et aucune nouvelle dépendance. Les 277 critères originaux restent intacts.

## Lot 29 — Web Companion, Admin Web RBAC, journal d’audit immuable, E2E et durcissement (§184–§188, §193–§194, §206–§216, §243–§244, §270–§274) — 2026-09-21

§185–§188 (`ADMIN WEB`, `ADMIN FOOD`, `ADMIN CONTENT`, `AUDIT LOG`), §206–§216 (`E2E TRAINING` à `E2E INTEGRATION` — suites automatisées sur SQLite v17 disque, les E2E sur téléphones physiques restant explicitement externes), §228–§230 (`DATA CONSISTENCY`, `PRECISION`, `DELETIONS`), §243–§244 (`DOCUMENTATION`, `README`) et §270–§274 (`CONDITIONS DE QUALITÉ` & `SCÉNARIO PRODUIT COMPLET` pour leurs portes automatisées hors ligne/PGlite) passent à `DONE` ; §202–§203 (`TESTS UNITAIRES TRAINING`, `TESTS UNITAIRES NUTRITION`) et §205 (`OFFLINE TEST`) passent à `TESTED`. §184 (`WEB COMPANION` — interface React sémantique sur les 8 routes livrée et testée ; session Supabase hébergée en attente), §193–§194 (`PERFORMANCE`, `ACCESSIBILITY` — stress/pagination/a11y automatisés validés ; profilage et VoiceOver/TalkBack sur appareil physique externes) et les synthèses de phases §250–§267 sont portés honnêtement à `IN_PROGRESS` (conformément à §248/§275 : **0 section `NOT_STARTED`** sur les 277 critères, tout prérequis cloud/OAuth/billing/appareil physique restant clairement distingué). Le plafond de cinq onglets dans `app/_layout.tsx` reste strictement préservé.

| Fonction                                                                                  | Statut      | Preuve / limite                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web Companion 8 routes (`web/companion/`, §184)                                           | IN_PROGRESS | `model.ts`, `WebCompanionApp.tsx`, `tests/web-companion.test.tsx` (4 tests) : 8 routes (`login..profile`), raccourcis clavier `1..8`, ARIA landmarks, FR/EN, exports RGPD sans médicament/notes privées par défaut ; session Supabase hébergée en attente                                 |
| Admin Web RBAC, Admin Food/Content & Audit Log immuable (§185–§188)                       | TESTED      | `src/services/adminService.ts`, `web/admin/AdminWebApp.tsx`, SQLite v17 + PG #18 (`admin_roles`, `admin_audit_logs`, `admin_food_overrides`, 5 RPC `SECURITY DEFINER`, triggers `AUDIT_LOG_IMMUTABLE`), `tests/admin-rbac-audit.test.ts` (5 tests) & `tests/admin-web.test.tsx` (4 tests) |
| Suites E2E automatisées (§206–§216, §270–§274)                                            | TESTED      | `tests/e2e/{e2e-training,e2e-nutrition,e2e-smart-planning,e2e-social-integration,e2e-full-product-scenario}.test.tsx` (5 fichiers, 11 tests sur SQLite v17 disque + réouverture + outbox) ; les tests E2E sur téléphones physiques iOS/Android restent externes                           |
| Durcissement perf, a11y, stress offline, dates/DST & précision (§193–194, §205, §228–229) | TESTED      | `tests/hardening-perf-a11y.test.tsx` (16 tests : 120 workouts / 200 entrées, stress 100+ mutations disque + `integrity_check`, DST/bissextile, conversions sans perte, 10 000 bps) ; profilage et lecteurs d’écran sur téléphone physique restent externes                                |
| Documentation contractuelle complète (§243–§244)                                          | DONE        | `AI.md`, `PRIVACY.md`, `FOOD_DATA.md`, `FOOD_DATA_LICENSING.md`, `ARCHITECTURE.md`, `DATABASE.md`, `SYNC.md`, `SECURITY.md`, `TESTING.md`, `FEATURE_MATRIX.md`, `ROADMAP.md`, `README.md` alignés sur SQLite v17, 18 migrations PG et 733 tests                                           |

733 tests passent dans 100 fichiers (dont 23 tests PGlite sur les 18 migrations PostgreSQL) ; formatage, ESLint (`--max-warnings=0`), TypeScript, `expo install --check`, `expo-doctor` (20/20) et exports Hermes Android (1712 modules, 6,8 Mo) / iOS (1717 modules, 6,8 Mo) validés. SQLite passe en v17 avec dix-huit migrations PostgreSQL (68 tables synchronisables utilisateur dont 2 pull-only + 3 tables admin/audit immuables) et aucune nouvelle dépendance. Les 277 critères originaux restent intacts avec **0 `NOT_STARTED`** et **0 incohérence index/détail**.

## Lot 30 — retrait du Coach IA, caméra code-barres, finition UI, Edge Functions Supabase et serveurs Web — 2026-09-22

Par décision produit explicite, le module **Coach IA conversationnel** (§125–§132, §173, §236) est retiré proprement du produit (code, UI, i18n, feature flags `11 → 10`, cartes Today `8 → 7`, SQLite v18 et PostgreSQL #19 qui suppriment les 4 tables `ai_*` tout en conservant les migrations historiques) ; ces 10 sections repassent honnêtement à `NOT_STARTED` dans l’index et les sections détaillées afin de ne jamais déclarer comme livrée une fonction retirée, tandis que **Smart Logging** (§76–§81, `temp_ai_images` §179) et le **suivi santé/GLP-1 optionnel** (§133–§136) restent 100 % intacts. §57 (`BARCODE SCANNER`) passe à `DONE` avec la livraison du scanner caméra réel (`expo-camera`, `BarcodeScannerModal` câblé dans `FoodSearch`). §49 (`SOURCE DES DONNÉES`), §74 (`RECIPE IMPORT FROM WEB`), §160 (`BILLING`), §181 (`ACCOUNT DELETE`) et §184 (`WEB COMPANION`) reçoivent leurs implémentations serveur exécutables (5 Supabase Edge Functions + serveurs HTTP SSR `npm run web:companion` / `npm run web:admin`) tout en restant honnêtement `IN_PROGRESS` tant qu’un projet Supabase hébergé avec secrets live n’est pas provisionné. §191 (`ALLERGENS`), §235 (`HOME PERSONALIZATION`) et §237 (`FEATURE DISCOVERY`) sont désormais câblés en direct dans les écrans finaux. Le plafond strict de 5 onglets dans `app/_layout.tsx` reste préservé.

| Fonction                                                                                | Statut | Preuve / limite                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Retrait propre du Coach IA (§125–§132, §173, §236)                                      | TESTED | Suppression des 9 fichiers Coach IA + `src/features/ai/`, SQLite v18 (`removeAiCoachMigration.ts`) & PG #19 (`202609220001_remove_ai_coach.sql`), 64 entités sync (62 push / 64 pull), 10 feature flags, 7 cartes Today ; Smart Logging & GLP-1 intacts                                                                                                                         |
| Scanner caméra code-barres (`expo-camera`, §57)                                         | TESTED | `BarcodeScannerModal.tsx` (`EAN-13`, `EAN-8`, `UPC-A`, `UPC-E`, torche, verrou anti-double-scan, permissions `undetermined`/`denied`/`unavailable`, repli manuel) câblé dans `FoodSearch.tsx`, `app.config.ts`, `src/i18n/barcodeCamera.ts` (23 clés FR/EN) ; `tests/barcode-scanner-ui.test.tsx` (11 tests)                                                                    |
| Finition UI live (§102, §112, §139, §141, §148–149, §191, §235, §237)                   | TESTED | Personnalisation live Today (7 cartes, compact, 4 tips), alertes allergènes + disclaimer dans `FoodDetails`/`MealPlannerView`/`RecipeLibraryView` via `authSync.getUserProfile()`, jeûne `CUSTOM`, sous-onglets scrollables, `reminderStatus` réel, 4 réactions, lien partagé par jeton, `PlateCalculator` dans `app/profile.tsx` ; `tests/ui-completeness.test.tsx` (10 tests) |
| 5 Supabase Edge Functions & guide déploiement (§49, §74, §76–§81, §160, §181, §224)     | TESTED | `supabase/functions/{_shared/http.ts,usda-proxy,recipe-import,smart-logging,billing-webhook,account-delete}/index.ts` + `supabase/DEPLOYMENT.md` (garde SSRF HTTPS/443, HMAC SHA-256, `503 CONFIG_REQUIRED`, purge 6 buckets) ; `tests/edge-functions.test.ts` (43 tests) ; déploiement Supabase live externe                                                                   |
| Serveurs Web Companion & Admin exécutables (`web/server.ts`, §184–§185)                 | TESTED | `web/companion/render.ts`, `web/admin/render.ts`, `web/server.ts` (`npm run web:companion`, `npm run web:admin`, SQLite v18, SSR, en-têtes CSP/`X-Frame-Options`, RBAC Admin, exports) ; `tests/web-server.test.ts` (3 tests) ; session Supabase hébergée externe                                                                                                               |
| Synchronisation `UI_UX_DESIGN_BRIEF.md`, `AI.md` & documentation permanente (§243–§244) | DONE   | Retrait des écrans Coach IA, mise à jour 7 cartes / 10 flags / 64 entités sync / SQLite v18 / 19 migrations PG / `expo-camera` / Edge Functions / serveurs Web                                                                                                                                                                                                                  |

**789 tests passent dans 102 fichiers** (dont 24 tests PGlite sur les 19 migrations PostgreSQL) ; formatage Prettier, ESLint (`--max-warnings=0`), TypeScript strict, `npx expo install --check`, `npx expo-doctor` (**20/20**) et exports Hermes Android (**1716 modules, 6,7 Mo**) / iOS (**1721 modules, 6,7 Mo**) validés. SQLite passe en v18 avec dix-neuf migrations PostgreSQL (64 entités synchronisables utilisateur dont 62 push / 64 pull + 3 tables admin/audit immuables) et ajout d’`expo-camera` `~58.0.14`. Les 277 critères contractuels restent intégralement conservés avec **0 incohérence index/détail** (les 10 sections Coach IA retirées par décision produit sont explicitement marquées `NOT_STARTED`).

## Critères contractuels exhaustifs

### 0. RÈGLE ABSOLUE : PARITÉ FONCTIONNELLE, PAS COPIE PROPRIÉTAIRE

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

S'inspirer du fonctionnement et des concepts fonctionnels de produits comme Hevy et MyFitnessPal.

Ne jamais :

- copier leur code ;
- décompiler leurs applications ;
- scraper leur base alimentaire ;
- récupérer leurs images ;
- récupérer leurs animations ;
- réutiliser leur logo ;
- réutiliser leur nom ;
- reproduire exactement leurs écrans pixel par pixel ;
- copier leur texte marketing ;
- copier leurs illustrations ;
- copier une base de données propriétaire ;
- utiliser un endpoint privé ou non autorisé.

Créer :

- une identité graphique originale ;
- un design system original ;
- des textes originaux ;
- une architecture originale ;
- des algorithmes documentés ;
- une base de données légalement exploitable.

Objectif :

PARITÉ FONCTIONNELLE ET QUALITÉ UX.

Pas :

CLONE VISUEL EXACT.

</details>

### 1. NOM DU PRODUIT

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Nom temporaire :

GYMTRACK

Tout le branding doit être centralisé afin que le nom puisse être changé facilement.

Créer :

APP_NAME
APP_SLUG
APP_SCHEME
BRAND_CONFIG

Aucun nom de produit concurrent ne doit apparaître dans l'interface finale.

</details>

### 2. OBJECTIF PRODUIT

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

GYMTRACK doit permettre à une personne d'utiliser UNE SEULE application pour :

- suivre ses entraînements ;
- planifier ses entraînements ;
- enregistrer toutes ses séries ;
- suivre ses records ;
- analyser sa progression ;
- suivre calories ;
- suivre protéines ;
- suivre glucides ;
- suivre lipides ;
- suivre fibres ;
- suivre micronutriments ;
- scanner des produits ;
- reconnaître un repas à partir d'une photo ;
- enregistrer un repas par la voix ;
- créer des recettes ;
- planifier ses repas ;
- créer une liste de courses ;
- suivre son poids ;
- suivre ses mensurations ;
- suivre ses pas ;
- suivre son activité ;
- suivre son hydratation ;
- suivre éventuellement son jeûne ;
- synchroniser ses appareils de santé ;
- recevoir des analyses intelligentes ;
- utiliser un coach IA ;
- partager ses entraînements ;
- suivre des amis ;
- comparer ses performances ;
- consulter l'historique complet de ses données.

L'application doit comprendre qu'entraînement et nutrition sont liés.

</details>

### 3. PRINCIPES NON NÉGOCIABLES

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Le produit doit être :

- offline-first pour les fonctions essentielles ;
- extrêmement rapide ;
- fiable ;
- typé ;
- testable ;
- modulaire ;
- sécurisé ;
- accessible ;
- internationalisable ;
- responsive ;
- maintenable.

Priorité générale :

1. aucune perte de données ;
2. fonctionnement du workout tracker ;
3. fonctionnement du journal alimentaire ;
4. rapidité de saisie ;
5. offline ;
6. synchronisation ;
7. précision des calculs ;
8. UX ;
9. statistiques ;
10. fonctionnalités sociales ;
11. esthétique.

</details>

### 4. STACK MOBILE

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Utiliser :

React Native
Expo
TypeScript strict
Expo Router

Ajouter lorsque pertinent :

React Native Reanimated
React Native Gesture Handler
React Native SVG
FlashList
Expo Camera
Expo Image
Expo Notifications
Expo Haptics
Expo Secure Store
Expo File System

State :

Zustand

Server state :

TanStack Query

Forms :

React Hook Form

Validation :

Zod

Charts :

bibliothèque React Native performante et maintenue.

Ne jamais utiliser :

any

sauf justification documentée exceptionnelle.

</details>

### 5. STOCKAGE LOCAL

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Utiliser SQLite.

Le téléphone possède une véritable base locale.

Stocker localement au minimum :

- séance active ;
- séries ;
- routines ;
- exercices récemment utilisés ;
- journal alimentaire récent ;
- aliments favoris/récents nécessaires ;
- repas ;
- recettes ;
- objectifs ;
- poids ;
- paramètres ;
- file de synchronisation.

Une interruption réseau ne doit jamais empêcher :

- de terminer une série ;
- d'enregistrer un aliment déjà accessible ;
- de terminer un workout ;
- d'enregistrer son poids ;
- d'éditer une donnée locale.

</details>

### 6. BACKEND

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Utiliser Supabase comme première implémentation :

PostgreSQL
Supabase Auth
Supabase Storage
Supabase Realtime
Row Level Security
Edge Functions

Mais ne jamais coupler directement l'interface à Supabase.

Architecture :

UI
↓
Hooks
↓
Service
↓
Repository
↓
Data source

Data sources :

SQLite
Supabase
External Providers

Exemple :

FoodSearchScreen
↓
useFoodSearch()
↓
FoodService
↓
FoodRepository
↓
FoodProvider

</details>

### 7. ARCHITECTURE DU CODE

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer notamment :

/app

/src
/components
/features
/auth
/onboarding
/dashboard
/training
/exercises
/routines
/nutrition
/foods
/recipes
/meals
/meal-planner
/grocery
/water
/fasting
/activity
/progress
/measurements
/social
/community
/coach
/notifications
/integrations
/subscription

/services
/repositories
/providers
/database
/sync
/store
/hooks
/theme
/types
/utils
/constants
/i18n

/supabase
/migrations
/functions
/seed

/tests

/docs

</details>

### 8. DESIGN SYSTEM

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer :

colors.ts
spacing.ts
typography.ts
radius.ts
shadows.ts
icons.ts
motion.ts

Support :

LIGHT
DARK
SYSTEM

Le design doit être original.

Style souhaité :

- moderne ;
- premium ;
- très lisible ;
- très rapide ;
- dense lorsque nécessaire ;
- adapté à l'utilisation en salle ;
- adapté à la saisie alimentaire quotidienne.

</details>

### 9. NAVIGATION

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Concevoir une navigation originale avec au maximum 5 destinations principales.

Proposition :

TODAY
TRAIN
PLAN
PROGRESS
PROFILE

Ajouter un bouton global "+" contextuel.

Le bouton permet notamment :

- Log Food
- Scan Barcode
- Scan Meal
- Voice Log
- Log Water
- Log Weight
- Start Workout
- Add Exercise
- Quick Add

Les fonctionnalités sociales peuvent être accessibles depuis Today/Profile/Discover.

Ne pas sacrifier l'ergonomie pour reproduire une navigation concurrente.

</details>

### 10. AUTHENTIFICATION

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Support :

Email + Password
Sign in with Apple
Google Sign-In

Fonctions :

- register ;
- login ;
- logout ;
- forgotten password ;
- email verification ;
- session refresh ;
- account deletion ;
- reauthentication ;
- multi-device sessions.

Stocker les tokens sensibles correctement.

</details>

### 11. ONBOARDING GLOBAL

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer un onboarding progressif.

Demander uniquement ce qui est nécessaire.

Données possibles :

username
display name
avatar
date de naissance
sexe biologique facultatif lorsque nécessaire aux calculs énergétiques
taille
poids
unité
objectif de poids
niveau d'activité
objectif fitness
expérience musculation
nombre de séances hebdomadaires
équipements disponibles
préférences alimentaires
allergènes éventuels
préférences unités

Objectifs :

LOSE_WEIGHT
GAIN_WEIGHT
MAINTAIN_WEIGHT
BUILD_MUSCLE
GAIN_STRENGTH
IMPROVE_HEALTH
CUSTOM

Ne jamais présenter les estimations nutritionnelles comme un diagnostic médical.

</details>

### 12. DASHBOARD TODAY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

TODAY est la synthèse quotidienne.

Afficher :

Calories consommées
Calories objectif
Calories restantes

Macros :

Protein
Carbs
Fat

Puis :

repas du jour
entraînement prévu/effectué
eau
pas
activité
streak
poids récent

Actions rapides.

L'utilisateur doit comprendre sa journée en moins de 3 secondes.

</details>

### 13. MOTEUR D'ENTRAÎNEMENT

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Implémenter une véritable séance active.

Workout :

id
user_id
title
routine_id
started_at
finished_at
duration
notes
privacy
created_at
updated_at

La séance doit survivre à :

- fermeture app ;
- crash ;
- perte réseau ;
- verrouillage écran ;
- redémarrage téléphone.

</details>

### 14. DÉMARRAGE WORKOUT

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Permettre :

Start Empty Workout

Start Routine

Repeat Previous Workout

Copy Workout

Resume Active Workout

Lorsqu'un workout actif existe :

Workout in progress

Push Day

47 minutes

Resume

Discard

Le bouton Discard demande confirmation.

</details>

### 15. EXERCISE DATABASE

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Exercise :

id
name
aliases
primary_muscle
secondary_muscles
equipment
exercise_type
instructions
media
source
created_at

Types :

WEIGHT_REPS
BODYWEIGHT_REPS
ASSISTED_BODYWEIGHT
WEIGHT_DURATION
DURATION
DISTANCE
DISTANCE_DURATION

</details>

### 16. MUSCLES

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Modèle extensible.

Exemples :

chest
upper_chest
back
lats
traps
rear_delts
front_delts
side_delts
biceps
triceps
forearms
abs
obliques
glutes
quadriceps
hamstrings
calves
adductors
lower_back

Séparer :

primary muscle

secondary muscles

pour les statistiques.

</details>

### 17. ÉQUIPEMENTS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Supporter notamment :

Barbell
Dumbbell
Cable
Machine
Smith Machine
Bodyweight
Assisted
Kettlebell
Resistance Band
EZ Bar
Trap Bar
Plate
Other

</details>

### 18. EXERCICES PERSONNALISÉS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer Custom Exercise.

Champs :

name
muscles
equipment
tracking_type
instructions
media
default_rest_timer

Ils doivent fonctionner exactement comme les exercices natifs.

</details>

### 19. EXERCISE PICKER

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Recherche instantanée.

Filtres :

muscle
equipment
favorites
recent
custom
exercise type

Afficher :

nom
muscle
equipment
miniature

Possibilité de sélectionner plusieurs exercices.

</details>

### 20. SÉRIES

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Afficher :

SET
PREVIOUS
KG
REPS
RPE
✓

Exemple :

1 | 100×8 | 102.5 | 8 | 8 | ✓

Saisies ultra rapides.

Un tap sur le poids ouvre directement le clavier numérique.

</details>

### 21. TYPES DE SÉRIES

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

NORMAL
WARMUP
DROP_SET
FAILURE

Architecture extensible pour :

AMRAP
BACKOFF
MYO_REP
CUSTOM

</details>

### 22. SET OPERATIONS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Supporter :

add
delete
duplicate
reorder
edit
complete
uncomplete

Chaque modification est sauvegardée immédiatement localement.

</details>

### 23. RPE / RIR

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

RPE :

6
6.5
7
7.5
8
8.5
9
9.5
10

Prévoir également éventuellement RIR.

Paramètre utilisateur :

RPE
RIR
OFF

</details>

### 24. SUPERSETS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Supporter :

superset
tri-set
giant set

Créer SupersetGroup.

Exemple :

A1 Bench
A2 Fly

Les timers et la navigation doivent comprendre ce groupement.

</details>

### 25. REST TIMER

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Timer personnalisable :

30 sec
45 sec
60 sec
90 sec
120 sec
180 sec
300 sec
Custom

Actions :

+15 sec
-15 sec
Skip

Notification locale.

Fonctionnement en background.

</details>

### 26. NOTES WORKOUT

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Trois niveaux possibles :

WorkoutNote
WorkoutExerciseNote
RoutineExerciseNote

Historiser correctement.

</details>

### 27. PREVIOUS PERFORMANCE

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Avant une série afficher :

weight
reps
RPE

de la dernière occurrence pertinente.

L'historique doit prendre en compte les unités correctement.

</details>

### 28. PERSONAL RECORDS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

PR possibles :

MAX_WEIGHT
MAX_REPS
MAX_SET_VOLUME
MAX_ESTIMATED_1RM
MAX_WORKOUT_VOLUME

Estimated 1RM par défaut :

Epley

weight × (1 + reps / 30)

Créer une interface permettant d'ajouter d'autres formules.

</details>

### 29. WORKOUT SUMMARY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

À la fin :

duration
sets
exercises
volume
PR
muscles
optional calories
photos
videos

Possibilité de modifier :

title
notes
privacy

avant sauvegarde finale.

</details>

### 30. ROUTINES

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer :

Routine
RoutineExercise
RoutineSetTemplate

Actions :

create
edit
duplicate
delete
reorder
share
start

</details>

### 31. DOSSIERS DE ROUTINES

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

RoutineFolder.

Exemple :

Push Pull Legs

Push
Pull
Legs

Drag & drop.

</details>

### 32. PROGRAMMES

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Program

contient plusieurs routines.

Exemples originaux :

Beginner 3 Days
PPL 6 Days
Upper Lower
Strength
Hypertrophy
Home Training

</details>

### 33. WORKOUT HISTORY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Vue :

Calendar
List

Filtres :

week
month
year
custom

Workout detail :

sets
reps
weight
RPE
PR
notes
media

Actions :

repeat
copy
save as routine
share

</details>

### 34. WORKOUT STATISTICS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Dashboard :

workouts/week
sets/week
volume
training time
streak

Par exercice :

max weight
estimated 1RM
volume
reps
frequency

Graphes :

1M
3M
6M
1Y
ALL

</details>

### 35. MUSCLE STATISTICS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Calculer :

sets par muscle
volume
frequency

Périodes :

7D
30D
3M
1Y

Documenter précisément le traitement des muscles secondaires.

</details>

### 36. PLATE CALCULATOR

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Entrées :

target weight
bar weight
available plates

Retour :

configuration de chaque côté.

</details>

### 37. WARMUP CALCULATOR

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

À partir du working set :

générer plusieurs séries progressives.

Algorithme configurable.

</details>

### 38. DÉBUT DU MODULE NUTRITION

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Le module nutrition doit avoir le même niveau de priorité que le moteur de workout.

Un utilisateur doit pouvoir ouvrir l'app et enregistrer un aliment en quelques secondes.

</details>

### 39. FOOD DIARY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer un journal quotidien.

DailyDiary :

date
user_id
calorie_goal
protein_goal
carb_goal
fat_goal
status

Chaque journée contient MealSlots.

Par défaut :

Breakfast
Lunch
Dinner
Snacks

L'utilisateur peut :

- renommer ;
- ajouter ;
- supprimer ;
- réordonner.

Ne pas limiter artificiellement à 4 repas.

</details>

### 40. NAVIGATION JOURNAL

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Date picker.

Support :

previous day
next day
week navigation
calendar

Permettre de modifier les journées passées ou futures.

</details>

### 41. RÉSUMÉ JOURNAL

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

En haut :

Calories

Consumed
Goal
Remaining

Puis :

Protein
Carbs
Fat

Puis accès aux micronutriments.

</details>

### 42. FOOD ENTRY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

FoodDiaryEntry :

id
user_id
diary_date
meal_slot_id
food_id
serving_id
servings
grams
logged_at
source
created_at
updated_at

IMPORTANT :

Sauvegarder un snapshot nutritionnel de l'entrée.

Pourquoi :

si l'aliment global est modifié plus tard, l'historique utilisateur ne doit pas changer silencieusement.

Créer :

FoodEntryNutrientSnapshot.

</details>

### 43. FOOD MODEL

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Food :

id
source
external_id
barcode
name
brand
description
country
language
data_quality
verified
created_at
updated_at

Ne pas mettre tous les nutriments en colonnes rigides.

Créer :

Nutrient
FoodNutrient

permettant d'étendre la liste.

</details>

### 44. MACRONUTRIMENTS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Support obligatoire :

energy_kcal
energy_kj
protein
carbohydrates
fat
fiber
sugars

Support également :

saturated_fat
monounsaturated_fat
polyunsaturated_fat
trans_fat
sugar_alcohols

</details>

### 45. MICRONUTRIMENTS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Architecture extensible couvrant notamment :

sodium
salt
potassium
calcium
iron
magnesium
zinc
phosphorus

vitamin_a
vitamin_b1
vitamin_b2
vitamin_b3
vitamin_b5
vitamin_b6
vitamin_b7
vitamin_b9
vitamin_b12
vitamin_c
vitamin_d
vitamin_e
vitamin_k

cholesterol

etc.

</details>

### 46. FOOD SERVINGS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

FoodServing :

id
food_id
description
amount
unit
grams_equivalent
milliliters_equivalent

Exemples :

100 g
1 g
1 ml
1 cup
1 tbsp
1 tsp
1 slice
1 piece
1 package
1 serving

L'utilisateur doit pouvoir saisir :

0.5
1
1.5
2.25

servings.

</details>

### 47. NORMALISATION ALIMENTAIRE

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Conserver lorsque possible :

nutrition per 100 g

et

nutrition per serving.

Conversions fiables.

Faire attention aux arrondis.

Ne jamais transformer 99 kcal en 100 kcal au niveau de la base de calcul pour des raisons uniquement visuelles.

</details>

### 48. FOOD PROVIDER ABSTRACTION

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer :

interface FoodProvider {
search(...)
getFood(...)
getByBarcode(...)
}

Providers possibles :

InternalFoodProvider
USDAFoodProvider
OpenFoodFactsProvider
CustomUserFoodProvider
RestaurantFoodProvider

Ne jamais scraper MyFitnessPal.

</details>

### 49. SOURCE DES DONNÉES

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Prévoir notamment :

USDA FoodData Central

et, sous réserve du respect de sa licence :

Open Food Facts

Créer une documentation :

FOOD_DATA_LICENSING.md

Documenter pour chaque source :

licence
attribution
rate limits
redistribution
caching
commercial usage
source update policy

Ne jamais mélanger des bases légalement incompatibles sans analyse de licence.

</details>

### 50. FOOD CACHE

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Ne pas faire un appel API à chaque affichage.

Créer :

cache local
cache serveur
source provenance

FoodSource :

provider
external_id
last_synced_at
provider_revision

</details>

### 51. FOOD SEARCH

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Recherche par :

nom
marque
alias
restaurant
catégorie

Résultats classés en fonction de :

query relevance
locale
country
user history
frequency
favorites
quality
verification

</details>

### 52. RECENT FOODS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer automatiquement :

Recent

basé sur l'historique utilisateur.

</details>

### 53. FREQUENT FOODS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Calculer :

nombre de logs
récence
meal slot

Utiliser cela pour accélérer la saisie.

</details>

### 54. FAVORITES

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

L'utilisateur peut explicitement ajouter un aliment en favori.

</details>

### 55. QUICK LOG

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Afficher un bouton "+" à côté d'un résultat.

Il enregistre directement la portion par défaut.

Feedback :

haptic
toast

</details>

### 56. FOOD DETAILS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Avant ajout :

name
brand
serving
calories
macros
full nutrients

Modifier :

serving
quantity
meal
date
timestamp

Puis :

LOG.

</details>

### 57. BARCODE SCANNER

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Utiliser la caméra.

Supporter :

EAN-8
EAN-13
UPC-A
UPC-E
autres formats alimentaires pertinents

Workflow :

Camera
↓
Barcode
↓
FoodProvider lookup
↓
Food result
↓
Serving confirmation
↓
Diary

Si produit inconnu :

CREATE FOOD

avec code déjà prérempli.

</details>

### 58. FOOD CREATION

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

L'utilisateur peut créer un aliment.

Champs :

name
brand
barcode optional
serving
serving grams
calories
protein
carbs
fat
fiber
sugar
micronutrients
photo optional

Possibilité :

PRIVATE FOOD
COMMUNITY CONTRIBUTION

Ne jamais publier automatiquement un aliment utilisateur sans consentement.

</details>

### 59. FOOD QUALITY SYSTEM

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer un score de qualité.

Dimensions :

completeness
source reliability
nutrient consistency
community reports
brand verification

Étiquettes possibles :

VERIFIED
TRUSTED
COMMUNITY
PERSONAL

Ne jamais laisser entendre qu'un aliment est vérifié s'il ne l'est pas.

</details>

### 60. FOOD CORRECTIONS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Bouton :

Report incorrect data

Motifs :

wrong calories
wrong serving
wrong macros
wrong barcode
wrong brand
duplicate
other

Créer workflow de modération.

</details>

### 61. QUICK ADD

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Permettre d'enregistrer directement :

Calories

et optionnellement :

Protein
Carbs
Fat
Fiber
Sugar Alcohols

sans rechercher un aliment.

QuickAddEntry.

</details>

### 62. MULTI-DAY LOGGING

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Permettre d'ajouter le même aliment à :

plusieurs dates

en une action.

Exemple :

Monday
Tuesday
Wednesday
Thursday
Friday

</details>

### 63. COPY MEAL

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Permettre :

Copy Meal to Today
Copy to Date
Copy to Another Meal

</details>

### 64. COPY PREVIOUS MEAL

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Action très rapide :

Same as yesterday

permettant de récupérer le contenu du même meal slot de la dernière journée pertinente.

</details>

### 65. MOVE FOOD

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Déplacer un aliment de :

Lunch

vers :

Dinner

sans recréer l'entrée.

</details>

### 66. BULK OPERATIONS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Sélection multiple :

delete
move
copy
duplicate

</details>

### 67. FOOD TIMESTAMPS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Chaque entrée peut avoir :

date
time

Option :

timestamps enabled/disabled.

Permettre analyses futures :

répartition des protéines
horaire des repas
nutrition autour des entraînements

</details>

### 68. FOOD NOTES

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Notes journalières ou par repas.

Exemple :

"Très faim aujourd'hui"

Ne pas envoyer automatiquement ces notes à l'IA sans permission.

</details>

### 69. MY FOODS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Section personnelle regroupant :

aliments créés
aliments favoris
aliments privés

</details>

### 70. SAVED MEALS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer MealTemplate.

Exemple :

"Déjeuner bureau"

qui contient :

150 g chicken
200 g rice
vegetables
olive oil

Une action :

LOG MEAL

ajoute toutes les entrées.

</details>

### 71. RECIPES

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Recipe :

id
user_id
name
description
instructions
servings
prep_time
cook_time
image
created_at

RecipeIngredient :

food
quantity
serving

Calcul automatique :

total calories
total macros
total micronutrients
per serving nutrition

</details>

### 72. RECIPE SERVINGS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

L'utilisateur peut modifier :

nombre de portions produites

et la nutrition par portion est recalculée.

</details>

### 73. BULK INGREDIENT IMPORT

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Permettre de coller :

500g chicken breast
200g rice
1 tbsp olive oil
2 tomatoes

Le parser propose les correspondances.

L'utilisateur valide chaque correspondance avant calcul final.

</details>

### 74. RECIPE IMPORT FROM WEB

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Entrée :

URL publique d'une recette.

Backend :

fetch autorisé
parse JSON-LD Recipe/Schema.org lorsque disponible
extract ingredients
extract instructions
extract servings

Puis matching ingrédients avec FoodProvider.

Ne jamais contourner des protections de site.

Toujours afficher un écran de confirmation.

</details>

### 75. RESTAURANT FOODS

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Architecture pour aliments de restaurants.

Food :

restaurant_brand
menu_item
country
region

Sources :

APIs/licences autorisées
datasets
partenariats
imports admin

Ne jamais scraper illégalement des menus propriétaires.

</details>

### 76. MEAL SCAN

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer une fonction :

SCAN MEAL

L'utilisateur :

1. prend une photo ;
2. sélectionne éventuellement une photo existante ;
3. l'image est analysée ;
4. plusieurs aliments possibles sont proposés ;
5. les portions sont estimées ;
6. l'utilisateur confirme/corrige ;
7. les aliments sont ajoutés au journal.

Pipeline :

Image
↓
Food Detection
↓
Food Classification
↓
Portion Estimation
↓
Food Search
↓
Candidate Matching
↓
User Confirmation
↓
Diary Logging

</details>

### 77. RÈGLE MEAL SCAN

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Ne jamais enregistrer automatiquement un résultat incertain.

Afficher :

recognized food
confidence
estimated serving

L'utilisateur garde le dernier mot.

</details>

### 78. MEAL SCAN PROVIDER

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer abstraction :

MealVisionProvider

afin de pouvoir utiliser :

API vision
modèle propriétaire
modèle local futur

Ne pas lier le domaine métier à un fournisseur IA précis.

</details>

### 79. VOICE LOGGING

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer :

VOICE LOG

Exemple utilisateur :

"For lunch I had 180 grams of chicken, 250 grams of cooked rice and a tablespoon of olive oil."

Pipeline :

Speech to Text
↓
Food NLP Parser
↓
Quantity extraction
↓
Meal/date extraction
↓
Food candidates
↓
Review
↓
Log

</details>

### 80. VOICE LOG REVIEW

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Avant insertion :

Chicken Breast
180 g

Rice cooked
250 g

Olive Oil
1 tbsp

Actions :

edit
remove
retry
confirm

</details>

### 81. VOICE PROVIDER

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer :

SpeechProvider
FoodParsingProvider

Interchangeables.

</details>

### 82. NUTRITION GOALS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

NutritionGoal :

calories
protein
carbs
fat
fiber
micronutrients

Supporter :

gram values

et :

macro percentage.

</details>

### 83. MACRO GOALS BY GRAM

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Exemple :

Protein 180 g
Carbs 300 g
Fat 70 g

Calculer les pourcentages affichés.

</details>

### 84. MACRO GOALS BY PERCENTAGE

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Exemple :

Protein 30%
Carbs 40%
Fat 30%

La somme doit faire 100%.

</details>

### 85. DIFFERENT GOALS BY DAY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Exemple :

Training Day

2600 kcal
180 P
300 C
70 F

Rest Day

2300 kcal
180 P
220 C
70 F

Supporter un calendrier hebdomadaire.

</details>

### 86. TRAINING-AWARE NUTRITION

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Amélioration intégrée au produit :

les jours peuvent être automatiquement classés :

TRAINING
REST

en fonction du programme.

Mais l'utilisateur peut modifier manuellement.

</details>

### 87. GOALS BY MEAL

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Permettre :

Breakfast 20%
Lunch 30%
Pre-workout 15%
Dinner 35%

ou calories absolues.

Permettre également objectifs protéines par repas.

</details>

### 88. ENERGY GOAL ENGINE

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer un moteur transparent.

Entrées possibles :

age
weight
height
sex when supplied
activity level
goal
desired rate

Supporter calculs standards comme Mifflin-St Jeor.

Puis :

BMR
↓
estimated TDEE
↓
goal adjustment
↓
daily target

Toujours permettre :

CUSTOM CALORIE TARGET.

Ne pas prétendre reproduire un algorithme propriétaire concurrent.

</details>

### 89. EXERCISE CALORIE SETTINGS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Paramètre :

ADD_EXERCISE_CALORIES_TO_GOAL = ON/OFF

Si ON :

Daily calorie allowance =
base target + eligible activity calories

Si OFF :

les exercices restent enregistrés mais ne modifient pas la cible.

</details>

### 90. ANTI DOUBLE-COUNTING

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Critique.

Si une séance GYMTRACK est également importée depuis Apple Health ou Health Connect :

ne pas compter deux fois les calories.

Créer :

ActivitySource
external_event_id
start_time
end_time
activity_type

Déduplication basée sur :

source
timestamps
duration
type
external id

</details>

### 91. NET CARBS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Option :

TOTAL_CARBS
NET_CARBS

Net carbs configurable selon données disponibles.

Enregistrer séparément :

total carbs
fiber
sugar alcohols

La logique doit être documentée et adaptée au contexte réglementaire/local.

</details>

### 92. NUTRIENT DASHBOARD

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Modes de dashboard :

MACROS
BALANCED
HEART
LOW_CARB
CUSTOM

Ce sont des présentations originales, pas des copies visuelles.

</details>

### 93. DAILY NUTRIENT VIEW

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Afficher :

consumed
goal
remaining
percentage

pour tous les nutriments configurés.

</details>

### 94. FOOD ANALYSIS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Analyser les aliments d'une journée/semaine :

principales sources de protéines
fibres
sodium
saturated fat
etc.

Ne pas qualifier automatiquement un aliment de "bon" ou "mauvais".

Utiliser des formulations informatives.

</details>

### 95. MACROS BY MEAL

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Pour chaque repas :

Calories
Protein
Carbs
Fat

Graphique relatif.

</details>

### 96. WATER

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

WaterLog :

date
timestamp
amount_ml

Actions rapides configurables :

+250 ml
+330 ml
+500 ml

Objectif hydratation.

Support unités :

ml
L
fl oz

</details>

### 97. WATER HISTORY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Vue :

daily
weekly

Pas besoin de transformer l'hydratation en recommandation médicale.

</details>

### 98. ACTIVITY MODULE

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Supporter :

GYMTRACK workouts
cardio manually logged
walking
running
cycling
other activity
synced workouts
steps

</details>

### 99. CARDIO EXERCISE

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

CardioEntry :

activity
duration
distance optional
calories optional
heart_rate optional

Les calories manuelles doivent être identifiées comme estimées.

</details>

### 100. STEPS

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

DailySteps :

date
count
goal
source

Source :

Apple Health
Health Connect
Wearable provider

Ne pas prétendre compter les pas directement si le système ne fournit pas cette donnée.

</details>

### 101. CALORIE ADJUSTMENT

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer un moteur configurable utilisant :

activity profile
step/activity data
energy target

Afficher clairement :

Base goal
Activity adjustment
Final goal

L'utilisateur doit comprendre pourquoi son objectif change.

</details>

### 102. INTERMITTENT FASTING

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Module optionnel.

FastingPlan :

fast_duration
eating_duration
start_time
schedule

Exemples génériques :

12:12
14:10
16:8
Custom

L'utilisateur peut :

start
stop
edit
delete past fast

Afficher :

elapsed
remaining
history

Ne pas promouvoir le jeûne comme traitement médical.

</details>

### 103. WEIGHT TRACKING

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

WeightEntry :

date
weight
source
note

Support :

kg
lb

Historique graphique.

</details>

### 104. MEASUREMENTS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

MeasurementType personnalisable.

Défauts :

weight
body fat
waist
chest
hips
neck
arm
thigh
calf

L'utilisateur peut créer d'autres mesures.

</details>

### 105. PROGRESS PHOTOS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

ProgressPhoto :

date
weight optional
angle
image
note

Angles :

FRONT
SIDE
BACK
CUSTOM

Photos privées par défaut.

</details>

### 106. PHOTO COMPARISON

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Comparer :

Date A
Date B

Vue :

side-by-side
slider

Ne jamais rendre une progress photo publique automatiquement.

</details>

### 107. PROGRESS OVERVIEW

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer une synthèse personnalisée.

Afficher tendances :

calories
protein consistency
training frequency
steps
weight
workout volume
logging consistency

Comparaisons :

this week
previous week

</details>

### 108. WEEKLY DIGEST

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Générer automatiquement chaque semaine :

average calories
calorie target adherence
average macros
protein adherence
most logged foods
training count
exercise calories
steps
weight trend
streak
food groups

Historiser les rapports.

</details>

### 109. FOOD GROUP INSIGHTS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Catégoriser lorsque possible :

vegetables
fruit
protein foods
grains
dairy
snacks
desserts
drinks

La classification doit être séparée des données nutritionnelles.

</details>

### 110. COMPLETE DAY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Action :

FINISH LOGGING FOR TODAY

Créer un DailyCompletion.

Afficher :

résumé
adherence
nutrition balance

Éviter les prédictions de poids irréalistes ou non validées.

</details>

### 111. STREAKS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Types possibles :

daily logging
workout
nutrition logging
water

Ne jamais supprimer définitivement des données à cause d'un streak cassé.

</details>

### 112. LOGGING REMINDERS

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Notifications configurables :

breakfast reminder
lunch reminder
dinner reminder
water
workout
weight
fasting
custom

Exemple :

"Tu n'as pas encore enregistré ton déjeuner."

</details>

### 113. MEAL PLANNER

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer un véritable système de planification.

MealPlan :

start_date
end_date
user_id
goals
budget
preferences

Planning jour par jour.

</details>

### 114. MEAL PLANNER INPUTS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Permettre de renseigner :

calorie goal
macro goal
number of meals
servings
budget
max cook time
diet
cuisine preferences
disliked foods
allergens
available equipment
leftover preference

</details>

### 115. MEAL PLAN GENERATION

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Le moteur doit sélectionner ou générer des recettes respectant approximativement :

Calories
Protein
Carbs
Fat

au niveau quotidien.

Ne jamais fabriquer une nutrition sans recalculer à partir des ingrédients.

</details>

### 116. SWAP MEAL

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Action :

SWAP

propose plusieurs alternatives compatibles avec :

meal calories
macros
preferences
time
budget

</details>

### 117. LOG FROM PLAN

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Un repas planifié peut être ajouté au journal en un clic.

Choisir :

date
meal
servings

</details>

### 118. RECIPE LIBRARY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer une bibliothèque de recettes originales.

Filtres :

high protein
vegetarian
vegan
quick
budget
breakfast
lunch
dinner
snack
low carb
etc.

Chaque recette contient de vraies données calculables.

</details>

### 119. GROCERY LIST

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

À partir du Meal Plan :

agréger les ingrédients.

Exemple :

Chicken 1.8 kg
Rice 1.2 kg
Tomatoes 8
Olive oil 150 ml

</details>

### 120. GROCERY NORMALIZATION

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Fusionner intelligemment :

500 g chicken
1 kg chicken

→

1.5 kg chicken

lorsque les unités sont compatibles.

</details>

### 121. PANTRY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

L'utilisateur coche :

Already have

L'ingrédient sort de la liste à acheter.

</details>

### 122. GROCERY CATEGORIES

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Regrouper :

Produce
Meat
Fish
Dairy
Bakery
Frozen
Pantry
Drinks
Other

</details>

### 123. GROCERY SHARING

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Partager une liste via :

deep link
text
share sheet

La personne peut importer une copie.

</details>

### 124. SHOPPING PROVIDER

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer une abstraction :

GroceryProvider

permettant ultérieurement :

delivery service
retailer
click & collect

Ne jamais intégrer un service sans API/autorisation compatible.

</details>

### 125. AI NUTRITION COACH

Statut : NOT_STARTED

> Décision produit (Lot 30) : module Coach IA retiré proprement (SQLite v18 / PG #19). Smart Logging (§76–§81) et suivi santé optionnel (§133–§136) conservés.

<details>
<summary>Critères originaux intégraux</summary>

Créer :

Nutrition Coach.

Il peut accéder, avec autorisation explicite, à :

food diary
calorie goal
macros
recent nutrition
saved meals
recipes
meal plan
steps
training
preferences

</details>

### 126. QUESTIONS COACH

Statut : NOT_STARTED

> Décision produit (Lot 30) : module Coach IA retiré proprement (SQLite v18 / PG #19).

<details>
<summary>Critères originaux intégraux</summary>

Exemples :

"Combien de protéines me reste-t-il aujourd'hui ?"

"Que puis-je manger avec 500 kcal restantes ?"

"Analyse ma semaine."

"Propose un dîner avec 40 g de protéines."

"Que manger avant ma séance ?"

"Compare cette semaine à la précédente."

</details>

### 127. UNIFIED FITNESS COACH

Statut : NOT_STARTED

> Décision produit (Lot 30) : module Coach IA retiré proprement (SQLite v18 / PG #19).

<details>
<summary>Critères originaux intégraux</summary>

Le même moteur peut également répondre :

"Pourquoi mon bench stagne ?"

"Mon volume pec a-t-il augmenté ?"

"Est-ce que je mange moins les jours de jambes ?"

"Compare mon apport en glucides à mes performances."

"Génère mon Push Day."

</details>

### 128. AI CONTEXT PERMISSIONS

Statut : NOT_STARTED

> Décision produit (Lot 30) : table `ai_permissions` et module Coach IA retirés proprement (SQLite v18 / PG #19).

<details>
<summary>Critères originaux intégraux</summary>

L'utilisateur contrôle individuellement l'accès IA à :

nutrition
workouts
weight
steps
measurements
photos

Photos désactivées par défaut.

</details>

### 129. AI ACTION SAFETY

Statut : NOT_STARTED

> Décision produit (Lot 30) : brouillons Coach IA retirés proprement (SQLite v18 / PG #19) ; la porte de révision obligatoire Smart Logging (§77, §80) reste active.

<details>
<summary>Critères originaux intégraux</summary>

L'IA ne modifie jamais directement :

history
weight
goals
workouts
medical data

Elle produit :

proposal
preview

Puis l'utilisateur confirme.

</details>

### 130. AI ROUTINE CREATION

Statut : NOT_STARTED

> Décision produit (Lot 30) : module Coach IA retiré proprement (SQLite v18 / PG #19).

<details>
<summary>Critères originaux intégraux</summary>

L'IA peut générer :

Workout Routine Draft.

Preview.

SAVE ROUTINE.

</details>

### 131. AI MEAL CREATION

Statut : NOT_STARTED

> Décision produit (Lot 30) : module Coach IA retiré proprement (SQLite v18 / PG #19).

<details>
<summary>Critères originaux intégraux</summary>

L'IA peut générer :

Meal Draft
Recipe Draft
Meal Plan Draft

Mais la nutrition finale est recalculée depuis les vrais Food IDs.

Ne jamais prendre pour vérité les macros générées textuellement par un LLM.

</details>

### 132. AI PROVIDER ABSTRACTION

Statut : NOT_STARTED

> Décision produit (Lot 30) : `src/providers/aiProvider.ts` et module Coach IA retirés proprement ; les providers Smart Logging (`src/providers/smartLogging.ts` + `supabase/functions/smart-logging`) restent actifs.

<details>
<summary>Critères originaux intégraux</summary>

interface AIProvider

Implementations possibles :

OpenAI
Anthropic
Local
Other

Aucun composant UI ne dépend directement du fournisseur.

</details>

### 133. SUIVI MÉDICAMENT OPTIONNEL

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Prévoir une feature totalement optionnelle et désactivable pour suivre certaines données de traitement.

Implémentation initiale possible :

GLP1Tracking

Données :

medication_label
dose_mg
date
time
injection_location
notes

</details>

### 134. GLP-1 REMINDERS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

L'utilisateur peut créer un rappel.

L'application ne décide jamais elle-même de la fréquence ni de la dose.

</details>

### 135. SIDE EFFECT TRACKING

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Option :

side_effect_type
severity
date
note

Ne jamais diagnostiquer.

Ne jamais recommander de modifier une dose.

Afficher clairement :

"Tracking only. Follow your prescriber's instructions."

Stocker ces données comme hautement sensibles.

</details>

### 136. HEALTH DATA SECURITY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Les données suivantes doivent recevoir une protection particulière :

weight
measurements
medication logs
side effects
health integrations
progress photos

Minimiser leur exposition.

Ne jamais les rendre sociales par défaut.

</details>

### 137. SOCIAL NETWORK

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer :

profiles
follows
friend requests
feed
likes
comments

Profil :

avatar
display name
username
bio
training stats

</details>

### 138. FOLLOW SYSTEM

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Support :

follow
unfollow
request
accept
decline
block

Profils :

PUBLIC
PRIVATE

</details>

### 139. WORKOUT FEED

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Workout card :

user
workout title
duration
sets
volume
PR
exercises
media

Actions :

like
comment
share

</details>

### 140. NUTRITION PRIVACY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Ne jamais publier automatiquement :

calories
weight
food diary
medications

Le partage alimentaire doit être explicitement activé.

</details>

### 141. DIARY SHARING

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Modes :

PRIVATE
FRIENDS
PUBLIC
ACCESS_LINK

Pour ACCESS_LINK :

token sécurisé révocable.

Permettre de consulter uniquement ce que l'utilisateur a choisi.

</details>

### 142. COPY FRIEND MEAL

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Lorsqu'un ami autorise son diary :

l'utilisateur peut copier un repas vers son propre journal.

Créer de nouvelles DiaryEntries.

Ne pas créer de références modifiables vers les entrées originales.

</details>

### 143. COMMUNITY FEED

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Supporter :

posts
images
progress achievements
workout achievements
comments
likes

</details>

### 144. GROUPS

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer :

CommunityGroup

Public
Private

Fonctions :

join
request access
leave
invite
moderators

</details>

### 145. GROUP POSTS

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

GroupPost
GroupComment

Moderation obligatoire.

</details>

### 146. BLOCKING

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Block User empêche :

profile access
follow
comment
message
interaction

selon la politique produit.

</details>

### 147. REPORTING

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Report :

USER
WORKOUT
POST
COMMENT
MEDIA
FOOD

Motif.

Admin review.

</details>

### 148. LEADERBOARDS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Entre amis :

Bench
Squat
Deadlift
Pull-up
etc.

Metrics :

max weight
estimated 1RM
relative strength

Opt-in uniquement pour global leaderboard.

</details>

### 149. USER COMPARISON

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Comparer :

workout frequency
volume
common exercises
PR
muscle distribution

Ne jamais comparer poids/nutrition sans permission explicite.

</details>

### 150. NOTIFICATIONS

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Types :

follow
follow accepted
like
comment
reply
PR
workout reminder
meal reminder
water
fasting
weekly digest
meal plan
grocery
system

Préférences granulaires.

</details>

### 151. APPLE HEALTH

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer HealthIntegration interface.

Support lorsque disponible :

read :

steps
weight
workouts
active energy
heart rate
sleep

write :

workouts
weight éventuellement
nutrition si pertinent et autorisé

Permissions explicites.

</details>

### 152. HEALTH CONNECT

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Même architecture.

Sync :

steps
weight
exercise
energy

selon APIs réellement disponibles.

</details>

### 153. PARTNER INTEGRATIONS

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Architecture extensible pour :

Garmin
Fitbit
Strava
Samsung Health
other wearables

Chaque connecteur possède :

connect
disconnect
refresh token
sync
webhook/polling
mapping

</details>

### 154. STRAVA

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

OAuth.

Partager éventuellement les workouts terminés.

Ne jamais envoyer la nutrition à Strava par défaut.

</details>

### 155. WEAR OS

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer companion app.

Nutrition :

daily calories
macros
water
quick food
quick calories
frequent foods

Training :

active workout
current exercise
weight
reps
set validation
rest timer

</details>

### 156. APPLE WATCH

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Fonctions similaires.

Training prioritaire.

Sync avec téléphone.

</details>

### 157. WIDGETS

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

iOS/Android widgets :

Calories remaining
Protein
Water
Steps
Workout streak
Quick start workout
Favorite routine

</details>

### 158. SUBSCRIPTIONS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer tiers originaux :

FREE
PRO
PRO_PLUS

Noms modifiables.

</details>

### 159. FEATURE FLAGS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Exemples :

barcodeScanner
mealScan
voiceLogging
advancedNutrition
advancedTrainingStats
aiCoach
mealPlanner
unlimitedRecipes
unlimitedRoutines
dataExport
advancedReports

Les limites sont server-driven.

</details>

### 160. BILLING

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Utiliser RevenueCat.

Support :

iOS
Android

Vérification côté serveur.

Ne jamais faire confiance uniquement au client pour déterminer le statut Premium.

</details>

### 161. OFFLINE-FIRST NUTRITION

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Sans réseau :

l'utilisateur peut :

- consulter les aliments récents mis en cache ;
- ajouter ses repas locaux ;
- utiliser ses recettes locales ;
- modifier le journal ;
- enregistrer eau ;
- enregistrer poids.

Les fonctions nécessitant un serveur comme :

Voice AI
Meal Scan remote
food search non cached

affichent correctement leur indisponibilité.

</details>

### 162. OFFLINE-FIRST WORKOUT

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Toutes les opérations de séance restent disponibles.

Le réseau ne doit jamais bloquer la salle.

</details>

### 163. SYNC QUEUE

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Chaque mutation possède :

operation_id
entity_type
entity_id
operation
payload
created_at
retry_count
status

Status :

PENDING
SYNCING
SYNCED
ERROR

</details>

### 164. IDENTIFIANTS

Statut : TESTED

<details>
<summary>Critères originaux intégraux</summary>

Générer les UUID côté client lorsque nécessaire.

Permet création offline.

</details>

### 165. CONFLICT RESOLUTION

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Documenter stratégie.

Exemple :

immutable logs :
append

editable metadata :
updated_at + merge policy

workout sets :
entity-level updates

Ne jamais écraser silencieusement des données.

</details>

### 166. FOOD HISTORY IMMUTABILITY

Statut : TESTED

<details>
<summary>Critères originaux intégraux</summary>

Les données nutritionnelles enregistrées dans un diary restent un snapshot.

Une mise à jour du produit global ne doit pas modifier les calories consommées plusieurs mois auparavant.

</details>

### 167. DATABASE AUTH

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Tables :

users
profiles
user_settings
user_preferences
devices
sessions metadata where appropriate

Auth sensible gérée par Supabase Auth.

</details>

### 168. DATABASE TRAINING

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer au minimum :

exercises
exercise_aliases
exercise_muscles
custom_exercises

workouts
workout_exercises
workout_sets

routines
routine_folders
routine_exercises
routine_sets

programs
program_routines

personal_records
exercise_favorites

</details>

### 169. DATABASE NUTRITION

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer notamment :

foods
food_sources
brands
food_servings
nutrients
food_nutrients
food_reports

user_foods
food_favorites

diaries
meal_slots
food_diary_entries
food_entry_nutrient_snapshots
food_notes
daily_completions

quick_add_entries

saved_meals
saved_meal_items

recipes
recipe_ingredients
recipe_tags

</details>

### 170. DATABASE PLANNING

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

meal_plans
meal_plan_days
meal_plan_meals

grocery_lists
grocery_items
pantry_items

</details>

### 171. DATABASE HEALTH

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

weight_entries
measurement_types
measurement_entries
progress_photos

water_logs
fasting_plans
fasting_logs

activity_entries
step_entries
activity_adjustments

health_connections

optional_medication_logs
optional_side_effect_logs

</details>

### 172. DATABASE SOCIAL

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

follows
follow_requests
blocks

posts
workout_posts
likes
comments

community_groups
group_members
group_posts
group_comments

reports
notifications

diary_share_permissions
share_links

</details>

### 173. DATABASE AI

Statut : NOT_STARTED

> Décision produit (Lot 30) : tables `ai_conversations`, `ai_messages`, `ai_permissions` et `ai_generated_drafts` supprimées via SQLite v18 (`src/database/removeAiCoachMigration.ts`) et PostgreSQL #19 (`supabase/migrations/202609220001_remove_ai_coach.sql`). La table locale `temp_ai_images` (§179) reste intacte.

<details>
<summary>Critères originaux intégraux</summary>

ai_conversations
ai_messages
ai_permissions
ai_generated_drafts

Éviter de stocker inutilement du contexte sensible.

</details>

### 174. DATABASE SUBSCRIPTIONS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

subscriptions
subscription_events
entitlements
feature_flags

</details>

### 175. INDEXES

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Indexer intelligemment :

foods.name
foods.barcode
foods.brand
diary date/user
workout user/date
sets workout
recipes user
follows
notifications
activity source ids

Utiliser trigram/full-text search lorsque pertinent.

</details>

### 176. FOOD SEARCH ENGINE

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Pour une petite version :

PostgreSQL full-text/trigram.

À grande échelle prévoir abstraction permettant :

Typesense
Meilisearch
Algolia
OpenSearch

sans réécrire toute l'application.

</details>

### 177. RLS

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Un utilisateur modifie uniquement ses propres :

workouts
routines
food diary
weight
measurements
recipes
meal plans
photos
settings
medical tracking

Les fonctions sociales suivent les règles de privacy.

</details>

### 178. STORAGE

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Buckets distincts :

avatars
workout-media
progress-photos
meal-scan-temp
recipe-images
community-media

Progress photos privées.

Signed URLs lorsque nécessaire.

</details>

### 179. TEMPORARY AI IMAGES

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Les images Meal Scan temporaires doivent pouvoir être supprimées automatiquement après traitement sauf demande explicite de conservation.

</details>

### 180. GDPR

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer :

export data
delete account
privacy center
consent records
data retention policy

</details>

### 181. ACCOUNT DELETE

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Flow :

confirmation
reauthentication
grace period optional
revoke integrations
delete private media
delete/anonymize account data according to policy

</details>

### 182. DATA EXPORT

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Export :

CSV
JSON

Inclure :

workouts
sets
routines
food diary
recipes
nutrition
weight
measurements
water
activities

Ne pas mélanger automatiquement les données de santé sensibles avec un export public.

</details>

### 183. PRINTABLE REPORT

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer companion web ou génération PDF pour :

date range
food diary
nutrition
exercise
weight

Format imprimable.

</details>

### 184. WEB COMPANION

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer ultérieurement :

Next.js
TypeScript

Fonctions principales :

login
diary
history
progress
reports
recipes
routines
profile

Réutiliser API métier.

</details>

### 185. ADMIN WEB

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Next.js.

Roles serveur :

SUPPORT
MODERATOR
CONTENT_ADMIN
SUPER_ADMIN

</details>

### 186. ADMIN FOOD

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Admin peut :

inspect food
resolve reports
merge duplicates
verify entries
disable malicious entry
manage restaurant data

Audit log obligatoire.

</details>

### 187. ADMIN CONTENT

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Gérer :

programs
recipes
exercise library
community reports
users

</details>

### 188. AUDIT LOG

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Pour toute action admin sensible :

admin_id
action
entity
entity_id
before
after
timestamp

</details>

### 189. I18N

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Support initial :

French
English

Architecture extensible.

Aucun texte visible hardcodé dans les composants.

</details>

### 190. LOCALES

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Supporter :

decimal separator
date formats
week start
metric/imperial

Nutrition :

kcal
kJ

Europe :

salt

États-Unis :

sodium

selon configuration.

</details>

### 191. ALLERGENS ET DIETARY PREFERENCES

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Meal Planner peut prendre en compte :

vegetarian
vegan
pescatarian
halal preference
kosher preference
gluten preference
lactose preference
allergens
disliked foods

Ne jamais prétendre qu'une recette est garantie sans allergène sans source fiable.

</details>

### 192. SEARCH HISTORY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Conserver localement :

food searches
exercise searches

Permettre clear history.

</details>

### 193. PERFORMANCE

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Objectifs :

fluid lists
fast startup
minimal unnecessary renders
pagination
image compression
database indexes

Aucun feed contenant 500 éléments ne doit rendre les 500 composants simultanément.

</details>

### 194. ACCESSIBILITY

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Respecter :

VoiceOver/TalkBack
dynamic font
contrast
touch targets
accessible labels
keyboard navigation web

</details>

### 195. ANALYTICS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer AnalyticsService.

Events possibles :

signup_completed

workout_started
set_completed
workout_finished
pr_achieved

food_logged
barcode_scanned
meal_scanned
voice_log_used
recipe_created

water_logged
weight_logged

meal_plan_created

ai_question_asked

Ne jamais envoyer le texte sensible exact dans les analytics.

</details>

### 196. ERROR TRACKING

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Sentry.

Séparer :

development
staging
production

Scrubber PII.

Ne jamais envoyer automatiquement des diary contents à Sentry.

</details>

### 197. NOTIFICATION SCHEDULING

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Utiliser :

local notifications

pour timers et rappels locaux.

Backend notifications pour :

social
weekly reports
events serveur

</details>

### 198. ENV VARIABLES

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer .env.example.

Exemple :

SUPABASE_URL=
SUPABASE_ANON_KEY=

USDA_API_KEY=

AI_PROVIDER_KEY=

REVENUECAT_IOS_KEY=
REVENUECAT_ANDROID_KEY=

STRAVA_CLIENT_ID=
STRAVA_CLIENT_SECRET=

SENTRY_DSN=

FOOD_PROVIDER_MODE=

Ne jamais commit les secrets.

</details>

### 199. SECRETS

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Les secrets serveur comme :

STRAVA_CLIENT_SECRET
AI private keys

ne doivent jamais être embarqués dans l'application mobile.

</details>

### 200. CI

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

GitHub Actions :

install
lint
format check
typecheck
unit tests
integration tests

Sur PR.

</details>

### 201. BUILD

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Configurer :

development
preview
production

avec EAS.

</details>

### 202. TESTS UNITAIRES TRAINING

Statut : TESTED

<details>
<summary>Critères originaux intégraux</summary>

Tester :

volume
1RM
unit conversion
plate calculator
warm-up
PR detection
superset ordering
timer

</details>

### 203. TESTS UNITAIRES NUTRITION

Statut : TESTED

<details>
<summary>Critères originaux intégraux</summary>

Tester :

servings
grams conversion
calorie sum
macro totals
nutrient totals
recipe calculation
meal total
daily total
net carbs
macro percentages
exercise adjustment
unit conversion

</details>

### 204. FOOD SNAPSHOT TEST

Statut : TESTED

<details>
<summary>Critères originaux intégraux</summary>

Créer un test critique :

1. utilisateur log Food A à 100 kcal ;
2. Food A est modifié globalement à 120 kcal ;
3. historique du jour initial reste à 100 kcal.

</details>

### 205. OFFLINE TEST

Statut : TESTED

<details>
<summary>Critères originaux intégraux</summary>

Scénario :

disable network
start workout
log food
log water
finish workout
restart app
enable network

Toutes les données doivent être synchronisées sans perte.

</details>

### 206. E2E TRAINING

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Register
↓
Onboarding
↓
Create routine
↓
Add Bench
↓
Start workout
↓
100 kg × 8
↓
Complete set
↓
Timer
↓
Finish
↓
PR
↓
History
↓
Stats

</details>

### 207. E2E NUTRITION MANUAL

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Open Today
↓
Lunch
↓
Search chicken
↓
Select 150 g
↓
Log
↓
Calories update
↓
Protein update
↓
Reload app
↓
Entry still exists

</details>

### 208. E2E BARCODE

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Open Scanner
↓
Scan EAN
↓
Product match
↓
Set serving
↓
Log
↓
Diary totals update

</details>

### 209. E2E UNKNOWN BARCODE

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Scan unknown
↓
Create product
↓
enter nutrition
↓
save
↓
log

</details>

### 210. E2E VOICE

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Voice:

"200 grams chicken and 250 grams rice for lunch"

↓
parse
↓
review
↓
correct if needed
↓
confirm
↓
two diary entries

</details>

### 211. E2E MEAL SCAN

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Take picture
↓
detect foods
↓
propose portions
↓
review
↓
log
↓
nutrition totals

</details>

### 212. E2E RECIPE

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Create recipe
↓
ingredients
↓
nutrition calculation
↓
set 4 servings
↓
log 1 serving
↓
daily totals correct

</details>

### 213. E2E MEAL PLAN

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Set:

2600 kcal
180g protein

↓
generate week
↓
swap meal
↓
grocery list
↓
log planned meal

</details>

### 214. E2E SOCIAL

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

User A follows User B.

B posts workout.

A sees it.

A likes.

B receives notification.

</details>

### 215. E2E DIARY SHARING

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

B enables Friends diary.

A opens B diary.

A copies lunch.

Copied items appear in A diary as independent entries.

</details>

### 216. E2E INTEGRATION

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Log workout locally.

Sync to health platform.

Health platform returns same workout.

System detects duplicate.

Calories are not double counted.

</details>

### 217. COMPONENTS

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer notamment :

AppButton
IconButton
BottomSheet
Modal
Toast
Avatar
Skeleton
EmptyState
ErrorState

WorkoutCard
RoutineCard
ExerciseRow
SetRow
SetTypePicker
RPEPicker
WorkoutTimer
RestTimer
PRBadge

FoodRow
FoodSearchResult
ServingPicker
MacroRing
NutrientProgress
MealSection
DiaryEntryRow
BarcodeScanner
FoodEditor
RecipeCard
MealCard
GroceryItem

WeightChart
ProgressChart
MeasurementCard

PostCard
CommentSheet

</details>

### 218. NUMBER INPUT WORKOUT

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Optimisé salle.

weight field :

auto-select
decimal
+1.25
+2.5
+5
-2.5

reps :

integer
+1
-1

</details>

### 219. NUMBER INPUT NUTRITION

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Serving input :

0.25
0.5
1
1.5

grams input :

numeric decimal

Support copy/paste.

</details>

### 220. UX FOOD LOGGING

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Objectif :

un aliment fréquent doit pouvoir être enregistré en environ 2 à 4 interactions.

Ne pas obliger l'utilisateur à ouvrir 5 modales.

</details>

### 221. UX ACTIVE WORKOUT

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Objectif :

valider une série avec un seul tap.

Le clavier ne doit pas gêner le scroll.

</details>

### 222. SEARCH DEBOUNCE

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Recherche alimentaire :

debounce raisonnable

annuler requêtes obsolètes.

</details>

### 223. OPTIMISTIC UPDATES

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Utiliser pour :

like
favorite
simple diary edits
set completion

mais conserver rollback en cas d'échec.

</details>

### 224. SECURITY

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Validation :

client
server

Rate limiting :

auth
search
comments
AI
image scan
voice parse
uploads

</details>

### 225. ABUSE PREVENTION

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Pour Food API proxy :

rate limits utilisateur
cache
provider quotas

Pour IA :

daily quotas
token limits
moderation when appropriate

</details>

### 226. IMAGE SECURITY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Valider :

file type
file size
dimensions

Strip metadata sensible lorsque pertinent.

</details>

### 227. MEDICAL SAFETY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

L'application :

ne diagnostique pas ;
ne prescrit pas ;
ne modifie pas un traitement ;
ne remplace pas un professionnel de santé.

Les objectifs nutritionnels automatiques sont des estimations.

</details>

### 228. DATA CONSISTENCY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Toutes les valeurs temporelles serveur :

UTC.

Afficher en timezone utilisateur.

Diary dates doivent respecter le jour local utilisateur.

Attention aux voyages et DST.

</details>

### 229. PRECISION

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Stockage nutrition :

NUMERIC approprié.

Ne pas utiliser uniquement INTEGER pour des grammes décimaux.

</details>

### 230. DELETIONS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Utiliser soft-delete uniquement lorsque justifié.

Pour les données personnelles, la suppression demandée par l'utilisateur doit réellement suivre la politique de rétention définie.

</details>

### 231. EVENT SYSTEM

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer Domain Events :

WorkoutFinished
SetCompleted
FoodLogged
WeightLogged
PRCreated
MealPlanGenerated

Permet de déclencher :

statistics
notifications
analytics
background processing

sans coupler les modules.

</details>

### 232. BACKGROUND JOBS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer jobs pour :

weekly digest
food cache refresh
stats aggregation
notifications
meal plan generation
media cleanup

</details>

### 233. DAILY AGGREGATES

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer des tables agrégées uniquement pour performance.

La source de vérité reste les événements/logs.

Exemple :

DailyNutritionSummary

peut être recalculé.

</details>

### 234. TRAINING AGGREGATES

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Même principe :

UserTrainingSummary
ExerciseStats

recalculables depuis workouts.

</details>

### 235. HOME PERSONALIZATION

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

L'utilisateur choisit les cartes :

Calories
Macros
Water
Steps
Weight
Next Workout
Weekly Sets
Streak

</details>

### 236. COACH PERSONALIZATION

Statut : NOT_STARTED

> Décision produit (Lot 30) : `coach_tone` et `getPersonalizedCoachPrompts` retirés proprement (SQLite v18 / PG #19).

<details>
<summary>Critères originaux intégraux</summary>

Suggested prompts basés sur :

time of day
remaining calories
training schedule
recent activity

Sans exposer inutilement les données.

</details>

### 237. FEATURE DISCOVERY

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Les fonctions avancées doivent être découvrables progressivement.

Ne pas afficher 30 boutons sur Today.

Utiliser :

contextual actions
bottom sheets
settings
more menu

</details>

### 238. DATA IMPORT

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Prévoir import futur depuis :

CSV nutrition
CSV workout
generic JSON

Créer des parsers séparés.

Ne pas copier de données concurrentes en violation de leurs CGU.

</details>

### 239. SHARE CARDS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Workout share card.

Nutrition share card optionnelle ne montrant que ce que l'utilisateur choisit.

Exemples :

Protein goal reached
Workout PR
Weekly streak

Jamais le poids sans opt-in explicite.

</details>

### 240. DEEP LINKS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Support :

/user/{username}

/workout/{publicId}

/routine/{publicId}

/program/{publicId}

/recipe/{publicId}

/meal-plan/{shareId}

</details>

### 241. SEARCH GLOBAL

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Recherche globale possible :

users
foods
exercises
routines
recipes

Résultats séparés par catégories.

</details>

### 242. COMMAND PALETTE DE DÉVELOPPEMENT

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

En development seulement :

clear local DB
force sync
simulate offline
view sync queue
switch entitlements
view network logs

Jamais en production.

</details>

### 243. DOCUMENTATION

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Créer :

README.md
ARCHITECTURE.md
DATABASE.md
SYNC.md
FOOD_DATA.md
FOOD_DATA_LICENSING.md
NUTRITION_CALCULATIONS.md
TRAINING_CALCULATIONS.md
AI.md
SECURITY.md
PRIVACY.md
TESTING.md

</details>

### 244. README

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Expliquer :

install
Node version
package manager
env
Supabase
migrations
seed
iOS
Android
tests
build

</details>

### 245. SEED DATA

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

npm run seed

Créer :

exercise library
muscle groups
equipment
nutrient definitions
demo foods legally usable
demo recipes
training programs

Ne jamais seed depuis une base concurrente propriétaire.

</details>

### 246. MIGRATIONS

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Toute modification PostgreSQL passe par migration.

Jamais :

"Va créer la table manuellement dans Supabase."

L'agent doit écrire la migration.

</details>

### 247. DEVELOPMENT PRINCIPLE

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Ne jamais produire un énorme fichier unique.

Une fonctionnalité complexe doit être découpée.

</details>

### 248. NO FAKE COMPLETION

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Interdit de considérer une fonctionnalité terminée si elle utilise :

TODO
fake API
mock button
hardcoded success
setTimeout simulant serveur

Mocks autorisés uniquement dans les tests et Storybook/dev harness.

</details>

### 249. PHASE 0 — AUDIT

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Avant toute modification :

inspecte l'ensemble du repository.

Afficher :

architecture existante
dependencies
navigation
database
environment
existing screens

Identifier :

KEEP
REFACTOR
DELETE
CREATE

</details>

### 250. PHASE 1 — FOUNDATION

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Créer :

Expo
Router
TypeScript strict
lint
format
theme
i18n
navigation
database layer
logging
error handling

</details>

### 251. PHASE 2 — AUTH

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Auth
profiles
onboarding
settings
RLS

</details>

### 252. PHASE 3 — TRAINING CORE

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Exercises
routines
active workout
sets
timers
history
PR

Workout doit devenir réellement utilisable avant de continuer.

</details>

### 253. PHASE 4 — NUTRITION CORE

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Foods
providers
food search
diary
servings
macros
nutrient calculation
recent foods
custom foods

Nutrition doit devenir réellement utilisable avant de continuer.

</details>

### 254. PHASE 5 — BARCODE

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Camera
barcode parsing
provider lookup
unknown product flow

</details>

### 255. PHASE 6 — MEALS & RECIPES

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Saved meals
recipes
recipe calculations
import
copy/move

</details>

### 256. PHASE 7 — PROGRESS

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Weight
measurements
photos
training charts
nutrition charts

</details>

### 257. PHASE 8 — ACTIVITY

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Steps
water
cardio
calorie adjustments
health platform integrations

</details>

### 258. PHASE 9 — SMART LOGGING

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Meal Scan
Voice Log
multi-day
timestamps
advanced search

</details>

### 259. PHASE 10 — MEAL PLANNER

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Planner
recipe discovery
grocery
pantry
meal swap

</details>

### 260. PHASE 11 — SOCIAL

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Profiles
follows
feed
comments
sharing
community

</details>

### 261. PHASE 12 — AI

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Nutrition Coach
Training Coach
unified context
permissions

</details>

### 262. PHASE 13 — REPORTING

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Weekly digest
progress overview
data export
PDF/web reports

</details>

### 263. PHASE 14 — SUBSCRIPTIONS

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

RevenueCat
feature flags
entitlements

</details>

### 264. PHASE 15 — WATCH / WIDGETS

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Wear OS
Apple Watch
home widgets

</details>

### 265. PHASE 16 — WEB

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Next.js companion
reports
diary
history

</details>

### 266. PHASE 17 — ADMIN

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

moderation
food quality
users
reports
content

</details>

### 267. PHASE 18 — HARDENING

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

security
performance
offline stress testing
E2E
accessibility
app-store readiness

</details>

### 268. PROCESS À CHAQUE PHASE

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

1. inspecter le code existant ;
2. définir précisément l'objectif ;
3. écrire/modifier le code ;
4. ajouter migration si nécessaire ;
5. mettre à jour types ;
6. mettre à jour tests ;
7. exécuter lint ;
8. exécuter TypeScript ;
9. exécuter tests ;
10. corriger les erreurs ;
11. vérifier fonctionnement réel ;
12. documenter ;
13. seulement ensuite passer à la phase suivante.

</details>

### 269. NE PAS DEMANDER À L'UTILISATEUR DE FAIRE LE TRAVAIL TECHNIQUE

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Si une migration est nécessaire :

écris-la.

Si une configuration est nécessaire :

crée le fichier exemple.

Si un type est nécessaire :

crée-le.

Si une fonction manque :

implémente-la.

Ne réponds pas uniquement avec :

"Voici comment tu pourrais faire."

Agis directement sur le repository.

</details>

### 270. CONDITIONS DE QUALITÉ — TRAINING

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

La partie entraînement n'est pas terminée tant qu'un utilisateur ne peut pas réellement :

✓ créer une routine

✓ ajouter des exercices

✓ créer un exercice

✓ démarrer une séance

✓ saisir séries

✓ saisir poids

✓ saisir reps

✓ saisir RPE/RIR

✓ faire supersets

✓ utiliser timer

✓ consulter previous performance

✓ ajouter notes

✓ terminer séance

✓ voir volume

✓ voir PR

✓ voir historique

✓ voir progression

✓ utiliser offline

</details>

### 271. CONDITIONS DE QUALITÉ — NUTRITION

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

La partie nutrition n'est pas terminée tant qu'un utilisateur ne peut pas réellement :

✓ rechercher un aliment

✓ sélectionner une portion

✓ modifier quantité

✓ l'enregistrer dans un repas

✓ modifier l'entrée

✓ supprimer l'entrée

✓ déplacer l'entrée

✓ copier un repas

✓ voir calories

✓ voir protéines

✓ voir glucides

✓ voir lipides

✓ voir micronutriments

✓ créer un aliment

✓ créer un repas enregistré

✓ créer une recette

✓ scanner un code-barres

✓ saisir Quick Add

✓ consulter Recent

✓ consulter Frequent

✓ utiliser des objectifs personnalisés

✓ utiliser différents objectifs par jour

✓ voir ses calories restantes

✓ journaliser offline

</details>

### 272. CONDITIONS ADVANCED NUTRITION

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

La version avancée doit également permettre :

✓ Meal Scan

✓ Voice Log

✓ Multi-Day Logging

✓ timestamps

✓ macros by meal

✓ net carbs

✓ exercise calorie settings

✓ water

✓ fasting

✓ steps

✓ Meal Planner

✓ Grocery List

✓ Nutrition Coach

✓ Weekly Digest

✓ progress overview

✓ diary sharing

✓ optional GLP-1 tracking

</details>

### 273. CONDITIONS INTÉGRATION TRAINING × NUTRITION

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Le produit final doit faire correctement :

Training Day
↓
Workout
↓
Activity data
↓
Daily dashboard
↓
Nutrition targets depending on settings
↓
Weekly training + nutrition analysis

Sans double counting.

</details>

### 274. SCÉNARIO PRODUIT COMPLET

Statut : DONE

<details>
<summary>Critères originaux intégraux</summary>

Un utilisateur doit pouvoir :

se connecter

↓
définir 2600 kcal / 180 g protéines

↓
créer Push Day

↓
préparer ses repas

↓
scanner son yaourt

↓
enregistrer son déjeuner

↓
voir qu'il lui reste 110 g de protéines

↓
faire Push Day

↓
enregistrer Bench 100×8

↓
obtenir son timer

↓
battre son PR

↓
terminer sa séance

↓
voir ses statistiques

↓
voir son activité dans Today

↓
enregistrer son dîner

↓
atteindre ses macros

↓
consulter son bilan journalier

↓
recevoir son analyse hebdomadaire

sans quitter l'application.

</details>

### 275. DERNIÈRE RÈGLE

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Ne cherche pas à construire un "MVP minimal" lorsque je demande une fonctionnalité complète.

Construis une architecture qui peut supporter le produit final décrit ici.

Tu peux implémenter progressivement, mais :

ne supprime aucune fonctionnalité de ce cahier des charges parce qu'elle paraît complexe.

Si une fonction nécessite un service externe non configuré :

1. créer l'interface ;
2. créer la logique métier ;
3. créer l'écran ;
4. créer les types ;
5. créer la configuration ;
6. documenter le provider nécessaire ;
7. garder la fonctionnalité explicitement marquée comme dépendance externe et non comme "terminée".

</details>

### 276. PREMIÈRE ACTION

Statut : IN_PROGRESS

<details>
<summary>Critères originaux intégraux</summary>

Commence immédiatement.

1. inspecte le repository complet ;
2. affiche son architecture ;
3. identifie ce qui existe ;
4. compare avec ce cahier des charges ;
5. crée FEATURE_MATRIX.md contenant absolument toutes les fonctionnalités de ce prompt ;
6. chaque fonctionnalité doit avoir un statut :

NOT_STARTED
IN_PROGRESS
BLOCKED
DONE
TESTED

7. crée l'architecture cible ;
8. mets en place les foundations ;
9. implémente Phase 1 ;
10. exécute les tests ;
11. corrige ;
12. passe à la phase suivante.

IMPORTANT :

FEATURE_MATRIX.md constitue la checklist contractuelle du projet.

Aucune fonctionnalité de ce prompt ne doit disparaître au fil du développement.

Pour chaque tâche terminée :

mettre à jour FEATURE_MATRIX.md.

Un élément ne peut passer à TESTED que lorsqu'un test ou une vérification concrète confirme son fonctionnement.

NE ME DONNE PAS SIMPLEMENT DES INSTRUCTIONS.

TRAVAILLE DIRECTEMENT DANS LE CODE ET CONSTRUIS LE PRODUIT.

</details>
