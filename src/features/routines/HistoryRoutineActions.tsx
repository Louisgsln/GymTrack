import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Field, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import { useTraining } from '../../hooks/useTraining';
import { useAction } from '../../hooks/useAction';
import { useTheme } from '../../theme/useTheme';
import type { Workout } from '../../types/entities';
export function HistoryRoutineActions({ workout }: { workout: Workout }) {
  const t = useTranslation();
  const c = useTheme();
  const { workoutTemplates } = useServices();
  const { data } = useTraining();
  const { run, pending, error, retry } = useAction();
  const [name, setName] = useState(workout.title);
  return (
    <View
      style={[styles.box, { backgroundColor: c.soft, borderColor: c.border }]}
    >
      {data?.active && (
        <>
          <Label>{t('activeExists')}</Label>
          <Button
            title={t('resume')}
            onPress={() => router.navigate('/train')}
          />
        </>
      )}
      <Button
        title={t('repeatWorkout')}
        disabled={pending || !!data?.active || !data}
        onPress={() => {
          void run(async () => {
            await workoutTemplates.repeatWorkout(workout.id);
            router.navigate('/train');
          });
        }}
      />
      <Field
        label={t('routineName')}
        value={name}
        onChangeText={setName}
        maxLength={160}
      />
      <Row>
        <Button
          title={t('saveAsRoutine')}
          secondary
          disabled={pending || !name.trim()}
          onPress={() => {
            void run(async () => {
              await workoutTemplates.saveAsRoutine(workout.id, name);
              router.navigate('/plan');
            });
          }}
        />
        <Button
          title={t('copyWorkout')}
          secondary
          disabled={pending || !!data?.active || !data || !name.trim()}
          onPress={() => {
            void run(async () => {
              await workoutTemplates.repeatWorkout(workout.id, name);
              router.navigate('/train');
            });
          }}
        />
      </Row>
      {error && (
        <>
          <Label>{t('error')}</Label>
          <Button
            title={t('retry')}
            disabled={pending}
            onPress={() => {
              void retry();
            }}
          />
        </>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  box: {
    borderRadius: 14,
    padding: 12,
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
