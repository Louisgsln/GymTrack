import { useEffect, useState } from 'react';
import { BackHandler } from 'react-native';
import {
  CircleAction,
  Group,
  Heading,
  MenuRow,
  Sheet,
} from '../../components/mobile';
import type { IconName } from '../../theme/icons';
import { usePreferences } from '../../store/preferences';
import { tMineral } from '../../i18n/mineralCopy';
import { Page, Label, Button } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useTraining } from '../../hooks/useTraining';
import { HistoryBrowser } from './HistoryBrowser';
import { WorkoutStatistics } from '../statistics/WorkoutStatistics';
import { MuscleStatistics } from '../statistics/MuscleStatistics';
import {
  ConnectedProgressView,
  type ProgressSubTab,
} from '../progress/ConnectedProgressView';

type HistoryView = 'HISTORY' | 'WORKOUT' | 'MUSCLE' | 'PROGRESS';
export function HistoryScreen({
  initialView,
  progressTab,
  referenceDate,
}: {
  initialView: HistoryView;
  progressTab?: ProgressSubTab;
  referenceDate?: string;
}) {
  const t = useTranslation();
  const [view, setView] = useState<HistoryView>(initialView);
  const { data, isError, refetch } = useTraining();
  const locale = usePreferences((s) => s.locale),
    [options, setOptions] = useState(false),
    [tab, setTab] = useState<ProgressSubTab>(progressTab ?? 'OVERVIEW');
  const sections = {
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
    MEDICATION: 'lock',
  };
  const toolTitle = tMineral(locale, 'mineral.history.exploreProgress');
  function selectView(next: HistoryView) {
    setView(next);
    setOptions(false);
  }
  function selectTab(next: ProgressSubTab) {
    setTab(next);
    selectView('PROGRESS');
  }
  const hasSubView =
    view !== initialView || (view === 'PROGRESS' && tab !== 'OVERVIEW');
  useEffect(() => {
    if (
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
  }, [hasSubView, initialView, options]);
  const heading =
    view === 'PROGRESS'
      ? tab === 'OVERVIEW'
        ? t('progressNav')
        : sections[tab]
      : view === 'HISTORY'
        ? t('history')
        : t(view === 'WORKOUT' ? 'workoutStatistics' : 'muscleStatistics');
  return (
    <Page>
      {hasSubView && (
        <CircleAction
          icon="arrow-left"
          label={tMineral(locale, 'mineral.common.back')}
          onPress={() => {
            setTab('OVERVIEW');
            selectView(initialView);
          }}
        />
      )}
      <Heading
        title={heading}
        testID="progress-screen"
        action={
          <CircleAction
            icon="ellipsis"
            label={toolTitle}
            testID="progress-tools"
            onPress={() => setOptions(true)}
          />
        }
      />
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
          <MenuRow
            label={t('history')}
            icon="notebook"
            onPress={() => selectView('HISTORY')}
          />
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
      {view === 'PROGRESS' ? (
        <ConnectedProgressView
          key={tab}
          initialTab={tab}
          onSelectTab={selectTab}
          referenceDate={referenceDate}
        />
      ) : (
        <>
          {isError && (
            <>
              <Label>
                {t(view !== 'HISTORY' ? 'statsReadFailed' : 'error')}
              </Label>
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
                refresh={() => {
                  void refetch();
                }}
              />
            ) : view === 'WORKOUT' ? (
              <WorkoutStatistics
                data={data}
                refresh={() => {
                  void refetch();
                }}
              />
            ) : (
              <HistoryBrowser data={data} />
            )
          ) : (
            !isError && <Label>{t('loading')}</Label>
          )}
        </>
      )}
    </Page>
  );
}
