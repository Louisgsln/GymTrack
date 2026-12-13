import { AuthService, LOCAL_DATABASE_NAME } from './auth';
import { accountEntry } from './accountEntry';
import {
  createDeviceAuthTransport,
  isDeviceSession,
} from '../providers/deviceAuth';
import { createAccountSyncTransport } from '../providers/accountSync';
import {
  createExpoSecureSessionStore,
  createSupabaseAuthTransport,
} from '../providers/supabaseAuth';
import { DomainError, reportError } from '../utils/errors';
import { RestTimerService } from './restTimer';
import {
  RestNotifications,
  type RestNotificationAdapter,
} from './restNotifications';
import { usePreferences, type Preferences } from '../store/preferences';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import { getLocales } from 'expo-localization';
import { z } from 'zod';
import { expoDatabase } from '../database/expo';
import { migrate } from '../database/migrations';
import { EntityRepository } from '../repositories/entities';
import { TrainingService } from './training';
import { NutritionService } from './nutrition';
import { createNutritionCoreServices } from './nutritionCore';
import { createNutritionAdvancedServices } from './nutritionAdvanced';
import { createHealthProgressServices } from './healthProgress';
import { GarminSync, supportsPersonalGarmin } from './garminSync';
import { PhoneStepSync } from './phoneStepSync';
import { phoneHealthPlatform } from '../providers/phoneHealthModule';
import { createAuthSyncServices } from './authSync';
import { createPlanningPhotosServices } from './planningPhotos';
import { createAiSmartHealthServices } from './aiSmartHealth';
import { createSocialServices } from './social';
import { createEcosystemPlatformServices } from './ecosystemPlatform';
import { SettingsService } from './settings';
import { RoutineService } from './routines';
import { RoutineSharingService } from './routineSharing';
import { WorkoutTemplateService } from './workoutTemplates';
import { SupersetService } from './supersets';
import { RoutineFolderService } from './routineFolders';
import { ProgramService } from './programs';
import { WorkoutSharingService } from './workoutSharing';
import { WorkoutMediaService, ExerciseMediaService } from './workoutMedia';
import {
  WriteQueue,
  type Database,
  type SqlConnection,
} from '../database/connection';
import {
  eraseOwnerMedia,
  expoMediaFiles,
  expoExerciseMediaFiles,
  expoMediaPicker,
} from '../features/media/native';
import {
  expoProgressPhotoFileStore,
  expoProgressPhotoPicker,
} from '../features/progress/photoNative';
import { WarmupCalculatorService } from './warmupCalculator';
import { WorkoutSummaryService } from './workoutSummary';

const REST_RELEVANT_WRITE_RE =
  /\b(?:into|update|from)\s+(?:main\.)?["`[]?(workouts|local_settings)["`\]]?\b/i;

export function isRestRelevantSql(sql: string): boolean {
  return REST_RELEVANT_WRITE_RE.test(sql);
}

/** Notify rest-notification reconciliation only when committed writes touch workouts or local_settings. */
export function observeRestRelevantDatabase(source: Database) {
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) {
      try {
        listener();
      } catch (error) {
        reportError('database-observer', error);
      }
    }
  };
  const db: Database = {
    ...source,
    run: async (sql, params) => {
      await source.run(sql, params);
      if (isRestRelevantSql(sql)) notify();
    },
    exec: async (sql) => {
      await source.exec(sql);
      if (isRestRelevantSql(sql)) notify();
    },
    transaction: async (work) => {
      let relevant = false;
      const result = await source.transaction((tx) => {
        const observed: SqlConnection = {
          ...tx,
          run: async (sql, params) => {
            await tx.run(sql, params);
            if (isRestRelevantSql(sql)) relevant = true;
          },
          exec: async (sql) => {
            await tx.exec(sql);
            if (isRestRelevantSql(sql)) relevant = true;
          },
        };
        return work(observed);
      });
      if (relevant) notify();
      return result;
    },
  };
  return {
    db,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

let restNotificationsNativePromise: Promise<
  typeof import('../features/training/restNotificationsNative')
> | null = null;

function loadRestNotificationsNative() {
  restNotificationsNativePromise ??=
    import('../features/training/restNotificationsNative').catch(
      (error: unknown) => {
        restNotificationsNativePromise = null;
        throw error;
      },
    );
  return restNotificationsNativePromise;
}

const lazyExpoRestNotifications: RestNotificationAdapter = {
  permission: async (request) =>
    (await loadRestNotificationsNative()).expoRestNotifications.permission(
      request,
    ),
  scheduled: async () =>
    (await loadRestNotificationsNative()).expoRestNotifications.scheduled(),
  schedule: async (notification) =>
    (await loadRestNotificationsNative()).expoRestNotifications.schedule(
      notification,
    ),
  cancel: async (id) =>
    (await loadRestNotificationsNative()).expoRestNotifications.cancel(id),
};

export interface DeferredTaskSpec {
  label: string;
  run: () => Promise<unknown>;
}

/**
 * Runs non-critical post-boot recovery/purge tasks after the first rendered frame
 * (RN 0.88 removed `InteractionManager`, so we defer past the first frame via
 * `requestAnimationFrame` + `setTimeout(0)`), cancellable on account switch/close.
 */
export function scheduleDeferredBootstrapTasks(
  tasks: readonly DeferredTaskSpec[],
  options?: { defer?: boolean },
): { ready: Promise<void>; cancel: () => void } {
  let cancelled = false;
  let rafId: number | null = null;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let resolveReady!: () => void;
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });

  const execute = async () => {
    try {
      for (const task of tasks) {
        if (cancelled) break;
        try {
          await task.run();
        } catch (error) {
          if (!cancelled) {
            reportError(task.label, error);
          }
        }
      }
    } finally {
      resolveReady();
    }
  };

  if (options?.defer === false) {
    void execute();
  } else {
    const startAfterFrame = () => {
      rafId = null;
      if (cancelled) {
        resolveReady();
        return;
      }
      timerId = setTimeout(() => {
        timerId = null;
        if (cancelled) {
          resolveReady();
          return;
        }
        void execute();
      }, 0);
    };

    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(startAfterFrame);
    } else {
      startAfterFrame();
    }
  }

  return {
    ready,
    cancel() {
      cancelled = true;
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      resolveReady();
    },
  };
}

export interface BootstrapOptions {
  initialLocale?: 'fr' | 'en';
  /** Set `false` in deterministic tests that need maintenance finished synchronously. */
  deferMaintenance?: boolean;
}

export async function bootstrap(options?: BootstrapOptions) {
  let sqlite: SQLiteDatabase | null = null;
  let writer: SQLiteDatabase | null = null;
  let deferred: { ready: Promise<void>; cancel: () => void } | null = null;
  try {
    // 1. Read SecureStore BEFORE opening SQLite so already-authenticated users
    //    open & migrate only their isolated account database (zero double-open).
    const cloud = createSupabaseAuthTransport();
    // Never claim a successful registration backed only by volatile memory.
    const noKeychain = async (): Promise<never> => {
      throw new DomainError('AUTH_UNAVAILABLE');
    };
    const sessionStore = createExpoSecureSessionStore({
      getItem: noKeychain,
      setItem: noKeychain,
      deleteItem: noKeychain,
    });
    const device = createDeviceAuthTransport(sessionStore);
    const transport = cloud.isConfigured() ? cloud : device;
    const preAuth = new AuthService({
      localOwnerId: randomUUID(),
      transport,
      sessionTransport: (session) =>
        isDeviceSession(session) ? device : cloud,
      sessionStore,
    });
    const preIdentity = await preAuth.initialize().catch((error: unknown) => {
      // We cannot choose an owner's database until the keychain is readable.
      // Let Retry re-open the session without deleting it or entering guest mode.
      if (error instanceof DomainError) throw error;
      reportError('session.read', error);
      throw new DomainError('AUTH_UNAVAILABLE');
    });

    let auth: AuthService;
    let identity: Awaited<ReturnType<AuthService['initialize']>>;
    let db: Database;

    if (preIdentity.session) {
      sqlite = await openDatabaseAsync(preIdentity.databaseName, {
        useNewConnection: true,
      });
      writer = await openDatabaseAsync(preIdentity.databaseName, {
        useNewConnection: true,
      });
      db = expoDatabase(sqlite, writer);
      await migrate(db, { account: true });
      auth = preAuth;
      identity = preIdentity;
    } else {
      sqlite = await openDatabaseAsync(LOCAL_DATABASE_NAME, {
        useNewConnection: true,
      });
      writer = await openDatabaseAsync(LOCAL_DATABASE_NAME, {
        useNewConnection: true,
      });
      db = expoDatabase(sqlite, writer);
      await migrate(db);
      const localOwnerId = await db.transaction(async (tx) => {
        const stored = await tx.first<{ value: string }>(
          "SELECT value FROM local_settings WHERE key='local_owner_id'",
        );
        if (stored) return z.uuid().parse(stored.value);
        const id = randomUUID();
        await tx.run(
          "INSERT INTO local_settings(key,value) VALUES ('local_owner_id',?)",
          [id],
        );
        return id;
      });
      auth = new AuthService({
        localOwnerId,
        transport,
        deviceSignIn: device,
        sessionStore,
      });
      identity = auth.getState();
    }

    const ownerId = identity.activeOwnerId;
    const observed = observeRestRelevantDatabase(db);
    db = observed.db;
    const repo = new EntityRepository(db, ownerId, {
      id: randomUUID,
      now: () => new Date().toISOString(),
    });
    const settings = new SettingsService(db);
    const preferences: Preferences = (await settings.load()) ?? {
      ...usePreferences.getInitialState(),
      locale:
        options?.initialLocale ??
        (getLocales()[0]?.languageCode === 'fr' ? 'fr' : 'en'),
    };
    const nutritionCore = createNutritionCoreServices(repo);
    const nutritionAdvanced = createNutritionAdvancedServices(
      repo,
      nutritionCore.catalog,
    );
    const healthProgress = createHealthProgressServices(repo);
    const deviceAccount = isDeviceSession(identity.session);
    const phone = identity.session && phoneHealthPlatform();
    const phoneSteps = phone
      ? new PhoneStepSync(
          repo,
          phone,
          () => auth.getState().session?.accountId === ownerId,
        )
      : undefined;
    const garmin =
      identity.session && supportsPersonalGarmin()
        ? new GarminSync(
            repo,
            sessionStore,
            () => auth.getState().session?.accountId === ownerId,
          )
        : undefined;
    const authSync = createAuthSyncServices(repo, {
      auth,
      authTransport: cloud,
      syncTransport:
        identity.session && !deviceAccount && cloud.isConfigured()
          ? createAccountSyncTransport(auth)
          : null,
    });
    const entryStage = await accountEntry(authSync, settings);
    // Welcome and sign-in only need settings. Keep any legacy guest data
    // available for migration without seeding a second catalogue and outbox.
    if (identity.session) {
      const { installExerciseCatalog } = await import('./exerciseCatalog');
      await installExerciseCatalog(repo);
      await nutritionCore.ensureDefaultMealSlots(preferences.locale);
      await healthProgress.ensureDefaultMeasurementTypes(preferences.locale);
    }
    const mediaQueue = new WriteQueue();
    const workoutMedia = new WorkoutMediaService(
      repo,
      expoMediaFiles,
      expoMediaPicker,
      mediaQueue,
    );
    const exerciseMedia = new ExerciseMediaService(
      repo,
      expoExerciseMediaFiles,
      expoMediaPicker,
      mediaQueue,
    );
    const planningPhotos = createPlanningPhotosServices(repo, {
      photoFileStore: expoProgressPhotoFileStore,
      photoPicker: expoProgressPhotoPicker,
      photoQueue: mediaQueue,
    });
    const aiSmartHealth = createAiSmartHealthServices(
      repo,
      nutritionCore.catalog,
    );
    const social = createSocialServices(repo);
    const restNotifications = new RestNotifications(
      repo,
      lazyExpoRestNotifications,
      () => usePreferences.getState().locale,
    );
    const ecosystemPlatform = createEcosystemPlatformServices(repo, {
      restNotifications,
      eraseOwnerMedia,
    });
    const unsubscribe = observed.subscribe(() => {
      void restNotifications.reconcile();
    });

    // 2. Defer media recovery, temp-image purge & lazy notification handler setup
    //    until after the first interactive render.
    deferred = scheduleDeferredBootstrapTasks(
      [
        {
          label: 'bootstrap-workout-media-recover',
          run: () => workoutMedia.recover(),
        },
        {
          label: 'bootstrap-exercise-media-recover',
          run: () => exerciseMedia.recover(),
        },
        {
          label: 'bootstrap-progress-photos-recover',
          run: () => planningPhotos.progressPhotos.recover(),
        },
        {
          label: 'bootstrap-smart-log-purge',
          run: () => aiSmartHealth.smartLogging.purgeExpiredTempImages(),
        },
        {
          label: 'bootstrap-rest-notifications',
          run: async () => {
            const native = await loadRestNotificationsNative();
            await native.installRestNotificationHandler((id) =>
              restNotifications.shouldPresent(id),
            );
            await restNotifications.reconcile();
          },
        },
      ],
      { defer: options?.deferMaintenance },
    );

    if (options?.deferMaintenance === false) {
      await deferred.ready;
    }

    const activeSqlite = sqlite;
    const activeWriter = writer;
    const activeDeferred = deferred;
    return {
      entryStage,
      maintenanceReady: activeDeferred.ready,
      async close() {
        activeDeferred.cancel();
        unsubscribe();
        await garmin?.dispose();
        await phoneSteps?.dispose();
        await activeWriter?.closeAsync();
        await activeSqlite?.closeAsync();
      },
      restTimer: new RestTimerService(repo),
      restNotifications,
      training: new TrainingService(repo),
      supersets: new SupersetService(repo),
      routineFolders: new RoutineFolderService(repo),
      programs: new ProgramService(repo),
      workoutSharing: new WorkoutSharingService(repo),
      workoutMedia,
      exerciseMedia,
      warmupCalculator: new WarmupCalculatorService(repo),
      workoutSummary: new WorkoutSummaryService(repo),
      nutrition: new NutritionService(repo),
      nutritionCore,
      nutritionAdvanced,
      healthProgress,
      garmin,
      phoneSteps,
      authSync,
      planningPhotos,
      aiSmartHealth,
      social,
      ecosystemPlatform,
      routines: new RoutineService(repo),
      routineSharing: new RoutineSharingService(repo),
      workoutTemplates: new WorkoutTemplateService(repo),
      settings,
      preferences,
    };
  } catch (error) {
    deferred?.cancel();
    await writer?.closeAsync().catch(() => {});
    await sqlite?.closeAsync().catch(() => {});
    throw error;
  }
}
export type Services = Awaited<ReturnType<typeof bootstrap>>;
