import { Icon } from '../../components/Icon';
import { Pressable, View } from 'react-native';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { fromKg } from './calculations';
import { createContext, memo, useRef, useState } from 'react';
import { ReorderButtons } from '../../components/ReorderButtons';
import { AppText } from '../../components/AppText';
import { Button, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import type { WorkoutSet, Exercise, SetTargets } from '../../types/entities';
import type { TrainingService } from '../../services/training';
import type { ActionQueryKeys } from '../../hooks/useAction';
import { triggerHaptic } from '../../utils/haptics';
import { SetTargetFields, type SetTargetFieldsHandle } from './SetTargetFields';
import { PreviousSet } from './PerformanceView';
import type { PreviousPerformance } from './performance';
import { WarmupCalculator } from '../calculators/WarmupCalculator';

const SET_FIELD_KEYS = [
  'weightKg',
  'reps',
  'rpe',
  'rir',
  'durationSeconds',
  'distanceMeters',
  'type',
  'copy-previous',
  'flush',
] as const;

const TRAINING_QUERY_KEYS: ActionQueryKeys = [['training']];

// Only the expanded reorder controls need the other rows in this exercise.
export const ExerciseSets = createContext<readonly WorkoutSet[]>([]);

const SET_TYPE_BADGE: Partial<Record<WorkoutSet['type'], string>> = {
  WARMUP: 'W',
  DROP_SET: 'D',
  FAILURE: 'F',
  AMRAP: 'A',
  BACKOFF: 'B',
  MYO_REP: 'M',
  CUSTOM: 'C',
};

export function previousCopyPatch(
  previous: PreviousPerformance,
  trackingType: Exercise['trackingType'],
): Partial<SetTargets> {
  const patch: Partial<SetTargets> = {};
  if (
    ['WEIGHT_REPS', 'ASSISTED_BODYWEIGHT', 'WEIGHT_DURATION'].includes(
      trackingType,
    )
  ) {
    patch.weightKg = previous.set.weightKg;
  }
  if (
    ['WEIGHT_REPS', 'BODYWEIGHT_REPS', 'ASSISTED_BODYWEIGHT'].includes(
      trackingType,
    )
  ) {
    patch.reps = previous.set.reps;
  }
  if (
    ['WEIGHT_DURATION', 'DURATION', 'DISTANCE_DURATION'].includes(trackingType)
  ) {
    patch.durationSeconds = previous.set.durationSeconds;
  }
  if (['DISTANCE', 'DISTANCE_DURATION'].includes(trackingType)) {
    patch.distanceMeters = previous.set.distanceMeters;
  }
  return patch;
}

const completionField = {
  setNeedMinReps: 'reps',
  setNeedDuration: 'durationSeconds',
  setNeedDistance: 'distanceMeters',
} as const;
type CompletionError = keyof typeof completionField;

export function setCompletionError(
  set: WorkoutSet,
  trackingType: Exercise['trackingType'],
): CompletionError | null {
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

export const SetRow = memo(function SetRow({
  set,
  previous,
  showPrevious,
  index,
  training,
  save,
  saving,
  run,
  clearError,
  pending,
  onValidity,
  trackingType,
  onOpenPlateCalculator,
}: {
  set: WorkoutSet;
  previous?: PreviousPerformance;
  showPrevious: boolean;
  index: number;
  training: TrainingService;
  saving: boolean;
  save(
    id: string,
    patch: Partial<SetTargets>,
    field: keyof SetTargets,
  ): Promise<boolean>;
  pending: boolean;
  trackingType: Exercise['trackingType'];
  run(
    action: () => Promise<unknown>,
    key?: string,
    queryKeys?: ActionQueryKeys,
  ): Promise<boolean>;
  clearError?(key?: string): void;
  onValidity(id: string, valid: boolean): void;
  onOpenPlateCalculator?(weightKg: number, setId: string): void;
}) {
  const t = useTranslation(),
    c = useTheme();
  const unit = usePreferences((s) => s.weightUnit);
  const locale = usePreferences((s) => s.locale);
  const [expanded, setExpanded] = useState(false);
  const [valid, setValid] = useState(true);
  const [completionHint, setCompletionHint] = useState<CompletionError | null>(
    null,
  );
  const [warmupOpen, setWarmupOpen] = useState(false);
  const targetHandle = useRef<SetTargetFieldsHandle | null>(null);
  const locked = pending || saving;
  const invalidReason = setCompletionError(set, trackingType);
  const visibleCompletionHint = invalidReason ? completionHint : null;
  const purgeSetErrors = () => {
    clearError?.(`complete-${set.id}`);
    for (const field of SET_FIELD_KEYS) clearError?.(`${set.id}-${field}`);
  };
  const badge = SET_TYPE_BADGE[set.type] ?? String(index + 1);
  const previousControl = previous ? (
    <Pressable
      testID={`previous-set-copy-${set.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${t('copyPreviousSet')} · ${index + 1}`}
      accessibilityState={{ disabled: locked }}
      disabled={locked}
      onPress={() => {
        targetHandle.current?.resetDrafts();
        setCompletionHint(null);
        clearError?.(`complete-${set.id}`);
        const patch = previousCopyPatch(previous, trackingType);
        void run(
          () => training.updateSet(set.id, patch),
          `${set.id}-copy-previous`,
          TRAINING_QUERY_KEYS,
        );
      }}
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: 'center',
        paddingHorizontal: showPrevious ? 0 : 6,
        borderRadius: 8,
        backgroundColor: pressed ? c.raised : 'transparent',
        opacity: pending ? 0.5 : 1,
      })}
    >
      {showPrevious ? (
        <AppText
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{
            textAlign: 'center',
            color: c.muted,
            fontWeight: '600',
            fontSize: 12,
          }}
        >
          {fromKg(previous.set.weightKg, unit).toLocaleString(locale, {
            maximumFractionDigits: 2,
          })}{' '}
          × {previous.set.reps}
        </AppText>
      ) : (
        <PreviousSet previous={previous} trackingType={trackingType} />
      )}
    </Pressable>
  ) : showPrevious ? (
    <AppText
      accessibilityLabel={t('noPreviousSet')}
      style={{ textAlign: 'center', color: c.muted }}
    >
      —
    </AppText>
  ) : null;
  return (
    <View
      style={{
        gap: 4,
        paddingVertical: 5,
        borderTopWidth: 1,
        borderTopColor: c.border,
      }}
    >
      <SetTargetFields
        compact
        showWeightSteps={true}
        fieldHint={
          visibleCompletionHint
            ? {
                field: completionField[visibleCompletionHint],
                text: t(visibleCompletionHint),
              }
            : undefined
        }
        completed={Boolean(set.completedAt)}
        handleRef={targetHandle}
        showOptions={expanded}
        leadingControl={
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t('setOptions')} · ${index + 1}`}
              accessibilityState={{ disabled: false, expanded }}
              disabled={false}
              onPress={() => setExpanded((v) => !v)}
              style={({ pressed }) => ({
                width: 36,
                minHeight: 44,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.65 : 1,
              })}
            >
              <View
                style={{
                  minWidth: 30,
                  minHeight: 30,
                  paddingHorizontal: 3,
                  borderRadius: radius.sm,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: expanded
                    ? c.selected
                    : !set.completedAt
                      ? c.soft
                      : 'transparent',
                }}
              >
                <AppText
                  style={{
                    fontSize: 13,
                    fontWeight: '700',
                    color: expanded || !set.completedAt ? c.accent : c.text,
                  }}
                >
                  {badge}
                </AppText>
              </View>
            </Pressable>
            {showPrevious && (
              <View style={{ width: 62 }}>{previousControl}</View>
            )}
          </>
        }
        inlineControl={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${set.completedAt ? '✓ ' : ''}${t(set.completedAt ? 'uncomplete' : 'complete')}`}
            accessibilityState={{
              selected: Boolean(set.completedAt),
              disabled: locked || !valid,
            }}
            disabled={locked || !valid}
            style={({ pressed }) => ({
              width: 40,
              minHeight: 44,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: radius.md,
              backgroundColor: set.completedAt ? c.accent : 'transparent',
              opacity: pending || !valid ? 0.45 : pressed ? 0.7 : 1,
            })}
            onPress={() => {
              const pendingPatch = targetHandle.current?.takePending() ?? null;
              const effectiveSet = pendingPatch
                ? { ...set, ...pendingPatch }
                : set;
              const effectiveInvalid = setCompletionError(
                effectiveSet,
                trackingType,
              );
              if (!set.completedAt && effectiveInvalid) {
                if (pendingPatch) {
                  void run(
                    () => training.updateSet(set.id, pendingPatch),
                    `${set.id}-flush`,
                    TRAINING_QUERY_KEYS,
                  );
                }
                setCompletionHint(effectiveInvalid);
                return;
              }
              setCompletionHint(null);
              const completing = !set.completedAt;
              void run(
                async () => {
                  if (pendingPatch)
                    await training.updateSet(set.id, pendingPatch);
                  await training.completeSet(set.id, completing);
                  if (completing) triggerHaptic('light');
                },
                `complete-${set.id}`,
                TRAINING_QUERY_KEYS,
              );
            }}
          >
            {set.completedAt ? (
              <Icon name="check" color={c.accentText} size={22} />
            ) : (
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: radius.sm,
                  borderWidth: 1.5,
                  borderColor: c.muted,
                }}
              />
            )}
          </Pressable>
        }
        targets={set}
        trackingType={trackingType}
        disabled={locked}
        saving={saving}
        onValidity={(value) => {
          setValid(value);
          onValidity(set.id, value);
        }}
        onEdit={() => {
          setCompletionHint(null);
          clearError?.(`complete-${set.id}`);
        }}
        onChange={(patch, field) => {
          setCompletionHint(null);
          clearError?.(`complete-${set.id}`);
          void save(set.id, patch, field);
        }}
      />
      {!showPrevious && previousControl}
      {expanded && showPrevious && previous && (
        <PreviousSet previous={previous} trackingType={trackingType} />
      )}
      {expanded && (
        <>
          <ExerciseSets.Consumer>
            {(sets) => (
              <ReorderButtons
                ids={sets.map((s) => s.id)}
                id={set.id}
                disabled={locked}
                onReorder={(ids) => {
                  void run(() =>
                    training.reorderSets(set.workoutExerciseId, ids),
                  );
                }}
              />
            )}
          </ExerciseSets.Consumer>
          <Row>
            <Button
              title={t('duplicate')}
              secondary
              disabled={locked}
              onPress={() => {
                void run(
                  () => training.duplicateSet(set.id),
                  undefined,
                  TRAINING_QUERY_KEYS,
                );
              }}
            />
            <Button
              title={t('remove')}
              secondary
              disabled={locked}
              onPress={() => {
                targetHandle.current?.resetDrafts();
                setCompletionHint(null);
                purgeSetErrors();
                void run(
                  async () => {
                    await training.deleteSet(set.id);
                    onValidity(set.id, true);
                    purgeSetErrors();
                  },
                  undefined,
                  TRAINING_QUERY_KEYS,
                );
              }}
            />
          </Row>
          {trackingType === 'WEIGHT_REPS' && onOpenPlateCalculator && (
            <Button
              title={t('plateCalculator')}
              secondary
              disabled={locked}
              onPress={() => onOpenPlateCalculator(set.weightKg, set.id)}
            />
          )}
          {trackingType === 'WEIGHT_REPS' &&
            set.type !== 'WARMUP' &&
            !set.completedAt && (
              <Button
                title={t('warmupCalculator')}
                secondary
                disabled={
                  locked || !valid || set.weightKg <= 0 || set.reps <= 0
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
    </View>
  );
});
