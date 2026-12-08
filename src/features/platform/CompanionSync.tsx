import { useEffect } from 'react';
import { AppState } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { useQueryClient } from '@tanstack/react-query';
import { useServices } from '../../providers/AppProvider';
import { usePreferences } from '../../store/preferences';
import { localDiaryDate } from '../nutrition/calculations';
import { reportError } from '../../utils/errors';
import { useTheme } from '../../theme/useTheme';
import { palettes } from '../../theme/colors';

const bridge = requireOptionalNativeModule<{
  publish(payload: string): Promise<void>;
}>('GymTrackCompanions');
export function CompanionSync() {
  const { ecosystemPlatform: services } = useServices(),
    client = useQueryClient();
  const locale = usePreferences((s) => s.locale),
    dark = useTheme() === palettes.dark;
  useEffect(() => {
    if (!bridge) return;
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
      delay = setTimeout(refresh, 400);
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
        const [watch, bundle] = await Promise.all([
          services.wearablesWidgets.buildWatchSyncSnapshot(date),
          services.wearablesWidgets.buildWidgetSnapshots(date),
        ]);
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
        (e.action.type === 'success' || e.action.type === 'invalidate')
      )
        schedule();
    });
    return () => {
      active = false;
      if (delay !== undefined) clearTimeout(delay);
      stopTimer();
      updates();
      foreground.remove();
    };
  }, [services, client, locale, dark]);
  return null;
}
