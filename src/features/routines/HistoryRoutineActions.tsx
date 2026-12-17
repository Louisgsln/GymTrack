import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import { Button, Field, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import { useTraining } from '../../hooks/useTraining';
import { useAction } from '../../hooks/useAction';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import type { Workout } from '../../types/entities';
import { DomainError } from '../../utils/errors';

const WORKOUT_MUTATION_KEYS = [['training'], ['today'], ['progress']] as const;

export function HistoryRoutineActions({
  workout,
  onEdit,
  onClose,
}: {
  workout: Workout;
  onEdit(): void;
  onClose(): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const { workoutTemplates, training } = useServices();
  const { data } = useTraining();
  const { run, pending, error, retry } = useAction();
  const [name, setName] = useState(workout.title);
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <Sheet
      visible
      title={t('workoutActions')}
      keyboardAware
      closeDisabled={pending}
      onClose={onClose}
    >
      <Button
        testID={`history-edit-workout-${workout.id}`}
        title={t('editFinishedWorkout')}
        disabled={pending}
        onPress={onEdit}
      />
      {data?.active && (
        <>
          <Label>{t('activeExists')}</Label>
          <Button
            title={t('resume')}
            onPress={() => {
              onClose();
              router.navigate('/train');
            }}
          />
        </>
      )}
      <Button
        title={t('repeatWorkout')}
        secondary
        disabled={pending || !!data?.active || !data}
        onPress={() => {
          void run(async () => {
            try {
              await workoutTemplates.repeatWorkout(workout.id);
            } catch (cause) {
              if (
                cause instanceof DomainError &&
                cause.code === 'EMPTY_ROUTINE'
              ) {
                Alert.alert(t('routineEmpty'));
                return;
              }
              throw cause;
            }
            onClose();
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
      <View style={styles.templates}>
        <Button
          title={t('saveAsRoutine')}
          secondary
          disabled={pending || !name.trim()}
          onPress={() => {
            void run(async () => {
              try {
                await workoutTemplates.saveAsRoutine(workout.id, name);
              } catch (cause) {
                if (
                  cause instanceof DomainError &&
                  cause.code === 'EMPTY_ROUTINE'
                ) {
                  Alert.alert(t('routineEmpty'));
                  return;
                }
                throw cause;
              }
              onClose();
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
              try {
                await workoutTemplates.repeatWorkout(workout.id, name);
              } catch (cause) {
                if (
                  cause instanceof DomainError &&
                  cause.code === 'EMPTY_ROUTINE'
                ) {
                  Alert.alert(t('routineEmpty'));
                  return;
                }
                throw cause;
              }
              onClose();
              router.navigate('/train');
            });
          }}
        />
      </View>
      <View style={[styles.dangerSection, { borderTopColor: c.border }]}>
        {!confirmDelete ? (
          <Pressable
            testID={`history-delete-workout-${workout.id}`}
            accessibilityRole="button"
            accessibilityLabel={t('deleteFinishedWorkout')}
            accessibilityState={{ disabled: pending }}
            disabled={pending}
            onPress={() => setConfirmDelete(true)}
            style={({ pressed }) => [
              styles.dangerTrigger,
              {
                borderColor: c.danger,
                opacity: pending ? 0.45 : pressed ? 0.72 : 1,
              },
            ]}
          >
            <Icon name="trash" size={17} color={c.danger} />
            <AppText style={[styles.dangerLabel, { color: c.danger }]}>
              {t('deleteFinishedWorkout')}
            </AppText>
          </Pressable>
        ) : (
          <View
            testID={`history-delete-confirm-box-${workout.id}`}
            style={[
              styles.confirmBox,
              { backgroundColor: c.surface, borderColor: c.danger },
            ]}
          >
            <Label large>{t('deleteFinishedWorkoutTitle')}</Label>
            <Label muted>{t('deleteFinishedWorkoutBody')}</Label>
            <Row>
              <Button
                title={t('cancel')}
                secondary
                disabled={pending}
                onPress={() => setConfirmDelete(false)}
              />
              <Pressable
                testID={`history-confirm-delete-${workout.id}`}
                accessibilityRole="button"
                accessibilityLabel={t('confirmDeleteWorkout')}
                accessibilityState={{ disabled: pending }}
                disabled={pending}
                onPress={() => {
                  void run(
                    async () => {
                      await training.deleteFinishedWorkout(workout.id);
                      setConfirmDelete(false);
                      onClose();
                    },
                    `delete-workout-${workout.id}`,
                    WORKOUT_MUTATION_KEYS,
                  );
                }}
                style={({ pressed }) => [
                  styles.confirmDeleteButton,
                  {
                    backgroundColor: c.dangerFill,
                    opacity: pending ? 0.45 : pressed ? 0.72 : 1,
                  },
                ]}
              >
                <AppText
                  style={[styles.confirmDeleteLabel, { color: c.onPrimary }]}
                >
                  {t('confirmDeleteWorkout')}
                </AppText>
              </Pressable>
            </Row>
          </View>
        )}
      </View>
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
    </Sheet>
  );
}
const styles = StyleSheet.create({
  templates: { gap: 9 },
  dangerSection: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  dangerTrigger: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dangerLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
  confirmBox: {
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  confirmDeleteButton: {
    minHeight: 48,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmDeleteLabel: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
});
