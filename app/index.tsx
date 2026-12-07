import { useState } from 'react';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Page, Label, Button, Row } from '../src/components/ui';
import { useTranslation } from '../src/i18n/useTranslation';
import { useTraining } from '../src/hooks/useTraining';
import { useServices } from '../src/providers/AppProvider';
import { usePreferences } from '../src/store/preferences';
import { APP_NAME } from '../src/constants/brand';
import {
  ConnectedDiaryView,
  type NutritionSectionTab,
} from '../src/features/nutrition/ConnectedDiaryView';
import { ConnectedTodayView } from '../src/features/today/ConnectedTodayView';
import { GlobalSearchModal } from '../src/features/platform/GlobalSearchModal';
import { HomePersonalizationSheet } from '../src/features/platform/HomePersonalizationSheet';
import { ShareCardModal } from '../src/features/platform/ShareCardModal';
import type { GlobalSearchResultItem } from '../src/services/globalSearch';

export default function Today() {
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const queryClient = useQueryClient();
  const { social, ecosystemPlatform } = useServices();
  const { data: training } = useTraining();
  const [mode, setMode] = useState<'TODAY' | 'NUTRITION'>('TODAY');
  const [nutritionInitialSection, setNutritionInitialSection] =
    useState<NutritionSectionTab>('DIARY');
  const [searchOpen, setSearchOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [shareCardOpen, setShareCardOpen] = useState(false);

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
      setNutritionInitialSection('DIARY');
      setMode('NUTRITION');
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
      <Label muted>{APP_NAME}</Label>
      <Row>
        <Button
          title={t('todayViewTab')}
          selected={mode === 'TODAY'}
          secondary={mode !== 'TODAY'}
          onPress={() => setMode('TODAY')}
        />
        <Button
          title={t('nutritionViewTab')}
          selected={mode === 'NUTRITION'}
          secondary={mode !== 'NUTRITION'}
          onPress={() => {
            setNutritionInitialSection('DIARY');
            setMode('NUTRITION');
          }}
        />
        <Button
          title={t('todayGlobalSearchAction')}
          secondary
          onPress={() => setSearchOpen((v) => !v)}
        />
        <Button
          title={t('todayCustomizeAction')}
          secondary
          onPress={() => setCustomizeOpen((v) => !v)}
        />
        <Button
          title={t('todayShareCardAction')}
          secondary
          onPress={() => setShareCardOpen((v) => !v)}
        />
        <Button
          title={
            unreadCount > 0
              ? `${t('todayNotificationsBadge')} (${unreadCount})`
              : t('todayNotificationsBadge')
          }
          secondary
          onPress={() => router.navigate('/profile')}
        />
        <Button
          title={t(training?.active ? 'resume' : 'start')}
          secondary
          onPress={() => router.navigate('/train')}
        />
      </Row>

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

      <ShareCardModal
        locale={locale}
        visible={shareCardOpen}
        input={{
          kind: 'STREAK',
          title: APP_NAME,
          streakDays: training?.history.length ?? 0,
        }}
        onClose={() => setShareCardOpen(false)}
      />

      {mode === 'TODAY' ? (
        <ConnectedTodayView
          ecosystemPlatform={ecosystemPlatform}
          onStartWorkout={() => router.navigate('/train')}
          onResumeWorkout={() => router.navigate('/train')}
          onOpenRoutines={() => router.navigate('/plan')}
          onOpenDiary={() => {
            setNutritionInitialSection('DIARY');
            setMode('NUTRITION');
          }}
          onOpenGoalsAnalytics={() => {
            setNutritionInitialSection('ANALYTICS');
            setMode('NUTRITION');
          }}
          onOpenProgress={() => router.navigate('/history')}
        />
      ) : (
        <ConnectedDiaryView initialSection={nutritionInitialSection} />
      )}
      <Label muted>{t('localMode')}</Label>
    </Page>
  );
}
