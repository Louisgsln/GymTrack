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
import { shiftDiaryDate } from '../nutrition/diaryOperations';
import {
  computeWeightTrend,
  inchesToCm,
  lbToKg,
  measurementForDisplay,
  WEIGHT_TREND_PERIODS,
  weightForDisplay,
  type WeightTrendPeriod,
} from './body';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const WEIGHT_HISTORY_PAGE_SIZE = 30;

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
  const yesterdayDate = useMemo(
    () => shiftDiaryDate(referenceDate, -1),
    [referenceDate],
  );
  const [period, setPeriod] = useState<WeightTrendPeriod>('30D');
  const [visibleWeights, setVisibleWeights] = useState(
    WEIGHT_HISTORY_PAGE_SIZE,
  );
  const [weightDate, setWeightDate] = useState(referenceDate);
  const [weightInput, setWeightInput] = useState('');
  const [bodyFatInput, setBodyFatInput] = useState('');
  const [weightNote, setWeightNote] = useState('');
  const [weightError, setWeightError] = useState<string | null>(null);
  const [pendingDeleteWeightId, setPendingDeleteWeightId] = useState<
    string | null
  >(null);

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
  const [measurementDate, setMeasurementDate] = useState(referenceDate);
  const [measurementValueInput, setMeasurementValueInput] = useState('');
  const [measurementError, setMeasurementError] = useState<string | null>(null);
  const [pendingDeleteMeasurementId, setPendingDeleteMeasurementId] = useState<
    string | null
  >(null);
  const [busy, setBusy] = useState(false);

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
    if (busy) return;
    const trimmedDate = weightDate.trim();
    if (!ISO_DATE_PATTERN.test(trimmedDate)) {
      setWeightError(tProgress(locale, 'progress.body.invalidDate'));
      return;
    }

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
    setBusy(true);
    try {
      await onLogWeight({
        diaryDate: trimmedDate,
        weightKg,
        ...(bodyFatPercent !== undefined ? { bodyFatPercent } : {}),
        ...(trimmedNote.length > 0 ? { note: trimmedNote } : {}),
      });
      setWeightInput('');
      setBodyFatInput('');
      setWeightNote('');
    } catch {
      setWeightError(tProgress(locale, 'progress.body.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteWeight = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await onDeleteWeight(id);
      setPendingDeleteWeightId(null);
    } catch {
      setWeightError(tProgress(locale, 'progress.body.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCustomType = async () => {
    if (busy) return;
    const label = customTypeLabel.trim();
    if (label.length === 0) {
      setMeasurementError(
        tProgress(locale, 'progress.body.invalidMeasurement'),
      );
      return;
    }
    setMeasurementError(null);
    setBusy(true);
    try {
      await onCreateMeasurementType({ label, unit: customTypeUnit });
      setCustomTypeLabel('');
    } catch {
      setMeasurementError(tProgress(locale, 'progress.body.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const handleLogMeasurement = async () => {
    if (busy || !resolvedSelectedType) return;
    const trimmedDate = measurementDate.trim();
    if (!ISO_DATE_PATTERN.test(trimmedDate)) {
      setMeasurementError(tProgress(locale, 'progress.body.invalidDate'));
      return;
    }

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
    setBusy(true);
    try {
      await onLogMeasurement({
        measurementTypeId: resolvedSelectedType.id,
        diaryDate: trimmedDate,
        valueCanonical,
      });
      setMeasurementValueInput('');
    } catch {
      setMeasurementError(tProgress(locale, 'progress.body.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteMeasurement = async (id: string) => {
    if (busy || !onDeleteMeasurement) return;
    setBusy(true);
    try {
      await onDeleteMeasurement(id);
      setPendingDeleteMeasurementId(null);
    } catch {
      setMeasurementError(tProgress(locale, 'progress.body.saveError'));
    } finally {
      setBusy(false);
    }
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

        <Row>
          <Button
            testID="weight-date-today"
            title={tProgress(locale, 'progress.common.today')}
            secondary={weightDate !== referenceDate}
            selected={weightDate === referenceDate}
            onPress={() => {
              setWeightDate(referenceDate);
              setWeightError(null);
            }}
          />
          <Button
            testID="weight-date-yesterday"
            title={tProgress(locale, 'progress.common.yesterday')}
            secondary={weightDate !== yesterdayDate}
            selected={weightDate === yesterdayDate}
            onPress={() => {
              setWeightDate(yesterdayDate);
              setWeightError(null);
            }}
          />
        </Row>
        <Field
          label={tProgress(locale, 'progress.body.weightDate')}
          value={weightDate}
          onChangeText={(value) => {
            setWeightDate(value);
            if (weightError) setWeightError(null);
          }}
        />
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
          <Text
            accessibilityRole="alert"
            style={[styles.errorText, { color: theme.danger }]}
          >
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
          sortedWeights.slice(0, visibleWeights).map((entry) => {
            const isConfirming = pendingDeleteWeightId === entry.id;
            return (
              <View
                key={entry.id}
                style={[styles.historyItemWrap, { borderColor: theme.border }]}
              >
                <View style={styles.historyRowInner}>
                  <View style={styles.historyInfo}>
                    <Text
                      style={[styles.historyPrimary, { color: theme.text }]}
                    >
                      {entry.diaryDate} ·{' '}
                      {formatNumber(
                        weightForDisplay(entry.weightKg, weightUnit),
                      )}{' '}
                      {weightUnit}
                    </Text>
                    {entry.bodyFatPercent !== undefined ? (
                      <Text style={[styles.historySub, { color: theme.muted }]}>
                        {formatNumber(entry.bodyFatPercent)}%
                      </Text>
                    ) : null}
                  </View>
                  {!isConfirming ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tProgress(
                        locale,
                        'progress.body.deleteWeightLabel',
                        { date: entry.diaryDate },
                      )}
                      disabled={busy}
                      onPress={() => setPendingDeleteWeightId(entry.id)}
                      style={[
                        styles.deleteBtn,
                        { backgroundColor: theme.raised },
                      ]}
                    >
                      <Text style={{ color: theme.danger, fontWeight: '600' }}>
                        {tProgress(locale, 'progress.common.delete')}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
                {isConfirming ? (
                  <View
                    style={[
                      styles.confirmBox,
                      {
                        backgroundColor: theme.raised,
                        borderColor: theme.danger,
                      },
                    ]}
                  >
                    <Text style={[styles.errorText, { color: theme.danger }]}>
                      {tProgress(
                        locale,
                        'progress.body.deleteWeightConfirmPrompt',
                        { date: entry.diaryDate },
                      )}
                    </Text>
                    <Row>
                      <Button
                        testID={`confirm-delete-weight-${entry.id}`}
                        title={tProgress(locale, 'progress.common.confirm')}
                        disabled={busy}
                        onPress={() => {
                          void handleConfirmDeleteWeight(entry.id);
                        }}
                      />
                      <Button
                        testID={`cancel-delete-weight-${entry.id}`}
                        title={tProgress(locale, 'progress.common.cancel')}
                        secondary
                        disabled={busy}
                        onPress={() => setPendingDeleteWeightId(null)}
                      />
                    </Row>
                  </View>
                ) : null}
              </View>
            );
          })
        )}
        {sortedWeights.length > visibleWeights && (
          <Button
            secondary
            title={tProgress(locale, 'progress.body.olderWeights')}
            onPress={() =>
              setVisibleWeights((count) => count + WEIGHT_HISTORY_PAGE_SIZE)
            }
          />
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
            <Row>
              <Button
                testID="measurement-date-today"
                title={tProgress(locale, 'progress.common.today')}
                secondary={measurementDate !== referenceDate}
                selected={measurementDate === referenceDate}
                onPress={() => {
                  setMeasurementDate(referenceDate);
                  setMeasurementError(null);
                }}
              />
              <Button
                testID="measurement-date-yesterday"
                title={tProgress(locale, 'progress.common.yesterday')}
                secondary={measurementDate !== yesterdayDate}
                selected={measurementDate === yesterdayDate}
                onPress={() => {
                  setMeasurementDate(yesterdayDate);
                  setMeasurementError(null);
                }}
              />
            </Row>
            <Field
              label={tProgress(locale, 'progress.body.measurementDate')}
              value={measurementDate}
              onChangeText={(value) => {
                setMeasurementDate(value);
                if (measurementError) setMeasurementError(null);
              }}
            />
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
                const isConfirming = pendingDeleteMeasurementId === entry.id;
                return (
                  <View
                    key={entry.id}
                    style={[
                      styles.historyItemWrap,
                      { borderColor: theme.border },
                    ]}
                  >
                    <View style={styles.historyRowInner}>
                      <Text
                        style={[styles.historyPrimary, { color: theme.text }]}
                      >
                        {entry.diaryDate} · {formatNumber(display.value)}{' '}
                        {display.unitLabel}
                      </Text>
                      {onDeleteMeasurement && !isConfirming ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={tProgress(
                            locale,
                            'progress.body.deleteMeasurementLabel',
                            { date: entry.diaryDate },
                          )}
                          disabled={busy}
                          onPress={() =>
                            setPendingDeleteMeasurementId(entry.id)
                          }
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
                    {onDeleteMeasurement && isConfirming ? (
                      <View
                        style={[
                          styles.confirmBox,
                          {
                            backgroundColor: theme.raised,
                            borderColor: theme.danger,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.errorText, { color: theme.danger }]}
                        >
                          {tProgress(
                            locale,
                            'progress.body.deleteMeasurementConfirmPrompt',
                            { date: entry.diaryDate },
                          )}
                        </Text>
                        <Row>
                          <Button
                            testID={`confirm-delete-measurement-${entry.id}`}
                            title={tProgress(locale, 'progress.common.confirm')}
                            disabled={busy}
                            onPress={() => {
                              void handleConfirmDeleteMeasurement(entry.id);
                            }}
                          />
                          <Button
                            testID={`cancel-delete-measurement-${entry.id}`}
                            title={tProgress(locale, 'progress.common.cancel')}
                            secondary
                            disabled={busy}
                            onPress={() => setPendingDeleteMeasurementId(null)}
                          />
                        </Row>
                      </View>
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
          <Text
            accessibilityRole="alert"
            style={[styles.errorText, { color: theme.danger }]}
          >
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
  historyItemWrap: {
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  historyRowInner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  confirmBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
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
