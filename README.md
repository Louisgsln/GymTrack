# Orbit

Orbit est un carnet de musculation et de nutrition. Son nom évoque le cycle d’entraînement. Quand un exercice revient au programme, on retrouve les charges et les répétitions de la dernière séance pour mesurer sa progression.

Le [cahier des charges](<Prompt maître — application complète Training + Nutrition type Hevy × MyFitnessPal.md>) définit les fonctionnalités. [FEATURE_MATRIX.md](FEATURE_MATRIX.md) conserve les 277 sections (0–276) et leur état réel.

## Interface

**Aujourd’hui**, **Journal**, **Séance**, **Progrès** et **Profil** donnent accès aux cinq espaces mobiles. Sur les petits écrans, le premier onglet s’appelle **Accueil**. L’apparence Givre, Minuit ou Système se règle dans Profil. Une séance active s’affiche en bleu nuit. La flèche de réduction ramène à l’accueil sans arrêter la séance ni changer la préférence enregistrée.

L’accueil et le journal utilisent le même bilan nutritionnel. Les anneaux affichent la progression vers l’objectif calorique et le temps de repos restant. Le minuteur ouvre ses réglages au toucher. La police Manrope et les vues des trois disques en verre sont embarquées pour fonctionner hors ligne.

Le [symbole Accord](Maquettes/Orbit/Accord.png) accompagne le nom complet Orbit sur mobile et sur le web. Il apparaît seul au démarrage et sur les icônes du téléphone et des montres. Les disques en verre illustrent l’entraînement.

Les aperçus du [parcours de connexion](Maquettes/Orbit/Compte.png) et du [profil sportif](Maquettes/Orbit/Profil.png) utilisent React Native Web avec des données d’exemple. Ils montrent une version antérieure du logo.

Le workflow [Native builds](.github/workflows/native-build.yml) génère les APK de prévisualisation Android et Wear OS, ainsi que l’application pour simulateur iOS avec Apple Watch et widgets. Sur iPhone et Android, il ouvre les cinq onglets en français, sélectionne l’apparence Minuit, démarre une séance puis la retrouve après redémarrage. Les captures des deux apparences accompagnent les builds. Les montres reçoivent les données de leur téléphone appairé. Les widgets ouvrent directement le journal, la séance ou l’hydratation.

## Démarrer

Node 24 LTS, npm et un appareil Android/iOS avec Expo Go ou un development build compatible. Le projet utilise Expo SDK 58 (`expo` `^58.1.1`), React Native `0.88.1`, React `19.3.0` et `expo-camera` `~58.0.14` dans son `package.json`.

```sh
npm ci
npm start
```

Pour ouvrir explicitement Expo Go : `npm run go -- --clear`, puis scanner le QR code depuis le téléphone sur le même réseau. Installer la version compatible depuis [expo.dev/go](https://expo.dev/go), en sélectionnant SDK 58 et la plateforme. La version des stores peut différer : suivre les instructions Expo pour Android ou iOS, notamment `eas go`/TestFlight si nécessaire sur iPhone. Le SDK 58 requiert iOS 16.4 ou supérieur. Voir le [guide de compatibilité Expo Go](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/).

Sur mobile, choisissez **Créer mon compte** ou **Me connecter**. Sans configuration Supabase, le compte est propre à l’appareil. Après la configuration du profil, vous pouvez créer une séance, enregistrer vos séries et consulter votre historique. Le journal permet les ajouts nutritionnels manuels.

Planifier permet de créer/éditer des routines, réordonner leurs exercices/séries, les dupliquer et les démarrer. Depuis l’historique, une séance peut être répétée, copiée ou enregistrée comme routine. Le partage JSON passe par une prévisualisation ; le contenu reçu s’importe après confirmation. Voir [ROUTINES.md](ROUTINES.md).

La séance active affiche les performances précédentes et les records provisoires par exercice. Les records acquis sont consultables dans le détail de l’historique. Les comparaisons fonctionnent hors ligne et respectent le choix kg/lb ; voir [TRAINING_CALCULATIONS.md](TRAINING_CALCULATIONS.md) pour les règles de pertinence et les cinq métriques.

`npm run android` ouvre un émulateur Android configuré. `npm run ios` nécessite macOS/Xcode. Les commandes `npm run web:companion` et `npm run web:admin` lancent les interfaces web locales.

Supersets, tri-sets et giant sets sont disponibles dans « Organiser les exercices », pour les routines et séances actives. Le mode guidé suit les tours et le minuteur attend leur complétion. Les groupes restent indépendants lors des copies et imports. Voir [SUPERSETS.md](SUPERSETS.md).

Planifier permet aussi de créer des dossiers et de déplacer les routines par glisser-déposer ou avec les boutons. Supprimer un dossier conserve ses routines dans Sans dossier. Voir [ROUTINE_FOLDERS.md](ROUTINE_FOLDERS.md).

L’historique propose une liste et un calendrier avec filtres semaine, mois, année et dates personnalisées. Touchez un jour pour afficher ses séances ; les filtres utilisent la date locale de début, avec une fin incluse. Le détail affiche aussi les durées, distances et valeurs d’assistance. Voir [HISTORY.md](HISTORY.md).

Dans le détail d’historique, Partager la séance ouvre une prévisualisation textuelle avant la feuille de partage du téléphone. Les notes et charges sont des options désactivées par défaut ; la séance conserve sa confidentialité. Voir [WORKOUT_SHARING.md](WORKOUT_SHARING.md).

Le détail d’une séance terminée permet aussi d’ajouter des photos et vidéos de la photothèque, de les consulter hors ligne, de sauvegarder une légende et de supprimer une pièce jointe. La copie reste privée sur ce téléphone ; l’original est conservé. Aucun transfert cloud ou ajout automatique au partage textuel. Voir [WORKOUT_MEDIA.md](WORKOUT_MEDIA.md).

Historique → Statistiques affiche les séances et séries par semaine, le volume, le temps et les semaines consécutives, puis les mesures par exercice. Les graphes proposent 1M/3M/6M/1Y/ALL avec recherche d’exercice, navigation entre semaines et conversion kg/lb. Voir [TRAINING_STATISTICS.md](TRAINING_STATISTICS.md) pour les règles de comptage.

Historique → Muscles présente les séries, le volume mesurable et la fréquence par muscle sur 7D/30D/3M/1Y. Les rôles principaux et secondaires sont séparés, avec une vue combinée sans doublon. Les muscles secondaires peuvent être saisis à la création d’un exercice. Voir [MUSCLE_STATISTICS.md](MUSCLE_STATISTICS.md).

Dans une série poids + répétitions non validée, « Calculateur d’échauffement » propose 2 à 8 paliers configurables. Prévisualiser puis ajouter crée des séries WARMUP avant la série de travail et mémorise les réglages dans l’unité du profil. Les charges sont arrondies vers le bas ; les grilles impossibles sont signalées. Les exercices groupés permettent l’aperçu seulement. Voir [WARMUP_CALCULATOR.md](WARMUP_CALCULATOR.md).

Training → Terminer ouvre le bilan complet avant sauvegarde : durée, séries, exercices, volume, PR et muscles, édition du titre/des notes/de la confidentialité, calories manuelles facultatives et ajout de photos/vidéos. La confirmation enregistre la séance atomiquement ; le retour abandonne les modifications du formulaire et conserve les séries/médias déjà enregistrés. Voir [WORKOUT_SUMMARY.md](WORKOUT_SUMMARY.md).

La bibliothèque permet de créer des exercices avec sept types de suivi, muscles, équipement, instructions et repos par défaut. Leur fiche s’ouvre après création pour ajouter des photos/vidéos ; elle reste accessible dans les séances, routines et l’historique. Ces médias sont propres à l’exercice et disponibles hors ligne. Voir [CUSTOM_EXERCISES.md](CUSTOM_EXERCISES.md).

Le sélecteur d’exercices propose recherche instantanée, filtres combinés, favoris locaux, récents et miniatures. Le mode multiple conserve l’ordre de sélection entre pages et filtres puis ajoute tous les exercices à la séance ou à la routine en une transaction. Voir [EXERCISE_PICKER.md](EXERCISE_PICKER.md).

Le panneau Repos propose sept préréglages, une durée personnalisée, +15/-15/Skip et une notification locale à activer explicitement. L’échéance est conservée après interruption et l’alerte est reprogrammée ou annulée après modification. Les autorisations et restrictions du téléphone restent déterminantes. Voir [REST_TIMER.md](REST_TIMER.md).

La saisie des séries conserve les brouillons lors des changements kg/lb et RPE/RIR/OFF. Choisir l’effort propose les valeurs rapides du mode actif, et le profil permet de réessayer une préférence non sauvegardée. Les huit types de séries utilisent le même moteur en séance et routine. Voir [SET_ENTRY.md](SET_ENTRY.md).

La création et les filtres proposent 19 muscles et 13 équipements avec listes recherchables FR/EN. Les muscles secondaires se sélectionnent individuellement ; les valeurs personnelles restent acceptées. Fiches, bilan et statistiques affichent les identifiants connus dans la langue du profil, sans modifier les anciennes données. Voir [TRAINING_TAXONOMY.md](TRAINING_TAXONOMY.md).

Le catalogue des 924 mouvements est initialisé dans la base du compte après identification. Chaque mouvement possède une animation 3D utilisable hors ligne. Les exercices personnalisés et importés disposent d’alias recherchables et d’une provenance explicite (`GYMTRACK`, `CUSTOM`, `IMPORTED`). Voir [EXERCISE_CATALOG.md](EXERCISE_CATALOG.md).

L’onglet Today intègre désormais la bascule **Aujourd’hui | Nutrition** : le tableau de bord unifié **Aujourd’hui** personnalisable en direct (7 cartes réordonnables/masquables, mode compact, tips de découverte révocables, séance active/du jour, calories/macros consommés et restants, hydratation rapide `+250 ml` / `+500 ml`, pas/activité dédupliquée, jeûne optionnel non médical, séries de régularité, clôture de journée et feuille d’actions contextuelles `+`) et le journal alimentaire complet hors ligne (**Nutrition**, avec le sous-onglet **Smart Log** pour l’analyse texte/dictée FR/EN et la revue de scan photo à confirmation obligatoire et purge TTL `temp_ai_images`). _(Note : le Coach IA conversationnel a été retiré par décision produit explicite ; Smart Logging et le suivi santé/GLP-1 optionnel restent 100 % actifs.)_ Dans **Nutrition**, créneaux de repas personnalisables (Petit-déjeuner, Déjeuner, Dîner, Collations par défaut + créneaux illimités), navigation par jour/semaine, catalogue original de 32 aliments de base FR/EN, aliments personnels privés par défaut, recherche classée avec favoris/récents/fréquents, **scanner caméra code-barres réel** (`expo-camera` + `BarcodeScannerModal` EAN-8/EAN-13/UPC-A/UPC-E, torche, gestion permissions, verrou anti-double-scan et repli saisie manuelle), alertes allergènes non-garanties en direct dans `FoodDetails`, Quick Log `+`, Quick Add avec fibres et polyols, journalisation multi-jours, copie de repas et « Comme hier », opérations groupées atomiques, horodatage masquable, notes privées et signalements d’erreurs. Les adaptateurs Open Food Facts et USDA FoodData Central signalent explicitement l’état hors ligne ou l’absence de configuration serveur (aucune clé API fournisseur n’est embarquée dans le bundle mobile ; le proxy serveur `supabase/functions/usda-proxy` est prêt à déployer) sans scraping. Les sous-vues **Repas & Recettes**, **Objectifs** et **Analytique** dans Journal ajoutent repas enregistrés réutilisables, recettes multi-portions avec import texte/JSON-LD confirmé (`supabase/functions/recipe-import` avec garde SSRF), objectifs grammes/pourcentages adaptatifs aux jours d’entraînement/repos, moteur énergétique non médical Mifflin-St Jeor, glucides nets régionaux US/EU, déduplication des calories d’exercice, tableau de bord nutritionnel, vue des 35 nutriments, contributeurs neutres et macros par repas. L’onglet **Progrès** (barre de sous-onglets scrollable horizontale) regroupe la vue globale (avec statut réel des rappels OS), le bilan hebdomadaire, les tendances de poids (moyenne mobile 7 j) et mensurations personnalisables, l’hydratation, l’activité/pas manuels, le jeûne optionnel (dont le protocole **Personnalisé `CUSTOM`**), les **Photos de progression** strictement privées (`PRIVATE`, comparaison côte à côte et slider 0–100 %) et le **Suivi santé optionnel** (médicament/GLP-1 & effets secondaires strictement opt-in, verrouillés `PRIVATE`, avec avertissement non médical obligatoire). L’écran **Planifier** (`app/plan.tsx`) propose une bascule **Entraînement | Plan repas** regroupant routines/dossiers/programmes d’une part et planificateur de repas hors ligne (génération 1–14 j, swap, log 1-clic, alertes allergènes live), bibliothèque de 24 recettes originales FR/EN, liste de courses normalisée/catégorisée avec partage portable et garde-manger (Pantry) d’autre part. Voir [NUTRITION_CALCULATIONS.md](NUTRITION_CALCULATIONS.md) et [FOOD_DATA_LICENSING.md](FOOD_DATA_LICENSING.md).

## Environnement et backend

Planifier → Programmes regroupe des routines dans un ordre choisi, avec répétition possible. Les programmes peuvent être édités, dupliqués et supprimés ; démarrer une occurrence crée une séance indépendante. Voir [PROGRAMS.md](PROGRAMS.md).

Pour activer Supabase sur mobile, renseignez `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_ANON_KEY` dans `.env.local` à la racine du dépôt. La seconde variable reçoit la clé publique `sb_publishable_…`. Aucun secret serveur ne doit être placé dans l’application. Redémarrez Expo après modification. La session se renouvelle lorsque l’application est au premier plan. Un ancien compte local reste accessible via **Me connecter → Retrouver un ancien compte sur cet appareil**.

Au démarrage, Orbit restaure la session depuis SecureStore avant de choisir la base SQLite du compte. Sans session, la connexion ou l’inscription par e-mail est obligatoire, y compris via un lien direct. Les comptes déjà connectés conservent leur espace. Une perte de réseau temporaire conserve la session locale. Une déconnexion explicite ou une révocation confirmée ramène à la connexion.

Lors de la première utilisation, le questionnaire demande le nom affiché, les unités, l’objectif sportif, le niveau d’activité, l’expérience et le rythme hebdomadaire. Les mesures corporelles, le matériel, le régime et les allergènes restent facultatifs. Chaque étape validée est enregistrée. Le bilan permet de choisir si le journal doit reprendre l’estimation calorique disponible pour un adulte. Le poids de départ et les objectifs existants sont préservés. Le profil reste modifiable dans **Profil → Mon profil sportif**.

Avec un compte Supabase, Orbit sauvegarde automatiquement le profil une fois le questionnaire terminé et réessaie à la réouverture de l’application si des changements sont encore en attente. Sur un nouvel appareil, Orbit vérifie ce profil avant de présenter le questionnaire. Les autres données, dont les séances et le journal, restent en attente de la commande **Profil → Gérer mon compte → Synchronisation → Synchroniser maintenant**.

En développement sans Supabase, chaque compte dispose d’un identifiant local et d’une base SQLite distincte. Un vérificateur de mot de passe bcrypt avec sel individuel est stocké dans SecureStore. La récupération par e-mail et la synchronisation entre appareils nécessitent un compte Supabase. L’ajout de la configuration cloud ne transfère pas les comptes locaux. Les données de l’ancien mode invité peuvent être copiées avec l’accord de l’utilisateur. Le [guide de déploiement](supabase/DEPLOYMENT.md) décrit la configuration des comptes distants et des liens de retour.

La chaîne de 21 migrations PostgreSQL est dans `supabase/migrations` (64 tables synchronisables utilisateur dont 62 push+pull et 2 pull-only `subscriptions`/`entitlements` rejetées par `PULL_ONLY_ENTITY` côté client + 3 tables admin/audit immuables `admin_roles`, `admin_audit_logs`, `admin_food_overrides` + RPC `apply_local_operation`, `pull_owner_changes`, `get_remote_entity`, `check_rate_limit` et 5 RPC admin RBAC `SECURITY DEFINER` + index GIN FTS `user_foods_fts_idx` + 6 politiques privées `storage_bucket_policies`), accompagnée des **5 Supabase Edge Functions** dans `supabase/functions/` (`usda-proxy`, `recipe-import`, `smart-logging`, `billing-webhook`, `account-delete`) et du guide complet de déploiement [supabase/DEPLOYMENT.md](supabase/DEPLOYMENT.md). Avec Supabase CLI et Docker installés, `supabase start` puis `supabase db reset` appliquent les migrations au backend local. Sur un projet de test lié, vérifiez la cible avec `npx supabase@3 db push --remote --dry-run` avant d’appliquer les migrations en suivant le guide de déploiement. Aucun schéma à créer à la main.

En l’absence de configuration Supabase, le mode local conserve l’outbox sur l’appareil sans appel réseau. Le protocole bidirectionnel (push FIFO 62 tables, pull keyset 64 tables, rejet `PULL_ONLY_ENTITY`, détection/résolution de conflits), les politiques RLS sociales sensibles aux blocages et le RBAC admin avec journal d’audit immuable sont vérifiés de bout en bout sur SQLite v18 face à PGlite embarqué ; le déploiement sur une instance Supabase distante, les ponts natifs HealthKit/Health Connect/Watch/Widgets, les achats vérifiés serveur App Store/Play Store/Stripe, le Storage cloud, les notifications push APNs/FCM et les flux OAuth natifs Apple/Google sur téléphone restent à vérifier sur environnement cible.

## Interfaces Web Companion & Admin Web

- **Web Companion** (`web/companion/` + `web/server.ts`) : interface React sémantique accessible couvrant les 8 routes contractuelles (`login`, `diary`, `history`, `progress`, `reports`, `recipes`, `routines`, `profile`), raccourcis clavier `1..8`, FR/EN et exports RGPD sans médicament/notes privées par défaut (§184). Exécutable en local avec :
  ```sh
  npm run web:companion
  ```
- **Admin Web** (`web/admin/` + `src/services/adminService.ts` + `web/server.ts`) : console RBAC à 4 rôles (`SUPPORT`, `MODERATOR`, `CONTENT_ADMIN`, `SUPER_ADMIN`) pour la modération alimentaire, le catalogue de contenus, les signalements et la consultation du journal d’audit strictement immuable (§185–§188). Exécutable en local avec :
  ```sh
  npm run web:admin
  ```

## Qualité et builds

```sh
npm run check
npm run seed
npx expo install --check
npx expo-doctor
npm run size:mobile
```

`eas.json` définit development/preview/production. `eas build --profile development --platform android` nécessite un projet EAS lié et des credentials. Les identifiants de bundle provisoires sont à réserver avant distribution. Les exports Hermes ne constituent pas un APK/IPA ni un test sur téléphone.

Orbit embarque les démonstrations 3D, 30 000 références de produits vendus en France et 3 339 fiches Ciqual. La commande `npm run size:mobile` génère les exports de production dans `artifacts/mobile-size` et contrôle le poids de chaque plateforme. Voir la [revue de l’application et les mesures](REVUE_ORBIT.md). Le script de démonstration `npm run seed` génère un espace de travail hors ligne.

Voir [ARCHITECTURE.md](ARCHITECTURE.md), [ROADMAP.md](ROADMAP.md), [DATABASE.md](DATABASE.md), [SYNC.md](SYNC.md), [SECURITY.md](SECURITY.md), [AI.md](AI.md), [PRIVACY.md](PRIVACY.md), [FOOD_DATA.md](FOOD_DATA.md), [FOOD_DATA_LICENSING.md](FOOD_DATA_LICENSING.md), [RAPPORT_UI_UX_PRO_GYMTRACK.md](RAPPORT_UI_UX_PRO_GYMTRACK.md) (rapport complet UI/UX & cahier de refonte agence Lot 30), [UI_UX_DESIGN_BRIEF.md](UI_UX_DESIGN_BRIEF.md) (inventaire écran par écran complémentaire), [supabase/DEPLOYMENT.md](supabase/DEPLOYMENT.md) et [TESTING.md](TESTING.md).
