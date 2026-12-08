import { useState } from 'react';
import { Page, Label, Button, Row } from '../../components/ui';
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
  return (
    <Page>
      <Label title testID="progress-screen">
        {t(initialView === 'PROGRESS' ? 'progressNav' : 'history')}
      </Label>
      <Row>
        <Button
          title={t('history')}
          selected={view === 'HISTORY'}
          secondary={view !== 'HISTORY'}
          onPress={() => setView('HISTORY')}
        />
        <Button
          title={t('workoutStatistics')}
          selected={view === 'WORKOUT'}
          secondary={view !== 'WORKOUT'}
          onPress={() => setView('WORKOUT')}
        />
        <Button
          title={t('muscleStatistics')}
          selected={view === 'MUSCLE'}
          secondary={view !== 'MUSCLE'}
          onPress={() => setView('MUSCLE')}
        />
        <Button
          title={t('progressTab')}
          selected={view === 'PROGRESS'}
          secondary={view !== 'PROGRESS'}
          onPress={() => setView('PROGRESS')}
        />
      </Row>
      {view === 'PROGRESS' ? (
        <ConnectedProgressView
          initialTab={progressTab}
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
