import { useState } from 'react';
import { Redirect, router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Page, Label, Button } from '../../src/components/ui';
import { useAction } from '../../src/hooks/useAction';
import { useTranslation } from '../../src/i18n/useTranslation';
import { localDiaryDate } from '../../src/features/nutrition/calculations';
import { shareCardFile } from '../../src/features/platform/shareCardFile';
import { useServices } from '../../src/providers/AppProvider';
import { usePreferences } from '../../src/store/preferences';
import { APP_NAME } from '../../src/constants/brand';
import {
  CircleAction,
  Group,
  Sheet,
  MenuRow,
} from '../../src/components/mobile';
import { View } from 'react-native';
import { ConnectedTodayView } from '../../src/features/today/ConnectedTodayView';
import { GlobalSearchModal } from '../../src/features/platform/GlobalSearchModal';
import { HomePersonalizationSheet } from '../../src/features/platform/HomePersonalizationSheet';
import { ShareCardModal } from '../../src/features/platform/ShareCardModal';
import type { GlobalSearchResultItem } from '../../src/services/globalSearch';

export default function Today() {
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const queryClient = useQueryClient();
  const { social, ecosystemPlatform, healthProgress, needsWelcome, training } =
    useServices();
  const { run, pending: starting, error: workoutError } = useAction();
  async function startWorkout() {
    if (starting) return;
    if (await run(() => training.start(t('defaultWorkout')), 'start-workout')) {
      router.navigate('/train');
    }
  }
  const [toolsOpen, setToolsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [shareCardOpen, setShareCardOpen] = useState(false);

  const date = localDiaryDate(new Date());
  const streak = useQuery({
    queryKey: ['share-streak', healthProgress.ownerId, date],
    enabled: shareCardOpen,
    queryFn: () => healthProgress.computeUserStreaks(date),
  });
  const unreadQuery = useQuery({
    queryKey: ['social-unread-notifications', social.ownerId],
    queryFn: () => social.notifications.getUnreadCount(),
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
    setSearchOpen(false);
    if (item.route === 'diary') {
      router.navigate('/diary');
      return;
    }
    if (item.route === 'plan') {
      router.navigate('/plan');
      return;
    }
    if (item.route === 'train' || item.route === 'workout') {
      router.navigate('/train');
      return;
    }
    if (item.route === 'profile') {
      router.navigate('/profile');
    }
  };

  if (needsWelcome) return <Redirect href="/welcome" />;
  return (
    <Page>
      <GlobalSearchModal
        locale={locale}
        visible={searchOpen}
        provider={ecosystemPlatform.globalSearch.provider}
        recentQueries={searchHistoryQuery.data ?? []}
        onRecordHistory={async (query) => {
          await ecosystemPlatform.globalSearch.recordHistory('FOOD', query);
          await queryClient.invalidateQueries({
            queryKey: ['global-search-history', ecosystemPlatform.ownerId],
          });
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

      {homePrefsQuery.data && (
        <HomePersonalizationSheet
          locale={locale}
          visible={customizeOpen}
          preferences={homePrefsQuery.data}
          onSave={async (patch) => {
            await ecosystemPlatform.personalization.saveHomePreferences(patch);
            await queryClient.invalidateQueries({
              queryKey: ['home-preferences', ecosystemPlatform.ownerId],
            });
            await queryClient.invalidateQueries({ queryKey: ['today'] });
            setCustomizeOpen(false);
          }}
          onClose={() => setCustomizeOpen(false)}
        />
      )}

      {shareCardOpen &&
        (streak.data ? (
          <ShareCardModal
            locale={locale}
            visible
            input={{
              kind: 'STREAK',
              title: APP_NAME,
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
            <Button
              secondary
              title={t('close')}
              onPress={() => setShareCardOpen(false)}
            />
          </View>
        ))}

      <Sheet
        title={locale === 'fr' ? 'Options de l’accueil' : 'Home options'}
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
          <MenuRow
            label={t('todayShareCardAction')}
            icon="share-2"
            onPress={() => {
              setToolsOpen(false);
              setShareCardOpen(true);
            }}
          />
        </Group>
      </Sheet>
      {workoutError && (
        <View accessibilityRole="alert" style={{ gap: 8 }}>
          <Label>
            {locale === 'fr'
              ? 'La séance n’a pas pu démarrer.'
              : 'The workout could not start.'}
          </Label>
          <Button
            title={t('retry')}
            secondary
            disabled={starting}
            onPress={() => void startWorkout()}
          />
        </View>
      )}
      <ConnectedTodayView
        startingWorkout={starting}
        ecosystemPlatform={ecosystemPlatform}
        headerActions={
          <CircleAction
            icon="ellipsis"
            label={locale === 'fr' ? 'Options de l’accueil' : 'Home options'}
            onPress={() => setToolsOpen(true)}
          />
        }
        onStartWorkout={() => void startWorkout()}
        onResumeWorkout={() => router.navigate('/train')}
        onOpenRoutines={() => router.navigate('/plan')}
        onOpenDiary={() => router.navigate('/diary')}
        onOpenGoalsAnalytics={() =>
          router.navigate({
            pathname: '/diary',
            params: { section: 'analytics' },
          })
        }
        onQuickAddFood={() =>
          router.navigate({
            pathname: '/diary',
            params: { action: 'quick-add' },
          })
        }
        onOpenProgress={(section) =>
          router.navigate({
            pathname: '/progress',
            params: section ? { section } : {},
          })
        }
      />
    </Page>
  );
}
