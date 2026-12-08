import { useState } from 'react';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Page, Label, Button } from '../../src/components/ui';
import { useTranslation } from '../../src/i18n/useTranslation';
import { localDiaryDate } from '../../src/features/nutrition/calculations';
import { shareCardFile } from '../../src/features/platform/shareCardFile';
import { useServices } from '../../src/providers/AppProvider';
import { usePreferences } from '../../src/store/preferences';
import { APP_NAME } from '../../src/constants/brand';
import { IconButton } from '../../src/components/Icon';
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
  const { social, ecosystemPlatform, healthProgress } = useServices();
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

      <ConnectedTodayView
        ecosystemPlatform={ecosystemPlatform}
        headerActions={
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'flex-end',
            }}
          >
            <IconButton
              name="search"
              label={t('todayGlobalSearchAction')}
              onPress={() => setSearchOpen(true)}
            />
            <IconButton
              name="bell"
              badge={unreadCount}
              label={
                unreadCount
                  ? t('todayNotificationsBadge') + ' (' + unreadCount + ')'
                  : t('todayNotificationsBadge')
              }
              onPress={() => router.navigate('/notifications')}
            />
            <IconButton
              name="sliders-horizontal"
              label={t('todayCustomizeAction')}
              onPress={() => setCustomizeOpen(true)}
            />
            <IconButton
              name="share-2"
              label={t('todayShareCardAction')}
              onPress={() => setShareCardOpen(true)}
            />
          </View>
        }
        onStartWorkout={() => router.navigate('/train')}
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
