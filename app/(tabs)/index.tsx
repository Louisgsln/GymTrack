import { useRef } from 'react';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Page, Label, Button } from '../../src/components/ui';
import { useAction } from '../../src/hooks/useAction';
import { useTranslation } from '../../src/i18n/useTranslation';
import { tToday } from '../../src/i18n/today';
import { tMineral } from '../../src/i18n/mineralCopy';
import { localDiaryDate } from '../../src/features/nutrition/calculations';
import { useServices } from '../../src/providers/AppProvider';
import {
  usePreferences,
  useTrainingInterest,
} from '../../src/store/preferences';
import { Alert, View } from 'react-native';
import { DomainError } from '../../src/utils/errors';
import { weekdayForDate } from '../../src/features/programs/week';
import {
  ConnectedTodayView,
  type ScheduledStart,
} from '../../src/features/today/ConnectedTodayView';
import type {
  GlobalSearchDomain,
  GlobalSearchResultItem,
} from '../../src/services/globalSearch';
import type { SearchHistoryScope } from '../../src/types/ecosystemPlatform';

export function searchHistoryScopeForDomain(
  domain: GlobalSearchDomain,
): SearchHistoryScope {
  switch (domain) {
    case 'EXERCISES':
    case 'ROUTINES':
    case 'WORKOUTS':
      return 'EXERCISE';
    case 'RECIPES':
    case 'MEAL_PLANS':
      return 'RECIPE';
    case 'FOODS':
    case 'SAVED_MEALS':
      return 'FOOD';
  }
}

export type TodaySearchTargetPath =
  '/' | '/diary' | '/plan' | '/meal-plan' | '/history' | '/train' | '/profile';

export interface ResolvedGlobalSearchNavigation {
  pathname: TodaySearchTargetPath;
  params: Record<string, string>;
}

export function resolveGlobalSearchNavigation(
  item: GlobalSearchResultItem,
  rawQuery?: string,
): ResolvedGlobalSearchNavigation | null {
  let pathname: TodaySearchTargetPath | null = null;
  switch (item.route) {
    case 'diary':
      pathname = '/diary';
      break;
    case 'plan':
      pathname = '/plan';
      break;
    case 'meal-plan':
    case '/meal-plan':
      pathname = '/meal-plan';
      break;
    case 'history':
    case '/history':
      pathname = '/history';
      break;
    case 'train':
    case 'workout':
      pathname = '/train';
      break;
    case 'profile':
      pathname = '/profile';
      break;
    case 'today':
      pathname = '/';
      break;
  }
  if (!pathname) return null;

  const params: Record<string, string> = {
    ...(item.params ?? {}),
  };
  if (!params.entityId) {
    params.entityId = item.id;
  }
  if (!params.section) {
    switch (item.domain) {
      case 'RECIPES':
        params.section = 'recipes';
        break;
      case 'MEAL_PLANS':
        params.section = 'planner';
        break;
      case 'SAVED_MEALS':
        params.section = 'meals';
        break;
      case 'WORKOUTS':
        params.section = 'history';
        break;
      case 'ROUTINES':
        params.section = 'routines';
        break;
      case 'EXERCISES':
        params.section = 'exercises';
        break;
      case 'FOODS':
        params.section = 'diary';
        break;
    }
  }
  const trimmedQuery = rawQuery?.trim();
  if (!params.query && trimmedQuery) {
    params.query = trimmedQuery;
  }

  return { pathname, params };
}

export default function Today() {
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const interest = useTrainingInterest();
  const { social, training, programs } = useServices();
  const { run, pending: starting, error: workoutError } = useAction();
  const launching = useRef(false);
  const lastStart = useRef<ScheduledStart | undefined>(undefined);
  async function startWorkout(scheduled?: ScheduledStart) {
    if (launching.current) return;
    launching.current = true;
    lastStart.current = scheduled;
    try {
      let navigate = true;
      const success = await run(async () => {
        try {
          if (!scheduled) return await training.start(t('defaultWorkout'));
          if (scheduled.day !== weekdayForDate(localDiaryDate(new Date())))
            throw new DomainError('CONFLICT');
          return await programs.startScheduled(
            scheduled.day,
            scheduled.entryId,
          );
        } catch (e) {
          if (!(e instanceof DomainError)) throw e;
          if (e.code === 'WORKOUT_ACTIVE') return;
          if (e.code !== 'EMPTY_ROUTINE' && e.code !== 'CONFLICT') throw e;
          navigate = false;
          Alert.alert(
            e.code === 'EMPTY_ROUTINE'
              ? t('routineEmpty')
              : tToday(locale, 'today.training.changed'),
          );
        }
      }, 'start-workout');
      if (success && navigate) router.navigate('/train');
    } finally {
      launching.current = false;
    }
  }
  const actionRequestCounterRef = useRef(0);
  const nextActionRequest = () =>
    `${Date.now()}-${++actionRequestCounterRef.current}`;

  const date = localDiaryDate(new Date());
  const unreadQuery = useQuery({
    queryKey: ['social-unread-notifications', social.ownerId],
    queryFn: async () => {
      const blockedIds = await social.graph.listAllBlockedRelations();
      return social.notifications.getUnreadCount({ blockedIds });
    },
  });
  return (
    <Page>
      {workoutError && (
        <View accessibilityRole="alert" style={{ gap: 8 }}>
          <Label>{tMineral(locale, 'mineral.today.workoutStartError')}</Label>
          <Button
            title={t('retry')}
            secondary
            disabled={starting}
            onPress={() => void startWorkout(lastStart.current)}
          />
        </View>
      )}
      <ConnectedTodayView
        onStartRun={(planId) =>
          router.push({
            pathname: '/running',
            params: {
              action: 'start',
              date: localDiaryDate(new Date()),
              ...(planId && { planId }),
            },
          })
        }
        onOpenRunLibrary={() =>
          router.navigate(
            interest === 'both'
              ? { pathname: '/plan', params: { sport: 'running' } }
              : { pathname: '/running', params: { tab: 'library' } },
          )
        }
        onOpenRunHistory={() =>
          router.navigate({ pathname: '/running', params: { tab: 'history' } })
        }
        onOpenRunning={(planId) =>
          router.navigate(
            planId
              ? { pathname: '/running', params: { planId, date } }
              : '/running',
          )
        }
        startingWorkout={starting}
        unreadCount={unreadQuery.data ?? 0}
        onOpenNotifications={() => router.navigate('/notifications')}
        onStartWorkout={startWorkout}
        onOpenPrograms={() => router.navigate('/plan/programs')}
        onOpenHistory={() => router.navigate('/history')}
        onResumeWorkout={() => router.navigate('/train')}
        onOpenRoutines={() => router.navigate('/plan')}
        onOpenDiary={() => router.navigate('/diary')}
        onLogFood={() =>
          router.navigate({
            pathname: '/diary',
            params: { action: 'search', actionRequest: nextActionRequest() },
          })
        }
        onOpenProgress={(section) =>
          router.navigate({
            pathname: '/progress',
            params: section
              ? { section, request: nextActionRequest() }
              : { request: nextActionRequest() },
          })
        }
      />
    </Page>
  );
}
