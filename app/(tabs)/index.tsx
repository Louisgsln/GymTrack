import { useRef, useState } from 'react';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Page, Label, Button } from '../../src/components/ui';
import { useAction } from '../../src/hooks/useAction';
import { useTranslation } from '../../src/i18n/useTranslation';
import { tToday } from '../../src/i18n/today';
import { tMineral } from '../../src/i18n/mineralCopy';
import { localDiaryDate } from '../../src/features/nutrition/calculations';
import { shareCardFile } from '../../src/features/platform/shareCardFile';
import { useServices } from '../../src/providers/AppProvider';
import {
  usePreferences,
  useTrainingInterest,
} from '../../src/store/preferences';
import { APP_NAME } from '../../src/constants/brand';
import {
  CircleAction,
  Group,
  Sheet,
  MenuRow,
} from '../../src/components/mobile';
import { Alert, View } from 'react-native';
import { DomainError } from '../../src/utils/errors';
import { weekdayForDate } from '../../src/features/programs/week';
import {
  ConnectedTodayView,
  type ScheduledStart,
} from '../../src/features/today/ConnectedTodayView';
import { GlobalSearchModal } from '../../src/features/platform/GlobalSearchModal';
import { HomePersonalizationSheet } from '../../src/features/platform/HomePersonalizationSheet';
import { ShareCardModal } from '../../src/features/platform/ShareCardModal';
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
  const queryClient = useQueryClient();
  const { social, ecosystemPlatform, healthProgress, training, programs } =
    useServices();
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
  const [toolsOpen, setToolsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [shareCardOpen, setShareCardOpen] = useState(false);
  const pendingSearchQueryRef = useRef<string | null>(null);
  const actionRequestCounterRef = useRef(0);
  const nextActionRequest = () =>
    `${Date.now()}-${++actionRequestCounterRef.current}`;

  const date = localDiaryDate(new Date());
  const streak = useQuery({
    queryKey: ['share-streak', healthProgress.ownerId, date],
    enabled: shareCardOpen,
    queryFn: () => healthProgress.computeUserStreaks(date),
  });
  const unreadQuery = useQuery({
    queryKey: ['social-unread-notifications', social.ownerId],
    queryFn: async () => {
      const blockedIds = await social.graph.listAllBlockedRelations();
      return social.notifications.getUnreadCount({ blockedIds });
    },
  });
  const homePrefsQuery = useQuery({
    queryKey: ['home-preferences', ecosystemPlatform.ownerId],
    queryFn: () => ecosystemPlatform.personalization.getHomePreferences(),
  });
  const searchHistoryQuery = useQuery({
    queryKey: ['global-search-history', ecosystemPlatform.ownerId],
    queryFn: () => ecosystemPlatform.globalSearch.listHistory({ limit: 10 }),
    enabled: searchOpen,
  });

  const unreadCount = unreadQuery.data ?? 0;

  const handleSelectSearchResult = (item: GlobalSearchResultItem) => {
    const queryToRecord = pendingSearchQueryRef.current ?? item.title;
    pendingSearchQueryRef.current = null;
    if (queryToRecord.trim().length > 0) {
      const scope = searchHistoryScopeForDomain(item.domain);
      void ecosystemPlatform.globalSearch
        .recordHistory(scope, queryToRecord)
        .then(() =>
          queryClient.invalidateQueries({
            queryKey: ['global-search-history', ecosystemPlatform.ownerId],
          }),
        )
        .catch(() => {});
    }
    setSearchOpen(false);
    const target = resolveGlobalSearchNavigation(item, queryToRecord);
    if (!target) return;
    router.navigate({
      pathname: target.pathname,
      params: target.params,
    });
  };

  return (
    <Page>
      <Sheet
        title={t('todayGlobalSearchAction')}
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
      >
        <GlobalSearchModal
          locale={locale}
          visible={searchOpen}
          embeddedInSheet
          provider={ecosystemPlatform.globalSearch.provider}
          recentQueries={searchHistoryQuery.data ?? []}
          onRecordHistory={(query) => {
            pendingSearchQueryRef.current = query;
          }}
          onClearHistory={async () => {
            await ecosystemPlatform.globalSearch.clearHistory();
            await queryClient.invalidateQueries({
              queryKey: ['global-search-history', ecosystemPlatform.ownerId],
            });
          }}
          onSelectResult={handleSelectSearchResult}
          onClose={() => setSearchOpen(false)}
        />
      </Sheet>

      <Sheet
        title={t('todayCustomizeAction')}
        visible={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
      >
        {homePrefsQuery.data ? (
          <HomePersonalizationSheet
            locale={locale}
            visible={customizeOpen}
            embeddedInSheet
            preferences={homePrefsQuery.data}
            onSave={async (patch) => {
              await ecosystemPlatform.personalization.saveHomePreferences(
                patch,
              );
              await queryClient.invalidateQueries({
                queryKey: ['home-preferences', ecosystemPlatform.ownerId],
              });
              await queryClient.invalidateQueries({ queryKey: ['today'] });
              setCustomizeOpen(false);
            }}
            onClose={() => setCustomizeOpen(false)}
          />
        ) : (
          <View style={{ gap: 8 }}>
            <Label muted>
              {t(homePrefsQuery.isError ? 'error' : 'loading')}
            </Label>
            {homePrefsQuery.isError && (
              <Button
                title={t('retry')}
                onPress={() => {
                  void homePrefsQuery.refetch();
                }}
              />
            )}
          </View>
        )}
      </Sheet>

      <Sheet
        title={t('todayShareCardAction')}
        visible={shareCardOpen}
        onClose={() => setShareCardOpen(false)}
      >
        {streak.data ? (
          <ShareCardModal
            locale={locale}
            visible={shareCardOpen}
            embeddedInSheet
            input={{
              kind: 'STREAK',
              title: APP_NAME,
              subtitle:
                streak.data.trainingWeekly.currentWeeks > 0
                  ? tToday(locale, 'today.streak.weeks', {
                      count: streak.data.trainingWeekly.currentWeeks,
                    })
                  : undefined,
              streakDays: streak.data.training.currentDays,
            }}
            onShare={shareCardFile}
            onClose={() => setShareCardOpen(false)}
          />
        ) : (
          <View style={{ gap: 8 }}>
            <Label>{t(streak.isError ? 'error' : 'loading')}</Label>
            {streak.isError && (
              <Button
                title={t('retry')}
                onPress={() => {
                  void streak.refetch();
                }}
              />
            )}
          </View>
        )}
      </Sheet>

      <Sheet
        title={tToday(locale, 'today.header.options')}
        visible={toolsOpen}
        onClose={() => setToolsOpen(false)}
      >
        <Group>
          <MenuRow
            label={t('todayGlobalSearchAction')}
            icon="search"
            onPress={() => {
              setToolsOpen(false);
              setSearchOpen(true);
            }}
          />
          {interest !== 'strength' && (
            <MenuRow
              label={locale === 'fr' ? 'Course à pied' : 'Running'}
              icon="runner"
              onPress={() => {
                setToolsOpen(false);
                router.navigate('/running');
              }}
            />
          )}
          <MenuRow
            label={t('todayNotificationsBadge')}
            trailing={unreadCount ? String(unreadCount) : undefined}
            icon="bell"
            onPress={() => {
              setToolsOpen(false);
              router.navigate('/notifications');
            }}
          />
          <MenuRow
            label={t('todayCustomizeAction')}
            icon="sliders-horizontal"
            onPress={() => {
              setToolsOpen(false);
              setCustomizeOpen(true);
            }}
          />
          {interest !== 'running' && (
            <MenuRow
              label={t('todayShareCardAction')}
              icon="share-2"
              onPress={() => {
                setToolsOpen(false);
                setShareCardOpen(true);
              }}
            />
          )}
        </Group>
      </Sheet>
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
        onPlanRun={() =>
          router.navigate({ pathname: '/running', params: { action: 'add' } })
        }
        startingWorkout={starting}
        ecosystemPlatform={ecosystemPlatform}
        unreadCount={unreadCount}
        onOpenNotifications={() => router.navigate('/notifications')}
        headerActions={
          <CircleAction
            icon="ellipsis"
            label={tToday(locale, 'today.header.options')}
            onPress={() => setToolsOpen(true)}
          />
        }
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
        onScanBarcode={() =>
          router.navigate({
            pathname: '/diary',
            params: { action: 'barcode', scanRequest: nextActionRequest() },
          })
        }
        onQuickAddFood={() =>
          router.navigate({
            pathname: '/diary',
            params: { action: 'quick-add', actionRequest: nextActionRequest() },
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
