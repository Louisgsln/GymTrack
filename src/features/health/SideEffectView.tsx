import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tMedication, type MedicationMessageKey } from '../../i18n/medication';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  sideEffectSymptoms,
  type OptionalSideEffectLog,
  type SideEffectSymptom,
} from '../../types/aiSmartHealth';
import { isValidDiaryDate } from '../nutrition/diaryOperations';
import { MedicalDisclaimerBanner } from './MedicalDisclaimerBanner';

export interface SideEffectFormPayload {
  diaryDate: string;
  loggedAt: string;
  symptom: SideEffectSymptom;
  customSymptom?: string;
  severity: number;
  note?: string;
}

export interface SideEffectViewProps {
  locale: 'fr' | 'en';
  defaultDate: string;
  defaultTime?: string;
  enabled: boolean;
  logs: readonly OptionalSideEffectLog[];
  isSubmitting?: boolean;
  onLogSideEffect(input: SideEffectFormPayload): Promise<void> | void;
  onDeleteSideEffect(logId: string): Promise<void> | void;
}

const HHMM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const SEVERITY_LEVELS = [1, 2, 3, 4, 5] as const;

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

function formatLoggedAtLabel(loggedAt: string): string {
  const parsed = new Date(loggedAt);
  if (Number.isNaN(parsed.getTime())) {
    return loggedAt.slice(0, 16).replace('T', ' ');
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

export function SideEffectView({
  locale,
  defaultDate,
  defaultTime = '12:00',
  enabled,
  logs,
  isSubmitting = false,
  onLogSideEffect,
  onDeleteSideEffect,
}: SideEffectViewProps) {
  const theme = useTheme();
  const t = (
    key: MedicationMessageKey,
    params?: Record<string, string | number>,
  ) => tMedication(locale, key, params);

  const [symptom, setSymptom] = useState<SideEffectSymptom>('NAUSEA');
  const [customSymptom, setCustomSymptom] = useState<string>('');
  const [severity, setSeverity] = useState<number>(2);
  const [diaryDate, setDiaryDate] = useState<string>(defaultDate);
  const [logTime, setLogTime] = useState<string>(defaultTime);
  const [note, setNote] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busyLocal, setBusyLocal] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const busy = isSubmitting || busyLocal;

  const getSymptomLabel = (
    item: SideEffectSymptom,
    custom?: string,
  ): string => {
    if (item === 'OTHER' && custom) {
      return custom;
    }
    return t(`medication.sideEffects.symptom.${item}` as MedicationMessageKey);
  };

  const handleSubmit = async () => {
    if (busy || !enabled) return;
    setFormError(null);

    const trimmedDate = diaryDate.trim();
    if (!isValidDiaryDate(trimmedDate)) {
      setFormError(t('medication.sideEffects.invalidDate'));
      return;
    }

    const trimmedTime = logTime.trim();
    if (!HHMM_PATTERN.test(trimmedTime)) {
      setFormError(t('medication.sideEffects.invalidTime'));
      return;
    }

    const trimmedCustom =
      symptom === 'OTHER' ? customSymptom.trim() : undefined;
    const trimmedNote = note.trim();

    setBusyLocal(true);
    try {
      await onLogSideEffect({
        diaryDate: trimmedDate,
        loggedAt: localDateTimeToIso(trimmedDate, trimmedTime),
        symptom,
        customSymptom:
          trimmedCustom && trimmedCustom.length > 0 ? trimmedCustom : undefined,
        severity,
        note: trimmedNote.length > 0 ? trimmedNote : undefined,
      });
      setCustomSymptom('');
      setNote('');
    } catch {
      setFormError(t('medication.sideEffects.error'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleConfirmDelete = async (logId: string) => {
    if (busy) return;
    setDeleteError(null);
    setBusyLocal(true);
    try {
      await onDeleteSideEffect(logId);
      setPendingDeleteId(null);
    } catch {
      setDeleteError(t('medication.sideEffects.error'));
    } finally {
      setBusyLocal(false);
    }
  };

  return (
    <View style={styles.container}>
      <Card>
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Label large>{t('medication.sideEffects.title')}</Label>
            <Label muted>{t('medication.sideEffects.subtitle')}</Label>
          </View>
          <View
            testID="side-effect-privacy-badge"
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

        <MedicalDisclaimerBanner locale={locale} context="MEDICATION" />
      </Card>

      {!enabled ? (
        <Card>
          <Label muted>{t('medication.sideEffects.disabledNotice')}</Label>
        </Card>
      ) : (
        <>
          <Card>
            <Label muted>{t('medication.sideEffects.symptomLabel')}</Label>
            <Row>
              {sideEffectSymptoms.map((item) => (
                <Button
                  key={item}
                  title={t(
                    `medication.sideEffects.symptom.${item}` as MedicationMessageKey,
                  )}
                  selected={symptom === item}
                  secondary={symptom !== item}
                  disabled={busy}
                  onPress={() => setSymptom(item)}
                />
              ))}
            </Row>

            {symptom === 'OTHER' ? (
              <Field
                label={t('medication.sideEffects.customSymptomLabel')}
                placeholder={t(
                  'medication.sideEffects.customSymptomPlaceholder',
                )}
                value={customSymptom}
                onChangeText={setCustomSymptom}
              />
            ) : null}

            <Label muted>{t('medication.sideEffects.severityLabel')}</Label>
            <Row>
              {SEVERITY_LEVELS.map((level) => (
                <Button
                  key={level}
                  title={t('medication.sideEffects.severityValue', { level })}
                  selected={severity === level}
                  secondary={severity !== level}
                  disabled={busy}
                  onPress={() => setSeverity(level)}
                />
              ))}
            </Row>

            <Field
              label={t('medication.sideEffects.dateLabel')}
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
                    testID={`side-effect-date-${preset.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('medication.sideEffects.dateLabel')} · ${preset.label}`}
                    accessibilityState={{ selected }}
                    disabled={busy}
                    onPress={() => {
                      setFormError(null);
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
              label={t('medication.sideEffects.timeLabel')}
              value={logTime}
              onChangeText={setLogTime}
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
                    id: '12:00',
                    label: '12:00',
                    resolve: () => '12:00',
                    fixed: '12:00',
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
                  preset.fixed !== null && logTime === preset.fixed;
                return (
                  <Pressable
                    key={preset.id}
                    testID={`side-effect-time-${preset.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('medication.sideEffects.timeLabel')} · ${preset.label}`}
                    accessibilityState={{ selected }}
                    disabled={busy}
                    onPress={() => {
                      setFormError(null);
                      setLogTime(preset.resolve());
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
              label={t('medication.sideEffects.noteLabel')}
              placeholder={t('medication.sideEffects.notePlaceholder')}
              value={note}
              onChangeText={setNote}
            />

            {formError ? (
              <Text
                accessibilityRole="alert"
                style={[styles.errorText, { color: theme.danger }]}
              >
                {formError}
              </Text>
            ) : null}

            <Button
              title={
                busy
                  ? t('medication.sideEffects.saving')
                  : t('medication.sideEffects.submit')
              }
              disabled={busy}
              onPress={() => {
                void handleSubmit();
              }}
            />
          </Card>

          <Card>
            <Label large>{t('medication.sideEffects.historyTitle')}</Label>
            {logs.length === 0 ? (
              <Label muted>{t('medication.sideEffects.empty')}</Label>
            ) : (
              logs.map((entry) => {
                const isConfirming = pendingDeleteId === entry.id;
                const symptomLabel = getSymptomLabel(
                  entry.symptom,
                  entry.customSymptom,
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
                        <Label>{`${symptomLabel} · ${t(
                          'medication.sideEffects.severityValue',
                          { level: entry.severity },
                        )}`}</Label>
                        <Label muted>
                          {formatLoggedAtLabel(entry.loggedAt)}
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

                    {entry.note ? <Label muted>{entry.note}</Label> : null}

                    {!isConfirming ? (
                      <Row>
                        <Pressable
                          testID={`side-effect-delete-${entry.id}`}
                          accessibilityRole="button"
                          accessibilityLabel={`${t('medication.delete.request')} · ${symptomLabel}`}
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
      )}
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
