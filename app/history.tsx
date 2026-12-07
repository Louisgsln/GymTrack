import { useState } from 'react';
import { Page, Label, Button, Row } from '../src/components/ui';
import { useTranslation } from '../src/i18n/useTranslation';
import { useTraining } from '../src/hooks/useTraining';
import { HistoryBrowser } from '../src/features/history/HistoryBrowser';
import { WorkoutStatistics } from '../src/features/statistics/WorkoutStatistics';
import { MuscleStatistics } from '../src/features/statistics/MuscleStatistics';
import { ConnectedProgressView } from '../src/features/progress/ConnectedProgressView';

export default function History() {
  const t = useTranslation();
  const [view, setView] = useState<
    'HISTORY' | 'WORKOUT' | 'MUSCLE' | 'PROGRESS'
  >('HISTORY');
  const { data, isError, refetch } = useTraining();
  return (
    <Page>
      <Label large>{t('history')}</Label>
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
        <ConnectedProgressView />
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
