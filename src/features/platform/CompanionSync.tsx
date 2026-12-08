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
      reading = false,
      dirty = false,
      delay: ReturnType<typeof setTimeout>;
    const schedule = () => {
      dirty = true;
      clearTimeout(delay);
      delay = setTimeout(refresh, 400);
    };
    async function refresh() {
      if (!active || reading || !dirty) return;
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
        if (active && dirty) schedule();
      }
    }
    schedule();
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') schedule();
    });
    const updates = client.getQueryCache().subscribe((e) => {
      if (
        e.type === 'updated' &&
        (e.action.type === 'success' || e.action.type === 'invalidate')
      )
        schedule();
    });
    const timer = setInterval(schedule, 60000);
    return () => {
      active = false;
      clearTimeout(delay);
      clearInterval(timer);
      updates();
      foreground.remove();
    };
  }, [services, client, locale, dark]);
  return null;
}
