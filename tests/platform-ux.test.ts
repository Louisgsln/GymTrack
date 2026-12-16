import { afterEach, describe, expect, it, vi } from 'vitest';
import { seedDemoWorkspace } from '../scripts/seed';
import {
  AnalyticsService,
  ErrorTracker,
  scrubTelemetryPayload,
  type ErrorTrackerEvent,
  type TrackedAnalyticsEvent,
} from '../src/services/analyticsTelemetry';
import {
  enqueueBackgroundJob,
  listBackgroundJobs,
  NotificationSchedulingFacade,
  runPendingBackgroundJobs,
} from '../src/services/backgroundJobs';
import { upsertFoodCache } from '../src/services/foodCache';
import {
  clearSearchHistory,
  createDebouncedAbortableSearch,
  listSearchHistory,
  recordSearchHistory,
  SqliteGlobalSearchProvider,
} from '../src/services/globalSearch';
import { saveLoggingReminderPrefs } from '../src/services/loggingReminders';
import { registerTempAiImage } from '../src/services/mealScan';
import {
  ALLERGEN_DISCLAIMER_EN,
  ALLERGEN_DISCLAIMER_FR,
  buildDeepLink,
  buildShareCard,
  dismissFeatureDiscoveryTip,
  evaluateAllergenWarnings,
  getHomePreferences,
  getPendingFeatureDiscoveryTips,
  parseDeepLink,
  renderShareCardSvg,
  saveHomePreferences,
} from '../src/services/personalization';
import {
  buildShareCardFileName,
  prepareShareCardImageAsset,
} from '../src/features/platform/shareCardFile';
import { palettes } from '../src/theme/colors';
import { usePreferences } from '../src/store/preferences';
import {
  ANALYTICS_EVENTS,
  BACKGROUND_JOB_TYPES,
  DEEP_LINK_ROUTES,
  HOME_CARD_IDS,
} from '../src/types/ecosystemPlatform';
import { DomainError } from '../src/utils/errors';
import {
  canonicalFoodInput,
  consentRecordInput,
  mealPlanInput,
  recipeInput,
  savedMealInput,
  setup,
  startWithSet,
  userFoodInput,
} from './helpers/database';

const closers: (() => void)[] = [];

async function createTestSystem() {
  const sys = await setup();
  closers.push(sys.close);
  return sys;
}

afterEach(() => {
  vi.useRealTimers();
  while (closers.length > 0) {
    closers.pop()?.();
  }
});

describe('Wave 8 Platform UX — Global Search, History & Debounce/Abort (§176, §192, §222, §241)', () => {
  it('searches across exercises, routines, workouts, foods, recipes, saved meals, and meal plans', async () => {
    const sys = await createTestSystem();
    const { workout } = await startWithSet(sys);
    await sys.training.editWorkout(workout.id, { title: 'Power Bench Push' });
    await sys.training.finish(workout.id);

    await sys.training.createExercise({
      name: 'Power Incline Bench',
      primaryMuscle: 'chest',
      secondaryMuscles: ['triceps'],
      equipment: 'barbell',
      trackingType: 'WEIGHT_REPS',
      instructions: '',
      defaultRestSeconds: 90,
    });
    await sys.routines.create('Power Hypertrophy Routine');

    await sys.db.transaction(async (tx) => {
      await sys.repo.save(
        'user_foods',
        userFoodInput(sys.repo, { name: 'Power Peanut Oatmeal' }),
        tx,
      );
      await sys.repo.save(
        'recipes',
        recipeInput(sys.repo, { name: 'Power Protein Pancakes' }),
        tx,
      );
      await sys.repo.save(
        'saved_meals',
        savedMealInput(sys.repo, { name: 'Power Recovery Bowl' }),
        tx,
      );
      await sys.repo.save(
        'meal_plans',
        mealPlanInput(sys.repo, { name: 'Power Lean Bulk Plan' }),
        tx,
      );
    });

    const provider = new SqliteGlobalSearchProvider(
      sys.db,
      sys.repo,
      sys.ownerId,
    );
    const groups = await provider.search({ query: 'power' });
    const domains = groups.map((g) => g.domain);

    expect(domains).toEqual(
      expect.arrayContaining([
        'EXERCISES',
        'ROUTINES',
        'WORKOUTS',
        'FOODS',
        'RECIPES',
        'SAVED_MEALS',
        'MEAL_PLANS',
      ]),
    );

    // Also searches built-in internal food catalog without needing custom rows
    const internalGroups = await provider.search({
      query: 'chicken',
      domains: ['FOODS'],
    });
    expect(internalGroups).toHaveLength(1);
    expect(internalGroups[0]?.items.some((i) => i.badge === 'INTERNAL')).toBe(
      true,
    );
  });

  it('persists local-only search_history with deduplication, maxEntries cap, and zero sync_queue writes', async () => {
    const sys = await createTestSystem();
    const beforeSync = await sys.db.first<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM sync_queue',
    );

    await recordSearchHistory(sys.db, sys.ownerId, {
      scope: 'FOOD',
      query: 'Poulet grillé',
      nowIso: '2026-09-05T10:00:00.000Z',
      maxEntries: 2,
    });
    await recordSearchHistory(sys.db, sys.ownerId, {
      scope: 'FOOD',
      query: 'Avoine',
      nowIso: '2026-09-05T10:05:00.000Z',
      maxEntries: 2,
    });
    // Accent/case duplicate updates recency instead of creating a duplicate row
    await recordSearchHistory(sys.db, sys.ownerId, {
      scope: 'FOOD',
      query: 'poulet grille',
      nowIso: '2026-09-05T10:10:00.000Z',
      maxEntries: 2,
    });

    let history = await listSearchHistory(sys.db, sys.ownerId, {
      scope: 'FOOD',
    });
    expect(history).toHaveLength(2);
    expect(history[0]?.query).toBe('poulet grille');
    expect(history[1]?.query).toBe('Avoine');

    // Adding a 3rd distinct query evicts the oldest entry (maxEntries = 2)
    await recordSearchHistory(sys.db, sys.ownerId, {
      scope: 'FOOD',
      query: 'Riz basmati',
      nowIso: '2026-09-05T10:15:00.000Z',
      maxEntries: 2,
    });
    history = await listSearchHistory(sys.db, sys.ownerId, { scope: 'FOOD' });
    expect(history.map((h) => h.normalized_query)).toEqual([
      'riz basmati',
      'poulet grille',
    ]);

    const afterSync = await sys.db.first<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM sync_queue',
    );
    expect(afterSync?.cnt).toBe(beforeSync?.cnt);

    const cleared = await clearSearchHistory(sys.db, sys.ownerId, 'FOOD');
    expect(cleared).toBe(2);
    expect(
      await listSearchHistory(sys.db, sys.ownerId, { scope: 'FOOD' }),
    ).toHaveLength(0);
  });

  it('debounces rapid queries and aborts superseded in-flight requests via AbortController (§222)', async () => {
    vi.useFakeTimers();
    const observedSignals: { query: string; signal: AbortSignal }[] = [];
    const resolvers: Record<string, (value: string) => void> = {};

    const debounced = createDebouncedAbortableSearch<string, string>(
      (query, signal) => {
        observedSignals.push({ query, signal });
        return new Promise<string>((resolve) => {
          resolvers[query] = resolve;
        });
      },
      200,
    );

    // Rapid typing during debounce window: first call aborted before invoking fn
    const p1 = debounced.search('ben');
    vi.advanceTimersByTime(100);
    const p2 = debounced.search('bench');
    vi.advanceTimersByTime(200);

    expect(observedSignals.map((s) => s.query)).toEqual(['bench']);
    expect((await p1).aborted).toBe(true);
    expect(observedSignals[0]?.signal.aborted).toBe(false);

    // Supersede in-flight 'bench' with 'bench press'
    const p3 = debounced.search('bench press');
    expect(observedSignals[0]?.signal.aborted).toBe(true);
    expect((await p2).aborted).toBe(true);

    vi.advanceTimersByTime(200);
    expect(observedSignals.map((s) => s.query)).toEqual([
      'bench',
      'bench press',
    ]);

    resolvers['bench press']?.('RESULT:bench press');
    const finalOutcome = await p3;
    expect(finalOutcome).toEqual({
      status: 'COMPLETED',
      aborted: false,
      data: 'RESULT:bench press',
    });
  });
});

describe('Wave 8 Platform UX — Analytics Telemetry & Error Tracker (§195–§196)', () => {
  it('recursively scrubs PII, secrets, diary entries, medication, side effects, and body weight', () => {
    const scrubbed = scrubTelemetryPayload({
      screen: 'diary',
      count: 3,
      email: 'alice@example.com',
      password: 'super-secret-password',
      token: 'tok_live_12345',
      note: 'Felt bloated after lunch',
      foodNotes: 'Extra olive oil',
      diaryEntries: [{ name: 'Chicken' }],
      medication: 'Semaglutide 0.5mg',
      sideEffects: ['nausea'],
      weightKg: 78.5,
      bodyMetrics: { waistCm: 84 },
      nested: {
        safeKey: 'ok',
        accessToken: 'abc',
        body_weight: 78.5,
        message: 'Contact alice@example.com with Bearer secret_token_value',
      },
    });

    expect(scrubbed).toEqual({
      screen: 'diary',
      count: 3,
      nested: {
        safeKey: 'ok',
        message: 'Contact [REDACTED_EMAIL] with Bearer [REDACTED_TOKEN]',
      },
    });
  });

  it('tracks all 11 ANALYTICS_EVENTS only when GDPR ANALYTICS consent is granted and scrubs payloads', async () => {
    const sys = await createTestSystem();
    const sent: TrackedAnalyticsEvent[] = [];
    const analytics = new AnalyticsService({
      db: sys.db,
      ownerId: sys.ownerId,
      sink: { send: (ev) => void sent.push(ev) },
      now: () => sys.clock.value,
    });

    // Without consent: silently drops
    const blocked = await analytics.track('WORKOUT_STARTED', {
      routineCount: 2,
      email: 'user@example.com',
    });
    expect(blocked.tracked).toBe(false);
    expect(blocked.reason).toBe('CONSENT_REQUIRED');
    expect(sent).toHaveLength(0);

    // Grant ANALYTICS consent in SQLite consent_records
    await sys.db.transaction(async (tx) => {
      await sys.repo.save(
        'consent_records',
        consentRecordInput(sys.repo, {
          consentType: 'ANALYTICS',
          granted: true,
          grantedAt: '2026-09-05T12:00:00.000Z',
          revokedAt: null,
        }),
        tx,
      );
    });

    expect(ANALYTICS_EVENTS).toHaveLength(11);
    for (const eventName of ANALYTICS_EVENTS) {
      const res = await analytics.track(eventName, {
        source: 'mobile',
        email: 'private@example.com',
        weightKg: 82,
        diaryEntries: ['oats'],
      });
      expect(res.tracked).toBe(true);
    }

    expect(sent).toHaveLength(11);
    for (const ev of sent) {
      expect(ev.properties).toEqual({ source: 'mobile' });
    }

    // Revoke ANALYTICS consent -> drops again
    await sys.db.transaction(async (tx) => {
      await sys.repo.save(
        'consent_records',
        consentRecordInput(sys.repo, {
          consentType: 'ANALYTICS',
          granted: false,
          grantedAt: '2026-09-05T13:00:00.000Z',
          revokedAt: '2026-09-05T13:00:00.000Z',
        }),
        tx,
      );
    });

    const afterRevoke = await analytics.track('DATA_EXPORTED', {
      format: 'json',
    });
    expect(afterRevoke.tracked).toBe(false);
    expect(sent).toHaveLength(11);
  });

  it('ErrorTracker reports CONFIG_REQUIRED without DSN/transport and scrubs sensitive payloads when configured', async () => {
    const unconfigured = new ErrorTracker();
    expect(unconfigured.getStatus().status).toBe('CONFIG_REQUIRED');
    const unconfResult = await unconfigured.captureException(
      new Error('Sync failed for user@example.com'),
      { diaryEntries: ['secret meal'], feature: 'sync' },
    );
    expect(unconfResult.captured).toBe(false);
    expect(unconfResult.status).toBe('CONFIG_REQUIRED');
    expect(unconfResult.scrubbedEvent.context).toEqual({ feature: 'sync' });
    expect(unconfResult.scrubbedEvent.message).toBe(
      'Sync failed for [REDACTED_EMAIL]',
    );

    const capturedEvents: ErrorTrackerEvent[] = [];
    const configured = new ErrorTracker({
      dsn: 'https://key@sentry.example.invalid/1',
      transport: { send: (ev) => void capturedEvents.push(ev) },
      environment: 'test',
    });
    expect(configured.getStatus().status).toBe('READY');

    const sentRes = await configured.captureMessage(
      'Failed to save diary for alice@example.com',
      'error',
      {
        scope: 'diary',
        medication: 'GLP-1',
        foodNotes: 'private note',
        token: 'secret-token',
      },
    );
    expect(sentRes.captured).toBe(true);
    expect(sentRes.status).toBe('SENT');
    expect(capturedEvents).toHaveLength(1);
    expect(capturedEvents[0]?.context).toEqual({ scope: 'diary' });
    expect(capturedEvents[0]?.message).not.toContain('alice@example.com');
  });
});

describe('Wave 8 Platform UX — Background Jobs & Notification Scheduling Facade (§232, §197)', () => {
  it('enqueues and executes all 6 BACKGROUND_JOB_TYPES, tracking attempts, COMPLETED and FAILED states', async () => {
    const sys = await createTestSystem();

    // Seed an expired temp AI image and expired food cache entry for purge jobs
    await registerTempAiImage(sys.db, sys.ownerId, {
      localUri: 'file:///tmp/expired-scan.jpg',
      mimeType: 'image/jpeg',
      byteSize: 4096,
      ttlMinutes: 1,
      nowIso: '2026-09-05T10:00:00.000Z',
    });
    await upsertFoodCache(sys.db, canonicalFoodInput(), {
      now: '2026-09-05T10:00:00.000Z',
      expiresAt: '2026-09-05T11:00:00.000Z',
    });

    const syncCountBefore = await sys.db.first<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM sync_queue',
    );

    for (const jobType of BACKGROUND_JOB_TYPES) {
      await enqueueBackgroundJob(sys.db, sys.ownerId, {
        jobType,
        scheduledAt: '2026-09-05T11:30:00.000Z',
      });
    }

    const syncCountAfterEnqueue = await sys.db.first<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM sync_queue',
    );
    expect(syncCountAfterEnqueue?.cnt).toBe(syncCountBefore?.cnt);

    const runResult = await runPendingBackgroundJobs(
      sys.db,
      sys.repo,
      sys.ownerId,
      {},
      { nowIso: '2026-09-05T12:00:00.000Z' },
    );

    expect(runResult.processed).toBe(6);
    expect(runResult.succeeded).toBe(6);
    expect(runResult.failed).toBe(0);
    expect(runResult.results.every((r) => r.outcome === 'SUCCEEDED')).toBe(
      true,
    );

    const completedJobs = await listBackgroundJobs(sys.db, sys.ownerId, {
      status: 'COMPLETED',
    });
    expect(completedJobs).toHaveLength(6);
    expect(completedJobs.every((j) => j.attempts === 1)).toBe(true);

    // Test failure tracking & retry counter
    const failingJob = await enqueueBackgroundJob(sys.db, sys.ownerId, {
      jobType: 'SYNC_HEALTH_INTEGRATIONS',
      scheduledAt: '2026-09-05T12:00:00.000Z',
    });

    const failedRun = await runPendingBackgroundJobs(
      sys.db,
      sys.repo,
      sys.ownerId,
      {
        SYNC_HEALTH_INTEGRATIONS: async () => {
          throw new DomainError('INTEGRATION_UNAVAILABLE');
        },
      },
      { nowIso: '2026-09-05T12:05:00.000Z' },
    );
    expect(failedRun.failed).toBe(1);
    expect(failedRun.results[0]).toMatchObject({
      jobId: failingJob.id,
      outcome: 'FAILED',
      status: 'FAILED',
      attempts: 1,
      lastError: 'INTEGRATION_UNAVAILABLE',
    });

    // Retry succeeds on attempt 2
    const retryRun = await runPendingBackgroundJobs(
      sys.db,
      sys.repo,
      sys.ownerId,
      {
        SYNC_HEALTH_INTEGRATIONS: async () => ({ synced: 1 }),
      },
      { nowIso: '2026-09-05T12:10:00.000Z', includeFailedRetry: true },
    );
    expect(retryRun.succeeded).toBe(1);
    expect(retryRun.results[0]?.attempts).toBe(2);
    expect(retryRun.results[0]?.outcome).toBe('SUCCEEDED');
  });

  it('NotificationSchedulingFacade unifies Rest Timer, Logging Reminders, and optional Medication Reminders', async () => {
    const sys = await createTestSystem();
    await sys.restTimer.notifications(true);
    await saveLoggingReminderPrefs(sys.db, sys.ownerId, {
      enabled: true,
      breakfastTime: '08:00',
      dinnerTime: '19:30',
    });

    const facade = new NotificationSchedulingFacade({
      db: sys.db,
      repo: sys.repo,
      ownerId: sys.ownerId,
      restNotifications: sys.restNotifications,
    });

    const overview = await facade.getOverview('en');
    expect(overview.channels.map((c) => c.channel)).toEqual([
      'REST_TIMER',
      'LOGGING_REMINDERS',
      'MEDICATION_REMINDERS',
    ]);
    expect(overview.totalEnabledChannels).toBe(2);
    expect(overview.totalPlannedReminders).toBe(2);
    expect(overview.hasAnyActive).toBe(true);
    const medChannel = overview.channels.find(
      (c) => c.channel === 'MEDICATION_REMINDERS',
    );
    expect(medChannel?.enabled).toBe(false);
    expect(medChannel?.isSensitiveHealth).toBe(true);
  });
});

describe('Wave 8 Platform UX — Personalization, Allergens, Share Cards, Deep Links & Seed (§191, §235–§240, §245)', () => {
  it('persists home_preferences and tracks dismissed feature discovery tips', async () => {
    const sys = await createTestSystem();

    const defaults = await getHomePreferences(sys.db, sys.repo, sys.ownerId);
    expect(defaults.cardOrder).toEqual([...HOME_CARD_IDS]);
    expect(defaults.hiddenCards).toEqual([]);

    const saved = await saveHomePreferences(sys.db, sys.repo, sys.ownerId, {
      cardOrder: ['NUTRITION', 'TRAINING', 'HYDRATION'],
      hiddenCards: ['FASTING'],
      compactMode: true,
    });
    expect(saved.cardOrder.slice(0, 3)).toEqual([
      'NUTRITION',
      'TRAINING',
      'HYDRATION',
    ]);
    expect(saved.cardOrder).toHaveLength(HOME_CARD_IDS.length);
    expect(saved.hiddenCards).toEqual(['FASTING']);
    expect(saved.compactMode).toBe(true);

    const afterDismiss = await dismissFeatureDiscoveryTip(
      sys.db,
      sys.repo,
      sys.ownerId,
      'global_search',
    );
    expect(afterDismiss.revision).toBe(saved.revision + 1);
    const pendingTips = getPendingFeatureDiscoveryTips(afterDismiss, 'fr');
    expect(pendingTips.some((tip) => tip.id === 'global_search')).toBe(false);
    expect(pendingTips.length).toBeGreaterThan(0);
  });

  it('evaluates allergen warnings with FR/EN synonyms and ALWAYS returns mandatory non-guarantee disclaimer (§191)', () => {
    const warningEn = evaluateAllergenWarnings(
      ['Lait', 'Arachides'],
      ['dairy', 'peanuts'],
      'en',
    );
    expect(warningEn.hasWarning).toBe(true);
    expect(warningEn.matchedAllergens).toEqual(['dairy', 'peanuts']);
    expect(warningEn.disclaimer).toBe(ALLERGEN_DISCLAIMER_EN);

    const safeFr = evaluateAllergenWarnings(['soy'], ['gluten'], 'fr');
    expect(safeFr.hasWarning).toBe(false);
    expect(safeFr.matchedAllergens).toEqual([]);
    expect(safeFr.disclaimer).toBe(ALLERGEN_DISCLAIMER_FR);
  });

  it('Share Cards strictly exclude body weight and calories unless explicitly opted in (§239)', () => {
    const defaultCard = buildShareCard({
      kind: 'WORKOUT',
      title: 'Upper Body <Push> & Pull',
      durationMinutes: 55,
      totalSets: 18,
      totalVolumeKg: 6420,
      bodyWeightKg: 78.4,
      caloriesKcal: 2350,
      locale: 'en',
    });

    expect(defaultCard.includedWeightKg).toBeNull();
    expect(defaultCard.includedCaloriesKcal).toBeNull();
    expect(defaultCard.stats.some((s) => s.key === 'body_weight')).toBe(false);
    expect(defaultCard.stats.some((s) => s.key === 'calories')).toBe(false);

    const defaultSvg = renderShareCardSvg(defaultCard);
    expect(defaultSvg).toContain('<svg');
    expect(defaultSvg).toContain('<title>Cime</title>');
    expect(defaultSvg).toContain('font-family="DM Sans, sans-serif"');
    expect(defaultSvg).toContain('font-family="Manrope, sans-serif"');
    expect(defaultSvg).toContain('Upper Body &lt;Push&gt; &amp; Pull');
    expect(defaultSvg).not.toContain('78.4');
    expect(defaultSvg).not.toContain('2350');

    const optedInCard = buildShareCard({
      kind: 'WORKOUT',
      title: 'Upper Body Push',
      durationMinutes: 55,
      bodyWeightKg: 78.4,
      caloriesKcal: 2350,
      includeWeight: true,
      includeCalories: true,
      locale: 'en',
    });

    expect(optedInCard.includedWeightKg).toBe(78.4);
    expect(optedInCard.includedCaloriesKcal).toBe(2350);
    const optedInSvg = renderShareCardSvg(optedInCard);
    expect(optedInSvg).toContain('78.4 kg');
    expect(optedInSvg).toContain('2350 kcal');

    // P2-15: Cime Light & Dark theme support + clean PNG/SVG share filenames
    const lightSvg = renderShareCardSvg(defaultCard, 'light');
    expect(lightSvg).toContain(`fill="${palettes.light.background}"`);
    expect(lightSvg).toContain(`fill="${palettes.light.primary}"`);
    expect(lightSvg).toContain('data-theme="light"');
    expect(lightSvg).toContain('fill="#061A2A" fill-rule="evenodd"');

    const darkSvg = renderShareCardSvg(defaultCard, 'dark');
    expect(darkSvg).toContain(`fill="${palettes.dark.background}"`);
    expect(darkSvg).toContain(`fill="${palettes.dark.primary}"`);
    expect(darkSvg).toContain('data-theme="dark"');
    expect(darkSvg).toContain('fill="#FFFFFF" fill-rule="evenodd"');
    expect(darkSvg).toContain('id="g-left"');

    // Respects active Cime theme from preferences when themeMode is omitted
    const prevTheme = usePreferences.getState().theme;
    try {
      usePreferences.setState({ theme: 'dark' });
      const activeDarkSvg = renderShareCardSvg(defaultCard);
      expect(activeDarkSvg).toContain(`fill="${palettes.dark.background}"`);
      expect(activeDarkSvg).toContain('data-theme="dark"');
    } finally {
      usePreferences.setState({ theme: prevTheme });
    }

    expect(
      buildShareCardFileName(defaultCard, 'png', 'dark', 1700000000000),
    ).toBe('cime-workout-upper-body-push-pull-dark-1700000000000.png');
    expect(typeof prepareShareCardImageAsset).toBe('function');
  });

  it('parses and builds deep links across all 6 routes and rejects invalid URLs with INVALID_DEEP_LINK (§240)', () => {
    expect(DEEP_LINK_ROUTES).toHaveLength(6);

    for (const route of DEEP_LINK_ROUTES) {
      const customUrl = buildDeepLink(route, { tab: 'main' });
      expect(customUrl).toBe(`gymtrack://${route}?tab=main`);
      const parsedCustom = parseDeepLink(customUrl);
      expect(parsedCustom.route).toBe(route);
      expect(parsedCustom.scheme).toBe('gymtrack');
      expect(parsedCustom.params).toEqual({ tab: 'main' });

      const universalUrl = buildDeepLink(
        route,
        { date: '2026-09-05' },
        { universal: true, entityId: 'item-42' },
      );
      expect(universalUrl).toBe(
        `https://gymtrack.app/${route}/item-42?date=2026-09-05`,
      );
      const parsedUniversal = parseDeepLink(universalUrl);
      expect(parsedUniversal.route).toBe(route);
      expect(parsedUniversal.scheme).toBe('https');
      expect(parsedUniversal.entityId).toBe('item-42');
      expect(parsedUniversal.params).toEqual({ date: '2026-09-05' });
    }

    const invalidUrls = [
      '',
      'not-a-url',
      'gymtrack://unknown-route',
      'https://evil.example.com/today',
      'http://gymtrack.app/today',
      'javascript:alert(1)',
      'gymtrack://workout/a/b/c',
    ];
    for (const bad of invalidUrls) {
      let caught: unknown;
      try {
        parseDeepLink(bad);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(DomainError);
      expect((caught as DomainError).code).toBe('INVALID_DEEP_LINK');
    }
  });

  it('seedDemoWorkspace populates realistic data and is strictly idempotent (§245)', async () => {
    const sys = await createTestSystem();
    const first = await seedDemoWorkspace(
      sys.db,
      sys.repo,
      sys.ownerId,
      '2026-09-05T12:00:00.000Z',
    );

    expect(first.seeded).toBe(true);
    expect(first.alreadySeeded).toBe(false);
    expect(first.counts.exercises).toBeGreaterThanOrEqual(3);
    expect(first.counts.routines).toBe(1);
    expect(first.counts.workouts).toBe(1);
    expect(first.counts.customFoods).toBe(2);
    expect(first.counts.diaryEntries).toBe(2);
    expect(first.counts.waterLogs).toBe(2);
    expect(first.counts.weightEntries).toBe(2);
    expect(first.counts.mealPlans).toBe(1);

    // Running again produces zero duplicates
    const second = await seedDemoWorkspace(
      sys.db,
      sys.repo,
      sys.ownerId,
      '2026-09-05T12:00:00.000Z',
    );
    expect(second.seeded).toBe(false);
    expect(second.alreadySeeded).toBe(true);
    expect(second.counts).toEqual(first.counts);
  });
});
