import { router } from 'expo-router';
import { useState } from 'react';
import { WorkoutHero } from '../../src/components/WorkoutHero';
import {
  Group,
  Heading,
  MenuRow,
  SectionTitle,
} from '../../src/components/mobile';
import { Page, Label, Button } from '../../src/components/ui';
import { useTraining } from '../../src/hooks/useTraining';
import { useAction } from '../../src/hooks/useAction';
import { useTranslation } from '../../src/i18n/useTranslation';
import { tMineral } from '../../src/i18n/mineralCopy';
import { usePreferences } from '../../src/store/preferences';
import { ActiveWorkout } from '../../src/features/training/ActiveWorkout';
import { PlateCalculator } from '../../src/features/calculators/PlateCalculator';

export default function Train() {
  const t = useTranslation(),
    locale = usePreferences((s) => s.locale);
  const { data, training, isError, refetch } = useTraining(),
    { run, pending, error } = useAction();
  const [plates, setPlates] = useState(false);
  const equipment = (
    <MenuRow
      label={t('plateCalculator')}
      icon="layers"
      onPress={() => setPlates(true)}
    />
  );
  const calculator = plates && (
    <PlateCalculator onClose={() => setPlates(false)} />
  );
  if (data?.active)
    return (
      <ActiveWorkout
        key={data.active.id}
        workout={data.active}
        {...{ data, training }}
        tools={
          <>
            {equipment}
            {calculator}
          </>
        }
      />
    );
  const latest = data?.history[0];
  return (
    <Page>
      <Heading title={t('train')} testID="train-screen" />
      {data ? (
        <>
          <WorkoutHero
            training
            title={tMineral(locale, 'mineral.train.openWorkout')}
          >
            <Button
              testID="workout-start"
              title={t('start')}
              disabled={pending}
              onPress={() =>
                void run(() => training.start(t('defaultWorkout')))
              }
            />
          </WorkoutHero>
          <SectionTitle>
            {tMineral(locale, 'mineral.train.sectionPreparation')}
          </SectionTitle>
          <Group>
            <MenuRow
              label={t('routines')}
              icon="notebook"
              onPress={() => router.navigate('/plan')}
            />
            {equipment}
          </Group>
          {latest && (
            <>
              <SectionTitle>
                {tMineral(locale, 'mineral.train.sectionLastWorkout')}
              </SectionTitle>
              <Group>
                <MenuRow
                  label={latest.title}
                  icon="dumbbell"
                  detail={new Date(latest.startedAt).toLocaleDateString(
                    locale,
                    { day: 'numeric', month: 'long' },
                  )}
                  onPress={() => router.navigate('/history')}
                />
              </Group>
            </>
          )}
          {calculator}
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
