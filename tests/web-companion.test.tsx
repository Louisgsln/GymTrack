import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DomainError } from '../src/utils/errors';
import {
  WEB_COMPANION_ROUTES,
  WebCompanionApp,
  loadWebCompanionSnapshot,
  resolveCompanionShortcutKey,
  triggerCompanionDiaryCsvExport,
  triggerCompanionGdprJsonExport,
  triggerCompanionWorkoutsCsvExport,
  type WebCompanionRoute,
  type WebCompanionSnapshot,
} from '../web/companion';
import { exerciseInput, setup } from './helpers/database';

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  vi.restoreAllMocks();
});

async function mount(element: React.ReactElement) {
  await act(async () => {
    root = create(element);
  });
}

function collectText(node: unknown): string {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return '';
  }
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(collectText).join('');
  }
  if (typeof node === 'object' && 'children' in node) {
    const children = (node as { children?: unknown[] }).children ?? [];
    return children.map(collectText).join('');
  }
  return '';
}

function renderedText(): string {
  if (!root) return '';
  return collectText(root.toJSON());
}

async function seedFullCompanionSystem() {
  const system = await setup();
  const diaryDate = '2026-09-05';
  const startDate = '2026-09-01';
  const endDate = '2026-09-05';

  // 1. Meal slots, active nutrition goal, diary entries, and private note (must not leak)
  const slots = await system.nutritionCore.ensureDefaultMealSlots('en');
  const breakfastSlot = slots[0]!;
  await system.nutritionAdvanced.saveNutritionGoal({
    mode: 'GRAMS',
    targetCalories: 2400,
    proteinG: 180,
    carbsG: 240,
    fatG: 80,
  });
  await system.nutritionCore.quickAddNutrition({
    diaryDate,
    mealSlotId: breakfastSlot.id,
    label: 'Protein Oatmeal Bowl',
    calories: 520,
    protein: 38,
    carbs: 62,
    fat: 12,
    note: 'SECRET_DIARY_ENTRY_NOTE_999',
  });
  await system.nutritionCore.saveFoodNote({
    diaryDate,
    content: 'SECRET_FOOD_NOTE_PRIVATE_888',
  });

  // 2. Sensitive optional medication log (must NEVER leak to companion, report, or default export)
  await system.aiSmartHealth.medication.savePrefs({
    enabled: true,
    nonMedicalAcknowledged: true,
    medicationLabel: 'SECRET_MED_PROTOCOL',
  });
  await system.aiSmartHealth.medication.logDose({
    medicationName: 'SECRET_GLP1_COMPOUND_777',
    category: 'GLP1',
    doseValue: 0.5,
    doseUnit: 'mg',
    diaryDate,
    takenAt: '2026-09-05T08:00:00.000Z',
    note: 'SECRET_MED_NOTE_777',
  });

  // 3. Completed workout with working volume & PRs
  const bench = await system.training.createExercise({
    ...exerciseInput,
    name: 'Barbell Bench Press',
  });
  const workout = await system.training.start('Upper Push Session');
  const workoutEx = await system.training.addExercise(workout.id, bench.id);
  const firstSet = (await system.training.state()).sets[0]!;
  await system.training.updateSet(firstSet.id, { weightKg: 100, reps: 8 });
  await system.training.completeSet(firstSet.id, true);
  const secondSet = await system.training.addSet(workoutEx.id);
  await system.training.updateSet(secondSet.id, { weightKg: 105, reps: 5 });
  await system.training.completeSet(secondSet.id, true);
  system.clock.value = '2026-09-05T13:00:00.000Z';
  await system.training.finish(workout.id);

  // 4. Progress: weight trend, water, and daily completions for streaks
  await system.healthProgress.logWeight({
    diaryDate: '2026-09-01',
    weightKg: 81.4,
    loggedAt: '2026-09-01T07:00:00.000Z',
  });
  await system.healthProgress.logWeight({
    diaryDate,
    weightKg: 80.2,
    loggedAt: '2026-09-05T07:00:00.000Z',
  });
  await system.healthProgress.logWater({
    diaryDate,
    amountMl: 1800,
    loggedAt: '2026-09-05T11:00:00.000Z',
  });
  await system.healthProgress.completeDay({ diaryDate, totalCalories: 520 });

  // 5. User recipe (curated library is also available via planningPhotos.recipeLibrary)
  await system.nutritionAdvanced.createRecipe({
    name: 'Post-Workout Salmon Rice',
    description: 'High-protein recovery meal',
    totalServings: 2,
    tags: ['high-protein', 'recovery'],
    ingredients: [
      {
        foodProvider: 'INTERNAL',
        foodName: 'Salmon Fillet',
        servingDescription: '200 g',
        servings: 1,
        gramWeight: 200,
        nutrients: {
          energy_kcal: { value: 416, unit: 'kcal' },
          protein: { value: 40, unit: 'g' },
          carbohydrates: { value: 0, unit: 'g' },
          fat: { value: 27, unit: 'g' },
        },
      },
      {
        foodProvider: 'INTERNAL',
        foodName: 'Jasmine Rice',
        servingDescription: '200 g',
        servings: 1,
        gramWeight: 200,
        nutrients: {
          energy_kcal: { value: 260, unit: 'kcal' },
          protein: { value: 5.4, unit: 'g' },
          carbohydrates: { value: 56, unit: 'g' },
          fat: { value: 0.6, unit: 'g' },
        },
      },
    ],
  });

  // 6. Routine folder & routine with exercise
  const folder = await system.routineFolders.create('Hypertrophy Split');
  const routine = await system.routines.create('Upper A', folder.id);
  await system.routines.addExercise(routine.id, bench.id);

  // 7. User profile & GDPR consent
  await system.authSync.updateUserProfile({
    displayName: 'Alex Mercer',
    username: 'alex_mercer',
    fitnessGoal: 'STRENGTH',
    activityLevel: 'ACTIVE',
    weightUnit: 'kg',
    distanceUnit: 'km',
    measurementUnit: 'cm',
    dietaryPreferences: ['high_protein'],
    allergens: ['peanuts'],
  });
  await system.ecosystemPlatform.gdpr.recordConsent({
    consentType: 'PRIVACY',
    version: '2026-09-v1',
    granted: true,
  });

  return { system, diaryDate, startDate, endDate, folder, routine };
}

describe('Web Companion (§184, §194) — keyboard shortcuts & SQLite v17 snapshot', () => {
  it('maps keyboard shortcuts 1..8 cleanly to all 8 WEB_COMPANION_ROUTES and rejects invalid keys', () => {
    expect(WEB_COMPANION_ROUTES).toEqual([
      'login',
      'diary',
      'history',
      'progress',
      'reports',
      'recipes',
      'routines',
      'profile',
    ]);

    WEB_COMPANION_ROUTES.forEach((route, index) => {
      expect(resolveCompanionShortcutKey(String(index + 1))).toBe(route);
    });

    expect(resolveCompanionShortcutKey('0')).toBeNull();
    expect(resolveCompanionShortcutKey('9')).toBeNull();
    expect(resolveCompanionShortcutKey('10')).toBeNull();
    expect(resolveCompanionShortcutKey('a')).toBeNull();
    expect(resolveCompanionShortcutKey('Enter')).toBeNull();
    expect(resolveCompanionShortcutKey('')).toBeNull();
  });

  it('loads real SQLite v17 data across all 8 routes with zero sensitive medication/private note leakage', async () => {
    const { system, diaryDate, startDate, endDate } =
      await seedFullCompanionSystem();
    try {
      const snapshot = await loadWebCompanionSnapshot(system, system.ownerId, {
        diaryDate,
        startDate,
        endDate,
        locale: 'en',
      });

      // 1. login
      expect(snapshot.login.authStatus).toBe('UNCONFIGURED');
      expect(snapshot.login.cloudConfigured).toBe(false);
      expect(snapshot.login.cloudNoticeCode).toBe('CONFIG_REQUIRED');
      expect(snapshot.login.activeOwnerId).toBe(system.ownerId);
      expect(snapshot.login.databaseName).toBe('gymtrack.db');

      // 2. diary
      expect(snapshot.diary.diaryDate).toBe(diaryDate);
      expect(snapshot.diary.entries).toHaveLength(1);
      expect(snapshot.diary.entries[0]?.name).toBe('Protein Oatmeal Bowl');
      expect(snapshot.diary.entries[0]?.note).toBeNull();
      expect(snapshot.diary.dayTotals.calories).toBe(520);
      expect(snapshot.diary.dayTotals.protein).toBe(38);
      expect(snapshot.diary.dailyGoal?.effectiveCalories).toBe(2400);
      expect(snapshot.diary.remaining).toEqual({
        calories: 1880,
        proteinG: 142,
        carbsG: 178,
        fatG: 68,
      });

      // 3. history (100*8 + 105*5 = 1325 kg working volume + PRs)
      expect(snapshot.history.totalCompletedWorkouts).toBe(1);
      expect(snapshot.history.totalCompletedSets).toBe(2);
      expect(snapshot.history.totalWorkingVolumeKg).toBe(1325);
      expect(snapshot.history.totalPersonalRecords).toBeGreaterThan(0);
      expect(snapshot.history.completedWorkouts[0]?.title).toBe(
        'Upper Push Session',
      );
      expect(snapshot.history.completedWorkouts[0]?.durationMinutes).toBe(60);

      // 4. progress
      expect(snapshot.progress.overview.latestWeightKg).toBe(80.2);
      expect(snapshot.progress.weightHistory).toHaveLength(2);
      expect(snapshot.progress.water.totalMl).toBe(1800);
      expect(snapshot.progress.streaks.logging.currentDays).toBe(1);
      expect(snapshot.progress.streaks.training.currentDays).toBe(1);
      expect(snapshot.progress.streaks.completion.currentDays).toBe(1);

      // 5. reports (printable HTML via §183, zero sensitive leakage)
      expect(snapshot.reports.printableHtml).toContain('<!DOCTYPE html>');
      expect(snapshot.reports.printableHtml).toContain('Upper Push Session');
      expect(snapshot.reports.printableHtml).toContain('1325 kg');
      expect(snapshot.reports.excludesSensitiveHealth).toBe(true);
      expect(snapshot.reports.excludesPrivateNotes).toBe(true);

      // Strict privacy verification across entire snapshot JSON
      const serializedSnapshot = JSON.stringify(snapshot);
      expect(serializedSnapshot).not.toContain('SECRET_GLP1_COMPOUND_777');
      expect(serializedSnapshot).not.toContain('SECRET_MED_NOTE_777');
      expect(serializedSnapshot).not.toContain('SECRET_FOOD_NOTE_PRIVATE_888');
      expect(serializedSnapshot).not.toContain('SECRET_DIARY_ENTRY_NOTE_999');

      // 6. recipes
      expect(snapshot.recipes.userRecipes).toHaveLength(1);
      expect(snapshot.recipes.userRecipes[0]?.recipe.name).toBe(
        'Post-Workout Salmon Rice',
      );
      expect(snapshot.recipes.curatedLibrary.length).toBeGreaterThan(0);

      // 7. routines
      expect(snapshot.routines.folders).toHaveLength(1);
      expect(snapshot.routines.folders[0]?.name).toBe('Hypertrophy Split');
      expect(snapshot.routines.routines).toHaveLength(1);
      expect(snapshot.routines.routines[0]?.routine.name).toBe('Upper A');
      expect(snapshot.routines.routines[0]?.folderName).toBe(
        'Hypertrophy Split',
      );
      expect(snapshot.routines.routines[0]?.exerciseCount).toBe(1);

      // 8. profile & GDPR safe-default exports
      expect(snapshot.profile.profile?.displayName).toBe('Alex Mercer');
      expect(snapshot.profile.activeConsents).toHaveLength(1);
      expect(snapshot.profile.activeConsents[0]?.consentType).toBe('PRIVACY');
      expect(snapshot.profile.exportPrivacyDefaults).toEqual({
        includeSensitiveHealth: false,
        includePrivateNotes: false,
      });

      const gdprJson = await triggerCompanionGdprJsonExport(system);
      expect(gdprJson).not.toContain('SECRET_GLP1_COMPOUND_777');
      expect(gdprJson).not.toContain('SECRET_FOOD_NOTE_PRIVATE_888');
      expect(gdprJson).not.toContain('SECRET_DIARY_ENTRY_NOTE_999');
      expect(gdprJson).toContain('Upper Push Session');

      const diaryCsv = await triggerCompanionDiaryCsvExport(system);
      expect(diaryCsv).toContain('Protein Oatmeal Bowl');
      expect(diaryCsv).not.toContain('SECRET_DIARY_ENTRY_NOTE_999');

      const workoutsCsv = await triggerCompanionWorkoutsCsvExport(system);
      expect(workoutsCsv).toContain('Upper Push Session');
      expect(workoutsCsv).toContain('Barbell Bench Press');

      // Rejects mismatched ownerId
      await expect(
        loadWebCompanionSnapshot(
          system,
          '99999999-9999-4999-8999-999999999999',
          { diaryDate, startDate, endDate, locale: 'en' },
        ),
      ).rejects.toThrow(DomainError);
    } finally {
      system.close();
    }
  });
});

describe('WebCompanionApp — semantic HTML, ARIA landmarks, keyboard nav & all 8 routes', () => {
  let snapshot: WebCompanionSnapshot;
  let cleanupDb: (() => void) | undefined;
  let systemRef: Awaited<ReturnType<typeof setup>> | undefined;

  beforeEach(async () => {
    const seeded = await seedFullCompanionSystem();
    systemRef = seeded.system;
    cleanupDb = seeded.system.close;
    snapshot = await loadWebCompanionSnapshot(
      seeded.system,
      seeded.system.ownerId,
      {
        diaryDate: seeded.diaryDate,
        startDate: seeded.startDate,
        endDate: seeded.endDate,
        locale: 'en',
      },
    );
  });

  afterEach(() => {
    cleanupDb?.();
    cleanupDb = undefined;
    systemRef = undefined;
  });

  it('opens directly on diary dashboard by default and renders explicit login banner when requested', async () => {
    await mount(<WebCompanionApp snapshot={snapshot} />);

    // Skip-to-content link
    const skipLink = root!.root.findByType('a');
    expect(skipLink.props.href).toBe('#main-content');

    // Semantic landmarks: header, nav, main
    const header = root!.root.findByType('header');
    expect(header.props.role).toBe('banner');

    const nav = root!.root.findByType('nav');
    expect(nav.props['aria-label']).toBe('Web Companion navigation');

    const main = root!.root.findByType('main');
    expect(main.props.id).toBe('main-content');

    // All 8 route buttons rendered in nav with diary active by default (no blocking login banner)
    const navButtons = nav.findAllByType('button');
    expect(navButtons).toHaveLength(8);
    expect(navButtons[1]?.props['data-route']).toBe('diary');
    expect(navButtons[1]?.props['aria-current']).toBe('page');
    expect(
      root!.root.findAll(
        (node) => node.props['data-testid'] === 'cloud-config-notice',
      ),
    ).toHaveLength(0);
    expect(renderedText()).toContain('Protein Oatmeal Bowl');

    // Navigating explicitly to login shows honest UNCONFIGURED / CONFIG_REQUIRED alert
    await act(async () => {
      navButtons[0]!.props.onClick();
    });
    const alert = root!.root.find(
      (node) => node.props['data-testid'] === 'cloud-config-notice',
    );
    expect(alert.props.role).toBe('alert');
    expect(renderedText()).toContain('UNCONFIGURED');
    expect(renderedText()).toContain('CONFIG_REQUIRED');

    // Submitting login while unconfigured shows honest CONFIG_REQUIRED feedback
    const form = root!.root.findByType('form');
    await act(async () => {
      form.props.onSubmit({ preventDefault: vi.fn() });
    });
    expect(renderedText()).toContain(
      'CONFIG_REQUIRED: Configure Supabase credentials before signing in.',
    );
  });

  it('supports header light/dark theme toggle, diary date picker, and leak-free French localization', async () => {
    const onThemeChange = vi.fn();
    const onLocaleChange = vi.fn();
    const onDateChange = vi.fn();

    await mount(
      <WebCompanionApp
        snapshot={snapshot}
        locale="fr"
        theme="light"
        onThemeChange={onThemeChange}
        onLocaleChange={onLocaleChange}
        onDateChange={onDateChange}
      />,
    );

    // Theme toggle in header
    const themeBtn = root!.root.find(
      (node) =>
        node.type === 'button' &&
        node.props['data-testid'] === 'companion-theme-toggle',
    );
    expect(themeBtn.props['aria-pressed']).toBe(false);
    expect(collectText(themeBtn)).toBe('Thème sombre');
    await act(async () => {
      themeBtn.props.onClick();
    });
    expect(onThemeChange).toHaveBeenCalledWith('dark');
    expect(themeBtn.props['aria-pressed']).toBe(true);
    expect(collectText(themeBtn)).toBe('Thème clair');

    // Diary date picker: previous day, next day, and direct input
    const prevBtn = root!.root.find(
      (node) =>
        node.type === 'button' &&
        node.props['data-testid'] === 'diary-prev-day',
    );
    const nextBtn = root!.root.find(
      (node) =>
        node.type === 'button' &&
        node.props['data-testid'] === 'diary-next-day',
    );
    const dateInput = root!.root.find(
      (node) =>
        node.type === 'input' &&
        node.props['data-testid'] === 'diary-date-input',
    );
    expect(dateInput.props.value).toBe('2026-09-05');

    await act(async () => {
      prevBtn.props.onClick();
    });
    expect(onDateChange).toHaveBeenCalledWith('2026-09-04');

    await act(async () => {
      nextBtn.props.onClick();
    });
    expect(onDateChange).toHaveBeenCalledWith('2026-09-05');

    await act(async () => {
      dateInput.props.onChange({ target: { value: '2026-09-01' } });
    });
    expect(onDateChange).toHaveBeenCalledWith('2026-09-01');

    // Diary FR uses P / G / L (not P / C / F)
    const diaryFrText = renderedText();
    expect(diaryFrText).toContain('P 180g / G 240g / L 80g');
    expect(diaryFrText).not.toContain('/ C ');
    expect(diaryFrText).not.toContain('/ F ');

    // Recipes FR translates P / G / L, budget level, and allergens (no MEDIUM, dairy, gluten)
    const navButtons = root!.root.findByType('nav').findAllByType('button');
    await act(async () => {
      navButtons
        .find((b) => b.props['data-route'] === 'recipes')!
        .props.onClick();
    });
    const recipesFrText = renderedText();
    expect(recipesFrText).toContain('/ G ');
    expect(recipesFrText).toContain('/ L ');
    expect(recipesFrText).not.toContain('MEDIUM');
    expect(recipesFrText).not.toContain('dairy');
    expect(recipesFrText).toContain('Produits laitiers');

    // Profile FR translates allergens and consent types (no PRIVACY, peanuts)
    await act(async () => {
      navButtons
        .find((b) => b.props['data-route'] === 'profile')!
        .props.onClick();
    });
    const profileFrText = renderedText();
    expect(profileFrText).toContain('Confidentialité');
    expect(profileFrText).toContain('Arachides');
    expect(profileFrText).not.toContain('PRIVACY');
    expect(profileFrText).not.toContain('peanuts');

    // Login FR translates UNCONFIGURED -> Non configuré
    await act(async () => {
      navButtons
        .find((b) => b.props['data-route'] === 'login')!
        .props.onClick();
    });
    const loginFrText = renderedText();
    expect(loginFrText).toContain('Non configuré');
    expect(loginFrText).not.toContain('UNCONFIGURED');

    // Switch back to EN via header button
    const enBtn = root!.root
      .findAllByType('button')
      .find((btn) => collectText(btn) === 'EN');
    await act(async () => {
      enBtn!.props.onClick();
    });
    expect(onLocaleChange).toHaveBeenCalledWith('en');
  });

  it('navigates across all 8 routes via keyboard shortcuts 1..8 and renders real SQLite data on each route', async () => {
    const visitedRoutes: WebCompanionRoute[] = [];
    const onPrintReport = vi.fn();
    const onExportJson = vi.fn(async () =>
      triggerCompanionGdprJsonExport(systemRef!),
    );
    const onExportDiaryCsv = vi.fn(async () =>
      triggerCompanionDiaryCsvExport(systemRef!),
    );
    const onExportWorkoutsCsv = vi.fn(async () =>
      triggerCompanionWorkoutsCsvExport(systemRef!),
    );

    await mount(
      <WebCompanionApp
        snapshot={snapshot}
        onRouteChange={(route) => visitedRoutes.push(route)}
        onPrintReport={onPrintReport}
        onExportJson={onExportJson}
        onExportDiaryCsv={onExportDiaryCsv}
        onExportWorkoutsCsv={onExportWorkoutsCsv}
      />,
    );

    const rootDiv = root!.root.find(
      (node) => node.props['data-testid'] === 'web-companion-root',
    );

    const pressShortcut = async (
      key: string,
      extra: Partial<{
        ctrlKey: boolean;
        metaKey: boolean;
        altKey: boolean;
        target: { tagName: string };
      }> = {},
    ) => {
      await act(async () => {
        rootDiv.props.onKeyDown({
          key,
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          preventDefault: vi.fn(),
          ...extra,
        });
      });
    };

    const assertActiveNavRoute = (expectedRoute: WebCompanionRoute) => {
      const nav = root!.root.findByType('nav');
      const activeBtns = nav
        .findAllByType('button')
        .filter((btn) => btn.props['aria-current'] === 'page');
      expect(activeBtns).toHaveLength(1);
      expect(activeBtns[0]?.props['data-route']).toBe(expectedRoute);
    };

    // Route 2: diary
    await pressShortcut('2');
    assertActiveNavRoute('diary');
    expect(renderedText()).toContain('Protein Oatmeal Bowl');
    expect(renderedText()).toContain('520 kcal');
    expect(renderedText()).toContain('1880 kcal');

    // Modifier keys and editable inputs must NOT hijack shortcuts
    await pressShortcut('3', { ctrlKey: true });
    assertActiveNavRoute('diary');
    await pressShortcut('3', { target: { tagName: 'INPUT' } });
    assertActiveNavRoute('diary');

    // Route 3: history
    await pressShortcut('3');
    assertActiveNavRoute('history');
    expect(renderedText()).toContain('Upper Push Session');
    expect(renderedText()).toContain('1325 kg');
    expect(renderedText()).toContain('Barbell Bench Press');

    // Route 4: progress
    await pressShortcut('4');
    assertActiveNavRoute('progress');
    expect(renderedText()).toContain('80.2 kg');
    expect(renderedText()).toContain('1800 ml');
    expect(renderedText()).toContain('Consistency Streaks');

    // Route 5: reports (printable HTML inside sandboxed iframe, no sensitive leakage)
    await pressShortcut('5');
    assertActiveNavRoute('reports');
    const iframe = root!.root.findByType('iframe');
    expect(iframe.props.sandbox).toBe('');
    expect(iframe.props.srcDoc).toContain('<!DOCTYPE html>');
    expect(iframe.props.srcDoc).toContain('Upper Push Session');
    expect(iframe.props.srcDoc).not.toContain('SECRET_GLP1_COMPOUND_777');
    expect(iframe.props.srcDoc).not.toContain('SECRET_FOOD_NOTE_PRIVATE_888');
    const printBtn = root!.root
      .findAllByType('button')
      .find((btn) => collectText(btn) === 'Print report');
    expect(printBtn).toBeDefined();
    await act(async () => {
      printBtn!.props.onClick();
    });
    expect(onPrintReport).toHaveBeenCalledWith(snapshot.reports.printableHtml);

    // Route 6: recipes (user recipe + curated library + live search filter)
    await pressShortcut('6');
    assertActiveNavRoute('recipes');
    expect(renderedText()).toContain('Post-Workout Salmon Rice');
    const firstCurated = snapshot.recipes.curatedLibrary[0]!;
    expect(renderedText()).toContain(firstCurated.titleEn);
    const searchInput = root!.root.findByType('input');
    await act(async () => {
      searchInput.props.onChange({ target: { value: 'Salmon' } });
    });
    expect(renderedText()).toContain('Post-Workout Salmon Rice');

    // Route 7: routines (folders + routines + folder filter)
    await pressShortcut('7');
    assertActiveNavRoute('routines');
    expect(renderedText()).toContain('Hypertrophy Split');
    expect(renderedText()).toContain('Upper A');
    const folderSelect = root!.root.findByType('select');
    await act(async () => {
      folderSelect.props.onChange({ target: { value: 'UNFILED' } });
    });
    expect(renderedText()).toContain('No routines match this folder.');

    // Route 8: profile (profile details, consents, safe-default GDPR JSON/CSV exports)
    await pressShortcut('8');
    assertActiveNavRoute('profile');
    expect(renderedText()).toContain('Alex Mercer');
    expect(renderedText()).toContain('PRIVACY');

    const jsonBtn = root!.root
      .findAllByType('button')
      .find((btn) => collectText(btn) === 'Export GDPR JSON');
    const diaryCsvBtn = root!.root
      .findAllByType('button')
      .find((btn) => collectText(btn) === 'Export Diary CSV');
    const workoutsCsvBtn = root!.root
      .findAllByType('button')
      .find((btn) => collectText(btn) === 'Export Workouts CSV');
    expect(jsonBtn).toBeDefined();
    expect(diaryCsvBtn).toBeDefined();
    expect(workoutsCsvBtn).toBeDefined();

    await act(async () => {
      await jsonBtn!.props.onClick();
    });
    expect(onExportJson).toHaveBeenCalledWith({
      includeSensitiveHealth: false,
      includePrivateNotes: false,
    });
    expect(renderedText()).toContain('Export ready (JSON');

    await act(async () => {
      await diaryCsvBtn!.props.onClick();
    });
    expect(onExportDiaryCsv).toHaveBeenCalledTimes(1);
    expect(renderedText()).toContain('Export ready (Diary CSV');

    await act(async () => {
      await workoutsCsvBtn!.props.onClick();
    });
    expect(onExportWorkoutsCsv).toHaveBeenCalledTimes(1);
    expect(renderedText()).toContain('Export ready (Workouts CSV');

    // Route 1: back to login via shortcut '1'
    await pressShortcut('1');
    assertActiveNavRoute('login');

    expect(visitedRoutes).toEqual([
      'diary',
      'history',
      'progress',
      'reports',
      'recipes',
      'routines',
      'profile',
      'login',
    ]);

    // Switch language to FR and confirm translated UI
    const frBtn = root!.root
      .findAllByType('button')
      .find((btn) => collectText(btn) === 'FR');
    expect(frBtn).toBeDefined();
    await act(async () => {
      frBtn!.props.onClick();
    });
    expect(renderedText()).toContain('Compagnon Web');
    expect(renderedText()).toContain('Synchronisation cloud non configurée');
  });

  it('supports editable goals, recipe creation, and routine create/edit callbacks (P0-09)', async () => {
    const onUpdateGoals = vi.fn();
    const onCreateRecipe = vi.fn();
    const onSaveRoutine = vi.fn();

    await mount(
      <WebCompanionApp
        snapshot={snapshot}
        initialRoute="diary"
        onUpdateGoals={onUpdateGoals}
        onCreateRecipe={onCreateRecipe}
        onSaveRoutine={onSaveRoutine}
      />,
    );

    const findByTestId = (testId: string) =>
      root!.root.find((node) => node.props['data-testid'] === testId);

    // 1. Update daily nutrition goals on diary route
    await act(async () => {
      findByTestId('toggle-goals-form').props.onClick();
    });
    await act(async () => {
      findByTestId('goal-calories-input').props.onChange({
        target: { value: '1950' },
      });
      findByTestId('goal-protein-input').props.onChange({
        target: { value: '150' },
      });
      findByTestId('goal-carbs-input').props.onChange({
        target: { value: '200' },
      });
      findByTestId('goal-fat-input').props.onChange({
        target: { value: '60' },
      });
    });
    await act(async () => {
      await findByTestId('companion-goals-form').props.onSubmit({
        preventDefault: vi.fn(),
      });
    });
    expect(onUpdateGoals).toHaveBeenCalledWith({
      mode: 'GRAMS',
      targetCalories: 1950,
      proteinG: 150,
      carbsG: 200,
      fatG: 60,
    });

    // 2. Create custom recipe on recipes route
    const navButtons = root!.root.findByType('nav').findAllByType('button');
    await act(async () => {
      navButtons
        .find((b) => b.props['data-route'] === 'recipes')!
        .props.onClick();
    });
    await act(async () => {
      findByTestId('toggle-recipe-form').props.onClick();
    });
    await act(async () => {
      findByTestId('recipe-name-input').props.onChange({
        target: { value: 'Skyr Berry Bowl' },
      });
      findByTestId('recipe-servings-input').props.onChange({
        target: { value: '1' },
      });
      findByTestId('recipe-ingredient-name-input').props.onChange({
        target: { value: 'Skyr Nature' },
      });
      findByTestId('recipe-ingredient-calories-input').props.onChange({
        target: { value: '240' },
      });
      findByTestId('recipe-ingredient-protein-input').props.onChange({
        target: { value: '25' },
      });
      findByTestId('recipe-ingredient-carbs-input').props.onChange({
        target: { value: '22' },
      });
      findByTestId('recipe-ingredient-fat-input').props.onChange({
        target: { value: '4' },
      });
    });
    await act(async () => {
      await findByTestId('companion-recipe-form').props.onSubmit({
        preventDefault: vi.fn(),
      });
    });
    expect(onCreateRecipe).toHaveBeenCalledWith({
      name: 'Skyr Berry Bowl',
      totalServings: 1,
      ingredients: [
        {
          foodName: 'Skyr Nature',
          servingDescription: '100 g',
          servings: 1,
          calories: 240,
          protein: 25,
          carbohydrates: 22,
          fat: 4,
        },
      ],
    });

    // 3. Edit an existing routine on routines route
    await act(async () => {
      navButtons
        .find((b) => b.props['data-route'] === 'routines')!
        .props.onClick();
    });
    const existingRoutine = snapshot.routines.routines[0]!.routine;
    await act(async () => {
      findByTestId(`edit-routine-${existingRoutine.id}`).props.onClick();
    });
    await act(async () => {
      findByTestId('routine-name-input').props.onChange({
        target: { value: 'Upper A (Month 2)' },
      });
    });
    await act(async () => {
      await findByTestId('companion-routine-form').props.onSubmit({
        preventDefault: vi.fn(),
      });
    });
    expect(onSaveRoutine).toHaveBeenCalledWith({
      id: existingRoutine.id,
      name: 'Upper A (Month 2)',
      notes: existingRoutine.notes,
      folderId: existingRoutine.folderId,
    });
  });

  it('supports 7/30/90-day report range selector with SVG trend charts and program editor on /routines (P2-20 & P3-13)', async () => {
    const onReportRangeChange = vi.fn();
    const onSaveProgram = vi.fn();
    const routine = snapshot.routines.routines[0]!.routine;
    const samplePrograms = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Upper / Lower 4j',
        notes: 'Hypertrophie',
        isActive: true,
        routines: [
          {
            entryId: '22222222-2222-4222-8222-222222222222',
            routineId: routine.id,
            routineName: routine.name,
            weekdays: [1, 4],
          },
        ],
      },
    ];

    await mount(
      <WebCompanionApp
        snapshot={snapshot}
        programs={samplePrograms}
        initialRoute="reports"
        locale="fr"
        reportRangeDays={30}
        onReportRangeChange={onReportRangeChange}
        onSaveProgram={onSaveProgram}
      />,
    );

    const findByTestId = (testId: string) =>
      root!.root.find((node) => node.props['data-testid'] === testId);

    // Reports: 7 j / 30 j / 90 j selector + SVG trend charts
    expect(collectText(findByTestId('reports-range-7'))).toBe('7 j');
    expect(collectText(findByTestId('reports-range-30'))).toBe('30 j');
    expect(collectText(findByTestId('reports-range-90'))).toBe('90 j');
    expect(findByTestId('reports-range-30').props['aria-pressed']).toBe(true);
    expect(findByTestId('reports-weight-trend-svg')).toBeDefined();
    expect(findByTestId('reports-volume-trend-svg')).toBeDefined();

    await act(async () => {
      findByTestId('reports-range-90').props.onClick();
    });
    expect(onReportRangeChange).toHaveBeenCalledWith(90);
    expect(findByTestId('reports-range-90').props['aria-pressed']).toBe(true);

    // Routines: view, edit, and create programs
    const navButtons = root!.root.findByType('nav').findAllByType('button');
    await act(async () => {
      navButtons
        .find((b) => b.props['data-route'] === 'routines')!
        .props.onClick();
    });
    expect(renderedText()).toContain('Upper / Lower 4j');
    expect(renderedText()).toContain('Actif');

    await act(async () => {
      findByTestId(`edit-program-${samplePrograms[0]!.id}`).props.onClick();
    });
    await act(async () => {
      findByTestId('program-name-input').props.onChange({
        target: { value: 'Upper / Lower 4j v2' },
      });
      findByTestId('program-notes-input').props.onChange({
        target: { value: 'Phase force' },
      });
    });
    await act(async () => {
      await findByTestId('companion-program-form').props.onSubmit({
        preventDefault: vi.fn(),
      });
    });
    expect(onSaveProgram).toHaveBeenCalledWith({
      id: samplePrograms[0]!.id,
      name: 'Upper / Lower 4j v2',
      notes: 'Phase force',
      routineIds: [routine.id],
      setActive: true,
    });
  });
});
