import { IconButton } from '../../components/Icon';
import { View } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { type ReactNode, useState } from 'react';
import { Button, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import type { WorkoutSet, Exercise } from '../../types/entities';
import type { TrainingService } from '../../services/training';
import { SetTargetFields } from './SetTargetFields';
import { WarmupCalculator } from '../calculators/WarmupCalculator';
export function SetRow({
  set,
  options,
  index,
  training,
  run,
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
  onValidity(id: string, valid: boolean): void;
}) {
  const t = useTranslation(),
    c = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [valid, setValid] = useState(true);
  const [warmupOpen, setWarmupOpen] = useState(false);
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
                void run(() => training.completeSet(set.id, !set.completedAt));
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
          void run(
            () => training.updateSet(set.id, patch),
            `${set.id}-${field}`,
          );
        }}
      />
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
                void run(async () => {
                  await training.deleteSet(set.id);
                  onValidity(set.id, true);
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
