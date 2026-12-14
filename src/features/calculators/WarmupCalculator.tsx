import { useRef, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAction } from '../../components/mobile';
import { Button, Card, Field, Label, Page } from '../../components/ui';
import { useServices } from '../../providers/AppProvider';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import { DomainError, reportError } from '../../utils/errors';
import type { WarmupPreview } from '../../services/warmupCalculator';
import { fromKg, toKg } from '../training/calculations';
import { PlateCalculator } from './PlateCalculator';
import {
  defaultWarmupConfiguration,
  MAX_WARMUP_STAGES,
  parseWarmupNumber,
  warmupConfigurationSchema,
  type WarmupConfiguration,
} from './warmups';

export function WarmupCalculator({
  sourceId,
  onClose,
}: {
  sourceId: string;
  onClose(): void;
}) {
  const t = useTranslation();
  const [unit] = useState(usePreferences.getState().weightUnit);
  const { warmupCalculator } = useServices();
  const [pending, setPending] = useState(false);
  const busyRef = useRef(false);
  const close = () => {
    if (!busyRef.current) onClose();
  };
  const query = useQuery({
    queryKey: ['warmupCalculator', unit],
    queryFn: () => warmupCalculator.load(unit),
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
  });
  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <Page>
        <View style={styles.header}>
          <View style={styles.grow}>
            <Label large>{t('warmupCalculator')}</Label>
          </View>
          <CircleAction
            icon="x"
            label={t('warmupClose')}
            disabled={pending}
            onPress={close}
          />
        </View>
        {query.isPending && <Label>{t('loading')}</Label>}
        {query.isError && (
          <>
            <Label>{t('warmupLoadError')}</Label>
            <Button
              title={t('retry')}
              onPress={() => {
                void query.refetch();
              }}
            />
          </>
        )}
        {query.isSuccess && (
          <Editor
            initial={query.data ?? defaultWarmupConfiguration(unit)}
            sourceId={sourceId}
            onClose={onClose}
            pending={pending}
            busyRef={busyRef}
            setPending={setPending}
          />
        )}
      </Page>
    </Modal>
  );
}
function Editor({
  initial,
  sourceId,
  onClose,
  pending,
  busyRef,
  setPending,
}: {
  initial: WarmupConfiguration;
  sourceId: string;
  onClose(): void;
  pending: boolean;
  busyRef: { current: boolean };
  setPending(value: boolean): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const { warmupCalculator } = useServices();
  const client = useQueryClient();
  const [increment, setIncrement] = useState(String(initial.increment));
  const [stages, setStages] = useState(
    initial.stages.map((s, id) => ({
      id,
      percent: String(s.percent),
      reps: String(s.reps),
    })),
  );
  const nextId = useRef(MAX_WARMUP_STAGES);
  const [preview, setPreview] = useState<WarmupPreview | null>(null);
  const [plateWeightKg, setPlateWeightKg] = useState<number | null>(null);
  const [error, setError] = useState<
    'warmupActionError' | 'warmupProgression' | 'warmupStale' | null
  >(null);
  const parsed = warmupConfigurationSchema.safeParse({
    unit: initial.unit,
    increment: parseWarmupNumber(increment),
    stages: stages.map((s) => ({
      percent: parseWarmupNumber(s.percent),
      reps: parseWarmupNumber(s.reps),
    })),
  });
  const clear = () => {
    setPreview(null);
    setError(null);
  };
  const updateStage = (
    id: number,
    patch: { percent?: string; reps?: string },
  ) => {
    clear();
    setStages(stages.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };
  const number = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(value);
  const perform = async (apply: boolean) => {
    if (busyRef.current || !parsed.success || (apply && !preview)) return;
    busyRef.current = true;
    setPending(true);
    setError(null);
    try {
      if (apply && preview) {
        await warmupCalculator.apply(preview.request);
        await client.invalidateQueries();
        onClose();
      } else {
        setPreview(null);
        setPreview(await warmupCalculator.preview(sourceId, parsed.data));
      }
    } catch (cause) {
      reportError('warmup-calculator', cause);
      const stale =
        cause instanceof DomainError &&
        [
          'CONFLICT',
          'NOT_FOUND',
          'INVALID_SET',
          'WORKOUT_CLOSED',
          'WARMUP_GROUPED',
        ].includes(cause.code);
      if (stale) setPreview(null);
      setError(
        stale
          ? 'warmupStale'
          : cause instanceof DomainError && cause.code === 'WARMUP_PROGRESSION'
            ? 'warmupProgression'
            : 'warmupActionError',
      );
    } finally {
      busyRef.current = false;
      setPending(false);
    }
  };
  if (plateWeightKg !== null) {
    return (
      <PlateCalculator
        inline
        initialWeightKg={plateWeightKg > 0 ? plateWeightKg : undefined}
        onClose={() => setPlateWeightKg(null)}
      />
    );
  }
  return (
    <>
      <Label muted>{t('warmupHelp')}</Label>
      <Button
        title={t('plateCalculator')}
        secondary
        disabled={pending}
        onPress={() => setPlateWeightKg(preview?.workingWeightKg ?? 0)}
      />
      <Field
        label={`${t('warmupIncrement')} (${initial.unit})`}
        value={increment}
        editable={!pending}
        keyboardType="decimal-pad"
        maxLength={12}
        onChangeText={(value) => {
          clear();
          setIncrement(value);
        }}
      />
      {stages.map((s, i) => (
        <View
          key={s.id}
          style={[
            styles.stageBox,
            { backgroundColor: c.soft, borderColor: c.border },
          ]}
        >
          <Field
            label={`${t('warmupPercent')} ${i + 1} (%)`}
            value={s.percent}
            editable={!pending}
            keyboardType="decimal-pad"
            maxLength={6}
            onChangeText={(percent) => updateStage(s.id, { percent })}
          />
          <Field
            label={`${t('reps')} ${i + 1}`}
            value={s.reps}
            editable={!pending}
            keyboardType="number-pad"
            maxLength={5}
            onChangeText={(reps) => updateStage(s.id, { reps })}
          />
          <Button
            title={`${t('warmupRemove')} ${i + 1}`}
            secondary
            disabled={pending || stages.length <= 2}
            onPress={() => {
              clear();
              setStages(stages.filter((row) => row.id !== s.id));
            }}
          />
        </View>
      ))}
      <Button
        title={t('warmupAdd')}
        secondary
        disabled={pending || stages.length >= MAX_WARMUP_STAGES}
        onPress={() => {
          clear();
          setStages([
            ...stages,
            { id: nextId.current++, percent: '', reps: '' },
          ]);
        }}
      />
      {!parsed.success && <Label>{t('warmupValidation')}</Label>}
      <Button
        title={t('warmupPreview')}
        disabled={pending || !parsed.success}
        onPress={() => {
          void perform(false);
        }}
      />
      {pending && <Label>{t('saving')}</Label>}
      {error && <Label>{t(error)}</Label>}
      {preview && (
        <Card>
          <Label large>{t('warmupPreviewTitle')}</Label>
          <Label>{`${t('warmupWorking')} : ${number(fromKg(preview.workingWeightKg, initial.unit))} ${initial.unit} × ${preview.workingReps} ${t('reps')}`}</Label>
          {preview.steps.map((step, i) => (
            <View key={i} style={styles.previewStepRow}>
              <View style={styles.grow}>
                <Label>{`${i + 1}. ${number(step.weight)} ${initial.unit} × ${step.reps} ${t('reps')} (${number(step.percent)} %)`}</Label>
              </View>
              <Button
                title={`${t('plateCalculator')} · ${i + 1}`}
                secondary
                disabled={pending}
                onPress={() =>
                  setPlateWeightKg(toKg(step.weight, initial.unit))
                }
              />
            </View>
          ))}
          <Label muted>{t('warmupApplyHelp')}</Label>
          {preview.grouped && <Label>{t('warmupGrouped')}</Label>}
          <Button
            title={t('warmupApply')}
            disabled={pending || preview.grouped}
            onPress={() => {
              void perform(true);
            }}
          />
        </Card>
      )}
    </>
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
  stageBox: {
    borderRadius: 14,
    padding: 12,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  previewStepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
});
