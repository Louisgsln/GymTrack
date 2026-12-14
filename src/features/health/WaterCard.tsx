import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import {
  HealthInput,
  HealthError,
  LogEntry,
  LogSection,
  healthStyles as h,
} from './HealthUI';
import { WaterGlass } from './WaterGlass';
import {
  tHealthActivity,
  type HealthActivityKey,
} from '../../i18n/healthActivity';
import { useTheme } from '../../theme/useTheme';
import {
  waterDisplayUnits,
  type WaterDisplayUnit,
  type WaterPrefs,
} from '../../types/healthProgress';
import {
  DEFAULT_WATER_PREFS,
  waterDisplayValue,
  MAX_WATER_AMOUNT_ML,
  unitAmountToMl,
  type DayWaterSummary,
} from './water';

export interface WaterCardProps {
  summary: DayWaterSummary;
  prefs?: WaterPrefs;
  locale?: 'fr' | 'en';
  selectedDate?: string;
  todayDate?: string;
  onChangeDate?: (nextDate: string) => void;
  onAddWater: (amountMl: number) => Promise<void> | void;
  onDeleteLog?: (logId: string) => Promise<void> | void;
  onChangeUnit?: (unit: WaterDisplayUnit) => Promise<void> | void;
  onChangeGoal?: (dailyGoalMl: number) => Promise<void> | void;
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  date.setUTCDate(date.getUTCDate() + deltaDays);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateNavLabel(
  selectedDate: string,
  todayDate: string,
  locale: 'fr' | 'en',
): string {
  if (selectedDate === todayDate) {
    return locale === 'fr' ? 'Aujourd’hui' : 'Today';
  }
  if (selectedDate === shiftIsoDate(todayDate, -1)) {
    return locale === 'fr' ? 'Hier' : 'Yesterday';
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(selectedDate);
  if (!match) return selectedDate;
  const utc = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(utc);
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
  selectedDate,
  todayDate,
  onChangeDate,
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
    if (busy || unit === activeUnit) return;
    const prevUnit = selectedUnit;
    setSelectedUnit(unit);
    setErrorMessage(null);
    if (onChangeUnit) {
      setBusy(true);
      try {
        await onChangeUnit(unit);
        setCustomAmount('');
      } catch {
        setSelectedUnit(prevUnit);
        setErrorMessage(t('healthActivity.water.actionError'));
      } finally {
        setBusy(false);
      }
    } else {
      setCustomAmount('');
    }
  };

  const handleOpenGoalEditor = () => {
    setGoalError(null);
    setGoalInput(
      waterDisplayValue(effectiveGoalMl, activeUnit).toLocaleString(locale, {
        useGrouping: false,
      }),
    );
    setEditingGoal(true);
  };

  const handleSaveGoal = async () => {
    if (busy) return;
    const parsed = parsePositiveInput(goalInput);
    if (parsed === null) {
      setGoalError(t('healthActivity.water.invalidGoal'));
      return;
    }
    // Re-saving a displayed goal (especially oz) should not shift the stored ml.
    const goalMl =
      parsed === waterDisplayValue(effectiveGoalMl, activeUnit)
        ? effectiveGoalMl
        : Math.round(unitAmountToMl(parsed, activeUnit));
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

  const numberFormat = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 2,
  });
  const amount = (ml: number) =>
    numberFormat.format(waterDisplayValue(ml, activeUnit));
  const formatted = (ml: number) => amount(ml) + ' ' + activeUnit;
  const percent = Math.round(effectivePercent);
  const progress = t('healthActivity.water.progress', {
    total: formatted(summary.totalMl),
    goal: formatted(effectiveGoalMl),
    percent,
  });
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });
  const activeDate = selectedDate ?? summary.diaryDate;
  const maxDate = todayDate ?? activeDate;
  const canGoNext = activeDate < maxDate;

  return (
    <View style={h.stack}>
      {onChangeDate ? (
        <Card>
          <View style={styles.dateBar}>
            <Pressable
              testID="water-date-prev"
              accessibilityRole="button"
              accessibilityLabel={
                locale === 'fr' ? 'Jour précédent' : 'Previous day'
              }
              disabled={busy}
              onPress={() => onChangeDate(shiftIsoDate(activeDate, -1))}
              style={({ pressed }) => [
                styles.dateNavBtn,
                {
                  backgroundColor: c.soft,
                  opacity: pressed || busy ? 0.65 : 1,
                },
              ]}
            >
              <Text style={[styles.dateNavArrow, { color: c.accent }]}>‹</Text>
            </Pressable>
            <Pressable
              testID="water-date-label"
              accessibilityRole="button"
              accessibilityLabel={
                activeDate === maxDate
                  ? formatDateNavLabel(activeDate, maxDate, locale)
                  : locale === 'fr'
                    ? 'Revenir à aujourd’hui'
                    : 'Jump to today'
              }
              disabled={busy || activeDate === maxDate}
              onPress={() => onChangeDate(maxDate)}
              style={styles.dateCenter}
            >
              <Text style={[styles.dateTitle, { color: c.text }]}>
                {formatDateNavLabel(activeDate, maxDate, locale)}
              </Text>
              <Text style={[styles.dateIso, { color: c.muted }]}>
                {activeDate}
              </Text>
            </Pressable>
            <Pressable
              testID="water-date-next"
              accessibilityRole="button"
              accessibilityLabel={locale === 'fr' ? 'Jour suivant' : 'Next day'}
              accessibilityState={{ disabled: busy || !canGoNext }}
              disabled={busy || !canGoNext}
              onPress={() => {
                if (canGoNext) onChangeDate(shiftIsoDate(activeDate, 1));
              }}
              style={({ pressed }) => [
                styles.dateNavBtn,
                {
                  backgroundColor: c.soft,
                  opacity: !canGoNext ? 0.35 : pressed || busy ? 0.65 : 1,
                },
              ]}
            >
              <Text style={[styles.dateNavArrow, { color: c.accent }]}>›</Text>
            </Pressable>
          </View>
        </Card>
      ) : null}
      <Card>
        <View style={h.row}>
          <View
            style={styles.total}
            accessibilityRole="progressbar"
            accessible
            accessibilityLabel={t('healthActivity.water.drank')}
            accessibilityValue={{
              min: 0,
              max: 100,
              now: Math.min(100, percent),
              text: progress,
            }}
          >
            <View style={h.row}>
              <Icon name="droplets" color={c.accent} size={19} />
              <Text style={[h.caption, { color: c.accent }]}>
                {t('healthActivity.water.drank')}
              </Text>
            </View>
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={[h.data, { color: c.text }]}
            >
              {amount(summary.totalMl)}
              <Text style={[h.unit, { color: c.muted }]}> {activeUnit}</Text>
            </Text>
            <View style={h.row}>
              <View style={[styles.track, { backgroundColor: c.border }]}>
                <View
                  style={{
                    height: '100%',
                    width: `${clampedPercent}%`,
                    backgroundColor: c.accent,
                    borderRadius: 5,
                  }}
                />
              </View>
              <Text style={[styles.percent, { color: c.accent }]}>
                {percent}
                {locale === 'fr' ? ' %' : '%'}
              </Text>
            </View>
            <View style={[h.row, { gap: 5 }]}>
              {effectiveGoalMet && (
                <Icon name="check" size={16} color={c.success} />
              )}
              <Text
                style={[
                  styles.status,
                  { color: effectiveGoalMet ? c.success : c.muted },
                ]}
              >
                {effectiveGoalMet
                  ? t('healthActivity.water.goalMet')
                  : t('healthActivity.water.remaining', {
                      remaining: formatted(effectiveRemainingMl),
                    })}
              </Text>
            </View>
          </View>
          <View style={styles.art}>
            <WaterGlass fraction={clampedPercent / 100} />
          </View>
        </View>

        <Pressable
          testID="water-edit-goal-toggle"
          accessibilityRole="button"
          accessibilityLabel={t('healthActivity.water.editGoal')}
          accessibilityValue={{ text: formatted(effectiveGoalMl) }}
          disabled={busy}
          onPress={handleOpenGoalEditor}
          style={({ pressed }) => [
            h.row,
            styles.goal,
            { borderColor: c.border, opacity: pressed ? 0.65 : 1 },
          ]}
        >
          <Icon name="target" color={c.muted} size={18} />
          <Text style={[h.caption, { flex: 1, color: c.text }]}>
            {t('healthActivity.water.goal')}
          </Text>
          <Text style={[h.caption, { color: c.accent }]}>
            {formatted(effectiveGoalMl)}
          </Text>
          <Icon name="chevron-right" color={c.muted} size={16} />
        </Pressable>
      </Card>

      {editingGoal && (
        <Sheet
          keyboardAware
          visible
          title={t('healthActivity.water.editGoal')}
          onClose={() => {
            if (!busy) setEditingGoal(false);
          }}
        >
          <View style={h.row}>
            <HealthInput
              testID="water-goal-input"
              autoFocus
              title={t('healthActivity.water.goal')}
              accessibilityLabel={t('healthActivity.water.goalLabel', {
                unit: activeUnit,
              })}
              keyboardType="decimal-pad"
              unit={activeUnit}
              editable={!busy}
              value={goalInput}
              onChangeText={(text) => {
                setGoalInput(text);
                setGoalError(null);
              }}
            />
          </View>
          <HealthError message={goalError} />
          <Button
            testID="water-save-goal"
            title={t('healthActivity.water.saveGoal')}
            disabled={busy}
            onPress={handleSaveGoal}
          />
          <Button
            testID="water-cancel-goal"
            title={t('healthActivity.water.cancelGoal')}
            disabled={busy}
            secondary
            onPress={() => setEditingGoal(false)}
          />
        </Sheet>
      )}

      <Card>
        <View style={[h.row, styles.addHead]}>
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[h.title, { color: c.text, fontSize: 17 }]}
          >
            {t('healthActivity.water.log')}
          </Text>
          <View style={[styles.segmented, { backgroundColor: c.background }]}>
            {waterDisplayUnits.map((unit) => {
              const selected = activeUnit === unit;
              return (
                <Pressable
                  key={unit}
                  accessibilityRole="button"
                  accessibilityLabel={t(`healthActivity.water.unit.${unit}`)}
                  accessibilityState={{ selected, disabled: busy }}
                  disabled={busy}
                  onPress={() => handleUnitSelect(unit)}
                  hitSlop={{ top: 5, bottom: 5 }}
                  style={({ pressed }) => [
                    styles.unitTab,
                    {
                      backgroundColor: selected ? c.soft : 'transparent',
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.unitText,
                      { color: selected ? c.accent : c.muted },
                    ]}
                  >
                    {t(`healthActivity.water.unit.${unit}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={styles.presets}>
          {quickPresets.map((preset, index) => {
            const label = formatted(preset);
            return (
              <Pressable
                key={index}
                accessibilityRole="button"
                accessibilityLabel={t('healthActivity.water.quickAdd', {
                  amount: label,
                })}
                disabled={busy}
                accessibilityState={{ disabled: busy }}
                onPress={() => handleQuickAdd(preset)}
                style={({ pressed }) => [
                  h.row,
                  styles.preset,
                  {
                    backgroundColor: c.soft,
                    opacity: pressed || busy ? 0.65 : 1,
                  },
                ]}
              >
                <Icon name="plus" color={c.accent} size={16} />
                <Text
                  style={[styles.quickText, { color: c.accent }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={h.row}>
          <HealthInput
            accessibilityLabel={t('healthActivity.water.customLabel', {
              unit: activeUnit,
            })}
            placeholder={t('healthActivity.water.amount')}
            keyboardType="decimal-pad"
            unit={activeUnit}
            value={customAmount}
            editable={!busy}
            onChangeText={(text) => {
              setCustomAmount(text);
              setErrorMessage(null);
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('healthActivity.water.addButton')}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={handleCustomAdd}
            style={({ pressed }) => [
              styles.submit,
              {
                backgroundColor: c.primary,
                opacity: pressed || busy ? 0.65 : 1,
              },
            ]}
          >
            <Text style={[styles.submitText, { color: c.onPrimary }]}>
              {t('healthActivity.water.addButton')}
            </Text>
          </Pressable>
        </View>
        <HealthError message={errorMessage} />
      </Card>
      <LogSection
        locale={locale}
        count={summary.logs.length}
        empty={t('healthActivity.water.emptyLogs')}
      >
        {[...summary.logs].reverse().map((log) => {
          const display = formatted(log.amountMl);
          return (
            <LogEntry
              key={log.id}
              icon="glass"
              title={display}
              detail={log.note}
              amount={time.format(new Date(log.loggedAt))}
              testID={`water-delete-${log.id}`}
              disabled={busy}
              deleteLabel={t('healthActivity.water.deleteLog', {
                amount: display,
              })}
              onDelete={onDeleteLog ? () => handleDelete(log.id) : undefined}
            />
          );
        })}
      </LogSection>
    </View>
  );
}

const styles = StyleSheet.create({
  total: { flex: 1, gap: 4 },
  track: { flex: 1, height: 7, borderRadius: 5, overflow: 'hidden' },
  percent: { fontSize: 13, fontWeight: '800' },
  status: { flexShrink: 1, fontSize: 13, fontWeight: '600' },
  art: { width: '39%', maxWidth: 138, height: 122 },
  goal: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    minHeight: 45,
    marginBottom: -7,
    marginTop: 2,
  },
  addHead: { justifyContent: 'space-between', marginBottom: 2 },
  segmented: { flexDirection: 'row', borderRadius: 13, padding: 3 },
  unitTab: {
    minWidth: 35,
    minHeight: 35,
    paddingHorizontal: 6,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
  unitText: { fontSize: 13, fontWeight: '700' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preset: {
    minHeight: 46,
    flexBasis: '29%',
    flexGrow: 1,
    borderRadius: 15,
    paddingHorizontal: 5,
    justifyContent: 'center',
    gap: 3,
  },
  quickText: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  submit: {
    minHeight: 50,
    paddingHorizontal: 22,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 16,
  },
  submitText: { fontSize: 15, fontWeight: '700' },
  dateBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dateNavBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateNavArrow: { fontSize: 22, fontWeight: '700', lineHeight: 24 },
  dateCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  dateTitle: { fontSize: 15, fontWeight: '700' },
  dateIso: { fontSize: 12, fontWeight: '500' },
});
