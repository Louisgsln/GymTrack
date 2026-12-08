import { WeightChart } from './WeightChart';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tProgress, type ProgressKey } from '../../i18n/progress';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  measurementUnits,
  type MeasurementEntry,
  type MeasurementType,
  type MeasurementUnit,
  type WeightEntry,
} from '../../types/healthProgress';
import {
  computeWeightTrend,
  inchesToCm,
  lbToKg,
  measurementForDisplay,
  WEIGHT_TREND_PERIODS,
  weightForDisplay,
  type WeightTrendPeriod,
} from './body';

export interface BodyMetricsViewProps {
  locale: 'fr' | 'en';
  weightUnit: 'kg' | 'lb';
  measurementSystem?: 'metric' | 'imperial';
  referenceDate: string;
  weightEntries: readonly WeightEntry[];
  measurementTypes: readonly MeasurementType[];
  measurementEntries: readonly MeasurementEntry[];
  onLogWeight(input: {
    diaryDate: string;
    weightKg: number;
    bodyFatPercent?: number;
    note?: string;
  }): Promise<void> | void;
  onDeleteWeight(id: string): Promise<void> | void;
  onCreateMeasurementType(input: {
    label: string;
    unit: MeasurementUnit;
  }): Promise<void> | void;
  onLogMeasurement(input: {
    measurementTypeId: string;
    diaryDate: string;
    valueCanonical: number;
    note?: string;
  }): Promise<void> | void;
  onDeleteMeasurement?(id: string): Promise<void> | void;
}

function formatNumber(value: number, decimals = 1): string {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return String(rounded);
}

function formatSignedDelta(value: number, unit: string): string {
  const formatted = formatNumber(value, 1);
  if (value > 0) return `+${formatted} ${unit}`;
  return `${formatted} ${unit}`;
}

function parseLocaleDecimal(raw: string): number {
  return Number(raw.trim().replace(',', '.'));
}

export function BodyMetricsView({
  locale,
  weightUnit,
  measurementSystem = 'metric',
  referenceDate,
  weightEntries,
  measurementTypes,
  measurementEntries,
  onLogWeight,
  onDeleteWeight,
  onCreateMeasurementType,
  onLogMeasurement,
  onDeleteMeasurement,
}: BodyMetricsViewProps) {
  const theme = useTheme();
  const [period, setPeriod] = useState<WeightTrendPeriod>('30D');
  const [weightInput, setWeightInput] = useState('');
  const [bodyFatInput, setBodyFatInput] = useState('');
  const [weightNote, setWeightNote] = useState('');
  const [weightError, setWeightError] = useState<string | null>(null);

  const activeTypes = useMemo(
    () =>
      [...measurementTypes]
        .filter((type) => !type.deletedAt && !type.archived)
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id)),
    [measurementTypes],
  );

  const [selectedTypeId, setSelectedTypeId] = useState<string | null>(
    activeTypes[0]?.id ?? null,
  );
  const resolvedSelectedType =
    activeTypes.find((type) => type.id === selectedTypeId) ??
    activeTypes[0] ??
    null;

  const [customTypeLabel, setCustomTypeLabel] = useState('');
  const [customTypeUnit, setCustomTypeUnit] = useState<MeasurementUnit>('cm');
  const [measurementValueInput, setMeasurementValueInput] = useState('');
  const [measurementError, setMeasurementError] = useState<string | null>(null);

  const trend = useMemo(
    () => computeWeightTrend(weightEntries, { period, referenceDate }),
    [weightEntries, period, referenceDate],
  );

  const sortedWeights = useMemo(
    () =>
      [...weightEntries]
        .filter((entry) => !entry.deletedAt)
        .sort(
          (a, b) =>
            b.diaryDate.localeCompare(a.diaryDate) ||
            b.loggedAt.localeCompare(a.loggedAt) ||
            b.id.localeCompare(a.id),
        ),
    [weightEntries],
  );

  const selectedMeasurementEntries = useMemo(() => {
    if (!resolvedSelectedType) return [];
    return [...measurementEntries]
      .filter(
        (entry) =>
          !entry.deletedAt &&
          entry.measurementTypeId === resolvedSelectedType.id,
      )
      .sort(
        (a, b) =>
          b.diaryDate.localeCompare(a.diaryDate) ||
          b.loggedAt.localeCompare(a.loggedAt) ||
          b.id.localeCompare(a.id),
      );
  }, [measurementEntries, resolvedSelectedType]);

  const handleSaveWeight = async () => {
    const parsedDisplay = parseLocaleDecimal(weightInput);
    if (!Number.isFinite(parsedDisplay) || parsedDisplay <= 0) {
      setWeightError(tProgress(locale, 'progress.body.invalidWeight'));
      return;
    }
    const weightKg =
      weightUnit === 'lb' ? lbToKg(parsedDisplay) : parsedDisplay;
    if (weightKg < 10 || weightKg > 500) {
      setWeightError(tProgress(locale, 'progress.body.invalidWeight'));
      return;
    }

    let bodyFatPercent: number | undefined;
    if (bodyFatInput.trim().length > 0) {
      const parsedFat = parseLocaleDecimal(bodyFatInput);
      if (!Number.isFinite(parsedFat) || parsedFat < 1 || parsedFat > 75) {
        setWeightError(tProgress(locale, 'progress.body.invalidWeight'));
        return;
      }
      bodyFatPercent = parsedFat;
    }

    setWeightError(null);
    const trimmedNote = weightNote.trim();
    await onLogWeight({
      diaryDate: referenceDate,
      weightKg,
      ...(bodyFatPercent !== undefined ? { bodyFatPercent } : {}),
      ...(trimmedNote.length > 0 ? { note: trimmedNote } : {}),
    });
    setWeightInput('');
    setBodyFatInput('');
    setWeightNote('');
  };

  const handleCreateCustomType = async () => {
    const label = customTypeLabel.trim();
    if (label.length === 0) {
      setMeasurementError(
        tProgress(locale, 'progress.body.invalidMeasurement'),
      );
      return;
    }
    setMeasurementError(null);
    await onCreateMeasurementType({ label, unit: customTypeUnit });
    setCustomTypeLabel('');
  };

  const handleLogMeasurement = async () => {
    if (!resolvedSelectedType) return;
    const rawValue = parseLocaleDecimal(measurementValueInput);
    if (!Number.isFinite(rawValue) || rawValue <= 0) {
      setMeasurementError(
        tProgress(locale, 'progress.body.invalidMeasurement'),
      );
      return;
    }
    const valueCanonical =
      resolvedSelectedType.unit === 'cm' && measurementSystem === 'imperial'
        ? inchesToCm(rawValue)
        : rawValue;

    if (
      valueCanonical <= 0 ||
      valueCanonical > 10_000 ||
      (resolvedSelectedType.unit === 'percent' && valueCanonical > 100)
    ) {
      setMeasurementError(
        tProgress(locale, 'progress.body.invalidMeasurement'),
      );
      return;
    }

    setMeasurementError(null);
    await onLogMeasurement({
      measurementTypeId: resolvedSelectedType.id,
      diaryDate: referenceDate,
      valueCanonical,
    });
    setMeasurementValueInput('');
  };

  const selectedUnitLabel = resolvedSelectedType
    ? resolvedSelectedType.unit === 'cm' && measurementSystem === 'imperial'
      ? tProgress(locale, 'progress.body.unit.in')
      : tProgress(
          locale,
          `progress.body.unit.${resolvedSelectedType.unit}` as ProgressKey,
        )
    : 'cm';

  return (
    <View style={styles.container}>
      {/* Weight Tracking (§103) */}
      <Card>
        <Label large>{tProgress(locale, 'progress.body.weightSection')}</Label>

        {sortedWeights.length > 0 && (
          <>
            <Row>
              {WEIGHT_TREND_PERIODS.map((p) => (
                <Button
                  key={p}
                  title={tProgress(
                    locale,
                    `progress.common.period.${p}` as ProgressKey,
                  )}
                  onPress={() => setPeriod(p)}
                  secondary={period !== p}
                  selected={period === p}
                />
              ))}
            </Row>

            <WeightChart
              points={trend.points}
              unit={weightUnit}
              locale={locale}
            />
            {trend.latestKg !== null ? (
              <View style={styles.metricsGrid}>
                <Text style={[styles.metricLine, { color: theme.text }]}>
                  {tProgress(locale, 'progress.body.latestWeight')}:{' '}
                  {formatNumber(weightForDisplay(trend.latestKg, weightUnit))}{' '}
                  {weightUnit}
                </Text>
                {trend.latestMovingAverage7dKg !== null ? (
                  <Text style={[styles.metricLine, { color: theme.text }]}>
                    {tProgress(locale, 'progress.body.movingAvg7d')}:{' '}
                    {formatNumber(
                      weightForDisplay(
                        trend.latestMovingAverage7dKg,
                        weightUnit,
                      ),
                    )}{' '}
                    {weightUnit}
                  </Text>
                ) : null}
                {trend.deltaKg !== null ? (
                  <Text style={[styles.metricLine, { color: theme.muted }]}>
                    {tProgress(locale, 'progress.body.periodDelta')}:{' '}
                    {formatSignedDelta(
                      weightForDisplay(trend.deltaKg, weightUnit),
                      weightUnit,
                    )}
                  </Text>
                ) : null}
                {trend.minKg !== null && trend.maxKg !== null ? (
                  <Text style={[styles.metricLine, { color: theme.muted }]}>
                    {tProgress(locale, 'progress.body.minMax')}:{' '}
                    {formatNumber(weightForDisplay(trend.minKg, weightUnit))} /{' '}
                    {formatNumber(weightForDisplay(trend.maxKg, weightUnit))}{' '}
                    {weightUnit}
                  </Text>
                ) : null}
              </View>
            ) : (
              <Label muted>
                {tProgress(locale, 'progress.body.weightEmpty')}
              </Label>
            )}
          </>
        )}

        <Field
          label={tProgress(locale, 'progress.body.weightInput', {
            unit: weightUnit,
          })}
          value={weightInput}
          onChangeText={setWeightInput}
          keyboardType="decimal-pad"
        />
        <Field
          label={tProgress(locale, 'progress.body.bodyFatInput')}
          value={bodyFatInput}
          onChangeText={setBodyFatInput}
          keyboardType="decimal-pad"
        />
        <Field
          label={tProgress(locale, 'progress.common.noteOptional')}
          value={weightNote}
          onChangeText={setWeightNote}
        />

        {weightError ? (
          <Text style={[styles.errorText, { color: theme.danger }]}>
            {weightError}
          </Text>
        ) : null}

        <Button
          title={tProgress(locale, 'progress.body.logWeight')}
          onPress={handleSaveWeight}
        />

        <Label>{tProgress(locale, 'progress.body.weightHistory')}</Label>
        {sortedWeights.length === 0 ? (
          <Label muted>{tProgress(locale, 'progress.body.weightEmpty')}</Label>
        ) : (
          sortedWeights.map((entry) => (
            <View
              key={entry.id}
              style={[styles.historyRow, { borderColor: theme.border }]}
            >
              <View style={styles.historyInfo}>
                <Text style={[styles.historyPrimary, { color: theme.text }]}>
                  {entry.diaryDate} ·{' '}
                  {formatNumber(weightForDisplay(entry.weightKg, weightUnit))}{' '}
                  {weightUnit}
                </Text>
                {entry.bodyFatPercent !== undefined ? (
                  <Text style={[styles.historySub, { color: theme.muted }]}>
                    {formatNumber(entry.bodyFatPercent)}%
                  </Text>
                ) : null}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tProgress(
                  locale,
                  'progress.body.deleteWeightLabel',
                  { date: entry.diaryDate },
                )}
                onPress={() => onDeleteWeight(entry.id)}
                style={[styles.deleteBtn, { backgroundColor: theme.raised }]}
              >
                <Text style={{ color: theme.danger, fontWeight: '600' }}>
                  {tProgress(locale, 'progress.common.delete')}
                </Text>
              </Pressable>
            </View>
          ))
        )}
      </Card>

      {/* Body Measurements (§104) */}
      <Card>
        <Label large>
          {tProgress(locale, 'progress.body.measurementsSection')}
        </Label>

        <Label muted>{tProgress(locale, 'progress.body.selectType')}</Label>
        <Row>
          {activeTypes.map((type) => (
            <Button
              key={type.id}
              title={type.label}
              onPress={() => setSelectedTypeId(type.id)}
              secondary={resolvedSelectedType?.id !== type.id}
              selected={resolvedSelectedType?.id === type.id}
            />
          ))}
        </Row>

        {resolvedSelectedType ? (
          <View style={styles.sectionBlock}>
            <Field
              label={tProgress(locale, 'progress.body.measurementValue', {
                unit: selectedUnitLabel,
              })}
              value={measurementValueInput}
              onChangeText={setMeasurementValueInput}
              keyboardType="decimal-pad"
            />
            <Button
              title={tProgress(locale, 'progress.body.logMeasurement')}
              onPress={handleLogMeasurement}
            />

            <Label>
              {tProgress(locale, 'progress.body.measurementHistory')}
            </Label>
            {selectedMeasurementEntries.length === 0 ? (
              <Label muted>
                {tProgress(locale, 'progress.body.measurementEmpty')}
              </Label>
            ) : (
              selectedMeasurementEntries.map((entry) => {
                const display = measurementForDisplay(
                  entry.valueCanonical,
                  entry.unit,
                  measurementSystem,
                );
                return (
                  <View
                    key={entry.id}
                    style={[styles.historyRow, { borderColor: theme.border }]}
                  >
                    <Text
                      style={[styles.historyPrimary, { color: theme.text }]}
                    >
                      {entry.diaryDate} · {formatNumber(display.value)}{' '}
                      {display.unitLabel}
                    </Text>
                    {onDeleteMeasurement ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={tProgress(
                          locale,
                          'progress.body.deleteMeasurementLabel',
                          { date: entry.diaryDate },
                        )}
                        onPress={() => onDeleteMeasurement(entry.id)}
                        style={[
                          styles.deleteBtn,
                          { backgroundColor: theme.raised },
                        ]}
                      >
                        <Text
                          style={{ color: theme.danger, fontWeight: '600' }}
                        >
                          {tProgress(locale, 'progress.common.delete')}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>
        ) : null}

        <View style={[styles.divider, { borderColor: theme.border }]} />
        <Label>{tProgress(locale, 'progress.body.customTypeTitle')}</Label>
        <Field
          label={tProgress(locale, 'progress.body.customTypeName')}
          value={customTypeLabel}
          onChangeText={setCustomTypeLabel}
        />
        <Row>
          {measurementUnits.map((unit) => (
            <Button
              key={unit}
              title={tProgress(
                locale,
                `progress.body.unit.${unit}` as ProgressKey,
              )}
              onPress={() => setCustomTypeUnit(unit)}
              secondary={customTypeUnit !== unit}
              selected={customTypeUnit === unit}
            />
          ))}
        </Row>
        {measurementError ? (
          <Text style={[styles.errorText, { color: theme.danger }]}>
            {measurementError}
          </Text>
        ) : null}
        <Button
          title={tProgress(locale, 'progress.body.createType')}
          onPress={handleCreateCustomType}
          secondary
        />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: spacing.lg,
  },
  metricsGrid: {
    gap: spacing.xs,
  },
  metricLine: {
    fontSize: typography.body,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  historyInfo: {
    flex: 1,
    gap: spacing.xs,
  },
  historyPrimary: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  historySub: {
    fontSize: typography.caption,
  },
  deleteBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
  },
  sectionBlock: {
    gap: spacing.md,
  },
  divider: {
    borderTopWidth: 1,
    marginVertical: spacing.xs,
  },
});
