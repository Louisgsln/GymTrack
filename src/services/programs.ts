import type { SqlConnection } from '../database/connection';
import { EntityRepository } from '../repositories/entities';
import { RoutineRepository } from '../repositories/routines';
import { schemas, type ProgramRoutine } from '../types/entities';
import { assertPermutation } from '../features/routines/model';
import { resolveWeek } from '../features/programs/week';
import { DomainError } from '../utils/errors';
import { WorkoutTemplateService } from './workoutTemplates';

function assertWeekday(day: number) {
  if (!Number.isInteger(day) || day < 1 || day > 7)
    throw new DomainError('INVALID_DATE_RANGE');
}

export const activeProgramSettingKey = (ownerId: string) =>
  `active-program:${ownerId}`;

export type ProgramScheduleMode = 'WEEKLY' | 'ROTATION';

export type ProgramScheduleSettings = {
  mode: ProgramScheduleMode;
  deloadWeek: boolean;
  nextRotationIndex: number;
};

export const programScheduleSettingKey = (ownerId: string, programId: string) =>
  `program-schedule:${ownerId}:${programId}`;

const DEFAULT_SCHEDULE_SETTINGS: ProgramScheduleSettings = {
  mode: 'WEEKLY',
  deloadWeek: false,
  nextRotationIndex: 0,
};

function parseScheduleSettings(raw?: string | null): ProgramScheduleSettings {
  if (!raw) return { ...DEFAULT_SCHEDULE_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<ProgramScheduleSettings>;
    const mode: ProgramScheduleMode =
      parsed.mode === 'ROTATION' ? 'ROTATION' : 'WEEKLY';
    const deloadWeek = parsed.deloadWeek === true;
    const nextRotationIndex =
      typeof parsed.nextRotationIndex === 'number' &&
      Number.isInteger(parsed.nextRotationIndex) &&
      parsed.nextRotationIndex >= 0
        ? parsed.nextRotationIndex
        : 0;
    return { mode, deloadWeek, nextRotationIndex };
  } catch {
    return { ...DEFAULT_SCHEDULE_SETTINGS };
  }
}

export class ProgramService {
  private readonly routines: RoutineRepository;
  constructor(private readonly repo: EntityRepository) {
    this.routines = new RoutineRepository(repo);
  }
  private async live(id: string, tx: SqlConnection) {
    const program = await this.repo.get('programs', id, tx);
    if (program.deletedAt) throw new DomainError('NOT_FOUND');
    return program;
  }
  async activeProgramId(
    tx: SqlConnection = this.repo.db,
  ): Promise<string | null> {
    const row = await tx.first<{ value: string }>(
      'SELECT value FROM local_settings WHERE key=?',
      [activeProgramSettingKey(this.repo.ownerId)],
    );
    if (!row?.value) return null;
    try {
      const program = await this.live(row.value, tx);
      return program.id;
    } catch {
      return null;
    }
  }
  setActiveProgram(id: string | null) {
    return this.repo.db.transaction(async (tx) => {
      const key = activeProgramSettingKey(this.repo.ownerId);
      if (id === null) {
        await tx.run('DELETE FROM local_settings WHERE key=?', [key]);
        return null;
      }
      const program = await this.live(id, tx);
      await tx.run(
        'INSERT INTO local_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
        [key, program.id],
      );
      return program.id;
    });
  }
  async list(tx: SqlConnection = this.repo.db) {
    return (await this.repo.list('programs', tx))
      .filter((p) => !p.deletedAt)
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  }
  private async entries(id: string, tx: SqlConnection) {
    return (await this.repo.list('program_routines', tx))
      .filter((r) => r.programId === id && !r.deletedAt)
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  }
  private async entry(id: string, tx: SqlConnection) {
    const entry = await this.repo.get('program_routines', id, tx);
    if (entry.deletedAt) throw new DomainError('NOT_FOUND');
    await this.live(entry.programId, tx);
    return entry;
  }
  async week(
    tx: SqlConnection = this.repo.db,
    options?: { allPrograms?: boolean; programId?: string | null },
  ) {
    const filterProgramId = options?.allPrograms
      ? null
      : options?.programId !== undefined
        ? options.programId
        : await this.activeProgramId(tx);
    const params: string[] = [this.repo.ownerId];
    const programClause = filterProgramId ? ' AND p.id = ?' : '';
    if (filterProgramId) params.push(filterProgramId);
    const rows = await tx.all<{
      program: string;
      item: string;
      routine: string;
    }>(
      `SELECT p.payload AS program, e.payload AS item, r.payload AS routine
       FROM program_routines e
       JOIN programs p ON p.id = e.program_id AND p.owner_id = e.owner_id
       JOIN routines r ON r.id = e.routine_id AND r.owner_id = e.owner_id
       WHERE e.owner_id = ? AND p.deleted_at IS NULL AND r.deleted_at IS NULL
         AND json_extract(e.payload, '$.deletedAt') IS NULL${programClause}
       ORDER BY p.position, p.id, e.position, e.id`,
      params,
    );
    return resolveWeek(
      rows.map((row) => ({
        program: schemas.programs.parse(JSON.parse(row.program)),
        item: schemas.program_routines.parse(JSON.parse(row.item)),
        routine: schemas.routines.parse(JSON.parse(row.routine)),
      })),
    );
  }
  assignDay(day: number, entryId: string | null, programId?: string | null) {
    return this.updateDay(
      day,
      programId,
      entryId === null ? null : { entryId, assigned: true },
    );
  }
  removeFromDay(day: number, entryId: string, programId?: string | null) {
    return this.updateDay(day, programId, { entryId, assigned: false });
  }
  private updateDay(
    day: number,
    programId: string | null | undefined,
    change: { entryId: string; assigned: boolean } | null,
  ) {
    return this.repo.db.transaction(async (tx) => {
      assertWeekday(day);
      const entries = await this.week(
        tx,
        programId ? { programId } : undefined,
      );
      if (change === null) {
        for (const { item } of entries) {
          await this.writeDay(day, item, false, tx);
        }
        return;
      }
      const entry = entries.find(({ item }) => item.id === change.entryId);
      if (!entry) throw new DomainError('NOT_FOUND');
      await this.writeDay(day, entry.item, change.assigned, tx);
    });
  }
  shiftWeeklySchedule(
    days = 1,
    options?: { allPrograms?: boolean; programId?: string | null },
  ) {
    return this.repo.db.transaction(async (tx) => {
      if (!Number.isInteger(days)) throw new DomainError('INVALID_DATE_RANGE');
      const delta = ((days % 7) + 7) % 7;
      const current = await this.week(tx, options);
      if (delta === 0) return current;
      for (const { item, weekdays } of current) {
        const previous = item.weekdays ?? [];
        if (weekdays.length === 0 && previous.length === 0) continue;
        const shifted = [
          ...new Set(weekdays.map((d) => ((d - 1 + delta) % 7) + 1)),
        ].sort((a, b) => a - b);
        const unchanged =
          shifted.length === previous.length &&
          shifted.every((d, idx) => d === previous[idx]);
        if (unchanged) continue;
        await this.repo.save(
          'program_routines',
          { ...item, weekdays: shifted },
          tx,
        );
      }
      return this.week(tx, options);
    });
  }
  async getScheduleSettings(
    programId: string,
    tx: SqlConnection = this.repo.db,
  ): Promise<ProgramScheduleSettings> {
    await this.live(programId, tx);
    const row = await tx.first<{ value: string }>(
      'SELECT value FROM local_settings WHERE key=?',
      [programScheduleSettingKey(this.repo.ownerId, programId)],
    );
    return parseScheduleSettings(row?.value);
  }
  setScheduleSettings(
    programId: string,
    patch: Partial<ProgramScheduleSettings>,
  ): Promise<ProgramScheduleSettings> {
    return this.repo.db.transaction(async (tx) => {
      const current = await this.getScheduleSettings(programId, tx);
      if (
        patch.mode !== undefined &&
        patch.mode !== 'WEEKLY' &&
        patch.mode !== 'ROTATION'
      ) {
        throw new DomainError('INVALID_DATE_RANGE');
      }
      if (
        patch.nextRotationIndex !== undefined &&
        (!Number.isInteger(patch.nextRotationIndex) ||
          patch.nextRotationIndex < 0)
      ) {
        throw new DomainError('INVALID_DATE_RANGE');
      }
      const next: ProgramScheduleSettings = {
        mode: patch.mode ?? current.mode,
        deloadWeek: patch.deloadWeek ?? current.deloadWeek,
        nextRotationIndex: patch.nextRotationIndex ?? current.nextRotationIndex,
      };
      await tx.run(
        'INSERT INTO local_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
        [
          programScheduleSettingKey(this.repo.ownerId, programId),
          JSON.stringify(next),
        ],
      );
      return next;
    });
  }
  async nextRotationEntry(programId: string, tx: SqlConnection = this.repo.db) {
    await this.live(programId, tx);
    const items = await this.entries(programId, tx);
    if (items.length === 0) return null;
    const settings = await this.getScheduleSettings(programId, tx);
    const index =
      ((settings.nextRotationIndex % items.length) + items.length) %
      items.length;
    const item = items[index]!;
    const routine = await this.routines.live(item.routineId, tx);
    return {
      index,
      total: items.length,
      item,
      routine,
      deloadWeek: settings.deloadWeek,
    };
  }
  advanceRotation(programId: string, step = 1) {
    return this.repo.db.transaction(async (tx) => {
      if (!Number.isInteger(step)) throw new DomainError('INVALID_DATE_RANGE');
      await this.live(programId, tx);
      const items = await this.entries(programId, tx);
      const settings = await this.getScheduleSettings(programId, tx);
      const nextIndex =
        items.length === 0
          ? 0
          : (((settings.nextRotationIndex + step) % items.length) +
              items.length) %
            items.length;
      const next: ProgramScheduleSettings = {
        ...settings,
        nextRotationIndex: nextIndex,
      };
      await tx.run(
        'INSERT INTO local_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
        [
          programScheduleSettingKey(this.repo.ownerId, programId),
          JSON.stringify(next),
        ],
      );
      return next;
    });
  }
  startNextRotation(programId: string) {
    return this.repo.db.transaction(async (tx) => {
      const next = await this.nextRotationEntry(programId, tx);
      if (!next) throw new DomainError('EMPTY_ROUTINE');
      const workout = await new WorkoutTemplateService(
        this.repo,
      ).startRoutineInTransaction(next.item.routineId, tx);
      const settings = await this.getScheduleSettings(programId, tx);
      const nextIndex = (next.index + 1) % next.total;
      await tx.run(
        'INSERT INTO local_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
        [
          programScheduleSettingKey(this.repo.ownerId, programId),
          JSON.stringify({ ...settings, nextRotationIndex: nextIndex }),
        ],
      );
      return {
        workout,
        entry: next.item,
        routine: next.routine,
        nextIndex,
        deloadWeek: next.deloadWeek,
      };
    });
  }
  scheduleRoutine(
    day: number,
    routineId: string,
    destination: { programId: string } | { newProgramName: string },
  ): Promise<void> {
    return this.repo.db.transaction(async (tx) => {
      assertWeekday(day);
      await this.routines.live(routineId, tx);
      let programId: string;
      if ('programId' in destination) {
        programId = (await this.live(destination.programId, tx)).id;
      } else {
        if ((await this.list(tx)).length) throw new DomainError('CONFLICT');
        programId = (
          await this.insertProgram(destination.newProgramName, 0, tx)
        ).id;
      }

      const siblings = (await this.week(tx, { programId })).map(
        ({ item }) => item,
      );
      // Save a new occurrence with its day in a single sync operation.
      const entry =
        siblings.find((item) => item.routineId === routineId) ??
        this.newEntry(programId, routineId, siblings);
      await this.writeDay(day, entry, true, tx);
    });
  }
  private async writeDay(
    day: number,
    item: ProgramRoutine,
    assigned: boolean,
    tx: SqlConnection,
  ) {
    const previous = item.weekdays ?? [];
    if (previous.includes(day) === assigned) return;
    const weekdays = assigned
      ? [...previous, day].sort((a, b) => a - b)
      : previous.filter((d) => d !== day);
    await this.repo.save('program_routines', { ...item, weekdays }, tx);
  }
  startScheduled(day: number, expectedEntryId: string) {
    return this.repo.db.transaction(async (tx) => {
      assertWeekday(day);
      const entry = (await this.week(tx)).find(
        ({ item, weekdays }) =>
          item.id === expectedEntryId && weekdays.includes(day),
      );
      if (!entry) throw new DomainError('CONFLICT');
      return new WorkoutTemplateService(this.repo).startRoutineInTransaction(
        entry.item.routineId,
        tx,
      );
    });
  }
  detail(id: string) {
    return this.repo.db.transaction(async (tx) => {
      const program = await this.live(id, tx);
      const entries = [];
      for (const item of await this.entries(id, tx))
        entries.push({
          item,
          routine: await this.routines.live(item.routineId, tx),
        });
      return { program, entries };
    });
  }
  create(name: string) {
    return this.repo.db.transaction(async (tx) => {
      const siblings = await this.list(tx);
      const position = Math.max(-1, ...siblings.map((p) => p.position)) + 1;
      return this.insertProgram(name, position, tx);
    });
  }
  private insertProgram(name: string, position: number, tx: SqlConnection) {
    return this.repo.save(
      'programs',
      { ...this.repo.base(), name, notes: '', position, deletedAt: null },
      tx,
    );
  }
  update(id: string, input: unknown) {
    const patch = schemas.programs
      .pick({ name: true, notes: true })
      .partial()
      .strict()
      .parse(input);
    return this.repo.db.transaction(async (tx) =>
      this.repo.save(
        'programs',
        { ...(await this.live(id, tx)), ...patch },
        tx,
      ),
    );
  }
  addRoutine(id: string, routineId: string) {
    return this.repo.db.transaction(async (tx) => {
      await this.live(id, tx);
      await this.routines.live(routineId, tx);
      const entries = await this.entries(id, tx);
      return this.repo.save(
        'program_routines',
        this.newEntry(id, routineId, entries),
        tx,
      );
    });
  }
  private newEntry(
    programId: string,
    routineId: string,
    entries: ProgramRoutine[],
  ): ProgramRoutine {
    return {
      ...this.repo.base(),
      programId,
      routineId,
      position: Math.max(-1, ...entries.map((r) => r.position)) + 1,
      deletedAt: null,
    };
  }
  removeRoutine(id: string) {
    return this.repo.db.transaction(async (tx) =>
      this.repo.save(
        'program_routines',
        { ...(await this.entry(id, tx)), deletedAt: this.repo.runtime.now() },
        tx,
      ),
    );
  }
  reorderRoutines(id: string, ids: string[]) {
    return this.repo.db.transaction(async (tx) => {
      await this.live(id, tx);
      const entries = await this.entries(id, tx);
      assertPermutation(ids, entries);
      for (const item of entries)
        if (item.position !== ids.indexOf(item.id))
          await this.repo.save(
            'program_routines',
            { ...item, position: ids.indexOf(item.id) },
            tx,
          );
    });
  }
  reorder(ids: string[]) {
    return this.repo.db.transaction(async (tx) => {
      const rows = await this.list(tx);
      assertPermutation(ids, rows);
      for (const item of rows)
        if (item.position !== ids.indexOf(item.id))
          await this.repo.save(
            'programs',
            { ...item, position: ids.indexOf(item.id) },
            tx,
          );
    });
  }
  duplicate(id: string, name: string) {
    return this.repo.db.transaction(async (tx) => {
      const source = await this.live(id, tx);
      const siblings = await this.list(tx);
      const program = await this.repo.save(
        'programs',
        {
          ...source,
          ...this.repo.base(),
          name,
          position: Math.max(-1, ...siblings.map((p) => p.position)) + 1,
        },
        tx,
      );
      for (const item of await this.entries(id, tx)) {
        await this.routines.live(item.routineId, tx);
        await this.repo.save(
          'program_routines',
          { ...item, ...this.repo.base(), programId: program.id, weekdays: [] },
          tx,
        );
      }
      return program;
    });
  }
  remove(id: string) {
    return this.repo.db.transaction(async (tx) => {
      const program = await this.live(id, tx);
      const activeId = await this.activeProgramId(tx);
      const deletedAt = this.repo.runtime.now();
      for (const item of await this.entries(id, tx))
        await this.repo.save('program_routines', { ...item, deletedAt }, tx);
      await this.repo.save('programs', { ...program, deletedAt }, tx);
      if (activeId === id) {
        await tx.run('DELETE FROM local_settings WHERE key=?', [
          activeProgramSettingKey(this.repo.ownerId),
        ]);
      }
      await tx.run('DELETE FROM local_settings WHERE key=?', [
        programScheduleSettingKey(this.repo.ownerId, id),
      ]);
    });
  }
  startEntry(id: string) {
    return this.repo.db.transaction(async (tx) => {
      const entry = await this.entry(id, tx);
      return new WorkoutTemplateService(this.repo).startRoutineInTransaction(
        entry.routineId,
        tx,
      );
    });
  }
}
