import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tMedication, type MedicationMessageKey } from '../../i18n/medication';
import type { ReminderSyncStatus } from '../../services/loggingReminders';
import {
  summarizeMedicationHistory,
  type MedicationHistorySummary,
  type MedicationPrefsPatch,
} from '../../services/medicationTracking';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  medicationCategories,
  medicationDoseUnits,
  type MedicationCategory,
  type MedicationDoseUnit,
  type MedicationPrefs,
  type OptionalMedicationLog,
} from '../../types/aiSmartHealth';
import { daysOfWeek, type DayOfWeek } from '../../types/nutritionAdvanced';
import { isValidDiaryDate } from '../nutrition/diaryOperations';
import { MedicalDisclaimerBanner } from './MedicalDisclaimerBanner';

export interface MedicationDoseFormPayload {
  medicationName: string;
  category: MedicationCategory;
  doseValue: number;
  doseUnit: MedicationDoseUnit;
  diaryDate: string;
  takenAt: string;
  injectionSite?: string;
  note?: string;
}

export interface MedicationTrackingViewProps {
  locale: 'fr' | 'en';
  defaultDate: string;
  defaultTime?: string;
  prefs: MedicationPrefs;
  logs: readonly OptionalMedicationLog[];
  summary?: MedicationHistorySummary;
  reminderStatus?: ReminderSyncStatus;
  isSubmitting?: boolean;
  onSavePrefs(patch: MedicationPrefsPatch): Promise<void> | void;
  onLogDose(input: MedicationDoseFormPayload): Promise<void> | void;
  onDeleteDose(logId: string): Promise<void> | void;
}

const HHMM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function parseDecimal(raw: string): number {
  return Number(raw.trim().replace(',', '.'));
}

function localDateTimeToIso(diaryDate: string, hhmm: string): string {
  const [year, month, day] = diaryDate.split('-').map(Number);
  const [hours, minutes] = hhmm.split(':').map(Number);
  return new Date(
    year!,
    month! - 1,
    day!,
    hours!,
    minutes!,
    0,
    0,
  ).toISOString();
}

function formatTakenAtLabel(takenAt: string): string {
  const parsed = new Date(takenAt);
  if (Number.isNaN(parsed.getTime())) {
    return takenAt.slice(0, 16).replace('T', ' ');
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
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

function currentLocalHhmm(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function MedicationTrackingView({
  locale,
  defaultDate,
  defaultTime = '08:00',
  prefs,
  logs,
  summary,
  reminderStatus,
  isSubmitting = false,
  onSavePrefs,
  onLogDose,
  onDeleteDose,
}: MedicationTrackingViewProps) {
  const theme = useTheme();
  const t = (
    key: MedicationMessageKey,
    params?: Record<string, string | number>,
  ) => tMedication(locale, key, params);

  const [ackOverride, setAckOverride] = useState<boolean | null>(null);
  const [optInError, setOptInError] = useState<string | null>(null);
  const [busyLocal, setBusyLocal] = useState(false);

  // User-defined reminder controls (§134)
  const [remindersExpanded, setRemindersExpanded] = useState<boolean>(
    Boolean(prefs.reminderTime || prefs.reminderDaysOfWeek?.length),
  );
  const [reminderLabel, setReminderLabel] = useState<string>(
    prefs.medicationLabel ?? '',
  );
  const [reminderDays, setReminderDays] = useState<DayOfWeek[]>(
    prefs.reminderDaysOfWeek ? [...prefs.reminderDaysOfWeek] : [],
  );
  const [reminderTime, setReminderTime] = useState<string>(
    prefs.reminderTime ?? '',
  );
  const [reminderError, setReminderError] = useState<string | null>(null);

  // Dose log form state (§133)
  const [medicationName, setMedicationName] = useState<string>(
    prefs.medicationLabel ?? '',
  );
  const [category, setCategory] = useState<MedicationCategory>('GLP1');
  const [doseValueInput, setDoseValueInput] = useState<string>('');
  const [doseUnit, setDoseUnit] = useState<MedicationDoseUnit>('mg');
  const [diaryDate, setDiaryDate] = useState<string>(defaultDate);
  const [doseTime, setDoseTime] = useState<string>(defaultTime);
  const [injectionSite, setInjectionSite] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [doseError, setDoseError] = useState<string | null>(null);

  // Two-step delete confirmation
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const acknowledged = ackOverride ?? prefs.nonMedicalAcknowledged;
  const busy = isSubmitting || busyLocal;

  const computedSummary = useMemo(
    () => summary ?? summarizeMedicationHistory(logs, []),
    [summary, logs],
  );

  const handleToggleAck = () => {
    setOptInError(null);
    setAckOverride(!acknowledged);
  };

  const handleEnable = async () => {
    if (busy) return;
    if (!acknowledged) {
      setOptInError(t('medication.optIn.ackRequired'));
      return;
    }
    setOptInError(null);
    setBusyLocal(true);
    try {
      await onSavePrefs({
        enabled: true,
        nonMedicalAcknowledged: true,
      });
      setAckOverride(null);
    } catch {
      setOptInError(t('medication.dose.error'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleDisable = async () => {
    if (busy) return;
    setOptInError(null);
    setBusyLocal(true);
    try {
      await onSavePrefs({
        enabled: false,
      });
    } catch {
      setOptInError(t('medication.dose.error'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleToggleReminderDay = (day: DayOfWeek) => {
    setReminderError(null);
    setReminderDays((prev) =>
      prev.includes(day)
        ? prev.filter((item) => item !== day)
        : daysOfWeek.filter((d) => d === day || prev.includes(d)),
    );
  };

  const handleSaveReminders = async () => {
    if (busy) return;
    const trimmedTime = reminderTime.trim();
    if (!HHMM_PATTERN.test(trimmedTime)) {
      setReminderError(t('medication.reminders.invalidTime'));
      return;
    }
    if (reminderDays.length === 0) {
      setReminderError(t('medication.reminders.selectDayRequired'));
      return;
    }
    setReminderError(null);
    setBusyLocal(true);
    try {
      const trimmedLabel = reminderLabel.trim();
      await onSavePrefs({
        medicationLabel: trimmedLabel.length > 0 ? trimmedLabel : null,
        reminderDaysOfWeek: reminderDays,
        reminderTime: trimmedTime,
      });
    } catch {
      setReminderError(t('medication.dose.error'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleClearReminders = async () => {
    if (busy) return;
    setReminderError(null);
    setBusyLocal(true);
    try {
      await onSavePrefs({
        reminderDaysOfWeek: null,
        reminderTime: null,
      });
      setReminderDays([]);
      setReminderTime('');
      setRemindersExpanded(false);
    } catch {
      setReminderError(t('medication.dose.error'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleSubmitDose = async () => {
    if (busy) return;
    setDoseError(null);

    const trimmedName = medicationName.trim();
    if (trimmedName.length === 0) {
      setDoseError(t('medication.dose.invalidName'));
      return;
    }

    const parsedDose = parseDecimal(doseValueInput);
    if (
      !Number.isFinite(parsedDose) ||
      parsedDose <= 0 ||
      parsedDose > 100000
    ) {
      setDoseError(t('medication.dose.invalidValue'));
      return;
    }

    const trimmedDate = diaryDate.trim();
    if (!isValidDiaryDate(trimmedDate)) {
      setDoseError(t('medication.dose.invalidDate'));
      return;
    }

    const trimmedTime = doseTime.trim();
    if (!HHMM_PATTERN.test(trimmedTime)) {
      setDoseError(t('medication.dose.invalidTime'));
      return;
    }

    const trimmedSite = injectionSite.trim();
    const trimmedNote = note.trim();

    setBusyLocal(true);
    try {
      await onLogDose({
        medicationName: trimmedName,
        category,
        doseValue: parsedDose,
        doseUnit,
        diaryDate: trimmedDate,
        takenAt: localDateTimeToIso(trimmedDate, trimmedTime),
        injectionSite: trimmedSite.length > 0 ? trimmedSite : undefined,
        note: trimmedNote.length > 0 ? trimmedNote : undefined,
      });
      setDoseValueInput('');
      setInjectionSite('');
      setNote('');
    } catch {
      setDoseError(t('medication.dose.error'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleConfirmDelete = async (logId: string) => {
    if (busy) return;
    setDeleteError(null);
    setBusyLocal(true);
    try {
      await onDeleteDose(logId);
      setPendingDeleteId(null);
    } catch {
      setDeleteError(t('medication.dose.error'));
    } finally {
      setBusyLocal(false);
    }
  };

  return (
    <View style={styles.container}>
      <Card>
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Label large>{t('medication.title')}</Label>
            <Label muted>{t('medication.subtitle')}</Label>
          </View>
          <View
            testID="medication-privacy-badge"
            accessibilityLabel={t('medication.privacyBadge')}
            style={[
              styles.privacyBadge,
              {
                backgroundColor: theme.raised,
                borderColor: theme.border,
              },
            ]}
          >
            <Text style={[styles.privacyBadgeText, { color: theme.accent }]}>
              {t('medication.privacyBadge')}
            </Text>
          </View>
        </View>

        <Text style={[styles.privacyNote, { color: theme.muted }]}>
          {t('medication.privacyNote')}
        </Text>

        <MedicalDisclaimerBanner locale={locale} context="MEDICATION" />
      </Card>

      <Card>
        <View style={styles.headerRow}>
          <Label large>{t('medication.optIn.title')}</Label>
          <Text
            style={[
              styles.statusText,
              { color: prefs.enabled ? theme.accent : theme.muted },
            ]}
          >
            {prefs.enabled
              ? t('medication.optIn.statusEnabled')
              : t('medication.optIn.statusDisabled')}
          </Text>
        </View>

        <Pressable
          testID="medication-ack-checkbox"
          accessibilityRole="checkbox"
          accessibilityLabel={t('medication.optIn.ackLabel')}
          accessibilityState={{ checked: acknowledged, disabled: busy }}
          disabled={busy}
          onPress={handleToggleAck}
          style={[
            styles.checkboxRow,
            {
              backgroundColor: theme.raised,
              borderColor: acknowledged ? theme.accent : theme.border,
            },
          ]}
        >
          <View
            style={[
              styles.checkboxBox,
              {
                borderColor: acknowledged ? theme.accent : theme.muted,
                backgroundColor: acknowledged ? theme.accent : 'transparent',
              },
            ]}
          >
            <Text
              style={[
                styles.checkboxMark,
                { color: acknowledged ? theme.accentText : 'transparent' },
              ]}
            >
              ✓
            </Text>
          </View>
          <Text style={[styles.checkboxLabel, { color: theme.text }]}>
            {t('medication.optIn.ackLabel')}
          </Text>
        </Pressable>

        {optInError ? (
          <Text
            accessibilityRole="alert"
            style={[styles.errorText, { color: theme.danger }]}
          >
            {optInError}
          </Text>
        ) : null}

        <Row>
          {!prefs.enabled ? (
            <Button
              title={t('medication.optIn.enable')}
              disabled={busy}
              onPress={() => {
                void handleEnable();
              }}
            />
          ) : (
            <Button
              title={t('medication.optIn.disable')}
              secondary
              disabled={busy}
              onPress={() => {
                void handleDisable();
              }}
            />
          )}
        </Row>

        {!prefs.enabled ? (
          <Label muted>{t('medication.optIn.disabledHint')}</Label>
        ) : null}
      </Card>

      {prefs.enabled ? (
        <>
          <Card>
            <Label large>{t('medication.summary.title')}</Label>
            <Label>
              {t('medication.summary.totalDoses', {
                count: computedSummary.totalLoggedDoses,
              })}
            </Label>
            <Label muted>
              {computedSummary.lastDoseDate
                ? t('medication.summary.lastDate', {
                    date: computedSummary.lastDoseDate,
                  })
                : t('medication.summary.noDate')}
            </Label>
          </Card>

          <Card>
            <Label large>{t('medication.reminders.title')}</Label>
            <Label muted>{t('medication.reminders.subtitle')}</Label>

            {reminderStatus ? (
              <Label muted>
                {t(
                  `medication.reminders.status.${reminderStatus}` as MedicationMessageKey,
                )}
              </Label>
            ) : null}

            <Row>
              <Button
                title={
                  remindersExpanded
                    ? t('medication.reminders.disableToggle')
                    : t('medication.reminders.enableToggle')
                }
                secondary={remindersExpanded}
                disabled={busy}
                onPress={() => {
                  if (remindersExpanded) {
                    void handleClearReminders();
                  } else {
                    setReminderError(null);
                    setRemindersExpanded(true);
                  }
                }}
              />
            </Row>

            {remindersExpanded ? (
              <View style={styles.section}>
                <Field
                  label={t('medication.reminders.labelInput')}
                  placeholder={t('medication.reminders.labelPlaceholder')}
                  value={reminderLabel}
                  onChangeText={setReminderLabel}
                />

                <Label muted>{t('medication.reminders.daysLabel')}</Label>
                <Row>
                  {daysOfWeek.map((day) => {
                    const selected = reminderDays.includes(day);
                    return (
                      <Button
                        key={day}
                        title={t(
                          `medication.day.${day}` as MedicationMessageKey,
                        )}
                        selected={selected}
                        secondary={!selected}
                        disabled={busy}
                        onPress={() => handleToggleReminderDay(day)}
                      />
                    );
                  })}
                </Row>

                <Field
                  label={t('medication.reminders.timeLabel')}
                  placeholder={t('medication.reminders.timePlaceholder')}
                  value={reminderTime}
                  onChangeText={setReminderTime}
                />
                <Row>
                  {(['08:00', '12:00', '20:00'] as const).map((preset) => {
                    const selected = reminderTime === preset;
                    return (
                      <Pressable
                        key={`med-rem-${preset}`}
                        testID={`medication-reminder-time-${preset}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${t('medication.reminders.timeLabel')} · ${preset}`}
                        accessibilityState={{ selected }}
                        disabled={busy}
                        onPress={() => {
                          setReminderError(null);
                          setReminderTime(preset);
                        }}
                        style={[
                          styles.quickChip,
                          {
                            backgroundColor: selected
                              ? theme.accent
                              : theme.raised,
                            borderColor: selected ? theme.accent : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.quickChipText,
                            { color: selected ? theme.accentText : theme.text },
                          ]}
                        >
                          {preset}
                        </Text>
                      </Pressable>
                    );
                  })}
                </Row>

                {reminderError ? (
                  <Text
                    accessibilityRole="alert"
                    style={[styles.errorText, { color: theme.danger }]}
                  >
                    {reminderError}
                  </Text>
                ) : null}

                <Row>
                  <Button
                    title={t('medication.reminders.save')}
                    disabled={busy}
                    onPress={() => {
                      void handleSaveReminders();
                    }}
                  />
                  <Button
                    title={t('medication.reminders.clear')}
                    secondary
                    disabled={busy}
                    onPress={() => {
                      void handleClearReminders();
                    }}
                  />
                </Row>
              </View>
            ) : null}
          </Card>

          <Card>
            <Label large>{t('medication.dose.formTitle')}</Label>

            <Field
              label={t('medication.dose.nameLabel')}
              placeholder={t('medication.dose.namePlaceholder')}
              value={medicationName}
              onChangeText={setMedicationName}
            />

            <Label muted>{t('medication.dose.categoryLabel')}</Label>
            <Row>
              {medicationCategories.map((item) => (
                <Button
                  key={item}
                  title={t(
                    `medication.dose.category.${item}` as MedicationMessageKey,
                  )}
                  selected={category === item}
                  secondary={category !== item}
                  disabled={busy}
                  onPress={() => setCategory(item)}
                />
              ))}
            </Row>

            <Field
              label={t('medication.dose.valueLabel')}
              placeholder={t('medication.dose.valuePlaceholder')}
              keyboardType="decimal-pad"
              value={doseValueInput}
              onChangeText={setDoseValueInput}
            />

            <Label muted>{t('medication.dose.unitLabel')}</Label>
            <Row>
              {medicationDoseUnits.map((unit) => (
                <Button
                  key={unit}
                  title={unit}
                  selected={doseUnit === unit}
                  secondary={doseUnit !== unit}
                  disabled={busy}
                  onPress={() => setDoseUnit(unit)}
                />
              ))}
            </Row>

            <Field
              label={t('medication.dose.dateLabel')}
              value={diaryDate}
              onChangeText={setDiaryDate}
            />
            <Row>
              {(
                [
                  {
                    id: 'today',
                    label: locale === 'fr' ? 'Aujourd’hui' : 'Today',
                    value: defaultDate,
                  },
                  {
                    id: 'yesterday',
                    label: locale === 'fr' ? 'Hier' : 'Yesterday',
                    value: shiftIsoDate(defaultDate, -1),
                  },
                ] as const
              ).map((preset) => {
                const selected = diaryDate === preset.value;
                return (
                  <Pressable
                    key={preset.id}
                    testID={`medication-date-${preset.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('medication.dose.dateLabel')} · ${preset.label}`}
                    accessibilityState={{ selected }}
                    disabled={busy}
                    onPress={() => {
                      setDoseError(null);
                      setDiaryDate(preset.value);
                    }}
                    style={[
                      styles.quickChip,
                      {
                        backgroundColor: selected ? theme.accent : theme.raised,
                        borderColor: selected ? theme.accent : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.quickChipText,
                        { color: selected ? theme.accentText : theme.text },
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </Row>

            <Field
              label={t('medication.dose.timeLabel')}
              value={doseTime}
              onChangeText={setDoseTime}
            />
            <Row>
              {(
                [
                  {
                    id: 'now',
                    label: locale === 'fr' ? 'Maintenant' : 'Now',
                    resolve: currentLocalHhmm,
                    fixed: null,
                  },
                  {
                    id: '08:00',
                    label: '08:00',
                    resolve: () => '08:00',
                    fixed: '08:00',
                  },
                  {
                    id: '20:00',
                    label: '20:00',
                    resolve: () => '20:00',
                    fixed: '20:00',
                  },
                ] as const
              ).map((preset) => {
                const selected =
                  preset.fixed !== null && doseTime === preset.fixed;
                return (
                  <Pressable
                    key={preset.id}
                    testID={`medication-time-${preset.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('medication.dose.timeLabel')} · ${preset.label}`}
                    accessibilityState={{ selected }}
                    disabled={busy}
                    onPress={() => {
                      setDoseError(null);
                      setDoseTime(preset.resolve());
                    }}
                    style={[
                      styles.quickChip,
                      {
                        backgroundColor: selected ? theme.accent : theme.raised,
                        borderColor: selected ? theme.accent : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.quickChipText,
                        { color: selected ? theme.accentText : theme.text },
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </Row>

            <Field
              label={t('medication.dose.siteLabel')}
              placeholder={t('medication.dose.sitePlaceholder')}
              value={injectionSite}
              onChangeText={setInjectionSite}
            />

            <Field
              label={t('medication.dose.noteLabel')}
              placeholder={t('medication.dose.notePlaceholder')}
              value={note}
              onChangeText={setNote}
            />

            {doseError ? (
              <Text
                accessibilityRole="alert"
                style={[styles.errorText, { color: theme.danger }]}
              >
                {doseError}
              </Text>
            ) : null}

            <Button
              title={
                busy ? t('medication.dose.saving') : t('medication.dose.submit')
              }
              disabled={busy}
              onPress={() => {
                void handleSubmitDose();
              }}
            />
          </Card>

          <Card>
            <Label large>{t('medication.history.title')}</Label>
            {logs.length === 0 ? (
              <Label muted>{t('medication.history.empty')}</Label>
            ) : (
              logs.map((entry) => {
                const isConfirming = pendingDeleteId === entry.id;
                const categoryLabel = t(
                  `medication.dose.category.${entry.category}` as MedicationMessageKey,
                );
                return (
                  <View
                    key={entry.id}
                    style={[
                      styles.historyItem,
                      {
                        backgroundColor: theme.background,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <View style={styles.headerRow}>
                      <View style={styles.headerText}>
                        <Label>{`${entry.medicationName} · ${entry.doseValue} ${entry.doseUnit}`}</Label>
                        <Label muted>
                          {`${formatTakenAtLabel(entry.takenAt)} · ${categoryLabel}`}
                        </Label>
                      </View>
                      <View
                        style={[
                          styles.privacyBadge,
                          {
                            backgroundColor: theme.raised,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.privacyBadgeText,
                            { color: theme.accent },
                          ]}
                        >
                          {t('medication.privacyBadge')}
                        </Text>
                      </View>
                    </View>

                    {entry.injectionSite ? (
                      <Label muted>{entry.injectionSite}</Label>
                    ) : null}
                    {entry.note ? <Label muted>{entry.note}</Label> : null}

                    {!isConfirming ? (
                      <Row>
                        <Pressable
                          testID={`medication-delete-${entry.id}`}
                          accessibilityRole="button"
                          accessibilityLabel={`${t('medication.delete.request')} · ${entry.medicationName}`}
                          accessibilityState={{ disabled: busy }}
                          disabled={busy}
                          onPress={() => {
                            setDeleteError(null);
                            setPendingDeleteId(entry.id);
                          }}
                          style={({ pressed }) => [
                            styles.deleteBtn,
                            {
                              backgroundColor: theme.raised,
                              opacity: busy ? 0.45 : pressed ? 0.7 : 1,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.deleteBtnText,
                              { color: theme.danger },
                            ]}
                          >
                            {t('medication.delete.request')}
                          </Text>
                        </Pressable>
                      </Row>
                    ) : (
                      <View
                        style={[
                          styles.deleteConfirmBox,
                          {
                            backgroundColor: theme.raised,
                            borderColor: theme.danger,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.errorText, { color: theme.danger }]}
                        >
                          {t('medication.delete.confirmPrompt')}
                        </Text>
                        {deleteError ? (
                          <Text
                            accessibilityRole="alert"
                            style={[styles.errorText, { color: theme.danger }]}
                          >
                            {deleteError}
                          </Text>
                        ) : null}
                        <Row>
                          <Button
                            title={t('medication.delete.confirm')}
                            disabled={busy}
                            onPress={() => {
                              void handleConfirmDelete(entry.id);
                            }}
                          />
                          <Button
                            title={t('medication.delete.cancel')}
                            secondary
                            disabled={busy}
                            onPress={() => {
                              setDeleteError(null);
                              setPendingDeleteId(null);
                            }}
                          />
                        </Row>
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </Card>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  headerText: {
    flex: 1,
    gap: spacing.xs,
  },
  privacyBadge: {
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  privacyBadgeText: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  privacyNote: {
    fontSize: typography.caption,
  },
  statusText: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxMark: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  checkboxLabel: {
    flex: 1,
    fontSize: typography.body,
  },
  section: {
    gap: spacing.sm,
  },
  historyItem: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  deleteConfirmBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.sm,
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
  quickChip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  quickChipText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
