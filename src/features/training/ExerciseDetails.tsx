import { muscles, equipment, taxonomyLabel } from './taxonomy';
import { usePreferences } from '../../store/preferences';
import { useRef, useState } from 'react';
import { Modal, View } from 'react-native';
import { CircleAction } from '../../components/mobile';
import { Button, Label, Page } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import type { Exercise } from '../../types/entities';
import { ExerciseMedia } from '../media/WorkoutMedia';

export function ExerciseDetailsButton({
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
  const [open, setOpen] = useState(false);
  const trigger = () => {
    if (onOpen) onOpen(exercise);
    else setOpen(true);
  };
  return (
    <>
      {compact ? (
        <CircleAction
          icon="ellipsis"
          label={`${t('exerciseDetails')} · ${exercise.name}`}
          disabled={disabled}
          onPress={trigger}
        />
      ) : (
        <Button
          title={`${t('exerciseDetails')} · ${exercise.name}`}
          secondary
          disabled={disabled}
          onPress={trigger}
        />
      )}
      {!onOpen && open && (
        <ExerciseDetails exercise={exercise} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
export function ExerciseDetails({
  exercise,
  onClose,
  inline = false,
}: {
  exercise: Exercise;
  onClose(): void;
  inline?: boolean;
}) {
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const busyRef = useRef(false);
  const [pending, setPending] = useState(false);
  const close = () => {
    if (!busyRef.current) onClose();
  };
  const body = (
    <>
      <Label large>{exercise.name}</Label>
      <Label>{`${t('exerciseAliases')} · ${exercise.aliases?.join(', ') || '—'}`}</Label>
      <Label>{`${t('exerciseSource')} · ${t(exercise.source === 'GYMTRACK' ? 'sourceGymTrack' : exercise.source === 'IMPORTED' ? 'sourceImported' : 'sourceCustom')}`}</Label>
      <Button
        title={t('closeExerciseDetails')}
        disabled={pending}
        onPress={close}
      />
      <Label>{`${t('muscle')} · ${taxonomyLabel(muscles, exercise.primaryMuscle, locale)}`}</Label>
      <Label>{`${t('secondaryMuscles')} · ${exercise.secondaryMuscles.map((value) => taxonomyLabel(muscles, value, locale)).join(', ') || '—'}`}</Label>
      <Label>{`${t('equipment')} · ${taxonomyLabel(equipment, exercise.equipment, locale)}`}</Label>
      <Label>{`${t('exerciseTracking')} · ${t(exercise.trackingType)}`}</Label>
      <Label>{`${t('restSeconds')} · ${exercise.defaultRestSeconds}`}</Label>
      <Label large>{t('exerciseInstructions')}</Label>
      <Label>{exercise.instructions || t('noExerciseInstructions')}</Label>
      <ExerciseMedia
        exerciseId={exercise.id}
        onPendingChange={(value) => {
          busyRef.current = value;
          setPending(value);
        }}
      />
    </>
  );
  if (inline) {
    return <View style={{ gap: 10 }}>{body}</View>;
  }
  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <Page>{body}</Page>
    </Modal>
  );
}
