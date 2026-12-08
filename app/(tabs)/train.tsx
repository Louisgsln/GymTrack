import { WorkoutHero } from '../../src/components/WorkoutHero';
import { useState } from 'react';
import { Page, Label, Card, Field, Button } from '../../src/components/ui';
import { useTraining } from '../../src/hooks/useTraining';
import { useAction } from '../../src/hooks/useAction';
import { useTranslation } from '../../src/i18n/useTranslation';
import { ActiveWorkout } from '../../src/features/training/ActiveWorkout';
import { router } from 'expo-router';
import { PlateCalculator } from '../../src/features/calculators/PlateCalculator';
export default function Train() {
  const t = useTranslation();
  const { data, training, isError, refetch } = useTraining();
  const { run, pending, error } = useAction();
  const [title, setTitle] = useState('');
  const [plates, setPlates] = useState(false);
  const tools = (
    <>
      {' '}
      <Button
        title={t('plateCalculator')}
        secondary
        onPress={() => setPlates(true)}
      />
      {plates && <PlateCalculator onClose={() => setPlates(false)} />}
    </>
  );
  if (data?.active)
    return (
      <ActiveWorkout
        key={data.active.id}
        workout={data.active}
        {...{ data, training }}
        tools={tools}
      />
    );
  return (
    <Page>
      {!data ? (
        <>
          <Label>{t(isError ? 'error' : 'loading')}</Label>
          {isError && (
            <Button
              title={t('retry')}
              onPress={() => {
                void refetch();
              }}
            />
          )}
        </>
      ) : (
        <>
          <Label title>{t('train')}</Label>
          <WorkoutHero title={t('routines')}>
            <Button
              title={t('routines')}
              secondary
              onPress={() => router.navigate('/plan')}
            />
          </WorkoutHero>
          <Card>
            <Field
              label={t('workoutTitle')}
              value={title}
              placeholder={t('defaultWorkout')}
              onChangeText={setTitle}
              maxLength={160}
            />
            <Button
              testID="workout-start"
              title={t('start')}
              disabled={pending}
              onPress={() => {
                void run(() =>
                  training.start(title.trim() || t('defaultWorkout')),
                );
              }}
            />
          </Card>
          {error && <Label>{t('error')}</Label>}
        </>
      )}
      {tools}
    </Page>
  );
}
