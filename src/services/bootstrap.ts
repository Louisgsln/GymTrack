import { AuthService } from './auth';
import { createAccountSyncTransport } from '../providers/accountSync';
import {
  createExpoSecureSessionStore,
  createSupabaseAuthTransport,
} from '../providers/supabaseAuth';
import { reportError } from '../utils/errors';
import { installExerciseCatalog } from './exerciseCatalog';
import { RestTimerService } from './restTimer';
import { RestNotifications } from './restNotifications';
import {
  expoRestNotifications,
  installRestNotificationHandler,
} from '../features/training/restNotificationsNative';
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
import { PlateCalculatorService } from './plateCalculator';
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

export async function bootstrap() {
  let sqlite = await openDatabaseAsync('gymtrack.db', {
    useNewConnection: true,
  });
  let writer: SQLiteDatabase | null = null;
  try {
    writer = await openDatabaseAsync('gymtrack.db', { useNewConnection: true });
    let db = expoDatabase(sqlite, writer);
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
      await tx.run(
        "INSERT OR IGNORE INTO local_settings(key,value) VALUES ('entry_choice','new')",
      );
      return id;
    });
    const auth = new AuthService({
      localOwnerId,
      transport: createSupabaseAuthTransport(),
      sessionStore: createExpoSecureSessionStore(),
    });
    const identity = await auth.initialize();
    const ownerId = identity.activeOwnerId;
    if (identity.session) {
      await writer.closeAsync();
      writer = null;
      await sqlite.closeAsync();
      sqlite = await openDatabaseAsync(identity.databaseName, {
        useNewConnection: true,
      });
      writer = await openDatabaseAsync(identity.databaseName, {
        useNewConnection: true,
      });
      db = expoDatabase(sqlite, writer);
      await migrate(db);
    }
    const observed = observeRestRelevantDatabase(db);
    db = observed.db;
    const repo = new EntityRepository(db, ownerId, {
      id: randomUUID,
      now: () => new Date().toISOString(),
    });
    const settings = new SettingsService(db);
    const preferences: Preferences = (await settings.load()) ?? {
      ...usePreferences.getInitialState(),
      locale: getLocales()[0]?.languageCode === 'fr' ? 'fr' : 'en',
    };
    await installExerciseCatalog(repo);
    const nutritionCore = createNutritionCoreServices(repo);
    const nutritionAdvanced = createNutritionAdvancedServices(
      repo,
      nutritionCore.catalog,
    );
    const healthProgress = createHealthProgressServices(repo);
    const authSync = createAuthSyncServices(repo, {
      auth,
      syncTransport: identity.session ? createAccountSyncTransport(auth) : null,
    });
    const needsWelcome =
      !identity.session && (await settings.shouldShowWelcome());
    await nutritionCore.ensureDefaultMealSlots(preferences.locale);
    await healthProgress.ensureDefaultMeasurementTypes(preferences.locale);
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
    await workoutMedia.recover();
    await exerciseMedia.recover();
    const planningPhotos = createPlanningPhotosServices(repo, {
      photoFileStore: expoProgressPhotoFileStore,
      photoPicker: expoProgressPhotoPicker,
      photoQueue: mediaQueue,
    });
    await planningPhotos.progressPhotos.recover();
    const aiSmartHealth = createAiSmartHealthServices(
      repo,
      nutritionCore.catalog,
    );
    await aiSmartHealth.smartLogging.purgeExpiredTempImages();
    const social = createSocialServices(repo);
    const restNotifications = new RestNotifications(
      repo,
      expoRestNotifications,
      () => usePreferences.getState().locale,
    );
    const ecosystemPlatform = createEcosystemPlatformServices(repo, {
      restNotifications,
      eraseOwnerMedia,
    });
    installRestNotificationHandler((id) => restNotifications.shouldPresent(id));
    const unsubscribe = observed.subscribe(() => {
      void restNotifications.reconcile();
    });
    await restNotifications.reconcile();
    return {
      needsWelcome,
      async close() {
        unsubscribe();
        await writer?.closeAsync();
        await sqlite.closeAsync();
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
      plateCalculator: new PlateCalculatorService(repo),
      warmupCalculator: new WarmupCalculatorService(repo),
      workoutSummary: new WorkoutSummaryService(repo),
      nutrition: new NutritionService(repo),
      nutritionCore,
      nutritionAdvanced,
      healthProgress,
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
    await writer?.closeAsync().catch(() => {});
    await sqlite.closeAsync().catch(() => {});
    throw error;
  }
}
export type Services = Awaited<ReturnType<typeof bootstrap>>;
