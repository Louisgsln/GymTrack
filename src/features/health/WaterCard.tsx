import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import {
  tHealthActivity,
  type HealthActivityKey,
} from '../../i18n/healthActivity';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  waterDisplayUnits,
  type WaterDisplayUnit,
  type WaterPrefs,
} from '../../types/healthProgress';
import {
  DEFAULT_WATER_PREFS,
  formatWaterAmount,
  MAX_WATER_AMOUNT_ML,
  mlToFluidOz,
  mlToLiters,
  unitAmountToMl,
  type DayWaterSummary,
} from './water';

export interface WaterCardProps {
  summary: DayWaterSummary;
  prefs?: WaterPrefs;
  locale?: 'fr' | 'en';
  onAddWater: (amountMl: number) => Promise<void> | void;
  onDeleteLog?: (logId: string) => Promise<void> | void;
  onChangeUnit?: (unit: WaterDisplayUnit) => Promise<void> | void;
  onChangeGoal?: (dailyGoalMl: number) => Promise<void> | void;
}

function parsePositiveInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+([.,]\d+)?$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
}

function goalMlToInputValue(goalMl: number, unit: WaterDisplayUnit): string {
  if (unit === 'L') return String(Math.round(mlToLiters(goalMl) * 100) / 100);
  if (unit === 'oz') return String(Math.round(mlToFluidOz(goalMl) * 10) / 10);
  return String(Math.round(goalMl));
}

export function WaterCard({
  summary,
  prefs = DEFAULT_WATER_PREFS,
  locale = 'fr',
  onAddWater,
  onDeleteLog,
  onChangeUnit,
  onChangeGoal,
}: WaterCardProps) {
  const c = useTheme();
  const t = (
    key: HealthActivityKey,
    params?: Record<string, string | number>,
  ) => tHealthActivity(locale, key, params);

  const [selectedUnit, setSelectedUnit] = useState<WaterDisplayUnit>(
    prefs.preferredUnit,
  );
  const [customAmount, setCustomAmount] = useState('');
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState('');
  const [localGoalMl, setLocalGoalMl] = useState<number | null>(null);
  const [goalError, setGoalError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeUnit = onChangeUnit ? prefs.preferredUnit : selectedUnit;
  const effectiveGoalMl = onChangeGoal
    ? summary.goalMl
    : (localGoalMl ?? summary.goalMl);
  const effectiveRemainingMl = Math.max(
    0,
    Math.round((effectiveGoalMl - summary.totalMl) * 100) / 100,
  );
  const effectivePercent =
    effectiveGoalMl > 0
      ? Math.round((summary.totalMl / effectiveGoalMl) * 1000) / 10
      : 0;
  const effectiveGoalMet = summary.totalMl >= effectiveGoalMl;
  const clampedPercent = Math.min(100, Math.max(0, effectivePercent));
  const quickPresets =
    prefs.quickPresetsMl.length > 0
      ? prefs.quickPresetsMl
      : DEFAULT_WATER_PREFS.quickPresetsMl;

  const handleUnitSelect = async (unit: WaterDisplayUnit) => {
    if (busy) return;
    const prevUnit = selectedUnit;
    setSelectedUnit(unit);
    setErrorMessage(null);
    if (onChangeUnit) {
      setBusy(true);
      try {
        await onChangeUnit(unit);
      } catch {
        setSelectedUnit(prevUnit);
        setErrorMessage(t('healthActivity.water.actionError'));
      } finally {
        setBusy(false);
      }
    }
  };

  const handleOpenGoalEditor = () => {
    setGoalError(null);
    setGoalInput(goalMlToInputValue(effectiveGoalMl, activeUnit));
    setEditingGoal(true);
  };

  const handleSaveGoal = async () => {
    if (busy) return;
    const parsed = parsePositiveInput(goalInput);
    if (parsed === null) {
      setGoalError(t('healthActivity.water.invalidGoal'));
      return;
    }
    const goalMl = Math.round(unitAmountToMl(parsed, activeUnit));
    if (goalMl <= 0 || goalMl > MAX_WATER_AMOUNT_ML) {
      setGoalError(t('healthActivity.water.invalidGoal'));
      return;
    }
    setGoalError(null);
    setErrorMessage(null);
    setBusy(true);
    try {
      if (onChangeGoal) {
        await onChangeGoal(goalMl);
      } else {
        setLocalGoalMl(goalMl);
      }
      setEditingGoal(false);
    } catch {
      setGoalError(t('healthActivity.water.actionError'));
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAdd = async (amountMl: number) => {
    if (busy) return;
    setErrorMessage(null);
    setBusy(true);
    try {
      await onAddWater(amountMl);
    } catch {
      setErrorMessage(t('healthActivity.water.actionError'));
    } finally {
      setBusy(false);
    }
  };

  const handleCustomAdd = async () => {
    if (busy) return;
    const parsed = parsePositiveInput(customAmount);
    if (parsed === null) {
      setErrorMessage(t('healthActivity.water.invalidAmount'));
      return;
    }
    const amountMl = unitAmountToMl(parsed, activeUnit);
    if (amountMl <= 0 || amountMl > MAX_WATER_AMOUNT_ML) {
      setErrorMessage(t('healthActivity.water.invalidAmount'));
      return;
    }
    setErrorMessage(null);
    setBusy(true);
    try {
      await onAddWater(amountMl);
      setCustomAmount('');
    } catch {
      setErrorMessage(t('healthActivity.water.actionError'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (logId: string) => {
    if (!onDeleteLog || busy) return;
    setErrorMessage(null);
    setBusy(true);
    try {
      await onDeleteLog(logId);
    } catch {
      setErrorMessage(t('healthActivity.water.actionError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Label large>{t('healthActivity.water.title')}</Label>

      <View style={styles.progressSection}>
        <Label>
          {t('healthActivity.water.progress', {
            total: formatWaterAmount(summary.totalMl, activeUnit),
            goal: formatWaterAmount(effectiveGoalMl, activeUnit),
            percent: Math.round(effectivePercent),
          })}
        </Label>
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{
            min: 0,
            max: Math.round(effectiveGoalMl),
            now: Math.round(summary.totalMl),
          }}
          style={[
            styles.progressTrack,
            { backgroundColor: c.raised, borderColor: c.border },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${clampedPercent}%`,
                backgroundColor: c.accent,
              },
            ]}
          />
        </View>
        <Label muted>
          {effectiveGoalMet
            ? t('healthActivity.water.goalMet')
            : t('healthActivity.water.remaining', {
                remaining: formatWaterAmount(effectiveRemainingMl, activeUnit),
              })}
        </Label>

        {!editingGoal ? (
          <Row>
            <Button
              testID="water-edit-goal-toggle"
              title={t('healthActivity.water.editGoal')}
              secondary
              disabled={busy}
              onPress={handleOpenGoalEditor}
            />
          </Row>
        ) : (
          <View
            style={[
              styles.goalEditorBox,
              { backgroundColor: c.raised, borderColor: c.border },
            ]}
          >
            <Field
              label={t('healthActivity.water.goalLabel', { unit: activeUnit })}
              keyboardType="decimal-pad"
              value={goalInput}
              onChangeText={(text) => {
                setGoalInput(text);
                if (goalError) setGoalError(null);
              }}
            />
            {goalError ? (
              <Text
                accessibilityRole="alert"
                style={[styles.errorText, { color: c.danger }]}
              >
                {goalError}
              </Text>
            ) : null}
            <Row>
              <Button
                testID="water-save-goal"
                title={t('healthActivity.water.saveGoal')}
                disabled={busy}
                onPress={() => {
                  void handleSaveGoal();
                }}
              />
              <Button
                testID="water-cancel-goal"
                title={t('healthActivity.water.cancelGoal')}
                secondary
                disabled={busy}
                onPress={() => {
                  setGoalError(null);
                  setEditingGoal(false);
                }}
              />
            </Row>
          </View>
        )}
      </View>

      <View style={styles.section}>
        <Label muted>{t('healthActivity.water.unitLabel')}</Label>
        <Row>
          {waterDisplayUnits.map((unit) => (
            <Button
              key={unit}
              title={t(`healthActivity.water.unit.${unit}`)}
              secondary={activeUnit !== unit}
              selected={activeUnit === unit}
              onPress={() => {
                void handleUnitSelect(unit);
              }}
            />
          ))}
        </Row>
      </View>

      <Row>
        {quickPresets.map((presetMl) => {
          const formatted = formatWaterAmount(presetMl, activeUnit);
          return (
            <Button
              key={presetMl}
              title={t('healthActivity.water.quickAdd', { amount: formatted })}
              disabled={busy}
              onPress={() => {
                void handleQuickAdd(presetMl);
              }}
            />
          );
        })}
      </Row>

      <Row>
        <Field
          label={t('healthActivity.water.customLabel', { unit: activeUnit })}
          placeholder={t('healthActivity.water.customPlaceholder')}
          keyboardType="decimal-pad"
          value={customAmount}
          onChangeText={(text) => {
            setCustomAmount(text);
            if (errorMessage) setErrorMessage(null);
          }}
        />
        <Button
          title={t('healthActivity.water.addButton')}
          disabled={busy}
          onPress={() => {
            void handleCustomAdd();
          }}
        />
      </Row>

      {errorMessage ? (
        <Text
          accessibilityRole="alert"
          style={[styles.errorText, { color: c.danger }]}
        >
          {errorMessage}
        </Text>
      ) : null}

      <View style={styles.section}>
        <Label muted>{t('healthActivity.water.recentLogs')}</Label>
        {summary.logs.length === 0 ? (
          <Label muted>{t('healthActivity.water.emptyLogs')}</Label>
        ) : (
          summary.logs.map((log) => {
            const formatted = formatWaterAmount(log.amountMl, activeUnit);
            const timeLabel = log.loggedAt.slice(11, 16);
            return (
              <View
                key={log.id}
                style={[
                  styles.logRow,
                  { backgroundColor: c.background, borderColor: c.border },
                ]}
              >
                <View style={styles.logMeta}>
                  <Label>{formatted}</Label>
                  <Label muted>
                    {log.note ? `${timeLabel} · ${log.note}` : timeLabel}
                  </Label>
                </View>
                {onDeleteLog ? (
                  <Pressable
                    testID={`water-delete-${log.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={t('healthActivity.water.deleteLog', {
                      amount: formatted,
                    })}
                    accessibilityState={{ disabled: busy }}
                    disabled={busy}
                    onPress={() => {
                      void handleDelete(log.id);
                    }}
                    style={({ pressed }) => [
                      styles.deleteBtn,
                      {
                        backgroundColor: c.raised,
                        opacity: busy ? 0.45 : pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text style={[styles.deleteBtnText, { color: c.danger }]}>
                      {t('healthActivity.common.delete')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  progressSection: {
    gap: spacing.xs,
  },
  progressTrack: {
    height: 12,
    borderRadius: radius.sm,
    borderWidth: 1,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
  section: {
    gap: spacing.sm,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  logRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.sm,
  },
  logMeta: {
    flex: 1,
    gap: 2,
  },
  goalEditorBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  deleteBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 14,
    justifyContent: 'center',
  },
  deleteBtnText: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
});
