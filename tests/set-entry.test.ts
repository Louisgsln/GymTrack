import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect } from 'vitest';
import { setup, startWithSet } from './helpers/database';
import { setTypes } from '../src/types/entities';
import { SettingsService } from '../src/services/settings';
import { parseTargetInput } from '../src/features/training/setInput';

it('validates exact effort scales, nullable clearing and canonical number inputs', () => {
  for (const value of [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10])
    expect(parseTargetInput('rpe', String(value).replace('.', ','), 'kg')).toBe(
      value,
    );
  for (const value of ['5', '10.5', '7.2', 'NaN', 'Infinity', '-1'])
    expect(() => parseTargetInput('rpe', value, 'kg')).toThrow();
  for (const value of ['-1', '11', '1.5'])
    expect(() => parseTargetInput('rir', value, 'kg')).toThrow();
  expect(parseTargetInput('rir', '0', 'kg')).toBe(0);
  expect(parseTargetInput('rpe', '', 'kg')).toBeNull();
  expect(parseTargetInput('rir', '', 'kg')).toBeNull();
  expect(parseTargetInput('weightKg', '22.0462262185', 'lb')).toBeCloseTo(
    10,
    8,
  );
});
it.each(setTypes)(
  'preserves %s and independent RPE/RIR through completion, restart and routine snapshot',
  async (type) => {
    const directory = mkdtempSync(join(tmpdir(), 'gymtrack-entry-'));
    let s: Awaited<ReturnType<typeof setup>> | undefined;
    try {
      const path = join(directory, 'data.db');
      s = await setup(path);
      const { workout, set } = await startWithSet(s);
      await s.training.updateSet(set.id, {
        type,
        weightKg: 40,
        reps: 8,
        rpe: 8.5,
        rir: 2,
      });
      await s.training.completeSet(set.id, true);
      const owner = s.ownerId;
      await new SettingsService(s.db).save({
        locale: 'fr',
        theme: 'dark',
        weightUnit: 'kg',
        effort: 'OFF',
      });
      s.close();
      s = undefined;
      s = await setup(path, owner);
      expect((await new SettingsService(s.db).load())?.effort).toBe('OFF');
      expect((await s.training.state()).sets[0]).toMatchObject({
        type,
        rpe: 8.5,
        rir: 2,
        completedAt: s.clock.value,
      });
      expect((await s.training.summary(workout.id)).volumeKg).toBe(
        type === 'WARMUP' ? 0 : 320,
      );
      await s.training.finish(workout.id);
      const routine = await s.workoutTemplates.saveAsRoutine(
        workout.id,
        'Copy',
      );
      const targets = (await s.routines.detail(routine.id)).exercises[0]!
        .sets[0]!;
      expect(targets).toMatchObject({ type, rpe: 8.5, rir: 2 });
      expect('completedAt' in targets).toBe(false);
    } finally {
      s?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  },
);
