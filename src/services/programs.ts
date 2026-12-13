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
  async week(tx: SqlConnection = this.repo.db) {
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
         AND json_extract(e.payload, '$.deletedAt') IS NULL
       ORDER BY p.position, p.id, e.position, e.id`,
      [this.repo.ownerId],
    );
    return resolveWeek(
      rows.map((row) => ({
        program: schemas.programs.parse(JSON.parse(row.program)),
        item: schemas.program_routines.parse(JSON.parse(row.item)),
        routine: schemas.routines.parse(JSON.parse(row.routine)),
      })),
    );
  }
  assignDay(day: number, entryId: string | null) {
    return this.repo.db.transaction(async (tx) => {
      assertWeekday(day);
      const items = (await this.week(tx)).map(({ item }) => item);
      return this.writeDay(day, entryId, items, tx);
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

      const items = (await this.week(tx)).map(({ item }) => item);
      const siblings = items.filter((item) => item.programId === programId);
      let entry = siblings.find((item) => item.routineId === routineId);
      if (!entry) {
        // Save the new occurrence with its day in a single sync operation.
        entry = this.newEntry(programId, routineId, siblings);
        items.push(entry);
      }
      return this.writeDay(day, entry.id, items, tx);
    });
  }
  private async writeDay(
    day: number,
    entryId: string | null,
    items: ProgramRoutine[],
    tx: SqlConnection,
  ) {
    if (entryId !== null && !items.some((item) => item.id === entryId))
      throw new DomainError('NOT_FOUND');
    // Remove all claims, including any hidden by conflict resolution.
    for (const item of items) {
      const previous = item.weekdays ?? [];
      const selected = item.id === entryId;
      if (previous.includes(day) === selected) continue;
      const weekdays = selected
        ? [...previous, day].sort((a, b) => a - b)
        : previous.filter((d) => d !== day);
      await this.repo.save('program_routines', { ...item, weekdays }, tx);
    }
  }
  startScheduled(day: number, expectedEntryId: string) {
    return this.repo.db.transaction(async (tx) => {
      assertWeekday(day);
      const entry = (await this.week(tx)).find(({ weekdays }) =>
        weekdays.includes(day),
      );
      if (!entry || entry.item.id !== expectedEntryId)
        throw new DomainError('CONFLICT');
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
      const deletedAt = this.repo.runtime.now();
      for (const item of await this.entries(id, tx))
        await this.repo.save('program_routines', { ...item, deletedAt }, tx);
      await this.repo.save('programs', { ...program, deletedAt }, tx);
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
