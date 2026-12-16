import { useEffect } from 'react';
import { AppState } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { useQueryClient } from '@tanstack/react-query';
import { useServices } from '../../providers/AppProvider';
import { registerCompanionSnapshotCleaner } from '../../services/gdpr';
import { usePreferences } from '../../store/preferences';
import { localDiaryDate } from '../nutrition/calculations';
import { reportError } from '../../utils/errors';
import { useTheme } from '../../theme/useTheme';
import {
  buildCompanionSnapshots,
  COMPANION_SYNC_DEBOUNCE_MS,
  isCompanionRelevantQueryKey,
} from '../../services/wearablesWidgets';
import { palettes } from '../../theme/colors';

export { COMPANION_SYNC_DEBOUNCE_MS, isCompanionRelevantQueryKey };

const bridge = requireOptionalNativeModule<{
  publish(payload: string): Promise<void>;
  clearSnapshot?(): Promise<void>;
}>('GymTrackCompanions');

export async function clearCompanionSnapshot(): Promise<void> {
  if (!bridge?.clearSnapshot) return;
  try {
    await bridge.clearSnapshot();
  } catch (error) {
    reportError('companions.clear', error);
  }
}

registerCompanionSnapshotCleaner(clearCompanionSnapshot);

export function CompanionSync() {
  const { ecosystemPlatform: services, authSync, routines } = useServices(),
    client = useQueryClient();
  const locale = usePreferences((s) => s.locale),
    dark = useTheme() === palettes.dark;
  const activeAccountId = authSync.auth.getState().session?.accountId ?? null;
  useEffect(() => {
    if (!bridge) return;
    if (!activeAccountId) {
      void clearCompanionSnapshot();
      return;
    }
    let previous = '';
    let active = true,
      appActive = (AppState.currentState ?? 'active') === 'active',
      reading = false,
      dirty = false,
      delay: ReturnType<typeof setTimeout> | undefined,
      timer: ReturnType<typeof setInterval> | null = null;
    const schedule = () => {
      if (!active || !appActive) return;
      dirty = true;
      if (delay !== undefined) clearTimeout(delay);
      delay = setTimeout(refresh, COMPANION_SYNC_DEBOUNCE_MS);
    };
    const startTimer = () => {
      if (timer === null && active) {
        timer = setInterval(schedule, 60000);
      }
    };
    const stopTimer = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };
    async function refresh() {
      if (!active || !appActive || reading || !dirty) return;
      dirty = false;
      reading = true;
      try {
        const date = localDiaryDate(new Date());
        const repo = routines?.repository?.entities;
        const { watch, widgets: bundle } =
          repo && repo.ownerId === activeAccountId
            ? await buildCompanionSnapshots(repo, activeAccountId, date)
            : await Promise.all([
                services.wearablesWidgets.buildWatchSyncSnapshot(date),
                services.wearablesWidgets.buildWidgetSnapshots(date),
              ]).then(([w, b]) => ({ watch: w, widgets: b }));
        const payload = JSON.stringify({
          version: 1,
          locale,
          dark,
          watch: { ...watch, generatedAt: undefined },
          widgets: bundle.widgets,
        });
        if (active && previous !== payload) {
          await bridge!.publish(payload);
          previous = payload;
        }
      } catch (error) {
        if (active) reportError('companions', error);
      } finally {
        reading = false;
        if (active && appActive && dirty) schedule();
      }
    }
    if (appActive) {
      startTimer();
      schedule();
    }
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        appActive = true;
        startTimer();
        schedule();
      } else {
        appActive = false;
        stopTimer();
        if (delay !== undefined) {
          clearTimeout(delay);
          delay = undefined;
        }
      }
    });
    const updates = client.getQueryCache().subscribe((e) => {
      if (
        appActive &&
        e.type === 'updated' &&
        (e.action.type === 'invalidate' || e.action.type === 'setState') &&
        isCompanionRelevantQueryKey(e.query.queryKey)
      ) {
        schedule();
      }
    });
    const mutations = client.getMutationCache().subscribe((e) => {
      if (appActive && e.type === 'updated' && e.action.type === 'success') {
        schedule();
      }
    });
    return () => {
      active = false;
      if (delay !== undefined) clearTimeout(delay);
      stopTimer();
      updates();
      mutations();
      foreground.remove();
    };
  }, [activeAccountId, services, routines, client, locale, dark]);
  return null;
}
