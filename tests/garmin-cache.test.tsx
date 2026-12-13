import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GarminAutoSync } from '../src/features/integrations/GarminAutoSync';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { createMemorySessionStore } from '../src/providers/supabaseAuth';
import { GarminSync } from '../src/services/garminSync';
import { setup } from './helpers/database';

vi.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: () => ({ remove: () => {} }),
  },
}));

describe('Garmin dashboard cache', () => {
  const diaryDate = '2026-09-05';
  const manual = 10000;
  const garmin = 3210;
  let system: Awaited<ReturnType<typeof setup>>;
  let service: GarminSync;
  let client: ReturnType<typeof createLocalQueryClient>;
  let root: ReactTestRenderer;
  const unsubscribers: (() => void)[] = [];

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    system = await setup();
    await system.healthProgress.logSteps({ diaryDate, steps: manual });
    client = createLocalQueryClient();
    service = new GarminSync(
      system.repo,
      createMemorySessionStore(),
      () => true,
      async () => [{ diaryDate, steps: garmin }],
      () => new Date(2026, 8, 5, 12),
    );
    await act(async () => {
      root = create(
        <QueryClientProvider client={client}>
          <GarminAutoSync service={service} />
        </QueryClientProvider>,
      );
    });
  });

  afterEach(async () => {
    unsubscribers.splice(0).forEach((stop) => stop());
    await act(async () => root.unmount());
    client.clear();
    await service.dispose();
    system.close();
    vi.unstubAllGlobals();
  });

  function watchDashboards(pending?: Promise<void>) {
    const keys = [
      ['today', system.ownerId, diaryDate],
      ['progress', system.ownerId, diaryDate, '30D', 'fr'],
    ];
    const snapshots: number[] = [];
    const observers = keys.map((queryKey) => {
      const observer = new QueryObserver(client, {
        queryKey,
        queryFn: async () => {
          const { totalSteps } =
            await system.healthProgress.getDayActivitySummary(diaryDate);
          snapshots.push(totalSteps);
          // Other work in the dashboard's Promise.all can finish after sync.
          await pending;
          return totalSteps;
        },
      });
      unsubscribers.push(observer.subscribe(() => {}));
      return observer;
    });
    return {
      snapshots,
      keys,
      displayed: () => observers.map((o) => o.getCurrentResult().data),
    };
  }

  it('discards pending initial reads of manual steps in Today and Progress when Garmin imports', async () => {
    const pending = Promise.withResolvers<void>();
    const views = watchDashboards(pending.promise);
    await vi.waitFor(() => expect(views.snapshots).toEqual([manual, manual]));
    expect(views.displayed()).toEqual([undefined, undefined]);
    await service.connect('test-key');
    pending.resolve();
    await vi.waitFor(() => expect(views.displayed()).toEqual([garmin, garmin]));
  });

  it('repairs both stale views on explicit sync even when the Garmin total is unchanged', async () => {
    await service.connect('test-key');
    const views = watchDashboards();
    await vi.waitFor(() => expect(views.displayed()).toEqual([garmin, garmin]));
    for (const key of views.keys) client.setQueryData(key, manual);
    expect(views.displayed()).toEqual([manual, manual]);
    await service.sync();
    await vi.waitFor(() => expect(views.displayed()).toEqual([garmin, garmin]));
  });
});
