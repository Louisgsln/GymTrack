import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EntityRepository } from '../src/repositories/entities';
import {
  type DailyReminderScheduleRequest,
  type ReminderNotificationAdapter,
  type ReminderPermissionStatus,
} from '../src/services/loggingReminders';
import {
  DEFAULT_MEDICATION_PREFS,
  MEDICAL_SAFETY_DISCLAIMER_EN,
  MEDICAL_SAFETY_DISCLAIMER_FR,
  SENSITIVE_HEALTH_ENTITY_TYPES,
  deleteMedicationLog,
  deleteSideEffect,
  getMedicalSafetyDisclaimer,
  getMedicationPrefs,
  isSensitiveHealthEntity,
  listMedicationLogs,
  listSideEffects,
  logMedicationDose,
  logSideEffect,
  medicationPrefsSettingKey,
  medicationRemindersOwnerPrefix,
  saveMedicationPrefs,
  summarizeMedicationHistory,
  syncMedicationReminders,
} from '../src/services/medicationTracking';
import { DomainError } from '../src/utils/errors';
import { setup } from './helpers/database';

function createFakeReminderAdapter(
  initialPermission: ReminderPermissionStatus = 'granted',
) {
  let permission: ReminderPermissionStatus = initialPermission;
  const scheduled = new Map<string, DailyReminderScheduleRequest>();
  const cancelCalls: (string | undefined)[] = [];

  const adapter: ReminderNotificationAdapter = {
    getPermissionStatus: async () => permission,
    scheduleDailyReminder: async (reminder) => {
      scheduled.set(reminder.id, reminder);
    },
    cancelAllReminders: async (prefix) => {
      cancelCalls.push(prefix);
      for (const id of [...scheduled.keys()]) {
        if (!prefix || id.startsWith(prefix)) {
          scheduled.delete(id);
        }
      }
    },
  };

  return {
    adapter,
    scheduled,
    cancelCalls,
    setPermission(next: ReminderPermissionStatus) {
      permission = next;
    },
  };
}

async function expectDomainError(
  promise: Promise<unknown>,
  expectedCode: DomainError['code'],
) {
  await expect(promise).rejects.toSatisfy(
    (err: unknown) => err instanceof DomainError && err.code === expectedCode,
  );
}

describe('medication tracking & medical safety (§133–§136, §227)', () => {
  it('exposes strict medical safety constants and sensitive health entity guards', () => {
    expect(MEDICAL_SAFETY_DISCLAIMER_EN).toBe(
      "Tracking only. Follow your prescriber's instructions.",
    );
    expect(MEDICAL_SAFETY_DISCLAIMER_FR).toBe(
      'Suivi uniquement. Suivez les instructions de votre prescripteur.',
    );
    expect(getMedicalSafetyDisclaimer('en')).toBe(MEDICAL_SAFETY_DISCLAIMER_EN);
    expect(getMedicalSafetyDisclaimer('fr')).toBe(MEDICAL_SAFETY_DISCLAIMER_FR);

    expect(SENSITIVE_HEALTH_ENTITY_TYPES).toEqual([
      'optional_medication_logs',
      'optional_side_effect_logs',
    ]);
    expect(isSensitiveHealthEntity('optional_medication_logs')).toBe(true);
    expect(isSensitiveHealthEntity('optional_side_effect_logs')).toBe(true);
    expect(isSensitiveHealthEntity('workouts')).toBe(false);
    expect(isSensitiveHealthEntity('food_diary_entries')).toBe(false);
    expect(isSensitiveHealthEntity('progress_photos')).toBe(false);
  });

  it('defaults to disabled and requires explicit non-medical acknowledgment to enable', async () => {
    const sys = await setup();
    try {
      expect(medicationPrefsSettingKey(sys.ownerId)).toBe(
        `medication-prefs:${sys.ownerId}`,
      );

      const initial = await getMedicationPrefs(sys.db, sys.ownerId);
      expect(initial).toEqual(DEFAULT_MEDICATION_PREFS);
      expect(initial.enabled).toBe(false);
      expect(initial.nonMedicalAcknowledged).toBe(false);

      // Attempting to enable without explicit non-medical acknowledgment fails
      await expectDomainError(
        saveMedicationPrefs(sys.db, sys.ownerId, { enabled: true }),
        'MEDICATION_MEDICAL_ACK_REQUIRED',
      );
      await expectDomainError(
        saveMedicationPrefs(sys.db, sys.ownerId, {
          enabled: true,
          nonMedicalAcknowledged: false,
        }),
        'MEDICATION_MEDICAL_ACK_REQUIRED',
      );

      // Invalid reminderTime is rejected with INVALID_REMINDER_TIME
      await expectDomainError(
        saveMedicationPrefs(sys.db, sys.ownerId, {
          enabled: true,
          nonMedicalAcknowledged: true,
          reminderTime: '25:99',
        }),
        'INVALID_REMINDER_TIME',
      );

      // Valid opt-in with acknowledgment succeeds
      const enabled = await saveMedicationPrefs(sys.db, sys.ownerId, {
        enabled: true,
        nonMedicalAcknowledged: true,
        medicationLabel: 'Weekly GLP-1',
        reminderDaysOfWeek: ['SUN', 'MON', 'MON'],
        reminderTime: '08:30',
      });
      expect(enabled).toEqual({
        enabled: true,
        nonMedicalAcknowledged: true,
        medicationLabel: 'Weekly GLP-1',
        reminderDaysOfWeek: ['MON', 'SUN'],
        reminderTime: '08:30',
      });

      // Revoking acknowledgment while enabled is blocked
      await expectDomainError(
        saveMedicationPrefs(sys.db, sys.ownerId, {
          nonMedicalAcknowledged: false,
        }),
        'MEDICATION_MEDICAL_ACK_REQUIRED',
      );
    } finally {
      sys.close();
    }
  });

  it('blocks dose and side-effect logging while disabled and enforces strict PRIVATE visibility', async () => {
    const sys = await setup();
    try {
      // Disabled by default -> MEDICATION_NOT_ENABLED
      await expectDomainError(
        logMedicationDose(sys.db, sys.repo, sys.ownerId, {
          medicationName: 'Prescribed Entry',
          category: 'GLP1',
          doseValue: 0.5,
          doseUnit: 'mg',
        }),
        'MEDICATION_NOT_ENABLED',
      );
      await expectDomainError(
        logSideEffect(sys.db, sys.repo, sys.ownerId, {
          symptom: 'NAUSEA',
          severity: 2,
        }),
        'MEDICATION_NOT_ENABLED',
      );

      await saveMedicationPrefs(sys.db, sys.ownerId, {
        enabled: true,
        nonMedicalAcknowledged: true,
      });

      // Tampered visibility -> MEDICATION_PRIVACY_VIOLATION
      await expectDomainError(
        logMedicationDose(sys.db, sys.repo, sys.ownerId, {
          medicationName: 'Prescribed Entry',
          category: 'GLP1',
          doseValue: 0.5,
          doseUnit: 'mg',
          visibility: 'PUBLIC',
        }),
        'MEDICATION_PRIVACY_VIOLATION',
      );
      await expectDomainError(
        logSideEffect(sys.db, sys.repo, sys.ownerId, {
          symptom: 'FATIGUE',
          severity: 3,
          visibility: 'FRIENDS',
        }),
        'MEDICATION_PRIVACY_VIOLATION',
      );

      // Disabling again re-blocks logging immediately
      await saveMedicationPrefs(sys.db, sys.ownerId, { enabled: false });
      await expectDomainError(
        logMedicationDose(sys.db, sys.repo, sys.ownerId, {
          medicationName: 'Prescribed Entry',
          category: 'GLP1',
          doseValue: 0.5,
          doseUnit: 'mg',
        }),
        'MEDICATION_NOT_ENABLED',
      );
    } finally {
      sys.close();
    }
  });

  it('supports dose & side-effect CRUD, severity validation, filtering, and neutral factual summary', async () => {
    const sys = await setup();
    try {
      await saveMedicationPrefs(sys.db, sys.ownerId, {
        enabled: true,
        nonMedicalAcknowledged: true,
      });

      const dose1 = await logMedicationDose(sys.db, sys.repo, sys.ownerId, {
        medicationName: 'Semaglutide',
        category: 'GLP1',
        doseValue: 0.25,
        doseUnit: 'mg',
        takenAt: '2026-09-01T08:00:00.000Z',
        diaryDate: '2026-09-01',
        injectionSite: 'Left abdomen',
        note: 'Logged per prescriber schedule',
      });
      expect(dose1.visibility).toBe('PRIVATE');
      expect(dose1.injectionSite).toBe('Left abdomen');

      const dose2 = await logMedicationDose(sys.db, sys.repo, sys.ownerId, {
        medicationName: 'Vitamin D',
        category: 'OTHER_OPTIONAL',
        doseValue: 2000,
        doseUnit: 'iu',
        takenAt: '2026-09-05T09:15:00.000Z',
        diaryDate: '2026-09-05',
      });
      expect(dose2.visibility).toBe('PRIVATE');

      const allDoses = await listMedicationLogs(sys.db, sys.repo, sys.ownerId);
      expect(allDoses.map((d) => d.id)).toEqual([dose2.id, dose1.id]);

      const glp1Only = await listMedicationLogs(sys.db, sys.repo, sys.ownerId, {
        category: 'GLP1',
      });
      expect(glp1Only.map((d) => d.id)).toEqual([dose1.id]);

      const dateFiltered = await listMedicationLogs(
        sys.db,
        sys.repo,
        sys.ownerId,
        { startDate: '2026-09-02', endDate: '2026-09-06' },
      );
      expect(dateFiltered.map((d) => d.id)).toEqual([dose2.id]);

      await expectDomainError(
        listMedicationLogs(sys.db, sys.repo, sys.ownerId, {
          startDate: '2026-09-10',
          endDate: '2026-09-01',
        }),
        'INVALID_DATE_RANGE',
      );

      // Invalid side-effect severities rejected
      await expect(
        logSideEffect(sys.db, sys.repo, sys.ownerId, {
          symptom: 'NAUSEA',
          severity: 0,
        }),
      ).rejects.toThrow();
      await expect(
        logSideEffect(sys.db, sys.repo, sys.ownerId, {
          symptom: 'NAUSEA',
          severity: 6,
        }),
      ).rejects.toThrow();
      await expect(
        logSideEffect(sys.db, sys.repo, sys.ownerId, {
          symptom: 'NAUSEA',
          severity: 2.5,
        }),
      ).rejects.toThrow();

      const se1 = await logSideEffect(sys.db, sys.repo, sys.ownerId, {
        symptom: 'NAUSEA',
        severity: 2,
        loggedAt: '2026-09-01T14:00:00.000Z',
        diaryDate: '2026-09-01',
        note: 'Mild after lunch',
      });
      const se2 = await logSideEffect(sys.db, sys.repo, sys.ownerId, {
        symptom: 'NAUSEA',
        severity: 1,
        loggedAt: '2026-09-03T10:00:00.000Z',
        diaryDate: '2026-09-03',
      });
      const se3 = await logSideEffect(sys.db, sys.repo, sys.ownerId, {
        symptom: 'OTHER',
        customSymptom: 'Dry mouth',
        severity: 3,
        loggedAt: '2026-09-05T11:30:00.000Z',
        diaryDate: '2026-09-05',
      });
      expect(se1.visibility).toBe('PRIVATE');
      expect(se3.customSymptom).toBe('Dry mouth');

      const allSideEffects = await listSideEffects(
        sys.db,
        sys.repo,
        sys.ownerId,
      );
      expect(allSideEffects.map((s) => s.id)).toEqual([se3.id, se2.id, se1.id]);

      // Neutral factual summary
      const summary = summarizeMedicationHistory(allDoses, allSideEffects);
      expect(summary).toEqual({
        totalLoggedDoses: 2,
        lastDoseDate: '2026-09-05',
        lastDoseTakenAt: '2026-09-05T09:15:00.000Z',
        dosesByCategory: { GLP1: 1, OTHER_OPTIONAL: 1 },
        totalSideEffects: 3,
        lastSideEffectDate: '2026-09-05',
        symptomCounts: { NAUSEA: 2, OTHER: 1 },
      });

      // Soft-delete dose & side effect
      await deleteMedicationLog(sys.db, sys.repo, sys.ownerId, dose2.id);
      await deleteSideEffect(sys.db, sys.repo, sys.ownerId, se3.id);

      const remainingDoses = await listMedicationLogs(
        sys.db,
        sys.repo,
        sys.ownerId,
      );
      const remainingEffects = await listSideEffects(
        sys.db,
        sys.repo,
        sys.ownerId,
      );
      expect(remainingDoses.map((d) => d.id)).toEqual([dose1.id]);
      expect(remainingEffects.map((s) => s.id)).toEqual([se2.id, se1.id]);

      // Deleting an already deleted entry throws NOT_FOUND
      await expectDomainError(
        deleteMedicationLog(sys.db, sys.repo, sys.ownerId, dose2.id),
        'NOT_FOUND',
      );
      await expectDomainError(
        deleteSideEffect(sys.db, sys.repo, sys.ownerId, se3.id),
        'NOT_FOUND',
      );

      // Sync queue contains upserts for both tables
      const queued = await sys.db.all<{ entity_type: string }>(
        'SELECT entity_type FROM sync_queue WHERE owner_id = ?',
        [sys.ownerId],
      );
      expect(
        queued.some((q) => q.entity_type === 'optional_medication_logs'),
      ).toBe(true);
      expect(
        queued.some((q) => q.entity_type === 'optional_side_effect_logs'),
      ).toBe(true);
    } finally {
      sys.close();
    }
  });

  it('schedules user-defined opt-in reminders, never fakes OS delivery, and cancels immediately on disable', async () => {
    const sys = await setup();
    try {
      const fake = createFakeReminderAdapter('granted');

      // Seed an unrelated general logging reminder to verify prefix isolation
      await fake.adapter.scheduleDailyReminder({
        id: `gymtrack-reminder:${sys.ownerId}:breakfast:08:00`,
        kind: 'BREAKFAST',
        time: '08:00',
        title: 'Breakfast',
        body: 'Log breakfast',
      });

      // No adapter -> never fakes OS delivery
      const noAdapterDisabled = await syncMedicationReminders(
        sys.db,
        sys.ownerId,
        null,
      );
      expect(noAdapterDisabled.status).toBe('off');
      expect(noAdapterDisabled.permission).toBe('unavailable');
      expect(noAdapterDisabled.scheduled).toEqual([]);

      // Enable without days/time -> ready, never invents a schedule
      await saveMedicationPrefs(sys.db, sys.ownerId, {
        enabled: true,
        nonMedicalAcknowledged: true,
      });

      const noAdapterEnabled = await syncMedicationReminders(
        sys.db,
        sys.ownerId,
        null,
      );
      expect(noAdapterEnabled.status).toBe('unavailable');
      expect(noAdapterEnabled.scheduled).toEqual([]);

      const readyResult = await syncMedicationReminders(
        sys.db,
        sys.ownerId,
        fake.adapter,
      );
      expect(readyResult.status).toBe('ready');
      expect(readyResult.scheduled).toEqual([]);

      // Configure user-defined days & time
      await saveMedicationPrefs(sys.db, sys.ownerId, {
        medicationLabel: 'My Weekly Log',
        reminderDaysOfWeek: ['MON', 'THU'],
        reminderTime: '09:00',
      });

      // Denied permission -> does not schedule
      fake.setPermission('denied');
      const deniedResult = await syncMedicationReminders(
        sys.db,
        sys.ownerId,
        fake.adapter,
        { requestPermission: true },
      );
      expect(deniedResult.status).toBe('denied');
      expect(deniedResult.permission).toBe('denied');
      expect(deniedResult.scheduled).toEqual([]);

      // Granted permission -> schedules exact user-defined days/time with disclaimer
      fake.setPermission('granted');
      const scheduledResult = await syncMedicationReminders(
        sys.db,
        sys.ownerId,
        fake.adapter,
        { requestPermission: true, locale: 'en' },
      );
      expect(scheduledResult.status).toBe('scheduled');
      expect(scheduledResult.days).toEqual(['MON', 'THU']);
      expect(scheduledResult.scheduled).toHaveLength(2);
      expect(scheduledResult.scheduled[0]?.time).toBe('09:00');
      expect(scheduledResult.scheduled[0]?.body).toContain(
        MEDICAL_SAFETY_DISCLAIMER_EN,
      );
      expect(
        [...fake.scheduled.keys()].filter((id) =>
          id.startsWith(medicationRemindersOwnerPrefix(sys.ownerId)),
        ),
      ).toHaveLength(2);

      // Disable tracking -> immediately cancels medication reminders only
      await saveMedicationPrefs(sys.db, sys.ownerId, { enabled: false });
      const offResult = await syncMedicationReminders(
        sys.db,
        sys.ownerId,
        fake.adapter,
      );
      expect(offResult.status).toBe('off');
      expect(offResult.scheduled).toEqual([]);
      expect(
        [...fake.scheduled.keys()].filter((id) =>
          id.startsWith(medicationRemindersOwnerPrefix(sys.ownerId)),
        ),
      ).toHaveLength(0);
      // General logging reminder untouched
      expect(
        fake.scheduled.has(`gymtrack-reminder:${sys.ownerId}:breakfast:08:00`),
      ).toBe(true);
    } finally {
      sys.close();
    }
  });

  it('enforces strict cross-owner isolation for prefs, doses, and side effects', async () => {
    const sys = await setup();
    const otherOwnerId = randomUUID();
    const otherRepo = new EntityRepository(sys.db, otherOwnerId, {
      id: randomUUID,
      now: () => sys.clock.value,
    });

    try {
      await saveMedicationPrefs(sys.db, sys.ownerId, {
        enabled: true,
        nonMedicalAcknowledged: true,
        medicationLabel: 'Owner A Private',
      });

      const ownerADose = await logMedicationDose(
        sys.db,
        sys.repo,
        sys.ownerId,
        {
          medicationName: 'Private GLP-1',
          category: 'GLP1',
          doseValue: 1,
          doseUnit: 'mg',
        },
      );
      const ownerASideEffect = await logSideEffect(
        sys.db,
        sys.repo,
        sys.ownerId,
        {
          symptom: 'FATIGUE',
          severity: 2,
        },
      );

      // Owner B has disabled defaults and sees zero records from Owner A
      const ownerBPrefs = await getMedicationPrefs(sys.db, otherOwnerId);
      expect(ownerBPrefs).toEqual(DEFAULT_MEDICATION_PREFS);
      expect(await listMedicationLogs(sys.db, otherRepo, otherOwnerId)).toEqual(
        [],
      );
      expect(await listSideEffects(sys.db, otherRepo, otherOwnerId)).toEqual(
        [],
      );

      // Owner B cannot log using Owner A's repo or delete Owner A's entries
      await expectDomainError(
        logMedicationDose(sys.db, sys.repo, otherOwnerId, {
          medicationName: 'Cross Owner',
          category: 'GLP1',
          doseValue: 1,
          doseUnit: 'mg',
        }),
        'NOT_FOUND',
      );
      await expectDomainError(
        deleteMedicationLog(sys.db, otherRepo, otherOwnerId, ownerADose.id),
        'NOT_FOUND',
      );
      await expectDomainError(
        deleteSideEffect(sys.db, otherRepo, otherOwnerId, ownerASideEffect.id),
        'NOT_FOUND',
      );
    } finally {
      sys.close();
    }
  });

  it('persists prefs, dose logs, and side effects across SQLite disk reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-med-'));
    const dbPath = join(dir, 'gymtrack.sqlite');
    const ownerId = randomUUID();

    let savedDoseId = '';
    let savedEffectId = '';

    try {
      const first = await setup(dbPath, ownerId);
      try {
        await saveMedicationPrefs(first.db, ownerId, {
          enabled: true,
          nonMedicalAcknowledged: true,
          medicationLabel: 'Persisted Tracker',
          reminderDaysOfWeek: ['WED'],
          reminderTime: '07:45',
        });
        const dose = await logMedicationDose(first.db, first.repo, ownerId, {
          medicationName: 'Persisted Entry',
          category: 'GLP1',
          doseValue: 0.5,
          doseUnit: 'mg',
          takenAt: '2026-09-05T07:45:00.000Z',
          diaryDate: '2026-09-05',
          injectionSite: 'Right thigh',
        });
        savedDoseId = dose.id;

        const effect = await logSideEffect(first.db, first.repo, ownerId, {
          symptom: 'APPETITE_CHANGE',
          severity: 2,
          loggedAt: '2026-09-05T13:00:00.000Z',
          diaryDate: '2026-09-05',
          note: 'Persisted note',
        });
        savedEffectId = effect.id;
      } finally {
        first.close();
      }

      // Reopen database from disk
      const reopened = await setup(dbPath, ownerId);
      try {
        const prefs = await getMedicationPrefs(reopened.db, ownerId);
        expect(prefs).toEqual({
          enabled: true,
          nonMedicalAcknowledged: true,
          medicationLabel: 'Persisted Tracker',
          reminderDaysOfWeek: ['WED'],
          reminderTime: '07:45',
        });

        const doses = await listMedicationLogs(
          reopened.db,
          reopened.repo,
          ownerId,
        );
        expect(doses).toHaveLength(1);
        expect(doses[0]?.id).toBe(savedDoseId);
        expect(doses[0]?.visibility).toBe('PRIVATE');
        expect(doses[0]?.injectionSite).toBe('Right thigh');

        const effects = await listSideEffects(
          reopened.db,
          reopened.repo,
          ownerId,
        );
        expect(effects).toHaveLength(1);
        expect(effects[0]?.id).toBe(savedEffectId);
        expect(effects[0]?.visibility).toBe('PRIVATE');
        expect(effects[0]?.note).toBe('Persisted note');
      } finally {
        reopened.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
