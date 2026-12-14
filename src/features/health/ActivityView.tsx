import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import type { IconName } from '../../theme/icons';
import { tIntegrations } from '../../i18n/integrations';
import { ActivitySummary, formatActivitySource } from './ActivitySummary';
import {
  HealthInput,
  HealthError,
  LogEntry,
  LogSection,
  healthStyles as h,
} from './HealthUI';
import {
  tHealthActivity,
  type HealthActivityKey,
} from '../../i18n/healthActivity';
import type { LogActivityInput } from '../../services/activity';
import { useTheme } from '../../theme/useTheme';
import { activityTypes, type ActivityType } from '../../types/healthProgress';
import {
  estimateCardioCalories,
  MAX_ACTIVITY_CALORIES,
  MAX_ACTIVITY_DISTANCE_METERS,
  MAX_ACTIVITY_DURATION_MINUTES,
  MAX_STEPS_PER_ENTRY,
  type DayActivitySummary,
} from './activity';

export interface ActivityViewProps {
  summary: DayActivitySummary;
  defaultWeightKg?: number;
  locale?: 'fr' | 'en';
  selectedDate?: string;
  todayDate?: string;
  onChangeDate?: (nextDate: string) => void;
  onLogActivity: (
    input: Omit<LogActivityInput, 'diaryDate'>,
  ) => Promise<void> | void;
  onDeleteActivity?: (activityId: string) => Promise<void> | void;
  onLogSteps: (steps: number) => Promise<void> | void;
  onDeleteStepEntry?: (stepEntryId: string) => Promise<void> | void;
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

const typeIcons: Record<ActivityType, IconName> = {
  CARDIO: 'activity',
  WALKING: 'footprints',
  RUNNING: 'runner',
  CYCLING: 'bike',
  SWIMMING: 'swim',
  HIIT: 'zap',
  SPORTS: 'ball',
  OTHER: 'ellipsis',
};

function parseNonNegativeNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+([.,]\d+)?$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

function parseNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 0) return null;
  return value;
}

export function ActivityView({
  summary,
  defaultWeightKg,
  locale = 'fr',
  selectedDate,
  todayDate,
  onChangeDate,
  onLogActivity,
  onDeleteActivity,
  onLogSteps,
  onDeleteStepEntry,
}: ActivityViewProps) {
  const c = useTheme();
  const t = (
    key: HealthActivityKey,
    params?: Record<string, string | number>,
  ) => tHealthActivity(locale, key, params);

  const [activityType, setActivityType] = useState<ActivityType>('RUNNING');
  const [form, setForm] = useState<'activity' | 'steps' | null>(null);
  const [label, setLabel] = useState('');
  const [durationText, setDurationText] = useState('30');
  const [distanceText, setDistanceText] = useState('');
  // A requested estimate follows duration changes. Typed overrides always win.
  const [caloriesText, setCaloriesText] = useState<string | null>('');
  const [activityError, setActivityError] = useState<string | null>(null);

  const [stepsText, setStepsText] = useState('');
  const [stepsError, setStepsError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const metPreview = useMemo(() => {
    const duration = parseNonNegativeNumber(durationText);
    if (
      duration === null ||
      duration <= 0 ||
      duration > MAX_ACTIVITY_DURATION_MINUTES
    ) {
      return null;
    }
    try {
      return estimateCardioCalories(activityType, duration, defaultWeightKg);
    } catch {
      return null;
    }
  }, [activityType, durationText, defaultWeightKg]);

  const openActivity = (type: ActivityType) => {
    setActivityType(type);
    setLabel(t(`healthActivity.activity.type.${type}`));
    setDurationText('30');
    setDistanceText('');
    setCaloriesText('');
    setActivityError(null);
    setForm('activity');
  };
  const openSteps = () => {
    setStepsText('');
    setStepsError(null);
    setForm('steps');
  };

  const handleApplyEstimate = () => {
    if (!metPreview) {
      setActivityError(t('healthActivity.activity.invalidActivity'));
      return;
    }
    setCaloriesText(null);
    setActivityError(null);
  };

  const handleSaveActivity = async () => {
    if (busy) return;
    const trimmedLabel = label.trim();
    const duration = parseNonNegativeNumber(durationText);
    const calories = caloriesText?.trim()
      ? parseNonNegativeNumber(caloriesText)
      : (metPreview?.caloriesEstimated ?? 0);
    const distance =
      distanceText.trim().length > 0
        ? parseNonNegativeNumber(distanceText)
        : undefined;

    if (
      trimmedLabel.length === 0 ||
      duration === null ||
      duration <= 0 ||
      duration > MAX_ACTIVITY_DURATION_MINUTES ||
      calories === null ||
      calories < 0 ||
      calories > MAX_ACTIVITY_CALORIES ||
      (distance !== undefined &&
        (distance === null || distance > MAX_ACTIVITY_DISTANCE_METERS))
    ) {
      setActivityError(t('healthActivity.activity.invalidActivity'));
      return;
    }

    setActivityError(null);
    setBusy(true);
    try {
      await onLogActivity({
        activityType,
        label: trimmedLabel,
        durationMinutes: duration,
        ...(distance !== undefined ? { distanceMeters: distance } : {}),
        caloriesEstimated: calories,
        source: 'MANUAL_CARDIO',
      });
      setForm(null);
    } catch {
      setActivityError(t('healthActivity.activity.actionError'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSteps = async () => {
    if (busy) return;
    const parsedSteps = parseNonNegativeInt(stepsText);
    if (parsedSteps === null || parsedSteps > MAX_STEPS_PER_ENTRY) {
      setStepsError(t('healthActivity.activity.invalidSteps'));
      return;
    }
    setStepsError(null);
    setBusy(true);
    try {
      await onLogSteps(parsedSteps);
      setForm(null);
    } catch {
      setStepsError(t('healthActivity.activity.actionError'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteStepEntry = async (stepEntryId: string) => {
    if (!onDeleteStepEntry || busy) return;
    setDeleteError(null);
    setBusy(true);
    try {
      await onDeleteStepEntry(stepEntryId);
    } catch {
      setDeleteError(t('healthActivity.activity.actionError'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteActivity = async (activityId: string) => {
    if (!onDeleteActivity || busy) return;
    setDeleteError(null);
    setBusy(true);
    try {
      await onDeleteActivity(activityId);
    } catch {
      setDeleteError(t('healthActivity.activity.actionError'));
    } finally {
      setBusy(false);
    }
  };

  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });
  const entries = [
    ...summary.activities.map((activity) => ({
      at: activity.startedAt ?? activity.createdAt,
      activity,
    })),
    ...summary.stepsEntries.map((steps) => ({ at: steps.createdAt, steps })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const isSteps = form === 'steps';
  const importedId = summary.phoneStepsId ?? summary.garminStepsId;
  const activeDate = selectedDate ?? summary.diaryDate;
  const maxDate = todayDate ?? activeDate;
  const canGoNext = activeDate < maxDate;

  return (
    <View style={h.stack}>
      {onChangeDate ? (
        <Card>
          <View style={styles.dateBar}>
            <Pressable
              testID="activity-date-prev"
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
              testID="activity-date-label"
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
              testID="activity-date-next"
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
      <ActivitySummary
        locale={locale}
        summary={summary}
        onAddSteps={openSteps}
        disabled={busy}
      />
      <Card>
        <Text style={[h.title, { color: c.text }]}>
          {t('healthActivity.activity.add')}
        </Text>
        <View style={styles.grid}>
          {activityTypes.map((type) => (
            <Pressable
              key={type}
              accessibilityRole="button"
              accessibilityLabel={t(`healthActivity.activity.type.${type}`)}
              disabled={busy}
              accessibilityState={{ disabled: busy }}
              onPress={() => openActivity(type)}
              style={({ pressed }) => [
                styles.tile,
                {
                  backgroundColor: pressed ? c.border : c.soft,
                  opacity: busy ? 0.65 : 1,
                },
              ]}
            >
              <Icon name={typeIcons[type]} color={c.accent} size={25} />
              <Text
                adjustsFontSizeToFit
                numberOfLines={1}
                style={[styles.tileText, { color: c.text }]}
              >
                {t(`healthActivity.activity.type.${type}`)}
              </Text>
            </Pressable>
          ))}
        </View>
      </Card>

      <LogSection
        locale={locale}
        count={entries.length}
        empty={t('healthActivity.activity.empty')}
      >
        <HealthError message={deleteError} />
        {importedId && onDeleteStepEntry && (
          <Text style={{ color: c.muted, fontSize: 13, lineHeight: 19 }}>
            {tIntegrations(
              locale,
              summary.phoneStepsId
                ? 'integrations.phone.deleted'
                : 'integrations.garmin.deleted',
            )}
          </Text>
        )}
        {entries.map((item) => {
          const at = time.format(new Date(item.at));
          if ('steps' in item) {
            const entry = item.steps;
            return (
              <LogEntry
                key={'steps-' + entry.id}
                icon="footprints"
                title={
                  number.format(entry.steps) +
                  ' ' +
                  t('healthActivity.activity.stepUnit')
                }
                detail={
                  importedId && importedId !== entry.id
                    ? formatActivitySource(entry.source, locale) +
                      ' · ' +
                      tIntegrations(locale, 'integrations.garmin.excluded')
                    : formatActivitySource(entry.source, locale)
                }
                amount={at}
                onDelete={
                  onDeleteStepEntry
                    ? () => handleDeleteStepEntry(entry.id)
                    : undefined
                }
                testID={`steps-delete-${entry.id}`}
                disabled={busy}
                deleteLabel={t('healthActivity.activity.deleteSteps', {
                  steps: entry.steps,
                })}
              />
            );
          }
          const entry = item.activity;
          const name = t(`healthActivity.activity.type.${entry.activityType}`);
          const detail = [
            entry.label !== name && name,
            number.format(entry.durationMinutes) + ' min',
            entry.distanceMeters !== undefined &&
              number.format(entry.distanceMeters) + ' m',
            formatActivitySource(entry.source, locale),
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <LogEntry
              key={'activity-' + entry.id}
              icon={typeIcons[entry.activityType]}
              title={entry.label}
              detail={detail}
              amount={number.format(entry.caloriesEstimated) + ' kcal'}
              onDelete={
                onDeleteActivity
                  ? () => handleDeleteActivity(entry.id)
                  : undefined
              }
              testID={`activity-delete-${entry.id}`}
              disabled={busy}
              deleteLabel={t('healthActivity.activity.deleteActivity', {
                label: entry.label,
              })}
            />
          );
        })}
      </LogSection>
      {form && (
        <Sheet
          visible
          keyboardAware
          title={
            isSteps
              ? t('healthActivity.activity.addSteps')
              : t(`healthActivity.activity.type.${activityType}`)
          }
          onClose={() => {
            if (!busy) setForm(null);
          }}
        >
          {isSteps ? (
            <>
              <View style={h.row}>
                <HealthInput
                  autoFocus
                  editable={!busy}
                  title={t('healthActivity.activity.stepsField')}
                  accessibilityLabel={t('healthActivity.activity.stepsField')}
                  placeholder={t('healthActivity.activity.stepsPlaceholder')}
                  keyboardType="number-pad"
                  unit={t('healthActivity.activity.stepUnit')}
                  value={stepsText}
                  onChangeText={(text) => {
                    setStepsText(text);
                    setStepsError(null);
                  }}
                />
              </View>
              <Text style={[styles.hint, { color: c.muted }]}>
                {t('healthActivity.activity.stepsManualNotice')}
              </Text>
              <HealthError message={stepsError} />
              <Button
                title={t('healthActivity.activity.saveSteps')}
                disabled={busy}
                onPress={handleSaveSteps}
              />
            </>
          ) : (
            <>
              <View style={h.row}>
                <HealthInput
                  title={t('healthActivity.activity.labelField')}
                  accessibilityLabel={t('healthActivity.activity.labelField')}
                  placeholder={t('healthActivity.activity.labelPlaceholder')}
                  editable={!busy}
                  maxLength={160}
                  value={label}
                  onChangeText={(text) => {
                    setLabel(text);
                    setActivityError(null);
                  }}
                />
              </View>
              <View style={h.row}>
                <HealthInput
                  title={t('healthActivity.activity.duration')}
                  accessibilityLabel={t(
                    'healthActivity.activity.durationField',
                  )}
                  editable={!busy}
                  keyboardType="decimal-pad"
                  unit="min"
                  value={durationText}
                  onChangeText={(text) => {
                    setDurationText(text);
                    setActivityError(null);
                  }}
                />
                <HealthInput
                  title={t('healthActivity.activity.distance')}
                  accessibilityLabel={t(
                    'healthActivity.activity.distanceField',
                  )}
                  placeholder={t('healthActivity.activity.optional')}
                  editable={!busy}
                  keyboardType="decimal-pad"
                  unit="m"
                  value={distanceText}
                  onChangeText={(text) => {
                    setDistanceText(text);
                    setActivityError(null);
                  }}
                />
              </View>
              <View style={[h.row, { alignItems: 'flex-end' }]}>
                <HealthInput
                  title={t('healthActivity.activity.calories')}
                  accessibilityLabel={t(
                    'healthActivity.activity.caloriesField',
                  )}
                  editable={!busy}
                  keyboardType="decimal-pad"
                  unit="kcal"
                  value={
                    caloriesText ??
                    metPreview?.caloriesEstimated.toLocaleString(locale, {
                      useGrouping: false,
                    }) ??
                    ''
                  }
                  placeholder={
                    metPreview
                      ? '≈ ' + number.format(metPreview.caloriesEstimated)
                      : '—'
                  }
                  onChangeText={(text) => {
                    setCaloriesText(text);
                    setActivityError(null);
                  }}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(
                    'healthActivity.activity.estimateButton',
                  )}
                  disabled={busy || !metPreview}
                  accessibilityState={{ disabled: busy || !metPreview }}
                  onPress={handleApplyEstimate}
                  style={({ pressed }) => [
                    h.row,
                    styles.estimate,
                    {
                      backgroundColor: c.soft,
                      opacity: pressed || busy || !metPreview ? 0.55 : 1,
                    },
                  ]}
                >
                  <Icon name="zap" size={16} color={c.accent} />
                  <Text style={[h.caption, { color: c.accent }]}>
                    {t('healthActivity.activity.estimate')}
                  </Text>
                </Pressable>
              </View>
              {metPreview && (
                <Text style={[styles.hint, { color: c.muted }]}>
                  {t('healthActivity.activity.estimateHint', {
                    met: number.format(metPreview.met),
                    weight: number.format(metPreview.weightKg),
                    kcal: number.format(metPreview.caloriesEstimated),
                  })}
                </Text>
              )}
              <HealthError message={activityError} />
              <Button
                title={t('healthActivity.activity.saveActivity')}
                disabled={busy}
                onPress={handleSaveActivity}
              />
            </>
          )}
        </Sheet>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  tile: {
    flexBasis: '21%',
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    minHeight: 77,
    paddingVertical: 9,
    paddingHorizontal: 1,
    gap: 7,
  },
  tileText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  hint: { fontSize: 13, lineHeight: 19, fontWeight: '500' },
  estimate: { gap: 5, paddingHorizontal: 16, borderRadius: 16, minHeight: 50 },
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
