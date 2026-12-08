import { IconButton } from '../../components/Icon';
import { Pressable, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { fontFace } from '../../theme/typography';
import { memo, type ReactNode, useRef, useState } from 'react';
import { AppText } from '../../components/AppText';
import { Button, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import type { MessageKey } from '../../i18n/messages';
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

export const SetRow = memo(function SetRow({
  set,
  previous,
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
  previous?: PreviousPerformance;
  options?: ReactNode;
  index: number;
  training: TrainingService;
  pending: boolean;
  trackingType: Exercise['trackingType'];
  run(
    action: () => Promise<unknown>,
    key?: string,
    queryKeys?: ActionQueryKeys,
  ): Promise<boolean>;
  clearError?(key?: string): void;
  onValidity(id: string, valid: boolean): void;
}) {
  const t = useTranslation(),
    c = useTheme();
  const unit = usePreferences((s) => s.weightUnit);
  const locale = usePreferences((s) => s.locale);
  const [expanded, setExpanded] = useState(false);
  const [valid, setValid] = useState(true);
  const [completionHint, setCompletionHint] = useState<MessageKey | null>(null);
  const [warmupOpen, setWarmupOpen] = useState(false);
  const targetHandle = useRef<SetTargetFieldsHandle | null>(null);
  const invalidReason = setCompletionError(set, trackingType);
  const visibleCompletionHint = invalidReason ? completionHint : null;
  const purgeSetErrors = () => {
    clearError?.(`complete-${set.id}`);
    for (const field of SET_FIELD_KEYS) clearError?.(`${set.id}-${field}`);
  };
  const badge = SET_TYPE_BADGE[set.type] ?? String(index + 1);
  const hasWeightField =
    trackingType === 'WEIGHT_REPS' ||
    trackingType === 'ASSISTED_BODYWEIGHT' ||
    trackingType === 'WEIGHT_DURATION';
  const weightStep = unit === 'lb' ? 5 : 2.5;
  const stepDisplay = unit === 'lb' ? '5' : locale === 'fr' ? '2,5' : '2.5';
  return (
    <View
      style={{
        gap: 6,
        paddingVertical: 6,
        paddingHorizontal: 2,
        borderTopWidth: 1,
        borderTopColor: c.border,
        borderRadius: 10,
        backgroundColor: set.completedAt ? c.soft : 'transparent',
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
        }}
      >
        <View style={{ flexShrink: 1, minWidth: 0 }}>
          {previous ? (
            <Pressable
              testID={`previous-set-copy-${set.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${t('copyPreviousSet')} · ${index + 1}`}
              accessibilityState={{ disabled: pending }}
              disabled={pending}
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
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 8,
                backgroundColor: pressed ? c.raised : c.soft,
                alignSelf: 'flex-start',
                opacity: pending ? 0.5 : 1,
              })}
            >
              <PreviousSet previous={previous} trackingType={trackingType} />
            </Pressable>
          ) : (
            <PreviousSet previous={undefined} trackingType={trackingType} />
          )}
        </View>
        {hasWeightField && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <Pressable
              testID={`weight-step-minus-${set.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${t('weightStepDecrease')} ${stepDisplay} ${unit} · ${index + 1}`}
              accessibilityState={{ disabled: pending }}
              disabled={pending}
              onPress={() => {
                triggerHaptic('light');
                targetHandle.current?.adjustWeight(-weightStep);
              }}
              style={({ pressed }) => ({
                minWidth: 44,
                minHeight: 44,
                paddingHorizontal: 8,
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? c.soft : c.raised,
                borderWidth: 1,
                borderColor: c.border,
                opacity: pending ? 0.45 : 1,
              })}
            >
              <AppText
                numberOfLines={1}
                style={{
                  color: c.text,
                  fontSize: 12,
                  fontWeight: '600',
                  fontFamily: fontFace('600', true),
                }}
              >
                {`−${stepDisplay}`}
              </AppText>
            </Pressable>
            <Pressable
              testID={`weight-step-plus-${set.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${t('weightStepIncrease')} ${stepDisplay} ${unit} · ${index + 1}`}
              accessibilityState={{ disabled: pending }}
              disabled={pending}
              onPress={() => {
                triggerHaptic('light');
                targetHandle.current?.adjustWeight(weightStep);
              }}
              style={({ pressed }) => ({
                minWidth: 44,
                minHeight: 44,
                paddingHorizontal: 8,
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? c.soft : c.raised,
                borderWidth: 1,
                borderColor: c.border,
                opacity: pending ? 0.45 : 1,
              })}
            >
              <AppText
                numberOfLines={1}
                style={{
                  color: c.text,
                  fontSize: 12,
                  fontWeight: '600',
                  fontFamily: fontFace('600', true),
                }}
              >
                {`+${stepDisplay}`}
              </AppText>
            </Pressable>
          </View>
        )}
      </View>
      <SetTargetFields
        compact
        handleRef={targetHandle}
        showOptions={expanded}
        leadingControl={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('setOptions')} · ${index + 1}`}
            accessibilityState={{ disabled: false, expanded }}
            disabled={false}
            onPress={() => setExpanded((v) => !v)}
            style={({ pressed }) => ({
              minWidth: 44,
              minHeight: 44,
              borderRadius: 10,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor:
                expanded || pressed
                  ? c.soft
                  : set.completedAt
                    ? c.surface
                    : c.raised,
              borderWidth: 1,
              borderColor: expanded ? c.accent : c.border,
            })}
          >
            <AppText
              style={{
                fontSize: 14,
                fontWeight: '700',
                color: expanded ? c.accent : c.text,
              }}
            >
              {badge}
            </AppText>
          </Pressable>
        }
        inlineControl={
          <IconButton
            name="check"
            label={`${set.completedAt ? '✓ ' : ''}${t(set.completedAt ? 'uncomplete' : 'complete')}`}
            color={set.completedAt ? c.accentText : c.text}
            backgroundColor={set.completedAt ? c.success : c.raised}
            borderColor={set.completedAt ? c.success : c.border}
            selected={Boolean(set.completedAt)}
            disabled={pending || !valid}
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
          />
        }
        targets={set}
        trackingType={trackingType}
        disabled={pending}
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
          void run(
            () => training.updateSet(set.id, patch),
            `${set.id}-${field}`,
            TRAINING_QUERY_KEYS,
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
              disabled={pending}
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
    </View>
  );
});
