import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { SectionTitle } from '../../components/mobile';
import { Button, Card, Field, Label } from '../../components/ui';
import { useRoutine } from '../../hooks/useRoutines';
import { useTraining } from '../../hooks/useTraining';
import { useAction } from '../../hooks/useAction';
import { useTranslation } from '../../i18n/useTranslation';
import { useTheme } from '../../theme/useTheme';
import { RoutineExerciseEditor } from './RoutineExerciseEditor';
import { ExercisePicker } from '../training/ExercisePicker';
import { GroupEditor } from '../training/GroupEditor';
import { groupLabels } from '../training/supersets';
export function RoutineEditor({
  id,
  onClose,
}: {
  id: string;
  onClose(): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const { data, routines, isError, refetch } = useRoutine(id);
  const { data: trainingData, training } = useTraining();
  const { run, retry, pending, error } = useAction();
  const [invalid, setInvalid] = useState<Record<string, boolean>>({});
  const [picker, setPicker] = useState(false);
  const onValidity = (key: string, valid: boolean) =>
    setInvalid((previous) => ({ ...previous, [key]: !valid }));
  const blocked = pending || error || Object.values(invalid).some(Boolean);
  if (!data)
    return (
      <Card>
        <Label>{t(isError ? 'error' : 'loading')}</Label>
        {isError && (
          <Button
            title={t('retry')}
            onPress={() => {
              void refetch();
            }}
          />
        )}
        <Button title={t('close')} secondary onPress={onClose} />
      </Card>
    );
  return (
    <>
      <View style={styles.header}>
        <SectionTitle>{t('editRoutine')}</SectionTitle>
        <Label muted>
          {t(
            error
              ? 'error'
              : pending
                ? 'saving'
                : blocked
                  ? 'validation'
                  : 'saved',
          )}
        </Label>
      </View>
      {error && (
        <Button
          title={t('retry')}
          disabled={pending}
          onPress={() => {
            void retry();
          }}
        />
      )}
      <Card>
        <Field
          label={t('routineName')}
          defaultValue={data.routine.name}
          maxLength={160}
          onChangeText={(name) => {
            onValidity('name', !!name.trim());
            if (name.trim())
              void run(() => routines.update(id, { name }), 'name');
          }}
        />
        <Field
          label={t('routineNotes')}
          defaultValue={data.routine.notes}
          multiline
          maxLength={10000}
          onChangeText={(notes) => {
            void run(() => routines.update(id, { notes }), 'notes');
          }}
        />
      </Card>
      {!data.exercises.length && <Label muted>{t('routineEmpty')}</Label>}
      <GroupEditor
        parent={{ routineId: id }}
        items={data.exercises.map(({ item, exercise }) => ({
          ...item,
          name: exercise.name,
        }))}
        groups={data.groups}
        {...{ run, pending }}
      />
      {data.exercises.map((entry) => (
        <Card key={entry.item.id}>
          {entry.item.supersetGroupId && (
            <View style={[styles.groupBadge, { backgroundColor: c.soft }]}>
              <Label>
                {groupLabels(data.exercises.map((e) => e.item))[entry.item.id]}
              </Label>
            </View>
          )}
          <RoutineExerciseEditor
            {...{ entry, routines, run, pending, onValidity }}
          />
          <Button
            title={t('removeExercise')}
            secondary
            disabled={pending}
            onPress={() =>
              Alert.alert(
                t('removeExercise'),
                entry.item.supersetGroupId
                  ? t('removeGroupedExercise')
                  : entry.exercise.name,
                [
                  { text: t('cancel'), style: 'cancel' },
                  {
                    text: t('remove'),
                    style: 'destructive',
                    onPress: () => {
                      void run(async () => {
                        await routines.removeExercise(entry.item.id);
                        onValidity(`${entry.item.id}-rest`, true);
                        for (const set of entry.sets) onValidity(set.id, true);
                      });
                    },
                  },
                ],
              )
            }
          />
        </Card>
      ))}
      <Button
        title={t('addExercise')}
        disabled={pending}
        secondary
        onPress={() => setPicker((v) => !v)}
      />
      {picker && trainingData && (
        <ExercisePicker
          exercises={trainingData.exercises}
          training={training}
          run={run}
          pending={pending}
          onAddMany={(ids, requestId) =>
            routines.addExercises(id, ids, requestId)
          }
        />
      )}
      <Button
        title={t('close')}
        secondary
        disabled={blocked}
        onPress={onClose}
      />
    </>
  );
}
const styles = StyleSheet.create({
  header: { gap: 4 },
  groupBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
});
