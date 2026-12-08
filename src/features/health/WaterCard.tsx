import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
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
}

function parsePositiveInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+([.,]\d+)?$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
}

export function WaterCard({
  summary,
  prefs = DEFAULT_WATER_PREFS,
  locale = 'fr',
  onAddWater,
  onDeleteLog,
  onChangeUnit,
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeUnit = onChangeUnit ? prefs.preferredUnit : selectedUnit;
  const clampedPercent = Math.min(100, Math.max(0, summary.percent));
  const quickPresets =
    prefs.quickPresetsMl.length > 0
      ? prefs.quickPresetsMl
      : DEFAULT_WATER_PREFS.quickPresetsMl;

  const handleUnitSelect = async (unit: WaterDisplayUnit) => {
    setSelectedUnit(unit);
    setErrorMessage(null);
    if (onChangeUnit) {
      await onChangeUnit(unit);
    }
  };

  const handleQuickAdd = async (amountMl: number) => {
    if (busy) return;
    setErrorMessage(null);
    setBusy(true);
    try {
      await onAddWater(amountMl);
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
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (logId: string) => {
    if (!onDeleteLog || busy) return;
    setBusy(true);
    try {
      await onDeleteLog(logId);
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
            goal: formatWaterAmount(summary.goalMl, activeUnit),
            percent: Math.round(summary.percent),
          })}
        </Label>
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{
            min: 0,
            max: Math.round(summary.goalMl),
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
          {summary.goalMet
            ? t('healthActivity.water.goalMet')
            : t('healthActivity.water.remaining', {
                remaining: formatWaterAmount(summary.remainingMl, activeUnit),
              })}
        </Label>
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
                  <Button
                    title={t('healthActivity.water.deleteLog', {
                      amount: formatted,
                    })}
                    secondary
                    disabled={busy}
                    onPress={() => {
                      void handleDelete(log.id);
                    }}
                  />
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
});
