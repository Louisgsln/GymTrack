import { AuthService, LOCAL_DATABASE_NAME } from './auth';
import { accountEntry } from './accountEntry';
import {
  createDeviceAuthTransport,
  isDeviceSession,
} from '../providers/deviceAuth';
import { createAccountSyncTransport } from '../providers/accountSync';
import { createSupabaseEdgeMealVisionProvider } from '../providers/supabaseMealVision';
import { createSupabaseSocialDiscoveryProvider } from '../providers/supabaseSocialDiscovery';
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
import {
  loggingReminderPrefix,
  type ReminderNotificationAdapter,
} from './loggingReminders';
import { medicationReminderPrefix } from './medicationTracking';
import { usePreferences, type Preferences } from '../store/preferences';
import {
  deleteDatabaseAsync,
  openDatabaseAsync,
  type SQLiteDatabase,
} from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import { getLocales } from 'expo-localization';
import { z } from 'zod';
import { expoDatabase, type ExpoDatabase } from '../database/expo';
import { migrate } from '../database/migrations';
import {
  DEFAULT_OP_RECEIPT_MAX_AGE_DAYS,
  DEFAULT_OP_RECEIPT_RETAIN_LATEST,
  purgeExpiredOpReceipts,
} from '../database/v20SyncPerfMigration';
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
  type SqlValue,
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
import { consumePendingDatabaseDeletion } from './gdpr';

export {
  DEFAULT_OP_RECEIPT_MAX_AGE_DAYS,
  DEFAULT_OP_RECEIPT_RETAIN_LATEST,
  purgeExpiredOpReceipts,
};

const WORKOUTS_WRITE_RE =
  /\b(?:into|update|from)\s+(?:main\.)?["`[]?workouts["`\]]?\b/i;
const LOCAL_SETTINGS_WRITE_RE =
  /\b(?:into|update|from)\s+(?:main\.)?["`[]?local_settings["`\]]?\b/i;
const SYNC_QUEUE_INSERT_RE =
  /\binsert\s+(?:or\s+\w+\s+)?into\s+(?:main\.)?["`[]?sync_queue["`\]]?\b|\bupdate\s+(?:main\.)?["`[]?sync_queue["`\]]?\s+set\s+payload\s*=/i;

export function isRestRelevantSql(
  sql: string,
  params?: readonly SqlValue[],
): boolean {
  if (WORKOUTS_WRITE_RE.test(sql)) return true;
  if (!LOCAL_SETTINGS_WRITE_RE.test(sql)) return false;
  if (sql.includes('rest-timer:')) return true;
  if (!params || params.length === 0) return true;
  return params.some(
    (param) => typeof param === 'string' && param.startsWith('rest-timer:'),
  );
}

export function isSyncQueueWriteSql(sql: string): boolean {
  return SYNC_QUEUE_INSERT_RE.test(sql);
}

/**
 * Notify rest-notification reconciliation when committed writes touch workouts/local_settings,
 * and notify auto-sync listeners when local mutations enqueue new rows in `sync_queue`.
 */
export function observeRestRelevantDatabase(source: Database) {
  const listeners = new Set<() => void>();
  const syncListeners = new Set<() => void>();
  const notify = (targets: ReadonlySet<() => void>, channel: string) => {
    for (const listener of targets) {
      try {
        listener();
      } catch (error) {
        reportError(channel, error);
      }
    }
  };
  const db: Database = {
    ...source,
    run: async (sql, params) => {
      await source.run(sql, params);
      if (isRestRelevantSql(sql, params))
        notify(listeners, 'database-observer');
      if (isSyncQueueWriteSql(sql))
        notify(syncListeners, 'database-sync-observer');
    },
    exec: async (sql) => {
      await source.exec(sql);
      if (isRestRelevantSql(sql)) notify(listeners, 'database-observer');
      if (isSyncQueueWriteSql(sql))
        notify(syncListeners, 'database-sync-observer');
    },
    transaction: async (work) => {
      let relevant = false;
      let syncWrite = false;
      const result = await source.transaction((tx) => {
        const observed: SqlConnection = {
          ...tx,
          run: async (sql, params) => {
            await tx.run(sql, params);
            if (isRestRelevantSql(sql, params)) relevant = true;
            if (isSyncQueueWriteSql(sql)) syncWrite = true;
          },
          exec: async (sql) => {
            await tx.exec(sql);
            if (isRestRelevantSql(sql)) relevant = true;
            if (isSyncQueueWriteSql(sql)) syncWrite = true;
          },
        };
        return work(observed);
      });
      if (relevant) notify(listeners, 'database-observer');
      if (syncWrite) notify(syncListeners, 'database-sync-observer');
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
    subscribeSyncWrites(listener: () => void) {
      syncListeners.add(listener);
      return () => {
        syncListeners.delete(listener);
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

const EXERCISE_CATALOG_FAST_PATH_COUNT = 924;
const EXERCISE_CATALOG_FAST_PATH_VERSION = `v1:${EXERCISE_CATALOG_FAST_PATH_COUNT}`;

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

const lazyExpoReminderNotifications: ReminderNotificationAdapter = {
  getPermissionStatus: async (request) => {
    const native = await loadRestNotificationsNative();
    return native.expoReminderNotifications
      ? native.expoReminderNotifications.getPermissionStatus(request)
      : 'unavailable';
  },
  scheduleDailyReminder: async (reminder) => {
    const native = await loadRestNotificationsNative();
    await native.expoReminderNotifications?.scheduleDailyReminder(reminder);
  },
  cancelAllReminders: async (prefix) => {
    const native = await loadRestNotificationsNative();
    await native.expoReminderNotifications?.cancelAllReminders(prefix);
  },
};

/**
 * Native temporary AI meal-scan image file cleaner (§P1-12, §179).
 * Lazily loads `expo-file-system` so Node/Vitest environments stay decoupled.
 */
export async function deleteNativeTempImageFile(
  localUri: string,
): Promise<void> {
  if (!/^(file|content):\/\//.test(localUri)) return;
  const { File } = await import('expo-file-system');
  const file = new File(localUri);
  if (file.exists) {
    await Promise.resolve(file.delete());
  }
}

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
): { ready: Promise<void>; cancel: () => Promise<void> } {
  let cancelled = false;
  let started = false;
  let rafId: number | null = null;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let resolveReady!: () => void;
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });

  const execute = async () => {
    started = true;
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
      if (!started) {
        resolveReady();
      }
      return ready;
    },
  };
}

export interface BootstrapOptions {
  initialLocale?: 'fr' | 'en';
  /** Set `false` in deterministic tests that need maintenance finished synchronously. */
  deferMaintenance?: boolean;
  /**
   * When `true` on an authenticated cloud session, pull existing cloud defaults/data
   * before seeding local defaults so a fresh second device adopts remote rows first.
   */
  pullBeforeSeed?: boolean;
}

export async function bootstrap(options?: BootstrapOptions) {
  const opened: {
    sqlite: SQLiteDatabase | null;
    writer: SQLiteDatabase | null;
  } = {
    sqlite: null,
    writer: null,
  };
  let rawDb: ExpoDatabase | null = null;
  let deferred: { ready: Promise<void>; cancel: () => Promise<void> } | null =
    null;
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
      deviceSignIn: device,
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

    const targetDbName = preIdentity.session
      ? preIdentity.databaseName
      : LOCAL_DATABASE_NAME;
    const [readerConn, writerConn] = await Promise.all([
      openDatabaseAsync(targetDbName, { useNewConnection: true }).then(
        (conn) => {
          opened.sqlite = conn;
          return conn;
        },
      ),
      openDatabaseAsync(targetDbName, { useNewConnection: true }).then(
        (conn) => {
          opened.writer = conn;
          return conn;
        },
      ),
    ]);
    rawDb = expoDatabase(readerConn, writerConn);
    db = rawDb;

    if (preIdentity.session) {
      await migrate(db, { account: true });
      auth = preAuth;
      identity = preIdentity;
    } else {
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
        sessionTransport: (session) =>
          isDeviceSession(session) ? device : cloud,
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
    const healthProgress = createHealthProgressServices(repo, {
      reminderAdapter: lazyExpoReminderNotifications,
    });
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
    let cachedBootstrapProfile:
      Awaited<ReturnType<typeof authSync.getUserProfile>> | undefined;
    const readBootstrapProfile = async () => {
      if (cachedBootstrapProfile === undefined) {
        cachedBootstrapProfile = await authSync.getUserProfile();
      }
      return cachedBootstrapProfile;
    };
    const entryStage = await accountEntry(
      {
        auth: authSync.auth,
        ownerId: authSync.ownerId,
        getUserProfile: readBootstrapProfile,
      },
      settings,
    );
    // Welcome and sign-in only need settings. Keep any legacy guest data
    // available for migration without seeding a second catalogue and outbox.
    if (identity.session) {
      if (options?.pullBeforeSeed && authSync.isCloudConfigured()) {
        try {
          await authSync.pullInitialAccountData();
          cachedBootstrapProfile = undefined;
        } catch (error) {
          reportError('bootstrap-initial-pull', error);
        }
      }
      const catalogStatus = await db.first<{
        version: string | null;
        count: number;
      }>(
        `SELECT
           (SELECT value FROM local_settings WHERE key = ?) AS version,
           (SELECT COUNT(*) FROM exercises WHERE owner_id = ? AND json_extract(payload, '$.source') = 'GYMTRACK') AS count`,
        [`exercise_catalog:${ownerId}:version`, ownerId],
      );
      if (
        catalogStatus?.version !== EXERCISE_CATALOG_FAST_PATH_VERSION ||
        Number(catalogStatus.count) < EXERCISE_CATALOG_FAST_PATH_COUNT
      ) {
        const { installExerciseCatalog } = await import('./exerciseCatalog');
        await installExerciseCatalog(repo);
      }
      await Promise.all([
        nutritionCore.ensureDefaultMealSlots(preferences.locale),
        healthProgress.ensureDefaultMeasurementTypes(preferences.locale),
      ]);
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
      {
        mealVisionProvider:
          identity.session && !deviceAccount && cloud.isConfigured()
            ? createSupabaseEdgeMealVisionProvider(auth)
            : undefined,
        tempImageFileCleaner: deleteNativeTempImageFile,
        medicationReminderAdapter: lazyExpoReminderNotifications,
      },
    );
    const social = createSocialServices(repo, {
      remoteDiscovery:
        identity.session && !deviceAccount && cloud.isConfigured()
          ? createSupabaseSocialDiscoveryProvider(auth)
          : null,
    });
    const unsubscribeNotifications = social.notifications.wireEventBus(
      healthProgress.eventBus,
    );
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
          label: 'bootstrap-op-receipts-purge',
          run: () => purgeExpiredOpReceipts(db, ownerId),
        },
        {
          label: 'bootstrap-rest-notifications',
          run: async () => {
            const native = await loadRestNotificationsNative();
            await native.installRestNotificationHandler(async (id) => {
              if (
                id.startsWith(loggingReminderPrefix) ||
                id.startsWith(medicationReminderPrefix)
              ) {
                return true;
              }
              return restNotifications.shouldPresent(id);
            });
            await restNotifications.reconcile();
          },
        },
      ],
      { defer: options?.deferMaintenance },
    );

    if (options?.deferMaintenance === false) {
      await deferred.ready;
    }

    const activeSqlite = opened.sqlite;
    const activeWriter = opened.writer;
    const activeRawDb = rawDb;
    const activeDeferred = deferred;
    return {
      entryStage,
      maintenanceReady: activeDeferred.ready,
      subscribeSyncWrites: observed.subscribeSyncWrites,
      async close() {
        unsubscribe();
        unsubscribeNotifications();
        await activeDeferred.cancel().catch(() => {});
        await garmin
          ?.dispose()
          .catch((error: unknown) => reportError('dispose-garmin', error));
        await phoneSteps
          ?.dispose()
          .catch((error: unknown) => reportError('dispose-phone-steps', error));
        await mediaQueue.run(async () => undefined).catch(() => {});
        await activeRawDb.drain().catch(() => {});
        await activeWriter
          ?.closeAsync()
          .catch((error: unknown) => reportError('close-writer-db', error));
        await activeSqlite
          ?.closeAsync()
          .catch((error: unknown) => reportError('close-reader-db', error));
        if (
          identity.session &&
          consumePendingDatabaseDeletion(ownerId) &&
          typeof deleteDatabaseAsync === 'function'
        ) {
          await deleteDatabaseAsync(identity.databaseName).catch(
            (error: unknown) => reportError('delete-account-db', error),
          );
        }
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
      deviceAuthTransport: device,
      planningPhotos,
      aiSmartHealth,
      social,
      ecosystemPlatform,
      routines: new RoutineService(repo),
      routineSharing: new RoutineSharingService(repo),
      workoutTemplates: new WorkoutTemplateService(repo),
      settings,
      preferences,
      trainingInterest: identity.session
        ? ((await readBootstrapProfile())?.trainingInterest ?? 'both')
        : ('both' as const),
    };
  } catch (error) {
    await deferred?.cancel().catch(() => {});
    await rawDb?.drain().catch(() => {});
    await opened.writer?.closeAsync().catch(() => {});
    await opened.sqlite?.closeAsync().catch(() => {});
    throw error;
  }
}
export type Services = Awaited<ReturnType<typeof bootstrap>>;
