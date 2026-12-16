import { useCallback } from 'react';
import { router } from 'expo-router';
import { CircleAction, Heading } from '../../src/components/mobile';
import { Page, Label, Button } from '../../src/components/ui';
import { useTraining } from '../../src/hooks/useTraining';
import { useAction } from '../../src/hooks/useAction';
import { useTranslation } from '../../src/i18n/useTranslation';
import { ActiveWorkout } from '../../src/features/training/ActiveWorkout';
import { useTrainingInterest } from '../../src/store/preferences';
import { RunningScreen } from '../../src/features/running/RunningScreen';
import { TrainingHome } from '../../src/features/training/TrainingHome';
import { DomainError } from '../../src/utils/errors';

export default function Train() {
  const t = useTranslation();
  const interest = useTrainingInterest();
  const { data, training, isError, refetch } = useTraining(),
    { run, pending, error } = useAction();
  const handleMinimize = useCallback(() => {
    router.navigate('/');
  }, []);
  if (data?.active)
    return (
      <ActiveWorkout
        key={data.active.id}
        workout={data.active}
        {...{ data, training }}
        onMinimize={handleMinimize}
      />
    );
  if (interest === 'running') return <RunningScreen embedded />;
  return (
    <Page>
      <Heading
        title={t('train')}
        testID="train-screen"
        action={
          <CircleAction
            icon="history"
            label={t('history')}
            onPress={() => router.navigate('/history')}
          />
        }
      />
      {data ? (
        <>
          <TrainingHome
            data={data}
            pending={pending}
            onStart={() =>
              void run(async () => {
                try {
                  await training.start(t('defaultWorkout'));
                } catch (cause) {
                  if (
                    cause instanceof DomainError &&
                    cause.code === 'WORKOUT_ACTIVE'
                  ) {
                    return;
                  }
                  throw cause;
                }
              }, 'start-workout')
            }
          />
          {error && <Label>{t('error')}</Label>}
        </>
      ) : (
        <>
          <Label>{t(isError ? 'error' : 'loading')}</Label>
          {isError && (
            <Button title={t('retry')} onPress={() => void refetch()} />
          )}
        </>
      )}
    </Page>
  );
}
