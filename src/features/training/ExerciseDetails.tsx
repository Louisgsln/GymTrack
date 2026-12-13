import { muscles, equipment, taxonomyLabel } from './taxonomy';
import { usePreferences } from '../../store/preferences';
import { memo, useState } from 'react';
import { Pressable, Modal, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { exerciseDemo, exerciseDisplayName } from './exerciseSearch';
import { ExercisePhoto } from './ExercisePhoto';
import { ExerciseDemo } from './ExerciseDemo';
import { modelsFor, type MachineModel } from '../../data/machineModels';
import { exercisePhotoIds } from '../../data/exercisePhotoIds';
import cues from '../../data/exerciseCuesFr.json';
import { CircleAction } from '../../components/mobile';
import { Button, Label, Page } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useTheme } from '../../theme/useTheme';
import type { Exercise } from '../../types/entities';

export const ExerciseDetailsButton = memo(function ExerciseDetailsButton({
  exercise,
  disabled = false,
  compact = false,
  onOpen,
}: {
  exercise: Exercise;
  disabled?: boolean;
  compact?: boolean;
  onOpen?(exercise: Exercise): void;
}) {
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const label = `${t('exerciseDetails')} · ${exerciseDisplayName(exercise, locale)}`;
  const [open, setOpen] = useState(false);
  const trigger = () => {
    if (onOpen) onOpen(exercise);
    else setOpen(true);
  };
  return (
    <>
      {compact && exercise.source === 'GYMTRACK' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          disabled={disabled}
          onPress={trigger}
          style={({ pressed }) => ({ opacity: pressed || disabled ? 0.6 : 1 })}
        >
          <ExercisePhoto exercise={exercise} size={48} />
        </Pressable>
      ) : compact ? (
        <CircleAction
          icon="ellipsis"
          label={label}
          disabled={disabled}
          onPress={trigger}
        />
      ) : (
        <Button title={label} secondary disabled={disabled} onPress={trigger} />
      )}
      {!onOpen && open && (
        <ExerciseDetails exercise={exercise} onClose={() => setOpen(false)} />
      )}
    </>
  );
});
export function ExerciseDetails({
  exercise,
  onClose,
  inline = false,
  machine,
  onAdd,
  disabled = false,
}: {
  exercise: Exercise;
  onClose(): void;
  inline?: boolean;
  machine?: MachineModel;
  onAdd?: () => void;
  disabled?: boolean;
}) {
  const t = useTranslation();
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const name = exerciseDisplayName(exercise, locale);
  const clip = exerciseDemo(exercise);
  const modelLabel = machine
    ? machine.brand + ' · ' + machine.model
    : [...new Set(modelsFor(exercise).map((m) => m.brand))].join(' · ');
  const builtin = exercise.source === 'GYMTRACK';
  const pictureId = builtin ? exercisePhotoIds[exercise.name] : undefined;
  const frenchCue = pictureId
    ? (cues as Record<string, string>)[pictureId]
    : undefined;
  const steps = builtin
    ? exercise.instructions.split(' / ')
    : [exercise.instructions];
  const instructions =
    locale === 'fr' ? frenchCue || steps[0] : (steps[1] ?? steps[0]);
  const closeAction = (
    <CircleAction
      icon={inline ? 'arrow-left' : 'x'}
      label={t('closeExerciseDetails')}
      onPress={onClose}
    />
  );
  const body = (
    <>
      <View style={styles.header}>
        {inline && closeAction}
        <View style={styles.grow}>
          <Label large>{name}</Label>
          {!!modelLabel && (
            <AppText style={[styles.model, { color: c.accent }]}>
              {modelLabel}
            </AppText>
          )}
          <AppText style={[styles.info, { color: c.muted }]}>
            {taxonomyLabel(muscles, exercise.primaryMuscle, locale)} ·{' '}
            {taxonomyLabel(equipment, exercise.equipment, locale)}
          </AppText>
        </View>
        {!inline && closeAction}
      </View>
      {clip && <ExerciseDemo key={exercise.id} clip={clip} name={name} />}
      {onAdd && (
        <Button title={t('addExercise')} disabled={disabled} onPress={onAdd} />
      )}
      <View style={[styles.infoBox, { backgroundColor: c.soft }]}>
        <AppText style={[styles.heading, { color: c.text }]}>
          {locale === 'fr' ? 'Exécution' : 'How to perform'}
        </AppText>
        <AppText style={[styles.steps, { color: c.text }]}>
          {instructions || t('noExerciseInstructions')}
        </AppText>
      </View>
    </>
  );
  if (inline) {
    return <View style={{ gap: 10 }}>{body}</View>;
  }
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <Page>{body}</Page>
    </Modal>
  );
}
const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  grow: { flex: 1, minWidth: 0 },
  heading: { fontSize: 16, fontWeight: '700', letterSpacing: -0.25 },
  model: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  info: { fontSize: 14, fontWeight: '500', marginTop: 4 },
  steps: { fontSize: 14, lineHeight: 21, fontWeight: '500' },
  infoBox: {
    borderRadius: 19,
    padding: 16,
    gap: 6,
  },
});
