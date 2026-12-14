import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  exportDiaryCsv,
  exportUserDataJson,
  exportWorkoutsCsv,
  generatePrintableReportHtml,
  importExportedData,
  sanitizeCsvCell,
  serializeUserDataExportJson,
} from '../src/services/dataExport';
import { localDay } from '../src/features/history/dates';
import {
  commitNutritionImport,
  commitWorkoutImport,
  previewGymTrackJsonImport,
  previewNutritionCsvImport,
  previewWorkoutCsvImport,
} from '../src/services/dataImport';
import {
  DATA_RETENTION_POLICY,
  consumePendingDatabaseDeletion,
  hasConsent,
  listActiveConsents,
  localDeletionReceiptKey,
  recordConsent,
  requestAccountDeletion,
  revokeConsent,
} from '../src/services/gdpr';
import { sha256Hex } from '../src/utils/sha256';
import {
  STORAGE_BUCKET_POLICIES,
  UnconfiguredSignedUrlProvider,
  assertOwnerStoragePath,
  buildOwnerStoragePath,
  hasJpegExifMetadata,
  validateSecureImagePayload,
} from '../src/services/storageSecurity';
import { STORAGE_BUCKETS } from '../src/types/ecosystemPlatform';
import { DomainError } from '../src/utils/errors';
import {
  dailyCompletionInput,
  exerciseInput,
  setup,
  startWithSet,
  userProfileInput,
  waterLogInput,
  weightEntryInput,
} from './helpers/database';

function makeCleanJpeg(): Uint8Array {
  // SOI + JFIF APP0 + minimal SOS + EOI
  return new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xda, 0x00, 0x08,
    0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xff, 0xd9,
  ]);
}

function makeJpegWithExif(): Uint8Array {
  // SOI + APP1 ("Exif\0\0") + EOI
  return new Uint8Array([
    0xff, 0xd8, 0xff, 0xe1, 0x00, 0x0e, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0xff, 0xd9,
  ]);
}

function makeCleanPng(): Uint8Array {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00,
    0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
}

function makeCleanWebp(): Uint8Array {
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    0x56, 0x50, 0x38, 0x20, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  ]);
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.byteLength + b.byteLength);
  out.set(a, 0);
  out.set(b, a.byteLength);
  return out;
}

describe('Storage Security & Image Validation (§178, §226)', () => {
  it('defines strict private owner-prefixed policies for all 6 STORAGE_BUCKETS', () => {
    expect(Object.keys(STORAGE_BUCKET_POLICIES).sort()).toEqual(
      [...STORAGE_BUCKETS].sort(),
    );
    for (const bucket of STORAGE_BUCKETS) {
      const policy = STORAGE_BUCKET_POLICIES[bucket];
      expect(policy.bucket).toBe(bucket);
      expect(policy.isPublic).toBe(false);
      expect(policy.requireOwnerPrefix).toBe(true);
      expect(policy.maxBytes).toBeGreaterThan(0);
      expect(policy.signedUrlTtlSeconds).toBeGreaterThan(0);
      expect(policy.allowedMimeTypes.length).toBeGreaterThan(0);
    }
  });

  it('builds owner-scoped paths and blocks path traversal and unsafe extensions', () => {
    const ownerId = randomUUID();
    const objectId = randomUUID();
    const path = buildOwnerStoragePath(
      'progress-photos',
      ownerId,
      objectId,
      'jpg',
    );
    expect(path).toBe(`progress-photos/${ownerId}/${objectId}.jpg`);
    expect(() =>
      assertOwnerStoragePath('progress-photos', ownerId, path),
    ).not.toThrow();

    const traversalAttempts = [
      () => buildOwnerStoragePath('avatars', '../other', objectId, 'jpg'),
      () => buildOwnerStoragePath('avatars', ownerId, '../secret', 'jpg'),
      () => buildOwnerStoragePath('avatars', ownerId, 'dir/file', 'jpg'),
      () => buildOwnerStoragePath('avatars', ownerId, 'dir\\file', 'jpg'),
      () => buildOwnerStoragePath('avatars', ownerId, objectId, '../jpg'),
      () => buildOwnerStoragePath('avatars', ownerId, objectId, 'svg'),
      () => buildOwnerStoragePath('avatars', ownerId, objectId, 'html'),
      () =>
        assertOwnerStoragePath(
          'avatars',
          ownerId,
          `avatars/${ownerId}/../other/file.jpg`,
        ),
    ];

    for (const attempt of traversalAttempts) {
      expect(attempt).toThrow(DomainError);
      try {
        attempt();
      } catch (err) {
        expect((err as DomainError).code).toBe('UNSAFE_IMAGE_PAYLOAD');
      }
    }
  });

  it('honestly throws CONFIG_REQUIRED from UnconfiguredSignedUrlProvider', async () => {
    const provider = new UnconfiguredSignedUrlProvider();
    expect(provider.isConfigured).toBe(false);

    await expect(
      provider.createSignedUploadUrl({
        bucket: 'avatars',
        ownerId: randomUUID(),
        objectId: randomUUID(),
        ext: 'jpg',
        contentType: 'image/jpeg',
      }),
    ).rejects.toMatchObject({ code: 'CONFIG_REQUIRED' });

    await expect(
      provider.createSignedDownloadUrl({
        bucket: 'avatars',
        ownerId: randomUUID(),
        path: 'avatars/u1/img.jpg',
      }),
    ).rejects.toMatchObject({ code: 'CONFIG_REQUIRED' });

    await expect(
      provider.deleteObject({
        bucket: 'avatars',
        ownerId: randomUUID(),
        path: 'avatars/u1/img.jpg',
      }),
    ).rejects.toMatchObject({ code: 'CONFIG_REQUIRED' });
  });

  it('validates JPEG/PNG/WEBP magic bytes and rejects SVG, HTML polyglots, oversized, MIME mismatch, and unstripped EXIF', () => {
    const cleanJpeg = makeCleanJpeg();
    const exifJpeg = makeJpegWithExif();
    const cleanPng = makeCleanPng();
    const cleanWebp = makeCleanWebp();

    expect(
      validateSecureImagePayload({
        bytes: cleanJpeg,
        declaredMime: 'image/jpeg',
        maxBytes: 1024,
        requireExifStripped: true,
      }),
    ).toEqual({
      detectedMime: 'image/jpeg',
      byteLength: cleanJpeg.byteLength,
      hasExif: false,
      safe: true,
    });

    expect(
      validateSecureImagePayload({
        bytes: cleanPng,
        declaredMime: 'image/png',
        maxBytes: 1024,
        requireExifStripped: true,
      }).detectedMime,
    ).toBe('image/png');

    expect(
      validateSecureImagePayload({
        bytes: cleanWebp,
        declaredMime: 'image/webp',
        maxBytes: 1024,
        requireExifStripped: true,
      }).detectedMime,
    ).toBe('image/webp');

    // EXIF marker detection & rejection when requireExifStripped: true
    expect(hasJpegExifMetadata(exifJpeg)).toBe(true);
    expect(
      validateSecureImagePayload({
        bytes: exifJpeg,
        declaredMime: 'image/jpeg',
        maxBytes: 1024,
        requireExifStripped: false,
      }).hasExif,
    ).toBe(true);

    expect(() =>
      validateSecureImagePayload({
        bytes: exifJpeg,
        declaredMime: 'image/jpeg',
        maxBytes: 1024,
        requireExifStripped: true,
      }),
    ).toThrowError(new DomainError('UNSAFE_IMAGE_PAYLOAD'));

    // Reject SVG payload
    const svgBytes = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    expect(() =>
      validateSecureImagePayload({
        bytes: svgBytes,
        declaredMime: 'image/svg+xml',
        maxBytes: 1024,
      }),
    ).toThrowError(new DomainError('UNSAFE_IMAGE_PAYLOAD'));

    // Reject JPEG+HTML/script polyglot
    const polyglot = concatBytes(
      cleanJpeg,
      new TextEncoder().encode('<script>alert("xss")</script>'),
    );
    expect(() =>
      validateSecureImagePayload({
        bytes: polyglot,
        declaredMime: 'image/jpeg',
        maxBytes: 4096,
      }),
    ).toThrowError(new DomainError('UNSAFE_IMAGE_PAYLOAD'));

    // Reject MIME mismatch (PNG bytes declared as JPEG)
    expect(() =>
      validateSecureImagePayload({
        bytes: cleanPng,
        declaredMime: 'image/jpeg',
        maxBytes: 1024,
      }),
    ).toThrowError(new DomainError('UNSAFE_IMAGE_PAYLOAD'));

    // Reject oversized payload
    expect(() =>
      validateSecureImagePayload({
        bytes: cleanJpeg,
        declaredMime: 'image/jpeg',
        maxBytes: 8,
      }),
    ).toThrowError(new DomainError('UNSAFE_IMAGE_PAYLOAD'));
  });
});

describe('GDPR Consents & Retention Policy (§180)', () => {
  it('exposes structured DATA_RETENTION_POLICY and supports consent grant, list, check, and revoke', async () => {
    expect(DATA_RETENTION_POLICY.privateNotesNeverAutoShared).toBe(true);
    expect(DATA_RETENTION_POLICY.optionalMedicationIsolated).toBe(true);
    expect(
      DATA_RETENTION_POLICY.rules.some(
        (rule) => rule.id === 'TEMP_AI_IMAGES' && rule.autoPurged,
      ),
    ).toBe(true);
    expect(
      DATA_RETENTION_POLICY.rules.some(
        (rule) => rule.id === 'SYNC_QUEUE' && rule.autoPurged,
      ),
    ).toBe(true);

    const system = await setup();
    try {
      expect(await hasConsent(system.repo, system.ownerId, 'ANALYTICS')).toBe(
        false,
      );

      await recordConsent(system.repo, system.ownerId, {
        consentType: 'PRIVACY',
        version: '2026-09-v1',
        granted: true,
      });
      system.clock.value = '2026-09-05T12:01:00.000Z';
      await recordConsent(system.repo, system.ownerId, {
        consentType: 'ANALYTICS',
        version: '2026-09-v1',
        granted: true,
      });

      expect(await hasConsent(system.repo, system.ownerId, 'PRIVACY')).toBe(
        true,
      );
      expect(await hasConsent(system.repo, system.ownerId, 'ANALYTICS')).toBe(
        true,
      );
      const active = await listActiveConsents(system.repo, system.ownerId);
      expect(active.map((c) => c.consentType).sort()).toEqual([
        'ANALYTICS',
        'PRIVACY',
      ]);

      system.clock.value = '2026-09-05T12:05:00.000Z';
      const revoked = await revokeConsent(
        system.repo,
        system.ownerId,
        'ANALYTICS',
      );
      expect(revoked).not.toBeNull();
      expect(revoked?.granted).toBe(false);
      expect(revoked?.revokedAt).toBe('2026-09-05T12:05:00.000Z');

      expect(await hasConsent(system.repo, system.ownerId, 'ANALYTICS')).toBe(
        false,
      );
      expect(await hasConsent(system.repo, system.ownerId, 'PRIVACY')).toBe(
        true,
      );
    } finally {
      system.close();
    }
  });
});

describe('Data Export & Printable HTML Report (§182–§183)', () => {
  it('excludes medication logs, side-effect logs, and food_notes by default and includes only when opted in', async () => {
    const system = await setup();
    try {
      await system.db.transaction(async (tx) => {
        await system.repo.save(
          'food_diary_entries',
          {
            ...system.repo.base(),
            diaryDate: '2026-09-05',
            meal: 'Lunch',
            name: 'Grilled Salmon',
            grams: 180,
            source: 'CUSTOM',
            foodId: null,
            nutrients: {
              energy_kcal: { value: 370, unit: 'kcal' },
              protein: { value: 38, unit: 'g' },
            },
            loggedAt: '2026-09-05T12:30:00.000Z',
            note: 'Private emotional reflection',
            deletedAt: null,
          },
          tx,
        );
        await system.repo.save(
          'food_notes',
          {
            ...system.repo.base(),
            diaryDate: '2026-09-05',
            mealSlotId: null,
            content: 'Super private food journal note',
            isPrivate: true,
            deletedAt: null,
          },
          tx,
        );
        await system.repo.save(
          'optional_medication_logs',
          {
            ...system.repo.base(),
            diaryDate: '2026-09-05',
            category: 'GLP1',
            medicationName: 'Semaglutide',
            doseValue: 0.5,
            doseUnit: 'mg',
            takenAt: '2026-09-05T08:00:00.000Z',
            visibility: 'PRIVATE',
            deletedAt: null,
          },
          tx,
        );
        await system.repo.save(
          'optional_side_effect_logs',
          {
            ...system.repo.base(),
            diaryDate: '2026-09-05',
            symptom: 'NAUSEA',
            severity: 2,
            loggedAt: '2026-09-05T09:00:00.000Z',
            visibility: 'PRIVATE',
            deletedAt: null,
          },
          tx,
        );
      });

      // Default export MUST strictly exclude sensitive health and private notes
      const defaultExport = await exportUserDataJson(system.db, system.ownerId);
      expect(defaultExport.schemaVersion).toBe(1);
      expect(defaultExport.excludedTables).toEqual(
        expect.arrayContaining([
          'optional_medication_logs',
          'optional_side_effect_logs',
          'food_notes',
        ]),
      );
      expect(defaultExport.data.optional_medication_logs).toBeUndefined();
      expect(defaultExport.data.optional_side_effect_logs).toBeUndefined();
      expect(defaultExport.data.food_notes).toBeUndefined();
      expect(defaultExport.data.food_diary_entries).toHaveLength(1);
      expect(defaultExport.data.food_diary_entries?.[0]?.note).toBeUndefined();

      const serializedDefault = serializeUserDataExportJson(defaultExport);
      expect(serializedDefault).not.toContain('Semaglutide');
      expect(serializedDefault).not.toContain(
        'Super private food journal note',
      );
      expect(serializedDefault).not.toContain('Private emotional reflection');

      // Explicit opt-in includes sensitive health and private notes
      const optInExport = await exportUserDataJson(system.db, system.ownerId, {
        includeSensitiveHealth: true,
        includePrivateNotes: true,
      });
      expect(optInExport.excludedTables).toEqual([]);
      expect(optInExport.data.optional_medication_logs).toHaveLength(1);
      expect(optInExport.data.optional_side_effect_logs).toHaveLength(1);
      expect(optInExport.data.food_notes).toHaveLength(1);
      expect(optInExport.data.food_diary_entries?.[0]?.note).toBe(
        'Private emotional reflection',
      );
    } finally {
      system.close();
    }
  });

  it('neutralizes CSV formula injection (=, +, -, @) and applies RFC 4180 escaping in diary & workouts CSV', async () => {
    expect(sanitizeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeCsvCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(sanitizeCsvCell('-2+3')).toBe("'-2+3");
    expect(sanitizeCsvCell('@HYPERLINK("http://evil")')).toBe(
      '"\'@HYPERLINK(""http://evil"")"',
    );
    expect(sanitizeCsvCell('Chicken, "Grilled"')).toBe(
      '"Chicken, ""Grilled"""',
    );

    const system = await setup();
    try {
      await system.nutrition.quickAdd({
        diaryDate: '2026-09-05',
        meal: '=BREAKFAST',
        name: '+1+1, "Oats"',
        nutrients: {
          energy_kcal: { value: 420, unit: 'kcal' },
          protein: { value: 25, unit: 'g' },
        },
      });
      await system.nutrition.quickAdd({
        diaryDate: '2026-09-05',
        meal: '-LUNCH',
        name: '@IMPORTXML("evil")',
        nutrients: {
          energy_kcal: { value: 550, unit: 'kcal' },
        },
      });

      const diaryCsv = await exportDiaryCsv(system.repo, system.ownerId);
      expect(diaryCsv).toContain("'=BREAKFAST");
      expect(diaryCsv).toContain('"\'+1+1, ""Oats"""');
      expect(diaryCsv).toContain("'-LUNCH");
      expect(diaryCsv).toContain('"\'@IMPORTXML(""evil"")');

      const exercise = await system.training.createExercise(exerciseInput);
      const workout = await system.training.start('=HYPERLINK("http://bad")');
      await system.training.addExercise(workout.id, exercise.id);
      const set = (await system.training.state()).sets[0]!;
      await system.training.updateSet(set.id, { weightKg: 100, reps: 5 });
      await system.training.completeSet(set.id, true);
      await system.training.finish(workout.id);

      const workoutsCsv = await exportWorkoutsCsv(system.repo, system.ownerId);
      expect(workoutsCsv).toContain('"\'=HYPERLINK(""http://bad"")"');
      expect(workoutsCsv).toContain('100,5');
    } finally {
      system.close();
    }
  });

  it('generates XSS-escaped printable HTML report summarizing metrics and excluding sensitive health & private notes', async () => {
    const system = await setup();
    try {
      await system.db.transaction(async (tx) => {
        await system.repo.save(
          'user_profiles',
          userProfileInput(system.repo, {
            displayName: 'Alex <script>alert("xss")</script>',
          }),
          tx,
        );
        await system.repo.save(
          'weight_entries',
          weightEntryInput(system.repo, {
            diaryDate: '2026-09-01',
            weightKg: 80,
          }),
          tx,
        );
        await system.repo.save(
          'weight_entries',
          weightEntryInput(system.repo, {
            diaryDate: '2026-09-05',
            weightKg: 79.2,
          }),
          tx,
        );
        await system.repo.save(
          'water_logs',
          waterLogInput(system.repo, {
            diaryDate: '2026-09-05',
            amountMl: 2250,
          }),
          tx,
        );
        await system.repo.save(
          'daily_completions',
          dailyCompletionInput(system.repo, { diaryDate: '2026-09-04' }),
          tx,
        );
        await system.repo.save(
          'daily_completions',
          dailyCompletionInput(system.repo, { diaryDate: '2026-09-05' }),
          tx,
        );
        await system.repo.save(
          'food_notes',
          {
            ...system.repo.base(),
            diaryDate: '2026-09-05',
            mealSlotId: null,
            content: 'SECRET_PRIVATE_NOTE_DO_NOT_RENDER',
            isPrivate: true,
            deletedAt: null,
          },
          tx,
        );
        await system.repo.save(
          'optional_medication_logs',
          {
            ...system.repo.base(),
            diaryDate: '2026-09-05',
            category: 'GLP1',
            medicationName: 'SECRET_GLP1_MED',
            doseValue: 1,
            doseUnit: 'mg',
            takenAt: '2026-09-05T08:00:00.000Z',
            visibility: 'PRIVATE',
            deletedAt: null,
          },
          tx,
        );
      });

      const exercise = await system.training.createExercise(exerciseInput);
      const workout = await system.training.start(
        'Push <img src=x onerror=alert(1)>',
      );
      await system.training.addExercise(workout.id, exercise.id);
      const set = (await system.training.state()).sets[0]!;
      await system.training.updateSet(set.id, { weightKg: 80, reps: 10 });
      await system.training.completeSet(set.id, true);
      await system.training.finish(workout.id);

      await system.nutrition.quickAdd({
        diaryDate: '2026-09-05',
        meal: 'Dinner',
        name: 'Rice & Chicken',
        nutrients: {
          energy_kcal: { value: 2100, unit: 'kcal' },
          protein: { value: 160, unit: 'g' },
          carbohydrates: { value: 220, unit: 'g' },
          fat: { value: 65, unit: 'g' },
        },
      });

      const html = await generatePrintableReportHtml(
        system.db,
        system.repo,
        system.ownerId,
        {
          startDate: '2026-09-01',
          endDate: '2026-09-05',
          locale: 'en',
        },
      );

      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain(
        'Alex &lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;',
      );
      expect(html).toContain('Push &lt;img src=x onerror=alert(1)&gt;');
      expect(html).not.toContain('<script>');
      expect(html).not.toContain('<img src=x');
      expect(html).not.toContain('SECRET_PRIVATE_NOTE_DO_NOT_RENDER');
      expect(html).not.toContain('SECRET_GLP1_MED');
      expect(html).toContain('800 kg');
      expect(html).toContain('2100 kcal');
      expect(html).toContain('-0.8 kg');
      expect(html).toContain('2250 ml');
      expect(html).toContain('2 days');

      await expect(
        generatePrintableReportHtml(system.db, system.repo, system.ownerId, {
          startDate: '2026-09-10',
          endDate: '2026-09-05',
          locale: 'fr',
        }),
      ).rejects.toMatchObject({ code: 'INVALID_DATE_RANGE' });
    } finally {
      system.close();
    }
  });
});

describe('Data Import Preview & Atomic Commit (§238)', () => {
  it('previews nutrition CSV without DB writes, rejects bad headers, and commits atomically with rollback on error', async () => {
    const system = await setup();
    try {
      expect(() => previewNutritionCsvImport('foo,bar\n1,2')).toThrowError(
        new DomainError('IMPORT_VALIDATION_FAILED'),
      );

      const csv = [
        'diary_date,meal,name,grams,calories_kcal,protein_g,carbs_g,fat_g',
        '2026-09-04,Breakfast,"Oats, Rolled",80,310,11,54,5.5',
        '2026-02-30,Lunch,Bad Date Meal,100,400,20,30,10',
        '2026-09-05,Dinner,Chicken Rice,250,520,45,60,8',
      ].join('\n');

      const preview = previewNutritionCsvImport(csv);
      expect(preview.validCount).toBe(2);
      expect(preview.errorRows).toHaveLength(1);
      expect(preview.errorRows[0]?.rowNumber).toBe(3);

      // Preview must NOT write to DB
      expect(await system.repo.list('food_diary_entries')).toHaveLength(0);

      // Atomic rollback when an invalid item is present in batch
      await expect(
        commitNutritionImport(system.db, system.repo, system.ownerId, [
          preview.items[0]!,
          {
            diaryDate: 'not-a-date',
            meal: 'Dinner',
            name: 'Broken',
            grams: null,
            caloriesKcal: 100,
          },
        ]),
      ).rejects.toMatchObject({ code: 'IMPORT_VALIDATION_FAILED' });
      expect(await system.repo.list('food_diary_entries')).toHaveLength(0);

      // Clean atomic commit
      const commit = await commitNutritionImport(
        system.db,
        system.repo,
        system.ownerId,
        preview.items,
      );
      expect(commit.importedCount).toBe(2);
      const saved = await system.repo.list('food_diary_entries');
      expect(saved).toHaveLength(2);
      expect(saved[0]?.name).toBe('Oats, Rolled');
      expect(saved[1]?.nutrients.protein?.value).toBe(45);
    } finally {
      system.close();
    }
  });

  it('previews workout CSV & GymTrack JSON and commits workouts atomically with full rollback on error', async () => {
    const system = await setup();
    try {
      expect(() => previewWorkoutCsvImport('bad_col\n1')).toThrowError(
        new DomainError('IMPORT_VALIDATION_FAILED'),
      );
      expect(() => previewGymTrackJsonImport('{"bad":true}')).toThrowError(
        new DomainError('IMPORT_VALIDATION_FAILED'),
      );
      expect(() =>
        previewGymTrackJsonImport(
          JSON.stringify({ schemaVersion: 1, data: { evil_table: [] } }),
        ),
      ).toThrowError(new DomainError('IMPORT_VALIDATION_FAILED'));

      const workoutCsv = [
        'workout_date,workout_title,exercise_name,primary_muscle,equipment,set_position,set_type,weight_kg,reps,completed',
        '2026-09-03,Upper A,Bench Press,chest,barbell,0,NORMAL,80,8,true',
        '2026-09-03,Upper A,Bench Press,chest,barbell,1,NORMAL,85,6,true',
        '2026-09-03,Upper A,Bad Set,chest,barbell,2,NORMAL,-10,5,true',
      ].join('\n');

      const workoutPreview = previewWorkoutCsvImport(workoutCsv);
      expect(workoutPreview.validCount).toBe(2);
      expect(workoutPreview.errorRows).toHaveLength(1);
      expect(await system.repo.list('workouts')).toHaveLength(0);

      // Atomic rollback on invalid item mid-batch
      await expect(
        commitWorkoutImport(system.db, system.repo, system.ownerId, [
          workoutPreview.items[0]!,
          {
            ...workoutPreview.items[1]!,
            weightKg: -5,
          },
        ]),
      ).rejects.toMatchObject({ code: 'IMPORT_VALIDATION_FAILED' });
      expect(await system.repo.list('workouts')).toHaveLength(0);
      expect(await system.repo.list('exercises')).toHaveLength(0);

      // Atomic commit succeeds
      const committed = await commitWorkoutImport(
        system.db,
        system.repo,
        system.ownerId,
        workoutPreview.items,
      );
      expect(committed.workoutsImported).toBe(1);
      expect(committed.exercisesCreated).toBe(1);
      expect(committed.setsImported).toBe(2);

      // Export JSON and round-trip into previewGymTrackJsonImport
      const exported = await exportUserDataJson(system.db, system.ownerId);
      const jsonPreview = previewGymTrackJsonImport(
        serializeUserDataExportJson(exported),
      );
      expect(jsonPreview.errorRows).toHaveLength(0);
      expect(jsonPreview.validCount).toBeGreaterThanOrEqual(4);
      expect(jsonPreview.workoutItems).toHaveLength(2);
    } finally {
      system.close();
    }
  });
});

describe('Account Deletion (§181)', () => {
  it('enforces confirmation guard, atomically wipes all owner syncable + local tables, preserves other owners, and reports honest cloudPurgeStatus', async () => {
    const system = await setup();
    const otherOwnerId = randomUUID();
    try {
      // Seed syncable rows across parent-child FK chains + sensitive + Wave 8 tables
      const { workout, set } = await startWithSet(system);
      await system.training.updateSet(set.id, { weightKg: 60, reps: 8 });
      await system.training.completeSet(set.id, true);
      await system.training.finish(workout.id);
      await system.nutrition.quickAdd({
        diaryDate: '2026-09-05',
        meal: 'Lunch',
        name: 'Chicken',
        nutrients: { energy_kcal: { value: 400, unit: 'kcal' } },
      });
      await recordConsent(system.repo, system.ownerId, {
        consentType: 'PRIVACY',
        version: '2026-09-v1',
        granted: true,
      });

      // Seed local-only tables for ownerId
      await system.db.transaction(async (tx) => {
        await tx.run(
          `INSERT INTO sync_cursors(owner_id, entity_type, last_updated_at, last_id, updated_at)
           VALUES (?, 'workouts', '2026-09-05T12:00:00.000Z', 'id1', '2026-09-05T12:00:00.000Z')`,
          [system.ownerId],
        );
        await tx.run(
          `INSERT INTO sync_conflicts(operation_id, owner_id, entity_type, entity_id, local_revision, remote_revision, local_payload, detected_at)
           VALUES ('op1', ?, 'workouts', ?, 1, 2, '{}', '2026-09-05T12:00:00.000Z')`,
          [system.ownerId, workout.id],
        );
        await tx.run(
          `INSERT INTO daily_aggregates(owner_id, diary_date, payload, updated_at)
           VALUES (?, '2026-09-05', '{}', '2026-09-05T12:00:00.000Z')`,
          [system.ownerId],
        );
        await tx.run(
          `INSERT INTO training_aggregates(owner_id, scope, scope_key, payload, updated_at)
           VALUES (?, 'USER_SUMMARY', 'all', '{}', '2026-09-05T12:00:00.000Z')`,
          [system.ownerId],
        );
        await tx.run(
          `INSERT INTO domain_events(id, owner_id, event_type, payload, created_at)
           VALUES (?, ?, 'WORKOUT_COMPLETED', '{}', '2026-09-05T12:00:00.000Z')`,
          [randomUUID(), system.ownerId],
        );
        await tx.run(
          `INSERT INTO search_history(id, owner_id, scope, query, normalized_query, searched_at)
           VALUES (?, ?, 'FOOD', 'Chicken', 'chicken', '2026-09-05T12:00:00.000Z')`,
          [randomUUID(), system.ownerId],
        );
        await tx.run(
          `INSERT INTO background_jobs(id, owner_id, job_type, status, scheduled_at, payload)
           VALUES (?, ?, 'COMPACT_SYNC_QUEUE', 'PENDING', '2026-09-05T12:00:00.000Z', '{}')`,
          [randomUUID(), system.ownerId],
        );
        await tx.run(
          `INSERT INTO temp_ai_images(id, owner_id, local_uri, mime_type, byte_size, keep_explicit, status, created_at, expires_at)
           VALUES (?, ?, 'file:///tmp/a.jpg', 'image/jpeg', 1200, 0, 'PENDING', '2026-09-05T12:00:00.000Z', '2026-09-06T12:00:00.000Z')`,
          [randomUUID(), system.ownerId],
        );
        await tx.run(
          `INSERT INTO progress_photo_files(photo_id, owner_id, local_uri, byte_size, mime_type, status, created_at, updated_at)
           VALUES (?, ?, 'file:///p/1.jpg', 2000, 'image/jpeg', 'COMMITTED', '2026-09-05T12:00:00.000Z', '2026-09-05T12:00:00.000Z')`,
          [randomUUID(), system.ownerId],
        );
        await tx.run(
          `INSERT INTO notification_preferences(owner_id, payload, updated_at)
           VALUES (?, '{}', '2026-09-05T12:00:00.000Z')`,
          [system.ownerId],
        );
        await tx.run(
          `INSERT INTO rate_limit_buckets(owner_id, action_key, window_start, count, updated_at)
           VALUES (?, 'POST', '2026-09-05T12:00:00.000Z', 1, '2026-09-05T12:00:00.000Z')`,
          [system.ownerId],
        );
        await tx.run(
          `INSERT INTO feature_flags_cache(owner_id, flag_key, enabled, source, updated_at)
           VALUES (?, 'DATA_EXPORT', 1, 'DEFAULT', '2026-09-05T12:00:00.000Z')`,
          [system.ownerId],
        );
        for (const key of [
          `exercise_catalog:${system.ownerId}:v1`,
          `workout-finalized:${system.ownerId}:${randomUUID()}`,
          `account-migration:${randomUUID()}:${system.ownerId}`,
          `food-favorites:${system.ownerId}`,
          `orbit.steps.APPLE_HEALTH.${system.ownerId}`,
          `orbit.steps.HEALTH_CONNECT.${system.ownerId}`,
          `orbit.steps.APPLE_HEALTH.${otherOwnerId}`,
          `nutrition-op:${otherOwnerId}:${system.ownerId}`,
          `water-prefs:${otherOwnerId}`,
        ]) {
          await tx.run(
            'INSERT OR REPLACE INTO local_settings(key, value) VALUES (?, ?)',
            [key, 'deletion-scope-test'],
          );
        }
        // Seed another owner's row to verify strict owner isolation
        await tx.run(
          `INSERT INTO search_history(id, owner_id, scope, query, normalized_query, searched_at)
           VALUES (?, ?, 'FOOD', 'Oats', 'oats', '2026-09-05T12:00:00.000Z')`,
          [randomUUID(), otherOwnerId],
        );
      });

      // Confirmation guards MUST reject invalid attempts without deleting anything
      await expect(
        requestAccountDeletion(system.db, system.ownerId, {
          confirmed: false,
          confirmationPhrase: 'DELETE',
        }),
      ).rejects.toMatchObject({ code: 'DELETION_CONFIRMATION_REQUIRED' });

      await expect(
        requestAccountDeletion(system.db, system.ownerId, {
          confirmed: true,
          confirmationPhrase: 'YES',
        }),
      ).rejects.toMatchObject({ code: 'DELETION_CONFIRMATION_REQUIRED' });

      expect(await system.repo.list('workouts')).toHaveLength(1);

      // Local-only deletion without cloudDeleter -> PENDING_CLOUD_CONFIG
      const clearCompanionSnapshot = vi.fn(async () => undefined);
      const deleteDatabase = vi.fn(async () => undefined);
      const localResult = await requestAccountDeletion(
        system.db,
        system.ownerId,
        {
          confirmed: true,
          confirmationPhrase: '  delete  ',
          nowIso: '2026-09-05T14:00:00.000Z',
          clearCompanionSnapshot,
          deleteDatabase,
        },
      );
      expect(localResult.localStatus).toBe('DELETED');
      expect(localResult.cloudPurgeStatus).toBe('PENDING_CLOUD_CONFIG');
      expect(localResult.totalLocalRowsDeleted).toBeGreaterThan(15);
      expect(clearCompanionSnapshot).toHaveBeenCalledTimes(1);
      expect(deleteDatabase).toHaveBeenCalledTimes(1);
      expect(consumePendingDatabaseDeletion(system.ownerId)).toBe(true);
      expect(consumePendingDatabaseDeletion(system.ownerId)).toBe(false);

      // Verify all owner tables are empty
      expect(await system.repo.list('workouts')).toHaveLength(0);
      expect(await system.repo.list('workout_exercises')).toHaveLength(0);
      expect(await system.repo.list('workout_sets')).toHaveLength(0);
      expect(await system.repo.list('food_diary_entries')).toHaveLength(0);
      expect(await system.repo.list('consent_records')).toHaveLength(0);

      for (const localTable of [
        'sync_queue',
        'sync_cursors',
        'sync_conflicts',
        'daily_aggregates',
        'training_aggregates',
        'domain_events',
        'search_history',
        'background_jobs',
        'temp_ai_images',
        'progress_photo_files',
        'notification_preferences',
        'rate_limit_buckets',
        'feature_flags_cache',
      ]) {
        const remaining = await system.db.first<{ count: number }>(
          `SELECT COUNT(*) AS count FROM ${localTable} WHERE owner_id = ?`,
          [system.ownerId],
        );
        expect(remaining?.count, `Table ${localTable} still has rows`).toBe(0);
      }

      // Other owner's data MUST be untouched
      const otherRemaining = await system.db.first<{ count: number }>(
        `SELECT COUNT(*) AS count FROM search_history WHERE owner_id = ?`,
        [otherOwnerId],
      );
      expect(otherRemaining?.count).toBe(1);
      expect(
        await system.db.all(
          "SELECT key FROM local_settings WHERE value = 'deletion-scope-test' ORDER BY key",
        ),
      ).toEqual([
        { key: `nutrition-op:${otherOwnerId}:${system.ownerId}` },
        { key: `orbit.steps.APPLE_HEALTH.${otherOwnerId}` },
        { key: `water-prefs:${otherOwnerId}` },
      ]);

      // Anonymized deletion receipt recorded with SHA-256 hash only (no raw ownerId in key or value)
      const receiptKey = localDeletionReceiptKey(system.ownerId);
      expect(receiptKey).not.toContain(system.ownerId);
      const receiptRow = await system.db.first<{ value: string }>(
        `SELECT value FROM local_settings WHERE key = ?`,
        [receiptKey],
      );
      expect(receiptRow).not.toBeNull();
      expect(receiptRow!.value).not.toContain(system.ownerId);
      expect(JSON.parse(receiptRow!.value)).toMatchObject({
        ownerIdHash: sha256Hex(system.ownerId),
        localStatus: 'DELETED',
        cloudPurgeStatus: 'PENDING_CLOUD_CONFIG',
      });

      // With cloudDeleter -> honestly reports DELETED
      const cloudDeleter = {
        deleteAccountData: vi.fn(async () => ({
          deletedAt: '2026-09-05T15:00:00.000Z',
        })),
      };
      const cloudResult = await requestAccountDeletion(
        system.db,
        system.ownerId,
        {
          confirmed: true,
          confirmationPhrase: 'DELETE',
          nowIso: '2026-09-05T15:00:00.000Z',
          cloudDeleter,
        },
      );
      expect(cloudDeleter.deleteAccountData).toHaveBeenCalledWith(
        system.ownerId,
      );
      expect(cloudResult.cloudPurgeStatus).toBe('DELETED');
    } finally {
      system.close();
    }
  });
});

describe('Compact GDPR Export, Local CSV Dates & Full-Domain JSON Restore (P2-25, P1-20)', () => {
  it('excludes static GYMTRACK catalog exercises, serializes compact JSON by default, uses localDay in workouts CSV, and restores all domains via importExportedData', async () => {
    const source = await setup();
    const target = await setup(':memory:', randomUUID());
    try {
      // Seed static GYMTRACK exercise (should be excluded) + custom exercise (kept) + modified GYMTRACK (kept)
      const staticEx = await source.db.transaction((tx) =>
        source.repo.save(
          'exercises',
          {
            ...source.repo.base(),
            ...exerciseInput,
            trackingType: 'WEIGHT_REPS' as const,
            name: 'Static Catalog Bench',
            source: 'GYMTRACK',
          },
          tx,
        ),
      );
      const modifiedStatic = await source.db.transaction(async (tx) => {
        const created = await source.repo.save(
          'exercises',
          {
            ...source.repo.base(),
            ...exerciseInput,
            trackingType: 'WEIGHT_REPS' as const,
            name: 'Catalog Squat',
            source: 'GYMTRACK',
          },
          tx,
        );
        return source.repo.save(
          'exercises',
          { ...created, instructions: 'Custom user cue' },
          tx,
        );
      });
      const customEx = await source.training.createExercise({
        ...exerciseInput,
        name: 'Custom Cable Fly',
        source: 'CUSTOM',
      });

      // Seed multi-domain data: workout, routine + folder, program, diary, recipe, nutrition goal, weight, measurement, water, steps
      source.clock.value = '2026-09-05T23:30:00.000Z';
      const workout = await source.training.start('Late Night Push');
      await source.training.addExercise(workout.id, staticEx.id);
      const set = (await source.training.state()).sets[0]!;
      await source.training.updateSet(set.id, { weightKg: 90, reps: 6 });
      await source.training.completeSet(set.id, true);
      await source.training.finish(workout.id);

      const folder = await source.routineFolders.create('Hypertrophy');
      const routine = await source.routines.create('Upper A', folder.id);
      await source.routines.addExercise(routine.id, customEx.id);
      const program = await source.programs.create('12 Week Block');
      await source.programs.addRoutine(program.id, routine.id);

      await source.nutrition.quickAdd({
        diaryDate: '2026-09-05',
        meal: 'Dinner',
        name: 'Salmon Bowl',
        nutrients: {
          energy_kcal: { value: 640, unit: 'kcal' },
          protein: { value: 44, unit: 'g' },
        },
      });
      await source.nutritionAdvanced.createRecipe({
        name: 'Protein Pancakes',
        totalServings: 2,
        ingredients: [
          {
            foodName: 'Oats',
            servingDescription: '100 g',
            servings: 1,
            gramWeight: 100,
            nutrients: {
              energy_kcal: { value: 380, unit: 'kcal' },
              protein: { value: 13, unit: 'g' },
            },
          },
        ],
      });
      await source.nutritionAdvanced.saveNutritionGoal({
        mode: 'GRAMS',
        targetCalories: 2400,
        proteinG: 170,
        carbsG: 260,
        fatG: 75,
      });
      await source.healthProgress.logWeight({
        diaryDate: '2026-09-05',
        weightKg: 78.4,
      });
      const waistType = await source.healthProgress.createMeasurementType({
        label: 'Waist',
        key: 'waist',
        unit: 'cm',
      });
      await source.healthProgress.logMeasurement({
        measurementTypeId: waistType.id,
        diaryDate: '2026-09-05',
        valueCanonical: 81.5,
      });
      await source.healthProgress.logWater({
        diaryDate: '2026-09-05',
        amountMl: 750,
      });
      await source.healthProgress.logSteps({
        diaryDate: '2026-09-05',
        steps: 9400,
      });

      // 1. Export JSON excludes unmodified static GYMTRACK exercise, keeps custom & modified
      const exported = await exportUserDataJson(source.db, source.ownerId);
      const exportedExNames = (exported.data.exercises ?? []).map(
        (e) => e.name,
      );
      expect(exportedExNames).not.toContain('Static Catalog Bench');
      expect(exportedExNames).toContain('Custom Cable Fly');
      expect(exportedExNames).toContain(modifiedStatic.name);

      // 2. Compact JSON by default (no pretty indentation newlines)
      const compactJson = serializeUserDataExportJson(exported);
      const prettyJson = serializeUserDataExportJson(exported, {
        pretty: true,
      });
      expect(compactJson.includes('\n')).toBe(false);
      expect(compactJson.length).toBeLessThan(prettyJson.length);

      // 3. exportWorkoutsCsv uses localDay(workout.startedAt)
      const csv = await exportWorkoutsCsv(source.repo, source.ownerId);
      expect(csv).toContain(localDay(workout.startedAt));

      // 4. Full-domain restore into a fresh owner DB via importExportedData
      const restored = await importExportedData(
        target.db,
        target.repo,
        target.ownerId,
        compactJson,
      );
      expect(restored.importedCount).toBeGreaterThanOrEqual(15);
      expect(await target.routines.list()).toHaveLength(1);
      expect(await target.programs.list()).toHaveLength(1);
      expect((await target.training.state()).history).toHaveLength(1);
      expect((await target.training.state()).sets).toHaveLength(1);
      expect(await target.repo.list('food_diary_entries')).toHaveLength(1);
      expect(await target.repo.list('recipes')).toHaveLength(1);
      expect(await target.repo.list('recipe_ingredients')).toHaveLength(1);
      expect(await target.repo.list('nutrition_goals')).toHaveLength(1);
      expect(await target.repo.list('weight_entries')).toHaveLength(1);
      expect(await target.repo.list('measurement_types')).toHaveLength(1);
      expect(await target.repo.list('measurement_entries')).toHaveLength(1);
      expect(await target.repo.list('water_logs')).toHaveLength(1);
      expect(await target.repo.list('step_entries')).toHaveLength(1);

      // Re-importing the exact same payload is idempotent (no duplicate rows)
      const secondRun = await importExportedData(
        target.db,
        target.repo,
        target.ownerId,
        compactJson,
      );
      expect(secondRun.importedCount).toBe(0);
      expect(secondRun.skippedCount).toBe(restored.importedCount);

      // Rejects invalid schema / unknown tables cleanly
      await expect(
        importExportedData(target.db, target.repo, target.ownerId, '{"bad":1}'),
      ).rejects.toMatchObject({ code: 'IMPORT_VALIDATION_FAILED' });
    } finally {
      source.close();
      target.close();
    }
  });
});
