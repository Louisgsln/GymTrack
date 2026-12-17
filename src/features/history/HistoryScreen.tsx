import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { BackHandler, type ScrollView, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { useTheme } from '../../theme/useTheme';
import {
  CircleAction,
  Group,
  Heading,
  MenuRow,
  Sheet,
} from '../../components/mobile';
import type { IconName } from '../../theme/icons';
import { usePreferences, useTrainingInterest } from '../../store/preferences';
import { useServices } from '../../providers/AppProvider';
import { useDiaryDates } from '../nutrition/useDiaryDates';
import { RunProgressCard, useProgressRuns } from '../progress/RunProgress';
import { tMineral } from '../../i18n/mineralCopy';
import { Page, Label, Button } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useTraining } from '../../hooks/useTraining';
import type { AiSmartHealthServices } from '../../services/aiSmartHealth';
import { HistoryBrowser } from './HistoryBrowser';
import { WorkoutStatistics } from '../statistics/WorkoutStatistics';
import { MuscleStatistics } from '../statistics/MuscleStatistics';
import {
  ConnectedProgressView,
  type ProgressSubTab,
} from '../progress/ConnectedProgressView';

type HistoryView = 'HISTORY' | 'WORKOUT' | 'MUSCLE' | 'PROGRESS';
export function HistoryScreen({
  initialView: requestedView,
  isFocused = true,
  onBack,
  progressTab,
  referenceDate,
  aiSmartHealth,
}: {
  initialView: HistoryView;
  isFocused?: boolean;
  onBack?(): void;
  progressTab?: ProgressSubTab;
  referenceDate?: string;
  aiSmartHealth?: AiSmartHealthServices;
}) {
  const t = useTranslation();
  const c = useTheme();
  const interest = useTrainingInterest();
  const strength = interest !== 'running';
  const running = interest !== 'strength';
  const initialView =
    !strength && (requestedView === 'MUSCLE' || requestedView === 'WORKOUT')
      ? 'PROGRESS'
      : requestedView;
  const [selectedView, setView] = useState<HistoryView>(initialView);
  const view =
    !strength && (selectedView === 'MUSCLE' || selectedView === 'WORKOUT')
      ? initialView
      : selectedView;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const locale = usePreferences((s) => s.locale),
    [options, setOptions] = useState(false),
    [tab, setTab] = useState<ProgressSubTab>(progressTab ?? 'OVERVIEW');
  const sections: Record<ProgressSubTab, string> = {
    OVERVIEW: t('progressSubOverview'),
    BODY: t('progressSubBody'),
    WATER: t('progressSubWater'),
    ACTIVITY: t('progressSubActivity'),
    FASTING: t('progressSubFasting'),
    PHOTOS: t('progressSubPhotos'),
    MEDICATION: t('progressSubMedication'),
  };
  const sectionIcons: Record<ProgressSubTab, IconName> = {
    OVERVIEW: 'activity',
    BODY: 'scale',
    WATER: 'droplets',
    ACTIVITY: 'footprints',
    FASTING: 'timer',
    PHOTOS: 'eye',
    MEDICATION: 'info',
  };
  const toolTitle = tMineral(locale, 'mineral.history.exploreProgress');
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [tab, view]);
  function selectView(next: HistoryView) {
    setView(next);
    setOptions(false);
  }
  function selectTab(next: ProgressSubTab) {
    setTab(next);
    selectView('PROGRESS');
  }
  function openRuns() {
    setOptions(false);
    router.push('/running?tab=history');
  }
  const hasSubView =
    view !== initialView || (view === 'PROGRESS' && tab !== 'OVERVIEW');
  useEffect(() => {
    if (
      !isFocused ||
      (!options && !hasSubView) ||
      typeof BackHandler?.addEventListener !== 'function'
    ) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (options) {
        setOptions(false);
        return true;
      }
      if (hasSubView) {
        setTab('OVERVIEW');
        setView(initialView);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [hasSubView, initialView, isFocused, options]);
  const heading =
    view === 'PROGRESS'
      ? tab === 'OVERVIEW'
        ? t('progressNav')
        : sections[tab]
      : view === 'HISTORY'
        ? t('history')
        : t(view === 'WORKOUT' ? 'workoutStatistics' : 'muscleStatistics');
  const bodyDetail = view === 'PROGRESS' && tab === 'BODY';
  const healthDetail =
    bodyDetail ||
    (view === 'PROGRESS' && (tab === 'WATER' || tab === 'ACTIVITY'));
  const backAction = (hasSubView || onBack) && (
    <CircleAction
      icon="arrow-left"
      label={tMineral(locale, 'mineral.common.back')}
      onPress={() => {
        if (!hasSubView) {
          onBack?.();
          return;
        }
        setTab('OVERVIEW');
        selectView(initialView);
      }}
    />
  );
  const toolsAction = (
    <CircleAction
      icon="ellipsis"
      label={toolTitle}
      testID="progress-tools"
      onPress={() => setOptions(true)}
    />
  );
  return (
    <Page scrollRef={scroll}>
      {healthDetail || view === 'HISTORY' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {backAction}
          <AppText
            testID="progress-screen"
            accessibilityRole="header"
            numberOfLines={bodyDetail ? 1 : undefined}
            adjustsFontSizeToFit={bodyDetail}
            style={{
              flex: 1,
              textAlign: view === 'HISTORY' ? 'left' : 'center',
              fontSize: bodyDetail ? 21 : view === 'HISTORY' ? 28 : 24,
              fontWeight: '800',
              letterSpacing: -0.8,
              color: c.text,
            }}
          >
            {heading}
          </AppText>
          {toolsAction}
        </View>
      ) : (
        <>
          {backAction}
          <Heading
            title={heading}
            testID="progress-screen"
            action={toolsAction}
          />
        </>
      )}
      <Sheet
        title={toolTitle}
        visible={options}
        onClose={() => setOptions(false)}
      >
        <Group>
          <MenuRow
            label={sections.OVERVIEW}
            icon="activity"
            onPress={() => selectTab('OVERVIEW')}
          />
          {strength && (
            <MenuRow
              label={t('history')}
              detail={
                running
                  ? locale === 'fr'
                    ? 'Musculation'
                    : 'Strength training'
                  : undefined
              }
              icon="notebook"
              onPress={() => selectView('HISTORY')}
            />
          )}
          {running && (
            <MenuRow
              testID="progress-tools-running"
              label={
                locale === 'fr' ? 'Historique de course' : 'Running history'
              }
              icon="runner"
              onPress={openRuns}
            />
          )}
          {strength && (
            <>
              <MenuRow
                label={t('workoutStatistics')}
                icon="chart-no-axes-column-increasing"
                onPress={() => selectView('WORKOUT')}
              />
              <MenuRow
                label={t('muscleStatistics')}
                icon="dumbbell"
                onPress={() => selectView('MUSCLE')}
              />
            </>
          )}
          {(Object.keys(sections) as ProgressSubTab[])
            .filter((key) => key !== 'OVERVIEW')
            .map((key) => (
              <MenuRow
                key={key}
                icon={sectionIcons[key]}
                label={sections[key]}
                onPress={() => selectTab(key)}
              />
            ))}
        </Group>
      </Sheet>
      {view === 'PROGRESS' && (
        <ConnectedProgressView
          isFocused={isFocused}
          initialTab={tab}
          onSelectTab={selectTab}
          onOpenWorkoutStats={() => selectView('WORKOUT')}
          onOpenMuscleStats={() => selectView('MUSCLE')}
          onOpenRunHistory={openRuns}
          referenceDate={referenceDate}
          aiSmartHealth={aiSmartHealth}
        />
      )}
      {view === 'HISTORY' && running && (
        <RunHistoryPreview onOpen={openRuns} compact={strength} />
      )}
      {strength && (view !== 'PROGRESS' || bodyDetail) && (
        <StrengthContent
          isFocused={isFocused}
          view={view}
          onPageChange={() =>
            scroll.current?.scrollTo({ y: 0, animated: false })
          }
        />
      )}
    </Page>
  );
}

function RunHistoryPreview({
  onOpen,
  compact,
}: {
  onOpen(): void;
  compact: boolean;
}) {
  const { healthProgress } = useServices();
  const locale = usePreferences((s) => s.locale);
  const { resolvedToday } = useDiaryDates();
  const runs = useProgressRuns(healthProgress, true);
  return (
    <RunProgressCard
      locale={locale}
      runs={runs}
      end={resolvedToday}
      onOpen={onOpen}
      compact={compact}
    />
  );
}

function StrengthContent({
  isFocused,
  view,
  onPageChange,
}: {
  isFocused: boolean;
  view: HistoryView;
  onPageChange(): void;
}) {
  const t = useTranslation();
  const { data, isError, refetch } = useTraining();
  if (view === 'PROGRESS')
    return data?.active ? <View style={{ height: 66 }} /> : null;
  return (
    <>
      {isError && (
        <>
          <Label>{t(view !== 'HISTORY' ? 'statsReadFailed' : 'error')}</Label>
          <Button
            title={t('retry')}
            onPress={() => {
              void refetch();
            }}
          />
        </>
      )}
      {data ? (
        view === 'MUSCLE' ? (
          <MuscleStatistics
            data={data}
            isFocused={isFocused}
            refresh={() => {
              void refetch();
            }}
          />
        ) : view === 'WORKOUT' ? (
          <WorkoutStatistics
            data={data}
            isFocused={isFocused}
            refresh={() => {
              void refetch();
            }}
          />
        ) : (
          <HistoryBrowser
            data={data}
            isFocused={isFocused}
            onPageChange={onPageChange}
          />
        )
      ) : (
        !isError && <Label>{t('loading')}</Label>
      )}
    </>
  );
}
