import { Measured } from '../Measured';
import React, { useState } from 'react';
import { APP_NAME } from '../../src/constants/brand';
import {
  WEB_COMPANION_ROUTES,
  type WebCompanionRoute,
} from '../../src/types/adminAudit';
import type { AuthStatus } from '../../src/types/authSync';
import {
  DEFAULT_COMPANION_ROUTE,
  resolveCompanionShortcutKey,
  shiftCompanionIsoDate,
  type WebCompanionLocale,
  type WebCompanionSnapshot,
} from './model';

export const WEB_THEME_STORAGE_KEY = 'gymtrack_web_theme';
export const WEB_LOCALE_STORAGE_KEY = 'gymtrack_web_locale';

export const REPORT_RANGE_OPTIONS = [7, 30, 90] as const;
export type ReportRangeDays = (typeof REPORT_RANGE_OPTIONS)[number];

export interface CompanionProgramRoutineSummary {
  entryId: string;
  routineId: string;
  routineName: string;
  weekdays: number[];
}

export interface CompanionProgramSummary {
  id: string;
  name: string;
  notes: string;
  isActive: boolean;
  routines: CompanionProgramRoutineSummary[];
}

export interface CompanionProgramSavePayload {
  id?: string;
  name: string;
  notes?: string;
  routineIds?: string[];
  setActive?: boolean;
}

export interface CompanionGdprExportSafeOptions {
  includeSensitiveHealth: false;
  includePrivateNotes: false;
}

export interface CompanionRoutineSavePayload {
  id?: string;
  name: string;
  notes?: string;
  folderId?: string | null;
}

export interface CompanionRecipeCreatePayload {
  name: string;
  description?: string;
  totalServings: number;
  tags?: string[];
  ingredients: {
    foodName: string;
    servingDescription: string;
    servings: number;
    gramWeight?: number;
    calories: number;
    protein: number;
    carbohydrates: number;
    fat: number;
  }[];
}

export interface CompanionGoalsUpdatePayload {
  mode: 'GRAMS' | 'PERCENTAGE';
  targetCalories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface WebCompanionAppProps {
  snapshot: WebCompanionSnapshot;
  programs?: readonly CompanionProgramSummary[];
  initialRoute?: WebCompanionRoute;
  locale?: WebCompanionLocale;
  theme?: 'light' | 'dark';
  documentTheme?: 'light' | 'dark';
  reportRangeDays?: ReportRangeDays;
  onRouteChange?: (route: WebCompanionRoute) => void;
  onLocaleChange?: (locale: WebCompanionLocale) => void;
  onThemeChange?: (theme: 'light' | 'dark') => void;
  onDateChange?: (diaryDate: string) => void;
  onReportRangeChange?: (rangeDays: ReportRangeDays) => void;
  onSaveRoutine?: (
    payload: CompanionRoutineSavePayload,
  ) => Promise<void> | void;
  onSaveProgram?: (
    payload: CompanionProgramSavePayload,
  ) => Promise<void> | void;
  onCreateRecipe?: (
    payload: CompanionRecipeCreatePayload,
  ) => Promise<void> | void;
  onUpdateGoals?: (
    payload: CompanionGoalsUpdatePayload,
  ) => Promise<void> | void;
  onExportJson?: (
    options: CompanionGdprExportSafeOptions,
  ) => Promise<string> | string;
  onExportDiaryCsv?: () => Promise<string> | string;
  onExportWorkoutsCsv?: () => Promise<string> | string;
  onPrintReport?: (html: string) => void;
}

interface CompanionCopy {
  skipToContent: string;
  companionSubtitle: string;
  navLabel: string;
  shortcutsHint: string;
  localeGroupLabel: string;
  themeToggleLabel: string;
  lightThemeLabel: string;
  darkThemeLabel: string;
  macroAbbr: { p: string; c: string; f: string };
  byteUnit: string;
  exportDiaryCsvLabel: string;
  exportWorkoutsCsvLabel: string;
  routes: Record<WebCompanionRoute, string>;
  authStatusLabels: Record<AuthStatus, string>;
  authProviderLabels: Record<string, string>;
  budgetLabels: Record<string, string>;
  allergenLabels: Record<string, string>;
  consentTypeLabels: Record<string, string>;
  fitnessGoalLabels: Record<string, string>;
  activityLevelLabels: Record<string, string>;
  dietaryLabels: Record<string, string>;
  recordTypeLabels: Record<string, string>;
  login: {
    heading: string;
    statusLabel: string;
    databaseLabel: string;
    ownerLabel: string;
    syncQueueLabel: string;
    pendingLabel: string;
    conflictsLabel: string;
    signedInAs: string;
    unconfiguredBannerTitle: string;
    unconfiguredBannerBody: string;
    localOnlyNotice: string;
    emailLabel: string;
    passwordLabel: string;
    submitLabel: string;
    configRequiredError: string;
    formSubmittedNotice: string;
  };
  diary: {
    heading: string;
    dateLabel: string;
    previousDay: string;
    nextDay: string;
    caloriesLabel: string;
    proteinLabel: string;
    carbsLabel: string;
    fatLabel: string;
    goalLabel: string;
    remainingLabel: string;
    noGoal: string;
    editGoalsBtn: string;
    closeGoalsBtn: string;
    goalsHeading: string;
    saveGoalsBtn: string;
    goalsSaved: string;
    goalsUnavailable: string;
    goalsInvalid: string;
    filterSlotLabel: string;
    allSlots: string;
    unassignedSlot: string;
    mealCol: string;
    foodCol: string;
    portionCol: string;
    kcalCol: string;
    macrosCol: string;
    empty: string;
  };
  history: {
    heading: string;
    workoutsCount: string;
    completedSets: string;
    workingVolume: string;
    personalRecords: string;
    dateCol: string;
    workoutCol: string;
    exercisesCol: string;
    setsCol: string;
    volumeCol: string;
    prsCol: string;
    recentPrsHeading: string;
    exerciseCol: string;
    recordTypeCol: string;
    valueCol: string;
    empty: string;
  };
  progress: {
    heading: string;
    asOfLabel: string;
    weightHeading: string;
    latestWeight: string;
    delta7d: string;
    delta30d: string;
    noWeight: string;
    waterHeading: string;
    waterGoalMet: string;
    waterInProgress: string;
    streaksHeading: string;
    loggingStreak: string;
    trainingStreak: string;
    waterStreak: string;
    completionStreak: string;
    daysUnit: string;
    bestLabel: string;
    overviewHeading: string;
    workouts7d: string;
    workouts30d: string;
    completedDays7d: string;
    dateCol: string;
    weightCol: string;
  };
  reports: {
    heading: string;
    periodLabel: string;
    rangeGroupLabel: string;
    rangeLabel: (days: ReportRangeDays) => string;
    trendHeading: string;
    weightChartTitle: string;
    volumeChartTitle: string;
    weightChartAria: string;
    volumeChartAria: string;
    noTrendData: string;
    sessionsUnit: string;
    privacyNotice: string;
    printButton: string;
    previewTitle: string;
    htmlLengthLabel: string;
  };
  recipes: {
    heading: string;
    searchLabel: string;
    searchPlaceholder: string;
    userRecipesHeading: string;
    curatedHeading: string;
    servingsLabel: string;
    ingredientsLabel: string;
    perServingLabel: string;
    prepTimeLabel: string;
    budgetLabel: string;
    allergensLabel: string;
    noneLabel: string;
    emptyUser: string;
    emptyCurated: string;
    newRecipeBtn: string;
    closeRecipeBtn: string;
    createRecipeHeading: string;
    recipeNameLabel: string;
    recipeDescriptionLabel: string;
    recipeServingsLabel: string;
    ingredientNameLabel: string;
    ingredientServingLabel: string;
    ingredientCaloriesLabel: string;
    ingredientProteinLabel: string;
    ingredientCarbsLabel: string;
    ingredientFatLabel: string;
    createRecipeSubmitBtn: string;
    recipeSaved: string;
    recipeUnavailable: string;
    recipeInvalid: string;
  };
  routines: {
    heading: string;
    foldersHeading: string;
    filterFolderLabel: string;
    allFolders: string;
    unfiledFolder: string;
    routineCol: string;
    folderCol: string;
    exercisesCol: string;
    actionsCol: string;
    emptyFolders: string;
    emptyRoutines: string;
    newRoutineBtn: string;
    closeRoutineBtn: string;
    editRoutineBtn: string;
    createRoutineHeading: string;
    editRoutineHeading: string;
    routineNameLabel: string;
    routineNotesLabel: string;
    routineFolderLabel: string;
    saveRoutineBtn: string;
    routineSaved: string;
    routineUnavailable: string;
    routineInvalid: string;
    programsHeading: string;
    newProgramBtn: string;
    closeProgramBtn: string;
    editProgramBtn: string;
    createProgramHeading: string;
    editProgramHeading: string;
    programNameLabel: string;
    programNotesLabel: string;
    programRoutinesLabel: string;
    programActiveLabel: string;
    programActiveBadge: string;
    saveProgramBtn: string;
    programSaved: string;
    programUnavailable: string;
    programInvalid: string;
    programCol: string;
    programRoutinesCol: string;
    programNotesCol: string;
    emptyPrograms: string;
    noRoutinesInProgram: string;
  };
  profile: {
    heading: string;
    accountHeading: string;
    ownerIdLabel: string;
    displayNameLabel: string;
    usernameLabel: string;
    fitnessGoalLabel: string;
    activityLevelLabel: string;
    unitsLabel: string;
    dietaryLabel: string;
    allergensLabel: string;
    notSet: string;
    consentsHeading: string;
    consentTypeCol: string;
    consentVersionCol: string;
    consentGrantedCol: string;
    noConsents: string;
    exportsHeading: string;
    privacyDefaultNotice: string;
    exportJsonBtn: string;
    exportDiaryCsvBtn: string;
    exportWorkoutsCsvBtn: string;
    exportReady: string;
    exportUnavailable: string;
  };
}

const COPY: Record<WebCompanionLocale, CompanionCopy> = {
  en: {
    skipToContent: 'Skip to main content',
    companionSubtitle: 'Web Companion',
    navLabel: 'Web Companion navigation',
    shortcutsHint: 'Keyboard shortcuts: 1–8',
    localeGroupLabel: 'Language',
    themeToggleLabel: 'Toggle light and dark theme',
    lightThemeLabel: 'Light theme',
    darkThemeLabel: 'Dark theme',
    macroAbbr: { p: 'P', c: 'C', f: 'F' },
    byteUnit: 'B',
    exportDiaryCsvLabel: 'Diary CSV',
    exportWorkoutsCsvLabel: 'Workouts CSV',
    routes: {
      login: 'Login',
      diary: 'Diary',
      history: 'History',
      progress: 'Progress',
      reports: 'Reports',
      recipes: 'Recipes',
      routines: 'Routines',
      profile: 'Profile',
    },
    authStatusLabels: {
      UNCONFIGURED: 'UNCONFIGURED',
      LOCAL_ONLY: 'LOCAL_ONLY',
      AUTHENTICATED: 'AUTHENTICATED',
    },
    authProviderLabels: {
      EMAIL: 'Email',
      GOOGLE: 'Google',
      APPLE: 'Apple',
    },
    budgetLabels: {
      LOW: 'Low',
      MEDIUM: 'Medium',
      FLEXIBLE: 'Flexible',
      HIGH: 'High',
    },
    allergenLabels: {
      gluten: 'Gluten',
      dairy: 'Dairy',
      eggs: 'Eggs',
      fish: 'Fish',
      shellfish: 'Shellfish',
      soy: 'Soy',
      tree_nuts: 'Tree nuts',
      peanuts: 'Peanuts',
      sesame: 'Sesame',
      milk: 'Milk',
      nuts: 'Nuts',
      wheat: 'Wheat',
    },
    consentTypeLabels: {
      TERMS: 'TERMS',
      PRIVACY: 'PRIVACY',
      ANALYTICS: 'ANALYTICS',
      ERROR_TELEMETRY: 'ERROR_TELEMETRY',
      AI_PROCESSING: 'AI_PROCESSING',
      HEALTH_SYNC: 'HEALTH_SYNC',
      MARKETING: 'MARKETING',
    },
    fitnessGoalLabels: {
      FAT_LOSS: 'Fat loss',
      MUSCLE_GAIN: 'Muscle gain',
      STRENGTH: 'Strength',
      RECOMPOSITION: 'Recomposition',
      MAINTENANCE: 'Maintenance',
      ENDURANCE: 'Endurance',
    },
    activityLevelLabels: {
      SEDENTARY: 'Sedentary',
      LIGHT: 'Light',
      MODERATE: 'Moderate',
      ACTIVE: 'Active',
      VERY_ACTIVE: 'Very active',
    },
    dietaryLabels: {
      high_protein: 'High protein',
      low_carb: 'Low carb',
      vegetarian: 'Vegetarian',
      vegan: 'Vegan',
      gluten_free: 'Gluten-free',
      dairy_free: 'Dairy-free',
      balanced: 'Balanced',
      mediterranean: 'Mediterranean',
      keto: 'Keto',
      pescatarian: 'Pescatarian',
    },
    recordTypeLabels: {
      MAX_WEIGHT: 'Max weight',
      MAX_REPS: 'Max reps',
      MAX_SET_VOLUME: 'Max set volume',
      MAX_ESTIMATED_1RM: 'Best est. 1RM',
      MAX_WORKOUT_VOLUME: 'Max workout volume',
    },
    login: {
      heading: 'Account & Cloud Sync Status',
      statusLabel: 'Auth status',
      databaseLabel: 'Active database',
      ownerLabel: 'Active owner',
      syncQueueLabel: 'Sync queue',
      pendingLabel: 'Pending',
      conflictsLabel: 'Conflicts',
      signedInAs: 'Signed in as',
      unconfiguredBannerTitle: 'CONFIG_REQUIRED — Cloud sync is not configured',
      unconfiguredBannerBody:
        'Supabase cloud authentication is not configured in this environment. Local-only SQLite data remains available without cloud login.',
      localOnlyNotice:
        'Cloud configuration detected. You are currently working in local-only mode.',
      emailLabel: 'Email address',
      passwordLabel: 'Password',
      submitLabel: 'Sign in to cloud account',
      configRequiredError:
        'CONFIG_REQUIRED: Configure Supabase credentials before signing in.',
      formSubmittedNotice:
        'Cloud sign-in requires a connected host authentication handler.',
    },
    diary: {
      heading: 'Food Diary',
      dateLabel: 'Date',
      previousDay: 'Previous day',
      nextDay: 'Next day',
      caloriesLabel: 'Calories',
      proteinLabel: 'Protein',
      carbsLabel: 'Carbs',
      fatLabel: 'Fat',
      goalLabel: 'Daily goal',
      remainingLabel: 'Remaining',
      noGoal: 'No active nutrition goal configured.',
      editGoalsBtn: 'Edit daily goals',
      closeGoalsBtn: 'Close goals editor',
      goalsHeading: 'Update Daily Nutrition Goals',
      saveGoalsBtn: 'Save goals',
      goalsSaved: 'Daily nutrition goals updated.',
      goalsUnavailable: 'Goal editing requires a connected server handler.',
      goalsInvalid: 'Enter positive calories and valid macro targets.',
      filterSlotLabel: 'Filter by meal slot',
      allSlots: 'All meals',
      unassignedSlot: 'Unassigned',
      mealCol: 'Meal',
      foodCol: 'Food',
      portionCol: 'Portion',
      kcalCol: 'Calories',
      macrosCol: 'Macros (P / C / F)',
      empty: 'No diary entries logged for this selection.',
    },
    history: {
      heading: 'Workout History & Personal Records',
      workoutsCount: 'Completed workouts',
      completedSets: 'Completed sets',
      workingVolume: 'Working volume',
      personalRecords: 'Personal records',
      dateCol: 'Date',
      workoutCol: 'Workout',
      exercisesCol: 'Exercises',
      setsCol: 'Sets',
      volumeCol: 'Volume (kg)',
      prsCol: 'PRs',
      recentPrsHeading: 'Personal Records Summary',
      exerciseCol: 'Exercise',
      recordTypeCol: 'Record',
      valueCol: 'Value',
      empty: 'No finished workouts recorded yet.',
    },
    progress: {
      heading: 'Progress Overview',
      asOfLabel: 'As of',
      weightHeading: 'Weight Trend',
      latestWeight: 'Latest weight',
      delta7d: '7d change',
      delta30d: '30d change',
      noWeight: 'No weight entries recorded in this range.',
      waterHeading: 'Hydration',
      waterGoalMet: 'Goal met',
      waterInProgress: 'In progress',
      streaksHeading: 'Consistency Streaks',
      loggingStreak: 'Nutrition logging',
      trainingStreak: 'Training',
      waterStreak: 'Hydration goal',
      completionStreak: 'Completed days',
      daysUnit: 'days',
      bestLabel: 'best',
      overviewHeading: 'Activity Summary',
      workouts7d: 'Workouts (7d)',
      workouts30d: 'Workouts (30d)',
      completedDays7d: 'Completed days (7d)',
      dateCol: 'Date',
      weightCol: 'Weight (kg)',
    },
    reports: {
      heading: 'Printable Reports',
      periodLabel: 'Period',
      rangeGroupLabel: 'Report period',
      rangeLabel: (days) => `${days} d`,
      trendHeading: 'Period Trends',
      weightChartTitle: 'Weight trend',
      volumeChartTitle: 'Workout volume',
      weightChartAria: 'Weight trend SVG chart',
      volumeChartAria: 'Workout volume SVG chart',
      noTrendData: 'No weight or workout data logged in this period.',
      sessionsUnit: 'sessions',
      privacyNotice:
        'Privacy by default: optional sensitive health logs (medication / side effects) and private food notes are excluded.',
      printButton: 'Print report',
      previewTitle: 'Printable HTML report preview',
      htmlLengthLabel: 'Report payload size',
    },
    recipes: {
      heading: 'Recipes & Curated Library',
      searchLabel: 'Search recipes',
      searchPlaceholder: 'Filter by name or tag...',
      userRecipesHeading: 'Your Recipes',
      curatedHeading: 'Curated Recipe Library',
      servingsLabel: 'servings',
      ingredientsLabel: 'ingredients',
      perServingLabel: 'per serving',
      prepTimeLabel: 'Prep + cook',
      budgetLabel: 'Budget',
      allergensLabel: 'Allergens',
      noneLabel: 'None',
      emptyUser: 'No custom recipes match this search.',
      emptyCurated: 'No curated library recipes match this search.',
      newRecipeBtn: 'New recipe',
      closeRecipeBtn: 'Close recipe form',
      createRecipeHeading: 'Create Custom Recipe',
      recipeNameLabel: 'Recipe name',
      recipeDescriptionLabel: 'Description (optional)',
      recipeServingsLabel: 'Total servings',
      ingredientNameLabel: 'Main ingredient',
      ingredientServingLabel: 'Serving description',
      ingredientCaloriesLabel: 'Calories (kcal)',
      ingredientProteinLabel: 'Protein (g)',
      ingredientCarbsLabel: 'Carbs (g)',
      ingredientFatLabel: 'Fat (g)',
      createRecipeSubmitBtn: 'Save recipe',
      recipeSaved: 'Recipe created.',
      recipeUnavailable: 'Recipe creation requires a connected server handler.',
      recipeInvalid:
        'Enter a recipe name, main ingredient, and valid servings.',
    },
    routines: {
      heading: 'Routines & Folders',
      foldersHeading: 'Folders',
      filterFolderLabel: 'Filter by folder',
      allFolders: 'All folders',
      unfiledFolder: 'Unfiled',
      routineCol: 'Routine',
      folderCol: 'Folder',
      exercisesCol: 'Exercises',
      actionsCol: 'Actions',
      emptyFolders: 'No routine folders created yet.',
      emptyRoutines: 'No routines match this folder.',
      newRoutineBtn: 'New routine',
      closeRoutineBtn: 'Close routine form',
      editRoutineBtn: 'Edit',
      createRoutineHeading: 'Create Routine',
      editRoutineHeading: 'Edit Routine',
      routineNameLabel: 'Routine name',
      routineNotesLabel: 'Notes (optional)',
      routineFolderLabel: 'Folder',
      saveRoutineBtn: 'Save routine',
      routineSaved: 'Routine saved.',
      routineUnavailable:
        'Routine editing requires a connected server handler.',
      routineInvalid: 'Enter a routine name before saving.',
      programsHeading: 'Training Programs',
      newProgramBtn: 'New program',
      closeProgramBtn: 'Close program form',
      editProgramBtn: 'Edit',
      createProgramHeading: 'Create Program',
      editProgramHeading: 'Edit Program',
      programNameLabel: 'Program name',
      programNotesLabel: 'Notes (optional)',
      programRoutinesLabel: 'Included routines',
      programActiveLabel: 'Set as active program',
      programActiveBadge: 'Active',
      saveProgramBtn: 'Save program',
      programSaved: 'Program saved.',
      programUnavailable:
        'Program editing requires a connected server handler.',
      programInvalid: 'Enter a program name before saving.',
      programCol: 'Program',
      programRoutinesCol: 'Routines',
      programNotesCol: 'Notes',
      emptyPrograms: 'No training programs created yet.',
      noRoutinesInProgram: 'No routines linked',
    },
    profile: {
      heading: 'Profile, Consents & GDPR Exports',
      accountHeading: 'User Profile',
      ownerIdLabel: 'Owner ID',
      displayNameLabel: 'Display name',
      usernameLabel: 'Username',
      fitnessGoalLabel: 'Fitness goal',
      activityLevelLabel: 'Activity level',
      unitsLabel: 'Units',
      dietaryLabel: 'Dietary preferences',
      allergensLabel: 'Allergens',
      notSet: 'Not set',
      consentsHeading: 'Active GDPR Consents',
      consentTypeCol: 'Consent',
      consentVersionCol: 'Version',
      consentGrantedCol: 'Granted at',
      noConsents: 'No active consents recorded.',
      exportsHeading: 'GDPR Data Exports',
      privacyDefaultNotice:
        'Sensitive health logs and private notes are strictly excluded by default.',
      exportJsonBtn: 'Export GDPR JSON',
      exportDiaryCsvBtn: 'Export Diary CSV',
      exportWorkoutsCsvBtn: 'Export Workouts CSV',
      exportReady: 'Export ready',
      exportUnavailable: 'Export handler not attached in read-only mode.',
    },
  },
  fr: {
    skipToContent: 'Aller au contenu principal',
    companionSubtitle: 'Compagnon Web',
    navLabel: 'Navigation du Compagnon Web',
    shortcutsHint: 'Raccourcis clavier : 1–8',
    localeGroupLabel: 'Langue',
    themeToggleLabel: 'Basculer entre thème clair et sombre',
    lightThemeLabel: 'Thème clair',
    darkThemeLabel: 'Thème sombre',
    macroAbbr: { p: 'P', c: 'G', f: 'L' },
    byteUnit: 'o',
    exportDiaryCsvLabel: 'Journal CSV',
    exportWorkoutsCsvLabel: 'Séances CSV',
    routes: {
      login: 'Connexion',
      diary: 'Journal',
      history: 'Historique',
      progress: 'Progrès',
      reports: 'Rapports',
      recipes: 'Recettes',
      routines: 'Routines',
      profile: 'Profil',
    },
    authStatusLabels: {
      UNCONFIGURED: 'Non configuré',
      LOCAL_ONLY: 'Local uniquement',
      AUTHENTICATED: 'Connecté',
    },
    authProviderLabels: {
      EMAIL: 'E-mail',
      GOOGLE: 'Google',
      APPLE: 'Apple',
    },
    budgetLabels: {
      LOW: 'Économique',
      MEDIUM: 'Moyen',
      FLEXIBLE: 'Flexible',
      HIGH: 'Élevé',
    },
    allergenLabels: {
      gluten: 'Gluten',
      dairy: 'Produits laitiers',
      eggs: 'Œufs',
      fish: 'Poisson',
      shellfish: 'Crustacés',
      soy: 'Soja',
      tree_nuts: 'Fruits à coque',
      peanuts: 'Arachides',
      sesame: 'Sésame',
      milk: 'Lait',
      nuts: 'Noix',
      wheat: 'Blé',
    },
    consentTypeLabels: {
      TERMS: 'Conditions d’utilisation',
      PRIVACY: 'Confidentialité',
      ANALYTICS: 'Analytique',
      ERROR_TELEMETRY: 'Télémétrie d’erreurs',
      AI_PROCESSING: 'Traitement IA',
      HEALTH_SYNC: 'Synchronisation santé',
      MARKETING: 'Communications marketing',
    },
    fitnessGoalLabels: {
      FAT_LOSS: 'Perte de gras',
      MUSCLE_GAIN: 'Prise de muscle',
      STRENGTH: 'Force',
      RECOMPOSITION: 'Recomposition corporelle',
      MAINTENANCE: 'Maintien',
      ENDURANCE: 'Endurance',
    },
    activityLevelLabels: {
      SEDENTARY: 'Sédentaire',
      LIGHT: 'Léger',
      MODERATE: 'Modéré',
      ACTIVE: 'Actif',
      VERY_ACTIVE: 'Très actif',
    },
    dietaryLabels: {
      high_protein: 'Riche en protéines',
      low_carb: 'Faible en glucides',
      vegetarian: 'Végétarien',
      vegan: 'Végan',
      gluten_free: 'Sans gluten',
      dairy_free: 'Sans produits laitiers',
      balanced: 'Équilibré',
      mediterranean: 'Méditerranéen',
      keto: 'Cétogène',
      pescatarian: 'Pescétarien',
    },
    recordTypeLabels: {
      MAX_WEIGHT: 'Charge max',
      MAX_REPS: 'Répétitions max',
      MAX_SET_VOLUME: 'Volume série max',
      MAX_ESTIMATED_1RM: '1RM estimé max',
      MAX_WORKOUT_VOLUME: 'Volume séance max',
    },
    login: {
      heading: 'Compte & Statut de synchronisation cloud',
      statusLabel: 'Statut auth',
      databaseLabel: 'Base active',
      ownerLabel: 'Propriétaire actif',
      syncQueueLabel: 'File de synchro',
      pendingLabel: 'En attente',
      conflictsLabel: 'Conflits',
      signedInAs: 'Connecté en tant que',
      unconfiguredBannerTitle:
        'Configuration requise — Synchronisation cloud non configurée',
      unconfiguredBannerBody:
        "L'authentification cloud Supabase n'est pas configurée dans cet environnement. Les données locales SQLite restent accessibles sans connexion cloud.",
      localOnlyNotice:
        'Configuration cloud détectée. Vous travaillez actuellement en mode local uniquement.',
      emailLabel: 'Adresse e-mail',
      passwordLabel: 'Mot de passe',
      submitLabel: 'Se connecter au compte cloud',
      configRequiredError:
        'Configuration requise : configurez les identifiants Supabase avant de vous connecter.',
      formSubmittedNotice:
        "La connexion cloud nécessite un gestionnaire d'authentification connecté.",
    },
    diary: {
      heading: 'Journal alimentaire',
      dateLabel: 'Date',
      previousDay: 'Jour précédent',
      nextDay: 'Jour suivant',
      caloriesLabel: 'Calories',
      proteinLabel: 'Protéines',
      carbsLabel: 'Glucides',
      fatLabel: 'Lipides',
      goalLabel: 'Objectif du jour',
      remainingLabel: 'Restant',
      noGoal: 'Aucun objectif nutritionnel actif configuré.',
      editGoalsBtn: 'Modifier les objectifs',
      closeGoalsBtn: 'Fermer l’éditeur',
      goalsHeading: 'Mettre à jour les objectifs nutritionnels',
      saveGoalsBtn: 'Enregistrer les objectifs',
      goalsSaved: 'Objectifs nutritionnels mis à jour.',
      goalsUnavailable:
        'La modification des objectifs requiert un serveur connecté.',
      goalsInvalid: 'Saisissez des calories positives et des macros valides.',
      filterSlotLabel: 'Filtrer par repas',
      allSlots: 'Tous les repas',
      unassignedSlot: 'Non classé',
      mealCol: 'Repas',
      foodCol: 'Aliment',
      portionCol: 'Portion',
      kcalCol: 'Calories',
      macrosCol: 'Macros (P / G / L)',
      empty: 'Aucune entrée alimentaire pour cette sélection.',
    },
    history: {
      heading: 'Historique des séances & Records personnels',
      workoutsCount: 'Séances terminées',
      completedSets: 'Séries validées',
      workingVolume: 'Volume de travail',
      personalRecords: 'Records personnels',
      dateCol: 'Date',
      workoutCol: 'Séance',
      exercisesCol: 'Exercices',
      setsCol: 'Séries',
      volumeCol: 'Volume (kg)',
      prsCol: 'PR',
      recentPrsHeading: 'Résumé des records personnels',
      exerciseCol: 'Exercice',
      recordTypeCol: 'Record',
      valueCol: 'Valeur',
      empty: 'Aucune séance terminée enregistrée.',
    },
    progress: {
      heading: 'Vue globale des progrès',
      asOfLabel: 'Au',
      weightHeading: 'Évolution du poids',
      latestWeight: 'Dernier poids',
      delta7d: 'Variation 7j',
      delta30d: 'Variation 30j',
      noWeight: 'Aucune pesée enregistrée sur cette période.',
      waterHeading: 'Hydratation',
      waterGoalMet: 'Objectif atteint',
      waterInProgress: 'En cours',
      streaksHeading: 'Séries de régularité',
      loggingStreak: 'Journal nutrition',
      trainingStreak: 'Entraînement',
      waterStreak: 'Objectif hydratation',
      completionStreak: 'Jours complétés',
      daysUnit: 'jours',
      bestLabel: 'record',
      overviewHeading: "Résumé d'activité",
      workouts7d: 'Séances (7j)',
      workouts30d: 'Séances (30j)',
      completedDays7d: 'Jours complétés (7j)',
      dateCol: 'Date',
      weightCol: 'Poids (kg)',
    },
    reports: {
      heading: 'Rapports imprimables',
      periodLabel: 'Période',
      rangeGroupLabel: 'Période du rapport',
      rangeLabel: (days) => `${days} j`,
      trendHeading: 'Tendances sur la période',
      weightChartTitle: 'Évolution du poids',
      volumeChartTitle: 'Volume d’entraînement',
      weightChartAria: 'Graphique SVG d’évolution du poids',
      volumeChartAria: 'Graphique SVG du volume d’entraînement',
      noTrendData: 'Aucune pesée ni séance enregistrée sur cette période.',
      sessionsUnit: 'séances',
      privacyNotice:
        'Confidentialité par défaut : les journaux médicaux sensibles optionnels et les notes alimentaires privées sont exclus.',
      printButton: 'Imprimer le rapport',
      previewTitle: 'Aperçu du rapport HTML imprimable',
      htmlLengthLabel: 'Taille du rapport',
    },
    recipes: {
      heading: 'Recettes & Bibliothèque',
      searchLabel: 'Rechercher des recettes',
      searchPlaceholder: 'Filtrer par nom ou tag...',
      userRecipesHeading: 'Vos recettes',
      curatedHeading: 'Bibliothèque de recettes',
      servingsLabel: 'portions',
      ingredientsLabel: 'ingrédients',
      perServingLabel: 'par portion',
      prepTimeLabel: 'Prép + cuisson',
      budgetLabel: 'Budget',
      allergensLabel: 'Allergènes',
      noneLabel: 'Aucun',
      emptyUser: 'Aucune recette personnalisée ne correspond.',
      emptyCurated: 'Aucune recette de la bibliothèque ne correspond.',
      newRecipeBtn: 'Nouvelle recette',
      closeRecipeBtn: 'Fermer le formulaire',
      createRecipeHeading: 'Créer une recette personnalisée',
      recipeNameLabel: 'Nom de la recette',
      recipeDescriptionLabel: 'Description (facultatif)',
      recipeServingsLabel: 'Nombre de portions',
      ingredientNameLabel: 'Ingrédient principal',
      ingredientServingLabel: 'Portion',
      ingredientCaloriesLabel: 'Calories (kcal)',
      ingredientProteinLabel: 'Protéines (g)',
      ingredientCarbsLabel: 'Glucides (g)',
      ingredientFatLabel: 'Lipides (g)',
      createRecipeSubmitBtn: 'Enregistrer la recette',
      recipeSaved: 'Recette créée.',
      recipeUnavailable: 'La création de recette requiert un serveur connecté.',
      recipeInvalid:
        'Saisissez un nom de recette, un ingrédient et un nombre de portions valide.',
    },
    routines: {
      heading: 'Routines & Dossiers',
      foldersHeading: 'Dossiers',
      filterFolderLabel: 'Filtrer par dossier',
      allFolders: 'Tous les dossiers',
      unfiledFolder: 'Sans dossier',
      routineCol: 'Routine',
      folderCol: 'Dossier',
      exercisesCol: 'Exercices',
      actionsCol: 'Actions',
      emptyFolders: 'Aucun dossier de routine créé.',
      emptyRoutines: 'Aucune routine dans ce dossier.',
      newRoutineBtn: 'Nouvelle routine',
      closeRoutineBtn: 'Fermer le formulaire',
      editRoutineBtn: 'Modifier',
      createRoutineHeading: 'Créer une routine',
      editRoutineHeading: 'Modifier la routine',
      routineNameLabel: 'Nom de la routine',
      routineNotesLabel: 'Notes (facultatif)',
      routineFolderLabel: 'Dossier',
      saveRoutineBtn: 'Enregistrer la routine',
      routineSaved: 'Routine enregistrée.',
      routineUnavailable:
        'La modification de routine requiert un serveur connecté.',
      routineInvalid: 'Saisissez un nom de routine avant d’enregistrer.',
      programsHeading: 'Programmes d’entraînement',
      newProgramBtn: 'Nouveau programme',
      closeProgramBtn: 'Fermer le formulaire programme',
      editProgramBtn: 'Modifier',
      createProgramHeading: 'Créer un programme',
      editProgramHeading: 'Modifier le programme',
      programNameLabel: 'Nom du programme',
      programNotesLabel: 'Notes (facultatif)',
      programRoutinesLabel: 'Routines incluses',
      programActiveLabel: 'Définir comme programme actif',
      programActiveBadge: 'Actif',
      saveProgramBtn: 'Enregistrer le programme',
      programSaved: 'Programme enregistré.',
      programUnavailable:
        'La modification de programme requiert un serveur connecté.',
      programInvalid: 'Saisissez un nom de programme avant d’enregistrer.',
      programCol: 'Programme',
      programRoutinesCol: 'Routines',
      programNotesCol: 'Notes',
      emptyPrograms: 'Aucun programme d’entraînement créé.',
      noRoutinesInProgram: 'Aucune routine associée',
    },
    profile: {
      heading: 'Profil, Consentements & Exports RGPD',
      accountHeading: 'Profil utilisateur',
      ownerIdLabel: 'ID propriétaire',
      displayNameLabel: "Nom d'affichage",
      usernameLabel: "Nom d'utilisateur",
      fitnessGoalLabel: 'Objectif fitness',
      activityLevelLabel: "Niveau d'activité",
      unitsLabel: 'Unités',
      dietaryLabel: 'Préférences alimentaires',
      allergensLabel: 'Allergènes',
      notSet: 'Non renseigné',
      consentsHeading: 'Consentements RGPD actifs',
      consentTypeCol: 'Consentement',
      consentVersionCol: 'Version',
      consentGrantedCol: 'Accordé le',
      noConsents: 'Aucun consentement actif enregistré.',
      exportsHeading: 'Exports de données RGPD',
      privacyDefaultNotice:
        'Les journaux médicaux sensibles et les notes privées sont strictement exclus par défaut.',
      exportJsonBtn: 'Exporter JSON RGPD',
      exportDiaryCsvBtn: 'Exporter Journal CSV',
      exportWorkoutsCsvBtn: 'Exporter Séances CSV',
      exportReady: 'Export prêt',
      exportUnavailable:
        "Gestionnaire d'export non connecté en mode lecture seule.",
    },
  },
};

function isEditableEventTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const tagName = (target as { tagName?: unknown }).tagName;
  if (typeof tagName !== 'string') return false;
  const upper = tagName.toUpperCase();
  return upper === 'INPUT' || upper === 'TEXTAREA' || upper === 'SELECT';
}

function formatSignedDelta(value: number | undefined): string {
  if (value === undefined) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value} kg`;
}

function translateToken(
  labels: Record<string, string>,
  value: string,
  normalizeLower = false,
): string {
  const key = normalizeLower ? value.trim().toLowerCase() : value.trim();
  return labels[key] ?? value;
}

function persistStorageValue(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable (private mode or non-browser test environment)
  }
}

function inferReportRangeDays(
  startDate: string,
  endDate: string,
): ReportRangeDays {
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return 30;
  }
  const spanDays = Math.round((endMs - startMs) / 86_400_000) + 1;
  if (spanDays <= 10) return 7;
  if (spanDays >= 60) return 90;
  return 30;
}

export function WebCompanionApp({
  snapshot,
  programs = [],
  initialRoute = DEFAULT_COMPANION_ROUTE,
  locale: initialLocale,
  theme: initialTheme,
  documentTheme,
  reportRangeDays: initialReportRangeDays,
  onRouteChange,
  onLocaleChange,
  onThemeChange,
  onDateChange,
  onReportRangeChange,
  onSaveRoutine,
  onSaveProgram,
  onCreateRecipe,
  onUpdateGoals,
  onExportJson,
  onExportDiaryCsv,
  onExportWorkoutsCsv,
  onPrintReport,
}: WebCompanionAppProps) {
  const baseLocale: WebCompanionLocale = initialLocale ?? snapshot.locale;
  const baseTheme: 'light' | 'dark' = initialTheme ?? documentTheme ?? 'light';
  const baseDiaryDate = snapshot.diary.diaryDate;
  const baseReportRange: ReportRangeDays =
    initialReportRangeDays ??
    inferReportRangeDays(snapshot.reports.startDate, snapshot.reports.endDate);

  const [routeOverride, setRouteOverride] = useState<{
    base: WebCompanionRoute;
    value: WebCompanionRoute;
  } | null>(null);
  const [localeOverride, setLocaleOverride] = useState<{
    base: WebCompanionLocale;
    value: WebCompanionLocale;
  } | null>(null);
  const [themeOverride, setThemeOverride] = useState<{
    base: 'light' | 'dark';
    value: 'light' | 'dark';
  } | null>(null);
  const [dateOverride, setDateOverride] = useState<{
    base: string;
    value: string;
  } | null>(null);
  const [rangeOverride, setRangeOverride] = useState<{
    base: ReportRangeDays;
    value: ReportRangeDays;
  } | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginFeedback, setLoginFeedback] = useState<string | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string>('ALL');
  const [recipeQuery, setRecipeQuery] = useState('');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('ALL');
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  // Editable Goals state (P0-09)
  const [goalsFormOpen, setGoalsFormOpen] = useState(false);
  const [goalCaloriesInput, setGoalCaloriesInput] = useState(
    String(snapshot.diary.dailyGoal?.baseCalories ?? 2200),
  );
  const [goalProteinInput, setGoalProteinInput] = useState(
    String(snapshot.diary.dailyGoal?.proteinG ?? 160),
  );
  const [goalCarbsInput, setGoalCarbsInput] = useState(
    String(snapshot.diary.dailyGoal?.carbsG ?? 220),
  );
  const [goalFatInput, setGoalFatInput] = useState(
    String(snapshot.diary.dailyGoal?.fatG ?? 70),
  );
  const [goalsFeedback, setGoalsFeedback] = useState<string | null>(null);
  const [goalsBusy, setGoalsBusy] = useState(false);

  // Editable Recipe creation state (P0-09)
  const [recipeFormOpen, setRecipeFormOpen] = useState(false);
  const [recipeNameInput, setRecipeNameInput] = useState('');
  const [recipeDescriptionInput, setRecipeDescriptionInput] = useState('');
  const [recipeServingsInput, setRecipeServingsInput] = useState('2');
  const [ingredientNameInput, setIngredientNameInput] = useState('');
  const [ingredientServingInput, setIngredientServingInput] = useState('100 g');
  const [ingredientCaloriesInput, setIngredientCaloriesInput] = useState('350');
  const [ingredientProteinInput, setIngredientProteinInput] = useState('30');
  const [ingredientCarbsInput, setIngredientCarbsInput] = useState('35');
  const [ingredientFatInput, setIngredientFatInput] = useState('8');
  const [recipeFeedback, setRecipeFeedback] = useState<string | null>(null);
  const [recipeBusy, setRecipeBusy] = useState(false);

  // Editable Routine create/edit state (P0-09)
  const [routineFormOpen, setRoutineFormOpen] = useState(false);
  const [editingRoutineId, setEditingRoutineId] = useState<string | null>(null);
  const [routineNameInput, setRoutineNameInput] = useState('');
  const [routineNotesInput, setRoutineNotesInput] = useState('');
  const [routineFolderInput, setRoutineFolderInput] = useState('');
  const [routineFeedback, setRoutineFeedback] = useState<string | null>(null);
  const [routineBusy, setRoutineBusy] = useState(false);

  // Editable Program create/edit state (P3-13)
  const [programFormOpen, setProgramFormOpen] = useState(false);
  const [editingProgramId, setEditingProgramId] = useState<string | null>(null);
  const [programNameInput, setProgramNameInput] = useState('');
  const [programNotesInput, setProgramNotesInput] = useState('');
  const [programRoutineIdsInput, setProgramRoutineIdsInput] = useState<
    string[]
  >([]);
  const [programActiveInput, setProgramActiveInput] = useState(false);
  const [programFeedback, setProgramFeedback] = useState<string | null>(null);
  const [programBusy, setProgramBusy] = useState(false);

  const activeRoute: WebCompanionRoute =
    routeOverride && routeOverride.base === initialRoute
      ? routeOverride.value
      : initialRoute;
  const locale: WebCompanionLocale =
    localeOverride && localeOverride.base === baseLocale
      ? localeOverride.value
      : baseLocale;
  const theme: 'light' | 'dark' =
    themeOverride && themeOverride.base === baseTheme
      ? themeOverride.value
      : baseTheme;
  const selectedDate: string =
    dateOverride && dateOverride.base === baseDiaryDate
      ? dateOverride.value
      : baseDiaryDate;
  const activeReportRange: ReportRangeDays =
    rangeOverride && rangeOverride.base === baseReportRange
      ? rangeOverride.value
      : baseReportRange;

  const t = COPY[locale];
  const formatAmount = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
    useGrouping: false,
  }).format;

  const selectRoute = (route: WebCompanionRoute) => {
    setRouteOverride({ base: initialRoute, value: route });
    onRouteChange?.(route);
  };

  const selectLocale = (nextLocale: WebCompanionLocale) => {
    setLocaleOverride({ base: baseLocale, value: nextLocale });
    if (typeof document !== 'undefined') {
      document.documentElement.lang = nextLocale;
    }
    persistStorageValue(WEB_LOCALE_STORAGE_KEY, nextLocale);
    onLocaleChange?.(nextLocale);
  };

  const toggleTheme = () => {
    const nextTheme: 'light' | 'dark' = theme === 'dark' ? 'light' : 'dark';
    setThemeOverride({ base: baseTheme, value: nextTheme });
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = nextTheme;
    }
    persistStorageValue(WEB_THEME_STORAGE_KEY, nextTheme);
    onThemeChange?.(nextTheme);
  };

  const handleDiaryDateChange = (nextDate: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
    setDateOverride({ base: baseDiaryDate, value: nextDate });
    onDateChange?.(nextDate);
  };

  const handleReportRangeSelect = (nextRange: ReportRangeDays) => {
    setRangeOverride({ base: baseReportRange, value: nextRange });
    onReportRangeChange?.(nextRange);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (isEditableEventTarget(event.target)) return;
    const mapped = resolveCompanionShortcutKey(event.key);
    if (!mapped) return;
    event.preventDefault?.();
    selectRoute(mapped);
  };

  const handleLoginSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!snapshot.login.cloudConfigured) {
      setLoginFeedback(t.login.configRequiredError);
      return;
    }
    setLoginFeedback(t.login.formSubmittedNotice);
  };

  const handleGoalsSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setGoalsFeedback(null);
    if (!onUpdateGoals) {
      setGoalsFeedback(t.diary.goalsUnavailable);
      return;
    }
    const targetCalories = Number(goalCaloriesInput);
    const proteinG = Number(goalProteinInput);
    const carbsG = Number(goalCarbsInput);
    const fatG = Number(goalFatInput);
    if (
      !Number.isFinite(targetCalories) ||
      targetCalories <= 0 ||
      !Number.isFinite(proteinG) ||
      proteinG < 0 ||
      !Number.isFinite(carbsG) ||
      carbsG < 0 ||
      !Number.isFinite(fatG) ||
      fatG < 0
    ) {
      setGoalsFeedback(t.diary.goalsInvalid);
      return;
    }
    setGoalsBusy(true);
    try {
      await onUpdateGoals({
        mode: 'GRAMS',
        targetCalories,
        proteinG,
        carbsG,
        fatG,
      });
      setGoalsFeedback(t.diary.goalsSaved);
      setGoalsFormOpen(false);
    } catch (error) {
      setGoalsFeedback(
        error instanceof Error ? error.message : t.diary.goalsInvalid,
      );
    } finally {
      setGoalsBusy(false);
    }
  };

  const handleRecipeSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setRecipeFeedback(null);
    if (!onCreateRecipe) {
      setRecipeFeedback(t.recipes.recipeUnavailable);
      return;
    }
    const name = recipeNameInput.trim();
    const foodName = ingredientNameInput.trim();
    const totalServings = Number(recipeServingsInput);
    const calories = Number(ingredientCaloriesInput);
    const protein = Number(ingredientProteinInput);
    const carbohydrates = Number(ingredientCarbsInput);
    const fat = Number(ingredientFatInput);
    if (
      !name ||
      !foodName ||
      !Number.isFinite(totalServings) ||
      totalServings <= 0 ||
      !Number.isFinite(calories) ||
      calories < 0 ||
      !Number.isFinite(protein) ||
      protein < 0 ||
      !Number.isFinite(carbohydrates) ||
      carbohydrates < 0 ||
      !Number.isFinite(fat) ||
      fat < 0
    ) {
      setRecipeFeedback(t.recipes.recipeInvalid);
      return;
    }
    setRecipeBusy(true);
    try {
      const description = recipeDescriptionInput.trim();
      await onCreateRecipe({
        name,
        ...(description ? { description } : {}),
        totalServings,
        ingredients: [
          {
            foodName,
            servingDescription: ingredientServingInput.trim() || '100 g',
            servings: 1,
            calories,
            protein,
            carbohydrates,
            fat,
          },
        ],
      });
      setRecipeNameInput('');
      setRecipeDescriptionInput('');
      setIngredientNameInput('');
      setRecipeFeedback(t.recipes.recipeSaved);
      setRecipeFormOpen(false);
    } catch (error) {
      setRecipeFeedback(
        error instanceof Error ? error.message : t.recipes.recipeInvalid,
      );
    } finally {
      setRecipeBusy(false);
    }
  };

  const handleRoutineSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setRoutineFeedback(null);
    if (!onSaveRoutine) {
      setRoutineFeedback(t.routines.routineUnavailable);
      return;
    }
    const name = routineNameInput.trim();
    if (!name) {
      setRoutineFeedback(t.routines.routineInvalid);
      return;
    }
    setRoutineBusy(true);
    try {
      await onSaveRoutine({
        ...(editingRoutineId ? { id: editingRoutineId } : {}),
        name,
        notes: routineNotesInput,
        folderId: routineFolderInput ? routineFolderInput : null,
      });
      setEditingRoutineId(null);
      setRoutineNameInput('');
      setRoutineNotesInput('');
      setRoutineFolderInput('');
      setRoutineFeedback(t.routines.routineSaved);
      setRoutineFormOpen(false);
    } catch (error) {
      setRoutineFeedback(
        error instanceof Error ? error.message : t.routines.routineInvalid,
      );
    } finally {
      setRoutineBusy(false);
    }
  };

  const handleProgramSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setProgramFeedback(null);
    if (!onSaveProgram) {
      setProgramFeedback(t.routines.programUnavailable);
      return;
    }
    const name = programNameInput.trim();
    if (!name) {
      setProgramFeedback(t.routines.programInvalid);
      return;
    }
    setProgramBusy(true);
    try {
      await onSaveProgram({
        ...(editingProgramId ? { id: editingProgramId } : {}),
        name,
        notes: programNotesInput,
        routineIds: programRoutineIdsInput,
        setActive: programActiveInput,
      });
      setEditingProgramId(null);
      setProgramNameInput('');
      setProgramNotesInput('');
      setProgramRoutineIdsInput([]);
      setProgramActiveInput(false);
      setProgramFeedback(t.routines.programSaved);
      setProgramFormOpen(false);
    } catch (error) {
      setProgramFeedback(
        error instanceof Error ? error.message : t.routines.programInvalid,
      );
    } finally {
      setProgramBusy(false);
    }
  };

  const toggleProgramRoutine = (routineId: string) => {
    setProgramRoutineIdsInput((prev) =>
      prev.includes(routineId)
        ? prev.filter((id) => id !== routineId)
        : [...prev, routineId],
    );
  };

  const handleExportJson = async () => {
    if (!onExportJson) {
      setExportStatus(t.profile.exportUnavailable);
      return;
    }
    try {
      const payload = await onExportJson({
        includeSensitiveHealth: false,
        includePrivateNotes: false,
      });
      setExportStatus(
        `${t.profile.exportReady} (JSON, ${payload.length} ${t.byteUnit})`,
      );
    } catch {
      setExportStatus(t.profile.exportUnavailable);
    }
  };

  const handleExportDiaryCsv = async () => {
    if (!onExportDiaryCsv) {
      setExportStatus(t.profile.exportUnavailable);
      return;
    }
    try {
      const csv = await onExportDiaryCsv();
      setExportStatus(
        `${t.profile.exportReady} (${t.exportDiaryCsvLabel}, ${csv.length} ${t.byteUnit})`,
      );
    } catch {
      setExportStatus(t.profile.exportUnavailable);
    }
  };

  const handleExportWorkoutsCsv = async () => {
    if (!onExportWorkoutsCsv) {
      setExportStatus(t.profile.exportUnavailable);
      return;
    }
    try {
      const csv = await onExportWorkoutsCsv();
      setExportStatus(
        `${t.profile.exportReady} (${t.exportWorkoutsCsvLabel}, ${csv.length} ${t.byteUnit})`,
      );
    } catch {
      setExportStatus(t.profile.exportUnavailable);
    }
  };

  const handlePrint = () => {
    if (onPrintReport) {
      onPrintReport(snapshot.reports.printableHtml);
      return;
    }
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  const visibleDiaryEntries =
    selectedSlotId === 'ALL'
      ? snapshot.diary.entries
      : selectedSlotId === 'UNASSIGNED'
        ? snapshot.diary.unassignedEntries
        : (snapshot.diary.entriesBySlot[selectedSlotId] ?? []);

  const normalizedRecipeQuery = recipeQuery.trim().toLowerCase();
  const filteredUserRecipes = snapshot.recipes.userRecipes.filter((item) => {
    if (!normalizedRecipeQuery) return true;
    const haystack = [
      item.recipe.name,
      item.recipe.description ?? '',
      ...(item.recipe.tags ?? []),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedRecipeQuery);
  });
  const filteredCuratedRecipes = snapshot.recipes.curatedLibrary.filter(
    (item) => {
      if (!normalizedRecipeQuery) return true;
      const haystack = [
        item.title,
        item.titleFr,
        item.titleEn,
        item.descriptionFr,
        item.descriptionEn,
        ...item.dietaryTags,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedRecipeQuery);
    },
  );

  const filteredRoutines = snapshot.routines.routines.filter((item) => {
    if (selectedFolderId === 'ALL') return true;
    if (selectedFolderId === 'UNFILED') return item.routine.folderId === null;
    return item.routine.folderId === selectedFolderId;
  });

  const sortedReportWeights = [...snapshot.progress.weightHistory].sort(
    (a, b) => a.diaryDate.localeCompare(b.diaryDate),
  );
  const reportPeriodWorkouts = [...snapshot.history.completedWorkouts]
    .filter((workout) => {
      const day = workout.startedAt.slice(0, 10);
      return (
        day >= snapshot.reports.startDate && day <= snapshot.reports.endDate
      );
    })
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  return (
    <div
      data-testid="web-companion-root"
      lang={locale}
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      <a href="#main-content" className="skip-link">
        {t.skipToContent}
      </a>

      <header role="banner">
        <div>
          <h1>
            <span className="visually-hidden">{APP_NAME} — </span>
            <span className="product-area">{t.companionSubtitle}</span>
          </h1>
          <p>
            <span>
              {snapshot.login.authStatus === 'AUTHENTICATED'
                ? locale === 'fr'
                  ? 'Compte connecté'
                  : 'Signed in'
                : locale === 'fr'
                  ? 'Mode local'
                  : 'Local mode'}
            </span>
            {' · '}
            <span>{t.shortcutsHint}</span>
          </p>
        </div>

        <div className="header-controls">
          <button
            type="button"
            data-testid="companion-theme-toggle"
            aria-label={t.themeToggleLabel}
            aria-pressed={theme === 'dark'}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? t.lightThemeLabel : t.darkThemeLabel}
          </button>

          <div role="group" aria-label={t.localeGroupLabel}>
            <button
              type="button"
              aria-pressed={locale === 'en'}
              onClick={() => selectLocale('en')}
            >
              EN
            </button>
            <button
              type="button"
              aria-pressed={locale === 'fr'}
              onClick={() => selectLocale('fr')}
            >
              FR
            </button>
          </div>
        </div>
      </header>

      <nav aria-label={t.navLabel}>
        <ul>
          {WEB_COMPANION_ROUTES.map((route, index) => {
            const isActive = route === activeRoute;
            const shortcut = String(index + 1);
            return (
              <li key={route}>
                {documentTheme ? (
                  <a
                    href={'/' + route + '?lang=' + locale + '&theme=' + theme}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    {t.routes[route]}
                  </a>
                ) : (
                  <button
                    type="button"
                    data-route={route}
                    aria-current={isActive ? 'page' : undefined}
                    aria-keyshortcuts={shortcut}
                    onClick={() => selectRoute(route)}
                  >
                    {t.routes[route]}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      <main id="main-content" tabIndex={-1} aria-live="polite">
        {activeRoute === 'login' && (
          <section aria-labelledby="companion-login-heading">
            <h2 id="companion-login-heading">{t.login.heading}</h2>

            {snapshot.login.cloudNoticeCode === 'CONFIG_REQUIRED' ? (
              <div role="alert" data-testid="cloud-config-notice">
                <strong>
                  <Measured>{t.login.unconfiguredBannerTitle}</Measured>
                </strong>
                <p>{t.login.unconfiguredBannerBody}</p>
              </div>
            ) : snapshot.login.authStatus === 'LOCAL_ONLY' ? (
              <div role="status">
                <p>{t.login.localOnlyNotice}</p>
              </div>
            ) : (
              <div role="status">
                <p>
                  {t.login.signedInAs}:{' '}
                  <strong>
                    <Measured>{snapshot.login.sessionEmail ?? '—'}</Measured>
                  </strong>{' '}
                  (
                  {translateToken(
                    t.authProviderLabels,
                    snapshot.login.sessionProvider ?? 'EMAIL',
                  )}
                  )
                </p>
              </div>
            )}

            <dl>
              <dt>{t.login.statusLabel}</dt>
              <dd>
                <Measured>
                  {t.authStatusLabels[snapshot.login.authStatus]}
                </Measured>
              </dd>
              <dt>{t.login.databaseLabel}</dt>
              <dd>
                <Measured>{snapshot.login.databaseName}</Measured>
              </dd>
              <dt>{t.login.ownerLabel}</dt>
              <dd>
                <Measured>{snapshot.login.activeOwnerId}</Measured>
              </dd>
              <dt>{t.login.syncQueueLabel}</dt>
              <dd>
                <Measured>
                  {t.login.pendingLabel}: {snapshot.login.syncPendingCount} ·{' '}
                  {t.login.conflictsLabel}: {snapshot.login.syncConflictCount}
                </Measured>
              </dd>
            </dl>

            <form onSubmit={handleLoginSubmit} aria-label={t.login.heading}>
              <label htmlFor="companion-email">{t.login.emailLabel}</label>
              <input
                id="companion-email"
                type="email"
                value={emailInput}
                onChange={(event) => setEmailInput(event.target.value)}
                autoComplete="email"
              />
              <label htmlFor="companion-password">
                {t.login.passwordLabel}
              </label>
              <input
                id="companion-password"
                type="password"
                value={passwordInput}
                onChange={(event) => setPasswordInput(event.target.value)}
                autoComplete="current-password"
              />
              <button type="submit">{t.login.submitLabel}</button>
            </form>

            {loginFeedback && <p role="alert">{loginFeedback}</p>}
          </section>
        )}

        {activeRoute === 'diary' && (
          <section aria-labelledby="companion-diary-heading">
            <h2 id="companion-diary-heading">{t.diary.heading}</h2>
            <div
              className="diary-date-controls"
              data-testid="diary-date-controls"
            >
              <button
                type="button"
                data-testid="diary-prev-day"
                aria-label={t.diary.previousDay}
                onClick={() =>
                  handleDiaryDateChange(shiftCompanionIsoDate(selectedDate, -1))
                }
              >
                ← {t.diary.previousDay}
              </button>
              <label htmlFor="companion-diary-date">{t.diary.dateLabel}</label>
              <input
                id="companion-diary-date"
                type="date"
                data-testid="diary-date-input"
                aria-label={t.diary.dateLabel}
                value={selectedDate}
                onChange={(event) => handleDiaryDateChange(event.target.value)}
              />
              <button
                type="button"
                data-testid="diary-next-day"
                aria-label={t.diary.nextDay}
                onClick={() =>
                  handleDiaryDateChange(shiftCompanionIsoDate(selectedDate, 1))
                }
              >
                {t.diary.nextDay} →
              </button>
            </div>
            <p>
              {t.diary.dateLabel}:{' '}
              <strong>
                <Measured>{selectedDate}</Measured>
              </strong>
            </p>

            <div>
              <dl className="diary-metrics">
                {(
                  [
                    [
                      t.diary.caloriesLabel,
                      snapshot.diary.dayTotals.calories,
                      'kcal',
                    ],
                    [
                      t.diary.proteinLabel,
                      snapshot.diary.dayTotals.protein,
                      'g',
                    ],
                    [t.diary.carbsLabel, snapshot.diary.dayTotals.carbs, 'g'],
                    [t.diary.fatLabel, snapshot.diary.dayTotals.fat, 'g'],
                  ] as const
                ).map(([label, amount, unit]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>
                      <Measured>
                        {formatAmount(amount)} {unit}
                      </Measured>
                    </dd>
                  </div>
                ))}
              </dl>

              {snapshot.diary.dailyGoal && snapshot.diary.remaining ? (
                <p>
                  {t.diary.goalLabel}:{' '}
                  <strong>
                    <Measured>
                      {formatAmount(snapshot.diary.dailyGoal.effectiveCalories)}{' '}
                      kcal
                    </Measured>
                  </strong>{' '}
                  ({t.macroAbbr.p}{' '}
                  {formatAmount(snapshot.diary.dailyGoal.proteinG)}g /{' '}
                  {t.macroAbbr.c}{' '}
                  {formatAmount(snapshot.diary.dailyGoal.carbsG)}g /{' '}
                  {t.macroAbbr.f} {formatAmount(snapshot.diary.dailyGoal.fatG)}
                  g) · {t.diary.remainingLabel}:{' '}
                  <strong>
                    <Measured>
                      {formatAmount(snapshot.diary.remaining.calories)} kcal
                    </Measured>
                  </strong>{' '}
                  ({t.macroAbbr.p}{' '}
                  {formatAmount(snapshot.diary.remaining.proteinG)}g /{' '}
                  {t.macroAbbr.c}{' '}
                  {formatAmount(snapshot.diary.remaining.carbsG)}g /{' '}
                  {t.macroAbbr.f} {formatAmount(snapshot.diary.remaining.fatG)}
                  g)
                </p>
              ) : (
                <p>{t.diary.noGoal}</p>
              )}

              <div>
                <button
                  type="button"
                  data-testid="toggle-goals-form"
                  onClick={() => {
                    if (!goalsFormOpen && snapshot.diary.dailyGoal) {
                      setGoalCaloriesInput(
                        String(snapshot.diary.dailyGoal.baseCalories),
                      );
                      setGoalProteinInput(
                        String(snapshot.diary.dailyGoal.proteinG),
                      );
                      setGoalCarbsInput(
                        String(snapshot.diary.dailyGoal.carbsG),
                      );
                      setGoalFatInput(String(snapshot.diary.dailyGoal.fatG));
                    }
                    setGoalsFormOpen((prev) => !prev);
                  }}
                >
                  {goalsFormOpen ? t.diary.closeGoalsBtn : t.diary.editGoalsBtn}
                </button>
              </div>
              {goalsFeedback && (
                <p role="status" data-testid="companion-goals-status">
                  {goalsFeedback}
                </p>
              )}
              {goalsFormOpen && (
                <form
                  data-testid="companion-goals-form"
                  aria-label={t.diary.goalsHeading}
                  onSubmit={(event) => {
                    void handleGoalsSubmit(event);
                  }}
                >
                  <h3>{t.diary.goalsHeading}</h3>
                  <label htmlFor="companion-goal-calories">
                    {t.diary.caloriesLabel}
                  </label>
                  <input
                    id="companion-goal-calories"
                    data-testid="goal-calories-input"
                    type="number"
                    min={1}
                    value={goalCaloriesInput}
                    onChange={(event) =>
                      setGoalCaloriesInput(event.target.value)
                    }
                  />
                  <label htmlFor="companion-goal-protein">
                    {t.diary.proteinLabel} (g)
                  </label>
                  <input
                    id="companion-goal-protein"
                    data-testid="goal-protein-input"
                    type="number"
                    min={0}
                    value={goalProteinInput}
                    onChange={(event) =>
                      setGoalProteinInput(event.target.value)
                    }
                  />
                  <label htmlFor="companion-goal-carbs">
                    {t.diary.carbsLabel} (g)
                  </label>
                  <input
                    id="companion-goal-carbs"
                    data-testid="goal-carbs-input"
                    type="number"
                    min={0}
                    value={goalCarbsInput}
                    onChange={(event) => setGoalCarbsInput(event.target.value)}
                  />
                  <label htmlFor="companion-goal-fat">
                    {t.diary.fatLabel} (g)
                  </label>
                  <input
                    id="companion-goal-fat"
                    data-testid="goal-fat-input"
                    type="number"
                    min={0}
                    value={goalFatInput}
                    onChange={(event) => setGoalFatInput(event.target.value)}
                  />
                  <button
                    type="submit"
                    data-testid="submit-goals-form"
                    disabled={goalsBusy}
                  >
                    {t.diary.saveGoalsBtn}
                  </button>
                </form>
              )}
            </div>

            <div>
              <label htmlFor="companion-diary-slot-filter">
                {t.diary.filterSlotLabel}
              </label>
              <select
                id="companion-diary-slot-filter"
                value={selectedSlotId}
                onChange={(event) => setSelectedSlotId(event.target.value)}
              >
                <option value="ALL">{t.diary.allSlots}</option>
                {snapshot.diary.slots.map((slot) => (
                  <option key={slot.id} value={slot.id}>
                    {slot.label}
                  </option>
                ))}
                {snapshot.diary.unassignedEntries.length > 0 && (
                  <option value="UNASSIGNED">{t.diary.unassignedSlot}</option>
                )}
              </select>
            </div>

            {visibleDiaryEntries.length === 0 ? (
              <p>{t.diary.empty}</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t.diary.mealCol}</th>
                    <th scope="col">{t.diary.foodCol}</th>
                    <th scope="col">{t.diary.portionCol}</th>
                    <th scope="col">{t.diary.kcalCol}</th>
                    <th scope="col">{t.diary.macrosCol}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleDiaryEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <Measured>{entry.meal}</Measured>
                      </td>
                      <td>
                        <Measured>{entry.name}</Measured>
                      </td>
                      <td>
                        <Measured>
                          {entry.servingDescription ??
                            (entry.grams !== null && entry.grams !== undefined
                              ? `${entry.grams} g`
                              : '—')}
                        </Measured>
                      </td>
                      <td>
                        <Measured>
                          {entry.nutrients.energy_kcal
                            ? formatAmount(entry.nutrients.energy_kcal.value)
                            : '—'}{' '}
                          kcal
                        </Measured>
                      </td>
                      <td>
                        <Measured>
                          {entry.nutrients.protein
                            ? formatAmount(entry.nutrients.protein.value)
                            : '—'}
                          g /{' '}
                          {entry.nutrients.carbohydrates
                            ? formatAmount(entry.nutrients.carbohydrates.value)
                            : '—'}
                          g /{' '}
                          {entry.nutrients.fat
                            ? formatAmount(entry.nutrients.fat.value)
                            : '—'}
                          g
                        </Measured>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}

        {activeRoute === 'history' && (
          <section aria-labelledby="companion-history-heading">
            <h2 id="companion-history-heading">{t.history.heading}</h2>

            <dl>
              <dt>{t.history.workoutsCount}</dt>
              <dd>
                <Measured>{snapshot.history.totalCompletedWorkouts}</Measured>
              </dd>
              <dt>{t.history.completedSets}</dt>
              <dd>
                <Measured>{snapshot.history.totalCompletedSets}</Measured>
              </dd>
              <dt>{t.history.workingVolume}</dt>
              <dd>
                <Measured>{snapshot.history.totalWorkingVolumeKg} kg</Measured>
              </dd>
              <dt>{t.history.personalRecords}</dt>
              <dd>
                <Measured>{snapshot.history.totalPersonalRecords}</Measured>
              </dd>
            </dl>

            {snapshot.history.completedWorkouts.length === 0 ? (
              <p>{t.history.empty}</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t.history.dateCol}</th>
                    <th scope="col">{t.history.workoutCol}</th>
                    <th scope="col">{t.history.exercisesCol}</th>
                    <th scope="col">{t.history.setsCol}</th>
                    <th scope="col">{t.history.volumeCol}</th>
                    <th scope="col">{t.history.prsCol}</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.history.completedWorkouts.map((workout) => (
                    <tr key={workout.id}>
                      <td>
                        <Measured>{workout.startedAt.slice(0, 10)}</Measured>
                      </td>
                      <td>
                        <Measured>{workout.title}</Measured>
                      </td>
                      <td>
                        <Measured>{workout.exerciseCount}</Measured>
                      </td>
                      <td>
                        <Measured>{workout.completedSets}</Measured>
                      </td>
                      <td>
                        <Measured>{workout.workingVolumeKg}</Measured>
                      </td>
                      <td>
                        <Measured>{workout.personalRecordsCount}</Measured>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {snapshot.history.recentPersonalRecords.length > 0 && (
              <div>
                <h3>{t.history.recentPrsHeading}</h3>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t.history.workoutCol}</th>
                      <th scope="col">{t.history.exerciseCol}</th>
                      <th scope="col">{t.history.recordTypeCol}</th>
                      <th scope="col">{t.history.valueCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.history.recentPersonalRecords.map(
                      (record, idx) => (
                        <tr
                          key={`${record.workoutId}-${record.exerciseId}-${record.type}-${idx}`}
                        >
                          <td>
                            <Measured>{record.workoutTitle}</Measured>
                          </td>
                          <td>
                            <Measured>{record.exerciseName}</Measured>
                          </td>
                          <td>
                            <Measured>
                              {translateToken(t.recordTypeLabels, record.type)}
                            </Measured>
                          </td>
                          <td>
                            <Measured>{record.value}</Measured>
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {activeRoute === 'progress' && (
          <section aria-labelledby="companion-progress-heading">
            <h2 id="companion-progress-heading">{t.progress.heading}</h2>
            <p>
              {t.progress.asOfLabel}:{' '}
              <strong>
                <Measured>{snapshot.progress.asOfDate}</Measured>
              </strong>
            </p>

            <h3>{t.progress.weightHeading}</h3>
            {snapshot.progress.overview.latestWeightKg !== undefined ? (
              <dl>
                <dt>{t.progress.latestWeight}</dt>
                <dd>
                  <Measured>
                    {snapshot.progress.overview.latestWeightKg} kg
                  </Measured>
                </dd>
                <dt>{t.progress.delta7d}</dt>
                <dd>
                  <Measured>
                    {formatSignedDelta(
                      snapshot.progress.overview.weightDelta7dKg,
                    )}
                  </Measured>
                </dd>
                <dt>{t.progress.delta30d}</dt>
                <dd>
                  <Measured>
                    {formatSignedDelta(
                      snapshot.progress.overview.weightDelta30dKg,
                    )}
                  </Measured>
                </dd>
              </dl>
            ) : (
              <p>{t.progress.noWeight}</p>
            )}

            {snapshot.progress.weightHistory.length > 0 && (
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t.progress.dateCol}</th>
                    <th scope="col">{t.progress.weightCol}</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.progress.weightHistory.map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <Measured>{entry.diaryDate}</Measured>
                      </td>
                      <td>
                        <Measured>{entry.weightKg}</Measured>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <h3>{t.progress.waterHeading}</h3>
            <p>
              <strong>
                <Measured>{snapshot.progress.water.totalMl} ml</Measured>
              </strong>{' '}
              / {snapshot.progress.water.goalMl} ml (
              {snapshot.progress.water.percent}% —{' '}
              {snapshot.progress.water.goalMet
                ? t.progress.waterGoalMet
                : t.progress.waterInProgress}
              )
            </p>

            <h3>{t.progress.streaksHeading}</h3>
            <ul>
              <li>
                {t.progress.loggingStreak}:{' '}
                <strong>
                  <Measured>
                    {snapshot.progress.streaks.logging.currentDays}{' '}
                    {t.progress.daysUnit}
                  </Measured>
                </strong>{' '}
                ({t.progress.bestLabel}:{' '}
                {snapshot.progress.streaks.logging.longestDays})
              </li>
              <li>
                {t.progress.trainingStreak}:{' '}
                <strong>
                  <Measured>
                    {snapshot.progress.streaks.training.currentDays}{' '}
                    {t.progress.daysUnit}
                  </Measured>
                </strong>{' '}
                ({t.progress.bestLabel}:{' '}
                {snapshot.progress.streaks.training.longestDays})
              </li>
              <li>
                {t.progress.waterStreak}:{' '}
                <strong>
                  <Measured>
                    {snapshot.progress.streaks.water.currentDays}{' '}
                    {t.progress.daysUnit}
                  </Measured>
                </strong>{' '}
                ({t.progress.bestLabel}:{' '}
                {snapshot.progress.streaks.water.longestDays})
              </li>
              <li>
                {t.progress.completionStreak}:{' '}
                <strong>
                  <Measured>
                    {snapshot.progress.streaks.completion.currentDays}{' '}
                    {t.progress.daysUnit}
                  </Measured>
                </strong>{' '}
                ({t.progress.bestLabel}:{' '}
                {snapshot.progress.streaks.completion.longestDays})
              </li>
            </ul>

            <h3>{t.progress.overviewHeading}</h3>
            <dl>
              <dt>{t.progress.workouts7d}</dt>
              <dd>
                <Measured>{snapshot.progress.overview.workoutsLast7d}</Measured>
              </dd>
              <dt>{t.progress.workouts30d}</dt>
              <dd>
                <Measured>
                  {snapshot.progress.overview.workoutsLast30d}
                </Measured>
              </dd>
              <dt>{t.progress.completedDays7d}</dt>
              <dd>
                <Measured>
                  {snapshot.progress.overview.completedDaysLast7d}
                </Measured>
              </dd>
            </dl>
          </section>
        )}

        {activeRoute === 'reports' && (
          <section aria-labelledby="companion-reports-heading">
            <h2 id="companion-reports-heading">{t.reports.heading}</h2>
            <div className="reports-toolbar">
              <p>
                {t.reports.periodLabel}:{' '}
                <strong>
                  <Measured>
                    {snapshot.reports.startDate} — {snapshot.reports.endDate}
                  </Measured>
                </strong>
              </p>
              <div
                role="group"
                aria-label={t.reports.rangeGroupLabel}
                data-testid="reports-range-selector"
              >
                {REPORT_RANGE_OPTIONS.map((days) => (
                  <button
                    key={days}
                    type="button"
                    data-testid={`reports-range-${days}`}
                    aria-pressed={activeReportRange === days}
                    onClick={() => handleReportRangeSelect(days)}
                  >
                    {t.reports.rangeLabel(days)}
                  </button>
                ))}
              </div>
            </div>

            <div
              className="reports-charts"
              data-testid="reports-trend-charts"
              aria-label={t.reports.trendHeading}
            >
              {sortedReportWeights.length > 0 &&
                (() => {
                  const width = 320;
                  const height = 96;
                  const padX = 14;
                  const padY = 14;
                  const values = sortedReportWeights.map((w) => w.weightKg);
                  const minW = Math.min(...values);
                  const maxW = Math.max(...values);
                  const span = maxW - minW || 1;
                  const coords = sortedReportWeights.map((entry, idx) => {
                    const x =
                      sortedReportWeights.length === 1
                        ? width / 2
                        : padX +
                          (idx / (sortedReportWeights.length - 1)) *
                            (width - padX * 2);
                    const y =
                      height -
                      padY -
                      ((entry.weightKg - minW) / span) * (height - padY * 2);
                    return {
                      x: Number(x.toFixed(1)),
                      y: Number(y.toFixed(1)),
                      entry,
                    };
                  });
                  const polylinePoints = coords
                    .map((pt) => `${pt.x},${pt.y}`)
                    .join(' ');
                  const areaPath =
                    coords.length >= 2
                      ? `M ${coords[0]!.x} ${height - padY} ` +
                        coords.map((pt) => `L ${pt.x} ${pt.y}`).join(' ') +
                        ` L ${coords[coords.length - 1]!.x} ${height - padY} Z`
                      : null;
                  return (
                    <div className="reports-chart-card">
                      <h3>{t.reports.weightChartTitle}</h3>
                      <svg
                        viewBox={`0 0 ${width} ${height}`}
                        role="img"
                        aria-label={t.reports.weightChartAria}
                        data-testid="reports-weight-trend-svg"
                      >
                        <title>{t.reports.weightChartAria}</title>
                        <line
                          x1={padX}
                          y1={height - padY}
                          x2={width - padX}
                          y2={height - padY}
                          stroke="var(--border)"
                          strokeWidth="1"
                        />
                        {areaPath && (
                          <path d={areaPath} fill="var(--soft)" opacity="0.7" />
                        )}
                        {coords.length >= 2 && (
                          <polyline
                            fill="none"
                            stroke="var(--accent)"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={polylinePoints}
                          />
                        )}
                        {coords.map((pt) => (
                          <circle
                            key={pt.entry.id}
                            cx={pt.x}
                            cy={pt.y}
                            r="3.5"
                            fill="var(--accent)"
                          />
                        ))}
                      </svg>
                      <div className="reports-chart-meta">
                        <span>
                          <Measured>{minW} kg</Measured> –{' '}
                          <Measured>{maxW} kg</Measured>
                        </span>
                        <span>
                          <Measured>
                            {sortedReportWeights[sortedReportWeights.length - 1]
                              ?.weightKg ?? 0}{' '}
                            kg
                          </Measured>
                        </span>
                      </div>
                    </div>
                  );
                })()}

              {reportPeriodWorkouts.length > 0 &&
                (() => {
                  const width = 320;
                  const height = 96;
                  const padX = 14;
                  const padY = 12;
                  const maxVol = Math.max(
                    1,
                    ...reportPeriodWorkouts.map((w) => w.workingVolumeKg),
                  );
                  const totalVol = Math.round(
                    reportPeriodWorkouts.reduce(
                      (sum, w) => sum + w.workingVolumeKg,
                      0,
                    ),
                  );
                  const slotWidth =
                    (width - padX * 2) / reportPeriodWorkouts.length;
                  const barWidth = Math.max(6, Math.min(28, slotWidth * 0.68));
                  return (
                    <div className="reports-chart-card">
                      <h3>{t.reports.volumeChartTitle}</h3>
                      <svg
                        viewBox={`0 0 ${width} ${height}`}
                        role="img"
                        aria-label={t.reports.volumeChartAria}
                        data-testid="reports-volume-trend-svg"
                      >
                        <title>{t.reports.volumeChartAria}</title>
                        <line
                          x1={padX}
                          y1={height - padY}
                          x2={width - padX}
                          y2={height - padY}
                          stroke="var(--border)"
                          strokeWidth="1"
                        />
                        {reportPeriodWorkouts.map((workout, idx) => {
                          const barHeight = Math.max(
                            4,
                            (workout.workingVolumeKg / maxVol) *
                              (height - padY * 2),
                          );
                          const x =
                            padX + idx * slotWidth + (slotWidth - barWidth) / 2;
                          const y = height - padY - barHeight;
                          return (
                            <rect
                              key={workout.id}
                              x={Number(x.toFixed(1))}
                              y={Number(y.toFixed(1))}
                              width={Number(barWidth.toFixed(1))}
                              height={Number(barHeight.toFixed(1))}
                              rx="3"
                              fill="var(--accent)"
                            />
                          );
                        })}
                      </svg>
                      <div className="reports-chart-meta">
                        <span>
                          <Measured>
                            {reportPeriodWorkouts.length}{' '}
                            {t.reports.sessionsUnit}
                          </Measured>
                        </span>
                        <span>
                          <Measured>{totalVol} kg</Measured>
                        </span>
                      </div>
                    </div>
                  );
                })()}

              {sortedReportWeights.length === 0 &&
                reportPeriodWorkouts.length === 0 && (
                  <p data-testid="reports-trend-empty">
                    {t.reports.noTrendData}
                  </p>
                )}
            </div>

            <p role="note">{t.reports.privacyNotice}</p>
            <button type="button" onClick={handlePrint}>
              {t.reports.printButton}
            </button>
            <iframe
              title={t.reports.previewTitle}
              sandbox=""
              srcDoc={snapshot.reports.printableHtml}
            />
          </section>
        )}

        {activeRoute === 'recipes' && (
          <section aria-labelledby="companion-recipes-heading">
            <h2 id="companion-recipes-heading">{t.recipes.heading}</h2>

            <div>
              <label htmlFor="companion-recipe-search">
                {t.recipes.searchLabel}
              </label>
              <input
                id="companion-recipe-search"
                type="search"
                aria-label={t.recipes.searchLabel}
                placeholder={t.recipes.searchPlaceholder}
                value={recipeQuery}
                onChange={(event) => setRecipeQuery(event.target.value)}
              />
              <button
                type="button"
                data-testid="toggle-recipe-form"
                onClick={() => setRecipeFormOpen((prev) => !prev)}
              >
                {recipeFormOpen
                  ? t.recipes.closeRecipeBtn
                  : t.recipes.newRecipeBtn}
              </button>
            </div>

            {recipeFeedback && (
              <p role="status" data-testid="companion-recipe-status">
                {recipeFeedback}
              </p>
            )}

            {recipeFormOpen && (
              <form
                data-testid="companion-recipe-form"
                aria-label={t.recipes.createRecipeHeading}
                onSubmit={(event) => {
                  void handleRecipeSubmit(event);
                }}
              >
                <h3>{t.recipes.createRecipeHeading}</h3>
                <label htmlFor="companion-recipe-name">
                  {t.recipes.recipeNameLabel}
                </label>
                <input
                  id="companion-recipe-name"
                  data-testid="recipe-name-input"
                  type="text"
                  value={recipeNameInput}
                  onChange={(event) => setRecipeNameInput(event.target.value)}
                />
                <label htmlFor="companion-recipe-description">
                  {t.recipes.recipeDescriptionLabel}
                </label>
                <input
                  id="companion-recipe-description"
                  data-testid="recipe-description-input"
                  type="text"
                  value={recipeDescriptionInput}
                  onChange={(event) =>
                    setRecipeDescriptionInput(event.target.value)
                  }
                />
                <label htmlFor="companion-recipe-servings">
                  {t.recipes.recipeServingsLabel}
                </label>
                <input
                  id="companion-recipe-servings"
                  data-testid="recipe-servings-input"
                  type="number"
                  min={1}
                  value={recipeServingsInput}
                  onChange={(event) =>
                    setRecipeServingsInput(event.target.value)
                  }
                />
                <label htmlFor="companion-recipe-ingredient-name">
                  {t.recipes.ingredientNameLabel}
                </label>
                <input
                  id="companion-recipe-ingredient-name"
                  data-testid="recipe-ingredient-name-input"
                  type="text"
                  value={ingredientNameInput}
                  onChange={(event) =>
                    setIngredientNameInput(event.target.value)
                  }
                />
                <label htmlFor="companion-recipe-ingredient-serving">
                  {t.recipes.ingredientServingLabel}
                </label>
                <input
                  id="companion-recipe-ingredient-serving"
                  data-testid="recipe-ingredient-serving-input"
                  type="text"
                  value={ingredientServingInput}
                  onChange={(event) =>
                    setIngredientServingInput(event.target.value)
                  }
                />
                <label htmlFor="companion-recipe-ingredient-calories">
                  {t.recipes.ingredientCaloriesLabel}
                </label>
                <input
                  id="companion-recipe-ingredient-calories"
                  data-testid="recipe-ingredient-calories-input"
                  type="number"
                  min={0}
                  value={ingredientCaloriesInput}
                  onChange={(event) =>
                    setIngredientCaloriesInput(event.target.value)
                  }
                />
                <label htmlFor="companion-recipe-ingredient-protein">
                  {t.recipes.ingredientProteinLabel}
                </label>
                <input
                  id="companion-recipe-ingredient-protein"
                  data-testid="recipe-ingredient-protein-input"
                  type="number"
                  min={0}
                  value={ingredientProteinInput}
                  onChange={(event) =>
                    setIngredientProteinInput(event.target.value)
                  }
                />
                <label htmlFor="companion-recipe-ingredient-carbs">
                  {t.recipes.ingredientCarbsLabel}
                </label>
                <input
                  id="companion-recipe-ingredient-carbs"
                  data-testid="recipe-ingredient-carbs-input"
                  type="number"
                  min={0}
                  value={ingredientCarbsInput}
                  onChange={(event) =>
                    setIngredientCarbsInput(event.target.value)
                  }
                />
                <label htmlFor="companion-recipe-ingredient-fat">
                  {t.recipes.ingredientFatLabel}
                </label>
                <input
                  id="companion-recipe-ingredient-fat"
                  data-testid="recipe-ingredient-fat-input"
                  type="number"
                  min={0}
                  value={ingredientFatInput}
                  onChange={(event) =>
                    setIngredientFatInput(event.target.value)
                  }
                />
                <button
                  type="submit"
                  data-testid="submit-recipe-form"
                  disabled={recipeBusy}
                >
                  {t.recipes.createRecipeSubmitBtn}
                </button>
              </form>
            )}

            <h3>{t.recipes.userRecipesHeading}</h3>
            {filteredUserRecipes.length === 0 ? (
              <p>{t.recipes.emptyUser}</p>
            ) : (
              <ul>
                {filteredUserRecipes.map((item) => (
                  <li key={item.recipe.id}>
                    <strong>
                      <Measured>{item.recipe.name}</Measured>
                    </strong>{' '}
                    — {item.recipe.totalServings} {t.recipes.servingsLabel} ·{' '}
                    {item.ingredients.length} {t.recipes.ingredientsLabel} ·{' '}
                    {item.nutrition.perServingValues.calories ?? 0} kcal{' '}
                    {t.recipes.perServingLabel} ({t.macroAbbr.p}{' '}
                    {item.nutrition.perServingValues.proteinG ?? 0}g /{' '}
                    {t.macroAbbr.c}{' '}
                    {item.nutrition.perServingValues.carbsG ?? 0}g /{' '}
                    {t.macroAbbr.f} {item.nutrition.perServingValues.fatG ?? 0}
                    g)
                  </li>
                ))}
              </ul>
            )}

            <h3>{t.recipes.curatedHeading}</h3>
            {filteredCuratedRecipes.length === 0 ? (
              <p>{t.recipes.emptyCurated}</p>
            ) : (
              <ul>
                {filteredCuratedRecipes.map((item) => (
                  <li key={item.id}>
                    <strong>
                      <Measured>
                        {locale === 'fr' ? item.titleFr : item.titleEn}
                      </Measured>
                    </strong>{' '}
                    — {t.recipes.prepTimeLabel}:{' '}
                    {item.prepMinutes + item.cookMinutes} min ·{' '}
                    {t.recipes.budgetLabel}:{' '}
                    {translateToken(t.budgetLabels, item.budgetLevel)} ·{' '}
                    {item.nutrientsPerServing.energy_kcal?.value ?? 0} kcal{' '}
                    {t.recipes.perServingLabel} · {t.recipes.allergensLabel}:{' '}
                    {item.allergens.length > 0
                      ? item.allergens
                          .map((allergen) =>
                            translateToken(t.allergenLabels, allergen, true),
                          )
                          .join(', ')
                      : t.recipes.noneLabel}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {activeRoute === 'routines' && (
          <section aria-labelledby="companion-routines-heading">
            <h2 id="companion-routines-heading">{t.routines.heading}</h2>

            <h3>{t.routines.foldersHeading}</h3>
            {snapshot.routines.folders.length === 0 ? (
              <p>{t.routines.emptyFolders}</p>
            ) : (
              <ul>
                {snapshot.routines.folders.map((folder) => (
                  <li key={folder.id}>{folder.name}</li>
                ))}
              </ul>
            )}

            <div>
              <label htmlFor="companion-folder-filter">
                {t.routines.filterFolderLabel}
              </label>
              <select
                id="companion-folder-filter"
                aria-label={t.routines.filterFolderLabel}
                value={selectedFolderId}
                onChange={(event) => setSelectedFolderId(event.target.value)}
              >
                <option value="ALL">{t.routines.allFolders}</option>
                {snapshot.routines.folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
                <option value="UNFILED">{t.routines.unfiledFolder}</option>
              </select>
              <button
                type="button"
                data-testid="toggle-routine-form"
                onClick={() => {
                  if (routineFormOpen) {
                    setRoutineFormOpen(false);
                    setEditingRoutineId(null);
                  } else {
                    setEditingRoutineId(null);
                    setRoutineNameInput('');
                    setRoutineNotesInput('');
                    setRoutineFolderInput('');
                    setRoutineFormOpen(true);
                  }
                }}
              >
                {routineFormOpen
                  ? t.routines.closeRoutineBtn
                  : t.routines.newRoutineBtn}
              </button>
            </div>

            {routineFeedback && (
              <p role="status" data-testid="companion-routine-status">
                {routineFeedback}
              </p>
            )}

            {routineFormOpen && (
              <form
                data-testid="companion-routine-form"
                aria-label={
                  editingRoutineId
                    ? t.routines.editRoutineHeading
                    : t.routines.createRoutineHeading
                }
                onSubmit={(event) => {
                  void handleRoutineSubmit(event);
                }}
              >
                <h3>
                  {editingRoutineId
                    ? t.routines.editRoutineHeading
                    : t.routines.createRoutineHeading}
                </h3>
                <label htmlFor="companion-routine-name">
                  {t.routines.routineNameLabel}
                </label>
                <input
                  id="companion-routine-name"
                  data-testid="routine-name-input"
                  type="text"
                  value={routineNameInput}
                  onChange={(event) => setRoutineNameInput(event.target.value)}
                />
                <label htmlFor="companion-routine-notes">
                  {t.routines.routineNotesLabel}
                </label>
                <input
                  id="companion-routine-notes"
                  data-testid="routine-notes-input"
                  type="text"
                  value={routineNotesInput}
                  onChange={(event) => setRoutineNotesInput(event.target.value)}
                />
                <label htmlFor="companion-routine-folder">
                  {t.routines.routineFolderLabel}
                </label>
                <select
                  id="companion-routine-folder"
                  data-testid="routine-folder-select"
                  value={routineFolderInput}
                  onChange={(event) =>
                    setRoutineFolderInput(event.target.value)
                  }
                >
                  <option value="">{t.routines.unfiledFolder}</option>
                  {snapshot.routines.folders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  data-testid="submit-routine-form"
                  disabled={routineBusy}
                >
                  {t.routines.saveRoutineBtn}
                </button>
              </form>
            )}

            {filteredRoutines.length === 0 ? (
              <p>{t.routines.emptyRoutines}</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t.routines.routineCol}</th>
                    <th scope="col">{t.routines.folderCol}</th>
                    <th scope="col">{t.routines.exercisesCol}</th>
                    <th scope="col">{t.routines.actionsCol}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRoutines.map((item) => (
                    <tr key={item.routine.id}>
                      <td>
                        <Measured>{item.routine.name}</Measured>
                      </td>
                      <td>
                        <Measured>
                          {item.folderName ?? t.routines.unfiledFolder}
                        </Measured>
                      </td>
                      <td>
                        <Measured>{item.exerciseCount}</Measured>
                      </td>
                      <td>
                        <button
                          type="button"
                          data-testid={`edit-routine-${item.routine.id}`}
                          onClick={() => {
                            setEditingRoutineId(item.routine.id);
                            setRoutineNameInput(item.routine.name);
                            setRoutineNotesInput(item.routine.notes ?? '');
                            setRoutineFolderInput(item.routine.folderId ?? '');
                            setRoutineFormOpen(true);
                          }}
                        >
                          {t.routines.editRoutineBtn}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div data-testid="companion-programs-section">
              <h3>{t.routines.programsHeading}</h3>
              <div>
                <button
                  type="button"
                  data-testid="toggle-program-form"
                  onClick={() => {
                    if (programFormOpen) {
                      setProgramFormOpen(false);
                      setEditingProgramId(null);
                    } else {
                      setEditingProgramId(null);
                      setProgramNameInput('');
                      setProgramNotesInput('');
                      setProgramRoutineIdsInput([]);
                      setProgramActiveInput(programs.length === 0);
                      setProgramFormOpen(true);
                    }
                  }}
                >
                  {programFormOpen
                    ? t.routines.closeProgramBtn
                    : t.routines.newProgramBtn}
                </button>
              </div>

              {programFeedback && (
                <p role="status" data-testid="companion-program-status">
                  {programFeedback}
                </p>
              )}

              {programFormOpen && (
                <form
                  data-testid="companion-program-form"
                  aria-label={
                    editingProgramId
                      ? t.routines.editProgramHeading
                      : t.routines.createProgramHeading
                  }
                  onSubmit={(event) => {
                    void handleProgramSubmit(event);
                  }}
                >
                  <h3>
                    {editingProgramId
                      ? t.routines.editProgramHeading
                      : t.routines.createProgramHeading}
                  </h3>
                  <label htmlFor="companion-program-name">
                    {t.routines.programNameLabel}
                  </label>
                  <input
                    id="companion-program-name"
                    data-testid="program-name-input"
                    type="text"
                    value={programNameInput}
                    onChange={(event) =>
                      setProgramNameInput(event.target.value)
                    }
                  />
                  <label htmlFor="companion-program-notes">
                    {t.routines.programNotesLabel}
                  </label>
                  <input
                    id="companion-program-notes"
                    data-testid="program-notes-input"
                    type="text"
                    value={programNotesInput}
                    onChange={(event) =>
                      setProgramNotesInput(event.target.value)
                    }
                  />
                  {snapshot.routines.routines.length > 0 && (
                    <fieldset>
                      <legend>{t.routines.programRoutinesLabel}</legend>
                      <div className="program-routine-list">
                        {snapshot.routines.routines.map((item) => (
                          <label
                            key={item.routine.id}
                            className="program-routine-option"
                          >
                            <input
                              type="checkbox"
                              data-testid={`program-routine-checkbox-${item.routine.id}`}
                              checked={programRoutineIdsInput.includes(
                                item.routine.id,
                              )}
                              onChange={() =>
                                toggleProgramRoutine(item.routine.id)
                              }
                            />
                            <span>{item.routine.name}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )}
                  <label className="program-routine-option">
                    <input
                      type="checkbox"
                      data-testid="program-active-checkbox"
                      checked={programActiveInput}
                      onChange={(event) =>
                        setProgramActiveInput(event.target.checked)
                      }
                    />
                    <span>{t.routines.programActiveLabel}</span>
                  </label>
                  <button
                    type="submit"
                    data-testid="submit-program-form"
                    disabled={programBusy}
                  >
                    {t.routines.saveProgramBtn}
                  </button>
                </form>
              )}

              {programs.length === 0 ? (
                <p>{t.routines.emptyPrograms}</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t.routines.programCol}</th>
                      <th scope="col">{t.routines.programRoutinesCol}</th>
                      <th scope="col">{t.routines.programNotesCol}</th>
                      <th scope="col">{t.routines.actionsCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {programs.map((program) => (
                      <tr
                        key={program.id}
                        data-testid={`program-row-${program.id}`}
                      >
                        <td>
                          <Measured>{program.name}</Measured>
                          {program.isActive && (
                            <span
                              className="badge-active"
                              data-testid={`program-active-badge-${program.id}`}
                            >
                              {t.routines.programActiveBadge}
                            </span>
                          )}
                        </td>
                        <td>
                          {program.routines.length > 0
                            ? program.routines
                                .map((r) => r.routineName)
                                .join(', ')
                            : t.routines.noRoutinesInProgram}
                        </td>
                        <td>{program.notes || '—'}</td>
                        <td>
                          <button
                            type="button"
                            data-testid={`edit-program-${program.id}`}
                            onClick={() => {
                              setEditingProgramId(program.id);
                              setProgramNameInput(program.name);
                              setProgramNotesInput(program.notes);
                              setProgramRoutineIdsInput(
                                program.routines.map((r) => r.routineId),
                              );
                              setProgramActiveInput(program.isActive);
                              setProgramFormOpen(true);
                            }}
                          >
                            {t.routines.editProgramBtn}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        )}

        {activeRoute === 'profile' && (
          <section aria-labelledby="companion-profile-heading">
            <h2 id="companion-profile-heading">{t.profile.heading}</h2>

            <h3>{t.profile.accountHeading}</h3>
            <dl>
              <dt>{t.profile.ownerIdLabel}</dt>
              <dd>
                <Measured>{snapshot.profile.ownerId}</Measured>
              </dd>
              <dt>{t.profile.displayNameLabel}</dt>
              <dd>
                <Measured>
                  {snapshot.profile.profile?.displayName ?? t.profile.notSet}
                </Measured>
              </dd>
              <dt>{t.profile.usernameLabel}</dt>
              <dd>
                <Measured>
                  {snapshot.profile.profile?.username ?? t.profile.notSet}
                </Measured>
              </dd>
              <dt>{t.profile.fitnessGoalLabel}</dt>
              <dd>
                <Measured>
                  {snapshot.profile.profile?.fitnessGoal
                    ? translateToken(
                        t.fitnessGoalLabels,
                        snapshot.profile.profile.fitnessGoal,
                      )
                    : t.profile.notSet}
                </Measured>
              </dd>
              <dt>{t.profile.activityLevelLabel}</dt>
              <dd>
                <Measured>
                  {snapshot.profile.profile?.activityLevel
                    ? translateToken(
                        t.activityLevelLabels,
                        snapshot.profile.profile.activityLevel,
                      )
                    : t.profile.notSet}
                </Measured>
              </dd>
              <dt>{t.profile.unitsLabel}</dt>
              <dd>
                <Measured>
                  {snapshot.profile.profile?.weightUnit ?? 'kg'} /{' '}
                  {snapshot.profile.profile?.distanceUnit ?? 'km'} /{' '}
                  {snapshot.profile.profile?.measurementUnit ?? 'cm'}
                </Measured>
              </dd>
              <dt>{t.profile.dietaryLabel}</dt>
              <dd>
                <Measured>
                  {snapshot.profile.profile?.dietaryPreferences?.length
                    ? snapshot.profile.profile.dietaryPreferences
                        .map((pref) =>
                          translateToken(t.dietaryLabels, pref, true),
                        )
                        .join(', ')
                    : t.profile.notSet}
                </Measured>
              </dd>
              <dt>{t.profile.allergensLabel}</dt>
              <dd>
                <Measured>
                  {snapshot.profile.profile?.allergens?.length
                    ? snapshot.profile.profile.allergens
                        .map((allergen) =>
                          translateToken(t.allergenLabels, allergen, true),
                        )
                        .join(', ')
                    : t.profile.notSet}
                </Measured>
              </dd>
            </dl>

            <h3>{t.profile.consentsHeading}</h3>
            {snapshot.profile.activeConsents.length === 0 ? (
              <p>{t.profile.noConsents}</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t.profile.consentTypeCol}</th>
                    <th scope="col">{t.profile.consentVersionCol}</th>
                    <th scope="col">{t.profile.consentGrantedCol}</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.profile.activeConsents.map((consent) => (
                    <tr key={consent.id}>
                      <td>
                        <Measured>
                          {translateToken(
                            t.consentTypeLabels,
                            consent.consentType,
                          )}
                        </Measured>
                      </td>
                      <td>
                        <Measured>{consent.version}</Measured>
                      </td>
                      <td>
                        <Measured>{consent.grantedAt}</Measured>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <h3>{t.profile.exportsHeading}</h3>
            <p role="note">{t.profile.privacyDefaultNotice}</p>
            <div>
              <button type="button" onClick={() => void handleExportJson()}>
                {t.profile.exportJsonBtn}
              </button>
              <button type="button" onClick={() => void handleExportDiaryCsv()}>
                {t.profile.exportDiaryCsvBtn}
              </button>
              <button
                type="button"
                onClick={() => void handleExportWorkoutsCsv()}
              >
                {t.profile.exportWorkoutsCsvBtn}
              </button>
            </div>
            {exportStatus && (
              <p role="status" data-testid="companion-export-status">
                {exportStatus}
              </p>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
