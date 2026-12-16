import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { migrations } from '../src/database/migrations';
import { performanceIndexesMigration } from '../src/database/performanceIndexesMigration';
import {
  purgeExpiredOpReceipts,
  v20SyncPerfMigration,
} from '../src/database/v20SyncPerfMigration';
import { expoDatabase, type ExpoConnection } from '../src/database/expo';
import {
  DEFAULT_AUTO_COMPACT_SYNCED_THRESHOLD,
  getSyncStatusSummary,
  syncBidirectional,
} from '../src/sync/coordinator';
import type { BidirectionalSyncTransport } from '../src/sync/pull';
import { redirectSystemPath } from '../app/+native-intent';
import {
  mineralCopyEn,
  mineralCopyFr,
  tMineral,
  type MineralCopyKey,
} from '../src/i18n/mineralCopy';
import { setup } from './helpers/database';

describe('SQLite v19 & v20 performance indexes migrations', () => {
  it('registers versions 19 and 20, eliminates full table SCAN on every owner_id table + sync_queue composite lookup and ORDER BY created_at temp B-tree', () => {
    expect(migrations[migrations.length - 1]?.version).toBe(21);
    expect(performanceIndexesMigration.version).toBe(19);
    expect(v20SyncPerfMigration.version).toBe(20);

    const db = new DatabaseSync(':memory:');
    try {
      db.exec('PRAGMA foreign_keys = ON;');
      for (const m of migrations) {
        db.exec(m.sql);
      }

      const tables = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .all() as { name: string }[];

      const scannedTables: string[] = [];
      let checkedOwnerTables = 0;

      for (const { name } of tables) {
        const cols = db.prepare(`PRAGMA table_xinfo(${name})`).all() as {
          name: string;
        }[];
        if (!cols.some((c) => c.name === 'owner_id')) continue;
        checkedOwnerTables++;
        const plan = db
          .prepare(
            `EXPLAIN QUERY PLAN SELECT * FROM ${name} WHERE owner_id = 'owner-1'`,
          )
          .all() as { detail: string }[];
        if (plan.some((p) => p.detail.startsWith('SCAN'))) {
          scannedTables.push(name);
        }
      }

      expect(checkedOwnerTables).toBeGreaterThan(60);
      expect(scannedTables).toEqual([]);

      const syncPlan = db
        .prepare(
          "EXPLAIN QUERY PLAN SELECT * FROM sync_queue WHERE owner_id = 'u1' AND entity_type = 'workouts' AND entity_id = 'w1' AND status = 'PENDING'",
        )
        .all() as { detail: string }[];
      expect(
        syncPlan.some((p) =>
          p.detail.includes('idx_sync_queue_owner_entity_status'),
        ),
      ).toBe(true);

      const syncOrderPlan = db
        .prepare(
          "EXPLAIN QUERY PLAN SELECT * FROM sync_queue WHERE owner_id = 'u1' AND status = 'PENDING' ORDER BY created_at",
        )
        .all() as { detail: string }[];
      expect(
        syncOrderPlan.some((p) =>
          p.detail.includes('idx_sync_queue_owner_status_created'),
        ),
      ).toBe(true);
      expect(
        syncOrderPlan.some((p) => p.detail.includes('USE TEMP B-TREE')),
      ).toBe(false);
    } finally {
      db.close();
    }
  });

  it('purges old nutrition-op and health-op receipts from local_settings while preserving recent receipts and unrelated settings (P2-27)', async () => {
    const ownerId = randomUUID();
    const otherOwnerId = randomUUID();
    const app = await setup(':memory:', ownerId);
    try {
      await app.db.transaction(async (tx) => {
        await tx.run(
          "INSERT INTO local_settings(key, value) VALUES ('local_owner_id', ?)",
          [ownerId],
        );
        await tx.run('INSERT INTO local_settings(key, value) VALUES (?, ?)', [
          `rest-timer:${ownerId}`,
          '{"version":1,"seconds":90,"notifications":false}',
        ]);
        await tx.run('INSERT INTO local_settings(key, value) VALUES (?, ?)', [
          `nutrition-op:${otherOwnerId}:keep-other`,
          '{"kind":"single"}',
        ]);
        // 110 nutrition-op + 20 health-op receipts (130 total for ownerId)
        for (let i = 0; i < 110; i++) {
          await tx.run('INSERT INTO local_settings(key, value) VALUES (?, ?)', [
            `nutrition-op:${ownerId}:req-${i}`,
            JSON.stringify({ kind: 'single', seq: i }),
          ]);
        }
        for (let i = 0; i < 20; i++) {
          await tx.run('INSERT INTO local_settings(key, value) VALUES (?, ?)', [
            `health-op:${ownerId}:req-${i}`,
            JSON.stringify({ kind: 'water', seq: i }),
          ]);
        }
        // Plus one recent-rowid receipt explicitly stamped >30 days old
        await tx.run('INSERT INTO local_settings(key, value) VALUES (?, ?)', [
          `health-op:${ownerId}:stale-ts`,
          JSON.stringify({ createdAt: '2026-07-01T00:00:00.000Z' }),
        ]);
      });

      const deleted = await purgeExpiredOpReceipts(app.db, ownerId, {
        retainLatest: 100,
        maxAgeDays: 30,
        nowIso: '2026-09-15T12:00:00.000Z',
      });
      // 131 total owner receipts -> 1 stale timestamp + 30 over retainLatest = 31 deleted
      expect(deleted).toBe(31);

      const remainingOwnerReceipts = await app.db.all<{ key: string }>(
        'SELECT key FROM local_settings WHERE key LIKE ? OR key LIKE ?',
        [`nutrition-op:${ownerId}:%`, `health-op:${ownerId}:%`],
      );
      expect(remainingOwnerReceipts).toHaveLength(100);
      expect(
        remainingOwnerReceipts.some(
          (r) => r.key === `health-op:${ownerId}:stale-ts`,
        ),
      ).toBe(false);

      // Unrelated settings & other owners untouched
      expect(
        await app.db.first(
          "SELECT value FROM local_settings WHERE key = 'local_owner_id'",
        ),
      ).not.toBeNull();
      expect(
        await app.db.first('SELECT value FROM local_settings WHERE key = ?', [
          `rest-timer:${ownerId}`,
        ]),
      ).not.toBeNull();
      expect(
        await app.db.first('SELECT value FROM local_settings WHERE key = ?', [
          `nutrition-op:${otherOwnerId}:keep-other`,
        ]),
      ).not.toBeNull();
    } finally {
      app.close();
    }
  });
});

describe('expoDatabase reader PRAGMAs & ROLLBACK error preservation', () => {
  it('applies busy_timeout=5000 and foreign_keys=ON on the reader and preserves original error if ROLLBACK fails', async () => {
    const readerExecs: string[] = [];
    const reader: ExpoConnection = {
      execAsync: vi.fn(async (sql: string) => {
        readerExecs.push(sql);
      }),
      runAsync: vi.fn(async () => ({ lastInsertRowId: 1, changes: 1 })),
      getAllAsync: vi.fn(async () => []),
      getFirstAsync: vi.fn(async () => null),
    };

    const writerExecs: string[] = [];
    const writer: ExpoConnection = {
      execAsync: vi.fn(async (sql: string) => {
        writerExecs.push(sql);
        if (sql === 'ROLLBACK') {
          throw new Error('ROLLBACK_DISK_IO_ERROR');
        }
      }),
      runAsync: vi.fn(async () => ({ lastInsertRowId: 1, changes: 1 })),
      getAllAsync: vi.fn(async () => []),
      getFirstAsync: vi.fn(async () => null),
    };

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const db = expoDatabase(reader, writer);
      await db.all('SELECT 1');
      await db.first('SELECT 2');

      expect(readerExecs).toEqual([
        'PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;',
      ]);

      await expect(
        db.transaction(async () => {
          throw new Error('ORIGINAL_DOMAIN_FAILURE');
        }),
      ).rejects.toThrow('ORIGINAL_DOMAIN_FAILURE');

      expect(writerExecs).toContain('ROLLBACK');
    } finally {
      warnSpy.mockRestore();
    }
  });
});

describe('syncBidirectional automatic SYNCED compaction with anti-excess guard', () => {
  const noopTransport: BidirectionalSyncTransport = {
    applyOperation: async () => 'APPLIED',
    pullOwnerChanges: async () => ({ rows: [], hasMore: false }),
    getRemoteEntity: async () => null,
  };

  it('skips auto-compaction below threshold and compacts automatically above threshold after a clean cycle', async () => {
    const ownerId = randomUUID();
    const app = await setup(':memory:', ownerId);
    try {
      expect(DEFAULT_AUTO_COMPACT_SYNCED_THRESHOLD).toBe(200);

      // Insert 12 SYNCED rows directly
      const now = '2026-09-15T12:00:00.000Z';
      for (let i = 0; i < 12; i++) {
        await app.db.run(
          `INSERT INTO sync_queue(operation_id, owner_id, entity_type, entity_id, operation, payload, base_revision, created_at, status, next_attempt_at)
           VALUES (?,?, 'water_logs', ?, 'UPSERT', '{}', ?, ?, 'SYNCED', ?)`,
          [randomUUID(), ownerId, randomUUID(), i, now, now],
        );
      }

      // Below default threshold (12 <= 200): anti-excess guard skips compaction
      const belowSummary = await syncBidirectional(
        app.db,
        ownerId,
        noopTransport,
        { now: () => now },
      );
      expect(belowSummary.compactedSyncedOps).toBe(0);
      expect((await getSyncStatusSummary(app.db, ownerId)).synced).toBe(12);

      // Above custom threshold (12 > 10): auto-compacts down to retainLatest (floor(10/2) = 5)
      const aboveSummary = await syncBidirectional(
        app.db,
        ownerId,
        noopTransport,
        { now: () => now, autoCompactThreshold: 10 },
      );
      expect(aboveSummary.compactedSyncedOps).toBe(7);
      expect((await getSyncStatusSummary(app.db, ownerId)).synced).toBe(5);
    } finally {
      app.close();
    }
  });
});

describe('+native-intent routing edge cases', () => {
  it.each([
    ['gymtrack://account/register', '/account/register'],
    ['https://gymtrack.app/account/register', '/account/register'],
    ['gymtrack://account/forgot', '/account/forgot'],
    ['gymtrack://account/login#access_token=secret', '/account/login'],
    [
      'gymtrack://account/recovery?code=abc%2B1&extra=drop',
      '/account/recovery?code=abc%2B1',
    ],
    [
      'gymtrack://diary/entry-7?date=2026-09-15&action=search&section=analytics',
      '/diary?date=2026-09-15&action=search&section=analytics&entityId=entry-7',
    ],
    ['gymtrack://plan/routine-9', '/plan?entityId=routine-9'],
    ['gymtrack://workout/w-42', '/train?entityId=w-42'],
    [
      'gymtrack://progress?section=medication&date=2026-09-15',
      '/progress?date=2026-09-15&section=medication',
    ],
    [
      'gymtrack://progress?section=not-real&date=2026-02-31&evil=1',
      '/progress',
    ],
    [
      'gymtrack://history/session-1?date=2026-09-15',
      '/history?date=2026-09-15&entityId=session-1',
    ],
    ['gymtrack://notifications/notif-99', '/notifications?entityId=notif-99'],
    [
      'gymtrack://meal-plan/mp-3?section=grocery&date=2026-09-15',
      '/meal-plan?date=2026-09-15&section=grocery&entityId=mp-3',
    ],
    ['exp://127.0.0.1:8081', 'exp://127.0.0.1:8081'],
  ])('normalizes %s -> %s', (input, expected) => {
    expect(redirectSystemPath({ path: input, initial: true })).toBe(expected);
  });
});

describe('mineralCopy i18n parity & repo hygiene configs', () => {
  it('maintains 100% FR/EN parity and mineral.* prefix in mineralCopy.ts', () => {
    const frKeys = Object.keys(mineralCopyFr).sort() as MineralCopyKey[];
    const enKeys = Object.keys(mineralCopyEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThanOrEqual(45);

    for (const key of frKeys) {
      expect(key.startsWith('mineral.')).toBe(true);
      expect(tMineral('fr', key).trim().length).toBeGreaterThan(0);
      expect(tMineral('en', key).trim().length).toBeGreaterThan(0);
    }
  });

  it('removes dead src/providers/supabase.ts and configures metro.config.js & .easignore exclusions', () => {
    const root = process.cwd();
    expect(existsSync(join(root, 'src', 'providers', 'supabase.ts'))).toBe(
      false,
    );
    expect(existsSync(join(root, 'metro.config.js'))).toBe(true);
    expect(existsSync(join(root, '.easignore'))).toBe(true);

    const easignore = readFileSync(join(root, '.easignore'), 'utf8');
    expect(easignore).toContain('Maquettes/');
    expect(easignore).toContain('artifacts/');
    expect(easignore).toContain('dist/');
    expect(easignore).toContain('web/dist/');

    const requireFn = createRequire(import.meta.url);
    const metroConfig = requireFn(join(root, 'metro.config.js')) as {
      resolver?: { blockList?: RegExp[] };
    };
    const blockList = metroConfig.resolver?.blockList ?? [];
    expect(Array.isArray(blockList)).toBe(true);
    for (const dir of ['Maquettes', 'artifacts', 'dist', 'web', 'supabase']) {
      const sampleAbs = join(root, dir, 'sample.txt');
      expect(
        blockList.some((re) => re.test(sampleAbs)),
        `Expected metro blockList to match ${sampleAbs}`,
      ).toBe(true);
    }
    expect(
      blockList.some((re) => re.test(join(root, 'src', 'services', 'auth.ts'))),
    ).toBe(false);
  });

  it('disables Metro lazy bundle splitting for --no-dev, --go, and --tunnel previews', () => {
    const metroPath = join(process.cwd(), 'metro.config.js');
    const requireFn = createRequire(import.meta.url);
    const savedArgv = [...process.argv];
    const savedLazy = process.env.EXPO_NO_METRO_LAZY;

    try {
      for (const flag of ['--no-dev', '--go', '--tunnel']) {
        delete process.env.EXPO_NO_METRO_LAZY;
        process.argv = [...savedArgv, flag];
        delete requireFn.cache[metroPath];
        requireFn(metroPath);
        expect(process.env.EXPO_NO_METRO_LAZY).toBe('1');
      }

      delete process.env.EXPO_NO_METRO_LAZY;
      process.argv = savedArgv.filter(
        (arg) => arg !== '--no-dev' && arg !== '--go' && arg !== '--tunnel',
      );
      delete requireFn.cache[metroPath];
      requireFn(metroPath);
      expect(process.env.EXPO_NO_METRO_LAZY).toBeUndefined();
    } finally {
      process.argv = savedArgv;
      if (savedLazy === undefined) {
        delete process.env.EXPO_NO_METRO_LAZY;
      } else {
        process.env.EXPO_NO_METRO_LAZY = savedLazy;
      }
      delete requireFn.cache[metroPath];
    }
  });
});
