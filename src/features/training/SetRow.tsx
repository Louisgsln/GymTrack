import { IconButton } from '../../components/Icon';
import { View } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { type ReactNode, useState } from 'react';
import { Button, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import type { MessageKey } from '../../i18n/messages';
import type { WorkoutSet, Exercise } from '../../types/entities';
import type { TrainingService } from '../../services/training';
import { SetTargetFields } from './SetTargetFields';
import { WarmupCalculator } from '../calculators/WarmupCalculator';

const SET_FIELD_KEYS = [
  'weightKg',
  'reps',
  'rpe',
  'rir',
  'durationSeconds',
  'distanceMeters',
  'type',
] as const;

export function setCompletionError(
  set: WorkoutSet,
  trackingType: Exercise['trackingType'],
): MessageKey | null {
  if (
    ['WEIGHT_REPS', 'BODYWEIGHT_REPS', 'ASSISTED_BODYWEIGHT'].includes(
      trackingType,
    ) &&
    set.reps <= 0
  ) {
    return 'setNeedMinReps';
  }
  if (
    ['WEIGHT_DURATION', 'DURATION', 'DISTANCE_DURATION'].includes(
      trackingType,
    ) &&
    !(set.durationSeconds && set.durationSeconds > 0)
  ) {
    return 'setNeedDuration';
  }
  if (
    ['DISTANCE', 'DISTANCE_DURATION'].includes(trackingType) &&
    !(set.distanceMeters && set.distanceMeters > 0)
  ) {
    return 'setNeedDistance';
  }
  return null;
}

export function SetRow({
  set,
  options,
  index,
  training,
  run,
  clearError,
  pending,
  onValidity,
  trackingType,
}: {
  set: WorkoutSet;
  options?: ReactNode;
  index: number;
  training: TrainingService;
  pending: boolean;
  trackingType: Exercise['trackingType'];
  run(action: () => Promise<unknown>, key?: string): Promise<boolean>;
  clearError?(key?: string): void;
  onValidity(id: string, valid: boolean): void;
}) {
  const t = useTranslation(),
    c = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [valid, setValid] = useState(true);
  const [completionHint, setCompletionHint] = useState<MessageKey | null>(null);
  const [warmupOpen, setWarmupOpen] = useState(false);
  const invalidReason = setCompletionError(set, trackingType);
  const visibleCompletionHint = invalidReason ? completionHint : null;
  const purgeSetErrors = () => {
    clearError?.(`complete-${set.id}`);
    for (const field of SET_FIELD_KEYS) clearError?.(`${set.id}-${field}`);
  };
  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTopWidth: 1,
          borderTopColor: c.border,
        }}
      >
        <Label muted>{`${t('set')} ${index + 1}`}</Label>
        <IconButton
          name="ellipsis"
          label={`${t('setOptions')} · ${index + 1}`}
          onPress={() => setExpanded((v) => !v)}
        />
      </View>
      <SetTargetFields
        showOptions={expanded}
        inlineControl={
          <View
            style={{
              backgroundColor: set.completedAt ? c.soft : c.raised,
              borderRadius: 8,
            }}
          >
            <IconButton
              name="check"
              label={`${set.completedAt ? '✓ ' : ''}${t(set.completedAt ? 'uncomplete' : 'complete')}`}
              disabled={pending || !valid}
              onPress={() => {
                if (!set.completedAt && invalidReason) {
                  setCompletionHint(invalidReason);
                  return;
                }
                setCompletionHint(null);
                void run(
                  () => training.completeSet(set.id, !set.completedAt),
                  `complete-${set.id}`,
                );
              }}
            />
          </View>
        }
        targets={set}
        trackingType={trackingType}
        disabled={pending}
        onValidity={(value) => {
          setValid(value);
          onValidity(set.id, value);
        }}
        onChange={(patch, field) => {
          setCompletionHint(null);
          clearError?.(`complete-${set.id}`);
          void run(
            () => training.updateSet(set.id, patch),
            `${set.id}-${field}`,
          );
        }}
      />
      {visibleCompletionHint && <Label>{t(visibleCompletionHint)}</Label>}
      {expanded && (
        <>
          {options}
          <Row>
            <Button
              title={t('duplicate')}
              secondary
              disabled={pending}
              onPress={() => {
                void run(() => training.duplicateSet(set.id));
              }}
            />
            <Button
              title={t('remove')}
              secondary
              disabled={pending}
              onPress={() => {
                setCompletionHint(null);
                purgeSetErrors();
                void run(async () => {
                  await training.deleteSet(set.id);
                  onValidity(set.id, true);
                  purgeSetErrors();
                });
              }}
            />
          </Row>
          {trackingType === 'WEIGHT_REPS' &&
            set.type !== 'WARMUP' &&
            !set.completedAt && (
              <Button
                title={t('warmupCalculator')}
                secondary
                disabled={
                  pending || !valid || set.weightKg <= 0 || set.reps <= 0
                }
                onPress={() => setWarmupOpen(true)}
              />
            )}
        </>
      )}
      {warmupOpen && (
        <WarmupCalculator
          sourceId={set.id}
          onClose={() => setWarmupOpen(false)}
        />
      )}
    </>
  );
}
