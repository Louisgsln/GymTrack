import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import {
  calendarDays,
  customRange,
  dayCounts,
  displayDay,
  filterHistory,
  localDay,
  monthIntersects,
  parseDay,
  periodRange,
  shiftMonth,
  shiftPeriod,
} from '../src/features/history/dates';
import type { Workout } from '../src/types/entities';
import { setup } from './helpers/database';

const workout = (
  id: string,
  date: Date,
  status: Workout['status'] = 'FINISHED',
): Workout => ({
  id,
  ownerId: 'owner',
  revision: 1,
  createdAt: date.toISOString(),
  updatedAt: date.toISOString(),
  startedAt: date.toISOString(),
  finishedAt: date.toISOString(),
  title: id,
  notes: '',
  routineId: null,
  restEndsAt: null,
  privacy: 'PRIVATE',
  status,
});
it('validates real civil dates, leap years and inclusive custom ranges without normalizing invalid input', () => {
  expect(customRange('2024-02-29', '2024-02-29')).toEqual({
    start: '2024-02-29',
    end: '2024-02-29',
  });
  for (const date of [
    '2026-02-29',
    '2024-04-31',
    '2026-13-01',
    '2026-9-01',
    '09/01/2026',
    '2026-09-01T00:00:00Z',
    '',
    '0000-01-01',
  ])
    expect(parseDay(date)).toBeNull();
  expect(customRange('2026-09-02', '2026-09-01')).toBeNull();
  expect(parseDay('2000-02-29')).not.toBeNull();
  expect(parseDay('1900-02-29')).toBeNull();
});
it('builds Monday-based weeks across month and year boundaries, calendar months and years', () => {
  expect(periodRange('WEEK', '2026-01-01')).toEqual({
    start: '2025-12-29',
    end: '2026-01-04',
  });
  expect(periodRange('WEEK', '2026-01-04')).toEqual(
    periodRange('WEEK', '2026-01-01'),
  );
  expect(periodRange('MONTH', '2024-02-29')).toEqual({
    start: '2024-02-01',
    end: '2024-02-29',
  });
  expect(periodRange('MONTH', '2026-02-28')?.end).toBe('2026-02-28');
  expect(periodRange('YEAR', '2024-02-29')).toEqual({
    start: '2024-01-01',
    end: '2024-12-31',
  });
  expect(periodRange('ALL', '2024-02-29')).toBeNull();
});
it('navigates periods without end-of-month overflow and bounds extreme years', () => {
  expect(shiftMonth('2026-01-31', 1)).toBe('2026-02-01');
  expect(shiftPeriod('YEAR', '2024-02-29', 1)).toBe('2025-02-01');
  expect(shiftPeriod('WEEK', '2025-12-29', 1)).toBe('2026-01-05');
  expect(shiftMonth('0001-01-01', -1)).toBeNull();
  expect(shiftMonth('9999-12-01', 1)).toBeNull();
  expect(periodRange('WEEK', '9999-12-31')?.end).toBe('9999-12-31');
});
it('generates a six-row Monday-first calendar including adjacent months and leap days', () => {
  const days = calendarDays('2024-02-20');
  expect(days).toHaveLength(42);
  expect(days[0]).toBe('2024-01-29');
  expect(days[41]).toBe('2024-03-10');
  expect(days.filter((d) => d?.startsWith('2024-02'))).toHaveLength(29);
  expect(new Set(days).size).toBe(42);
  expect(calendarDays('9999-12-01')).toContain(null);
  expect(
    monthIntersects('2026-08-01', { start: '2026-08-31', end: '2026-09-06' }),
  ).toBe(true);
  expect(
    monthIntersects('2026-10-01', { start: '2026-08-31', end: '2026-09-06' }),
  ).toBe(false);
});
it('filters by local start date including both boundaries, excludes active/discarded and sorts ties deterministically', () => {
  const rows = [
    workout('before', new Date(2026, 8, 4, 23, 59, 59)),
    workout('first', new Date(2026, 8, 5, 0)),
    workout('z', new Date(2026, 8, 6, 23, 59, 59, 999)),
    workout('a', new Date(2026, 8, 6, 23, 59, 59, 999)),
    workout('after', new Date(2026, 8, 7, 0)),
    workout('active', new Date(2026, 8, 5, 12), 'ACTIVE'),
    workout('discarded', new Date(2026, 8, 5, 12), 'DISCARDED'),
  ];
  rows[1]!.finishedAt = new Date(2026, 8, 7, 12).toISOString();
  const result = filterHistory(rows, {
    start: '2026-09-05',
    end: '2026-09-06',
  });
  expect(result.map((r) => r.id)).toEqual(['a', 'z', 'first']);
  expect(filterHistory(result, null, '2026-09-06')).toHaveLength(2);
  expect(dayCounts(result)).toEqual(
    new Map([
      ['2026-09-06', 2],
      ['2026-09-05', 1],
    ]),
  );
  expect(rows[0]?.id).toBe('before');
  expect(localDay(new Date(2026, 8, 5, 0))).toBe('2026-09-05');
});
it('keeps local grouping correct at DST transitions and on both sides of UTC midnight', () => {
  const moduleUrl = pathToFileURL(
    resolve('src/features/history/dates.ts'),
  ).href;
  const cases = [
    {
      tz: 'Europe/Paris',
      times: [
        '2026-03-28T23:00:00Z',
        '2026-03-29T21:59:59Z',
        '2026-03-29T22:00:00Z',
      ],
      days: ['2026-03-29', '2026-03-29', '2026-03-30'],
    },
    {
      tz: 'Europe/Paris',
      times: [
        '2026-10-24T22:00:00Z',
        '2026-10-25T22:59:59Z',
        '2026-10-25T23:00:00Z',
      ],
      days: ['2026-10-25', '2026-10-25', '2026-10-26'],
    },
    {
      tz: 'America/Los_Angeles',
      times: ['2026-09-06T01:00:00Z'],
      days: ['2026-09-05'],
    },
    {
      tz: 'Pacific/Kiritimati',
      times: ['2026-09-05T12:00:00Z'],
      days: ['2026-09-06'],
    },
  ];
  for (const { tz, times, days } of cases) {
    const code = `import {localDay} from ${JSON.stringify(moduleUrl)}; process.stdout.write(JSON.stringify(${JSON.stringify(times)}.map(localDay)));`;
    const output = execFileSync(
      process.execPath,
      ['--input-type=module', '-e', code],
      { env: { ...process.env, TZ: tz }, encoding: 'utf8' },
    );
    expect(JSON.parse(output)).toEqual(days);
  }
});
it('formats civil day labels in French and English without UTC date drift', () => {
  expect(displayDay('2026-09-08', 'fr', { dateStyle: 'full' })).toBe(
    'mardi 8 septembre 2026',
  );
  expect(displayDay('2026-09-08', 'en', { dateStyle: 'full' })).toBe(
    'Tuesday, September 8, 2026',
  );
});

it('reopens real SQLite history without writes and excludes other owners, active and discarded sessions', async () => {
  const directory = mkdtempSync(resolve(tmpdir(), 'gymtrack-history-'));
  const file = resolve(directory, 'history.db');
  const owner = randomUUID();
  let system: Awaited<ReturnType<typeof setup>> | undefined;
  try {
    system = await setup(file, owner);
    system.clock.value = new Date(2026, 8, 8, 23, 59).toISOString();
    const finished = await system.training.start('Persistent');
    system.clock.value = new Date(2026, 8, 9, 1).toISOString();
    await system.training.finish(finished.id);
    const discarded = await system.training.start('Discarded');
    await system.training.finish(discarded.id, true);
    await system.training.start('Active');
    system.close();
    system = undefined;
    system = await setup(file);
    const foreign = await system.training.start('Other owner');
    await system.training.finish(foreign.id);
    system.close();
    system = undefined;
    system = await setup(file, owner);
    const queue = await system.db.all('SELECT * FROM sync_queue');
    const state = await system.training.state();
    const rows = filterHistory(
      state.history,
      customRange('2026-09-08', '2026-09-08'),
    );
    expect(rows.map((row) => row.id)).toEqual([finished.id]);
    expect(dayCounts(rows).get('2026-09-08')).toBe(1);
    expect(state.active?.title).toBe('Active');
    expect(await system.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  } finally {
    system?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
