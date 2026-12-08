import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Field, Label, Row } from '../../components/ui';
import { ReorderButtons } from '../../components/ReorderButtons';
import { SetTargetFields } from '../training/SetTargetFields';
import type { RoutineDetail } from './model';
import type { RoutineService } from '../../services/routines';
import { useTranslation } from '../../i18n/useTranslation';
import { useTheme } from '../../theme/useTheme';
import { ExerciseDetailsButton } from '../training/ExerciseDetails';
export function RoutineExerciseEditor({
  entry,
  routines,
  run,
  pending,
  onValidity,
}: {
  entry: RoutineDetail['exercises'][number];
  routines: RoutineService;
  pending: boolean;
  run(action: () => Promise<unknown>, key?: string): Promise<boolean>;
  onValidity(id: string, valid: boolean): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const [restValid, setRestValid] = useState(true);
  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.title}>
          <Label large>{entry.exercise.name}</Label>
        </View>
        <ExerciseDetailsButton
          exercise={entry.exercise}
          disabled={pending}
          compact
        />
      </View>
      <Field
        label={t('exerciseNotes')}
        defaultValue={entry.item.notes}
        maxLength={5000}
        multiline
        onChangeText={(notes) => {
          void run(
            () => routines.updateExercise(entry.item.id, { notes }),
            `${entry.item.id}-notes`,
          );
        }}
      />
      <Field
        label={t('restSeconds')}
        defaultValue={String(entry.item.restSeconds)}
        keyboardType="number-pad"
        onChangeText={(value) => {
          const valid = /^\d+$/.test(value) && Number(value) <= 3600;
          setRestValid(valid);
          onValidity(`${entry.item.id}-rest`, valid);
          if (valid)
            void run(
              () =>
                routines.updateExercise(entry.item.id, {
                  restSeconds: Number(value),
                }),
              `${entry.item.id}-rest`,
            );
        }}
      />
      {!restValid && <Label>{t('validation')}</Label>}
      <View style={styles.setList}>
        {entry.sets.map((set, index) => (
          <View
            key={set.id}
            style={[
              styles.setRow,
              { backgroundColor: c.soft, borderColor: c.border },
            ]}
          >
            <Label muted>{`${t('set')} ${index + 1}`}</Label>
            <SetTargetFields
              targets={set}
              trackingType={entry.exercise.trackingType}
              disabled={pending}
              onValidity={(valid) => onValidity(set.id, valid)}
              onChange={(patch, field) => {
                void run(
                  () => routines.updateSet(set.id, patch),
                  `${set.id}-${field}`,
                );
              }}
            />
            <Row>
              <ReorderButtons
                ids={entry.sets.map((s) => s.id)}
                id={set.id}
                disabled={pending}
                onReorder={(ids) => {
                  void run(() => routines.reorderSets(entry.item.id, ids));
                }}
              />
              <Button
                title={t('duplicate')}
                secondary
                disabled={pending}
                onPress={() => {
                  void run(() => routines.addSet(entry.item.id, set.id));
                }}
              />
              <Button
                title={t('remove')}
                secondary
                disabled={pending}
                onPress={() => {
                  void run(async () => {
                    await routines.removeSet(set.id);
                    onValidity(set.id, true);
                  });
                }}
              />
            </Row>
          </View>
        ))}
      </View>
      <Button
        title={t('addSet')}
        secondary
        disabled={pending}
        onPress={() => {
          void run(() => routines.addSet(entry.item.id));
        }}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  root: { gap: 10 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: { flex: 1, minWidth: 0 },
  setList: { gap: 8 },
  setRow: {
    borderRadius: 14,
    padding: 12,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
