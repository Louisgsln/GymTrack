import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import {
  tHealthActivity,
  type HealthActivityKey,
} from '../../i18n/healthActivity';
import { tUiPolish } from '../../i18n/uiPolish';
import type {
  SaveFastingPlanInput,
  StartFastInput,
} from '../../services/fasting';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type {
  FastingLog,
  FastingPlan,
  FastingProtocol,
} from '../../types/healthProgress';
import {
  computeFastingProgress,
  FASTING_PRESET_LIST,
  FASTING_PROTOCOL_PRESETS,
  formatFastingDuration,
} from './fasting';

export interface FastingCardProps {
  plan: FastingPlan | null;
  activeFast: FastingLog | null;
  history: FastingLog[];
  nowIso?: string;
  locale?: 'fr' | 'en';
  onSavePlan: (input: SaveFastingPlanInput) => Promise<void> | void;
  onStartFast: (input?: StartFastInput) => Promise<void> | void;
  onEndFast: (fastId: string) => Promise<void> | void;
  onCancelFast: (fastId: string) => Promise<void> | void;
}

export function FastingCard({
  plan,
  activeFast,
  history,
  nowIso,
  locale = 'fr',
  onSavePlan,
  onStartFast,
  onEndFast,
  onCancelFast,
}: FastingCardProps) {
  const c = useTheme();
  const t = (
    key: HealthActivityKey,
    params?: Record<string, string | number>,
  ) => tHealthActivity(locale, key, params);

  const [protocol, setProtocol] = useState<FastingProtocol>(
    plan?.protocol ?? '16_8',
  );
  const [customFastingHoursText, setCustomFastingHoursText] = useState<string>(
    String(plan?.protocol === 'CUSTOM' ? plan.fastingHours : 16),
  );
  const [customEatingHoursText, setCustomEatingHoursText] = useState<string>(
    String(plan?.protocol === 'CUSTOM' ? plan.eatingHours : 8),
  );
  const [customError, setCustomError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<boolean>(plan?.enabled ?? false);
  const [acknowledged, setAcknowledged] = useState<boolean>(
    plan?.nonMedicalAcknowledged ?? false,
  );
  const [savedPlanState, setSavedPlanState] = useState<{
    basePlan: FastingPlan | null;
    enabled: boolean;
  } | null>(null);
  const [initialNowMs] = useState<number>(() => Date.now());
  const [tick, setTick] = useState<{ key: string; offsetMs: number } | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isOptInSaved =
    savedPlanState && savedPlanState.basePlan === plan
      ? savedPlanState.enabled
      : Boolean(plan?.enabled && plan?.nonMedicalAcknowledged);

  const canStartFast = enabled && acknowledged && isOptInSaved;

  const activeTickKey =
    activeFast && activeFast.status === 'ACTIVE'
      ? `${activeFast.id}:${nowIso ?? ''}`
      : null;

  useEffect(() => {
    if (!activeTickKey) return;
    const startedTickAt = Date.now();
    const interval = setInterval(() => {
      setTick({ key: activeTickKey, offsetMs: Date.now() - startedTickAt });
    }, 15_000);
    return () => clearInterval(interval);
  }, [activeTickKey]);

  const tickOffsetMs =
    activeTickKey && tick?.key === activeTickKey ? tick.offsetMs : 0;

  const parseCustomHours = (): {
    fastingHours: number;
    eatingHours: number;
  } | null => {
    const rawFasting = customFastingHoursText.trim().replace(',', '.');
    const rawEating = customEatingHoursText.trim().replace(',', '.');
    if (rawFasting.length === 0 || rawEating.length === 0) return null;
    const fastingHours = Number(rawFasting);
    const eatingHours = Number(rawEating);
    if (
      !Number.isFinite(fastingHours) ||
      !Number.isFinite(eatingHours) ||
      fastingHours < 1 ||
      fastingHours > 24 ||
      eatingHours < 0 ||
      eatingHours > 23 ||
      fastingHours + eatingHours > 24
    ) {
      return null;
    }
    return { fastingHours, eatingHours };
  };

  const baseNowMs = useMemo(
    () => (nowIso ? Date.parse(nowIso) : initialNowMs),
    [initialNowMs, nowIso],
  );
  const effectiveNowIso = useMemo(() => {
    const ms = Number.isFinite(baseNowMs)
      ? baseNowMs + tickOffsetMs
      : initialNowMs + tickOffsetMs;
    return new Date(ms).toISOString();
  }, [baseNowMs, initialNowMs, tickOffsetMs]);

  const activeProgress = useMemo(() => {
    if (!activeFast) return null;
    try {
      return computeFastingProgress(activeFast, effectiveNowIso);
    } catch {
      return null;
    }
  }, [activeFast, effectiveNowIso]);

  const handleToggleEnabled = () => {
    const nextEnabled = !enabled;
    if (nextEnabled && !acknowledged) {
      setErrorMessage(t('healthActivity.fasting.acknowledgeRequired'));
      return;
    }
    setErrorMessage(null);
    setEnabled(nextEnabled);
  };

  const handleToggleAcknowledge = () => {
    const nextAck = !acknowledged;
    setAcknowledged(nextAck);
    if (!nextAck && enabled) {
      setEnabled(false);
    }
    setErrorMessage(null);
  };

  const handleSavePlan = async () => {
    if (busy) return;
    if (enabled && !acknowledged) {
      setErrorMessage(t('healthActivity.fasting.acknowledgeRequired'));
      return;
    }
    let resolvedHours: { fastingHours: number; eatingHours: number };
    if (protocol === 'CUSTOM') {
      const parsed = parseCustomHours();
      if (!parsed) {
        setCustomError(
          tUiPolish(locale, 'uiPolish.fasting.customValidationError'),
        );
        return;
      }
      resolvedHours = parsed;
    } else {
      resolvedHours = FASTING_PROTOCOL_PRESETS[protocol];
    }
    setCustomError(null);
    setErrorMessage(null);
    setBusy(true);
    try {
      await onSavePlan({
        protocol,
        fastingHours: resolvedHours.fastingHours,
        eatingHours: resolvedHours.eatingHours,
        enabled,
        nonMedicalAcknowledged: acknowledged,
      });
      setSavedPlanState({
        basePlan: plan,
        enabled: enabled && acknowledged,
      });
    } catch {
      setErrorMessage(
        locale === 'fr'
          ? 'Impossible d’enregistrer le protocole.'
          : 'Unable to save protocol.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async () => {
    if (busy || !canStartFast) return;
    let targetHours: number;
    if (protocol === 'CUSTOM') {
      const parsed = parseCustomHours();
      if (!parsed) {
        setCustomError(
          tUiPolish(locale, 'uiPolish.fasting.customValidationError'),
        );
        return;
      }
      targetHours = parsed.fastingHours;
    } else {
      targetHours = FASTING_PROTOCOL_PRESETS[protocol].fastingHours;
    }
    setCustomError(null);
    setBusy(true);
    try {
      await onStartFast({
        planId: plan?.id ?? null,
        targetHours,
      });
    } catch {
      setErrorMessage(
        locale === 'fr'
          ? 'Impossible de démarrer le jeûne.'
          : 'Unable to start fast.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleEnd = async () => {
    if (!activeFast || busy) return;
    setBusy(true);
    try {
      await onEndFast(activeFast.id);
    } catch {
      setErrorMessage(
        locale === 'fr'
          ? 'Impossible de terminer le jeûne.'
          : 'Unable to complete fast.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!activeFast || busy) return;
    setBusy(true);
    try {
      await onCancelFast(activeFast.id);
    } catch {
      setErrorMessage(
        locale === 'fr'
          ? 'Impossible d’annuler le jeûne.'
          : 'Unable to cancel fast.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Label large>{t('healthActivity.fasting.title')}</Label>

      <View
        style={[
          styles.disclaimerBox,
          { backgroundColor: c.raised, borderColor: c.border },
        ]}
      >
        <Label muted>{t('healthActivity.fasting.disclaimer')}</Label>
      </View>

      <Row>
        <Button
          title={t('healthActivity.fasting.acknowledge')}
          secondary={!acknowledged}
          selected={acknowledged}
          disabled={busy}
          onPress={handleToggleAcknowledge}
        />
        <Button
          title={
            enabled
              ? t('healthActivity.fasting.toggleDisable')
              : t('healthActivity.fasting.toggleEnable')
          }
          secondary={!enabled}
          selected={enabled}
          disabled={busy}
          onPress={handleToggleEnabled}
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
        <Label muted>{t('healthActivity.fasting.protocolLabel')}</Label>
        <Row>
          {FASTING_PRESET_LIST.map((preset) => (
            <Button
              key={preset.protocol}
              title={t(`healthActivity.fasting.protocol.${preset.protocol}`)}
              secondary={protocol !== preset.protocol}
              selected={protocol === preset.protocol}
              disabled={busy}
              onPress={() => {
                setProtocol(preset.protocol);
                setCustomError(null);
              }}
            />
          ))}
          <Button
            key="CUSTOM"
            title={t('healthActivity.fasting.protocol.CUSTOM')}
            secondary={protocol !== 'CUSTOM'}
            selected={protocol === 'CUSTOM'}
            disabled={busy}
            onPress={() => {
              setProtocol('CUSTOM');
              setCustomError(null);
            }}
          />
        </Row>
        {protocol === 'CUSTOM' ? (
          <View
            testID="fasting-custom-inputs"
            style={[
              styles.activeBox,
              { backgroundColor: c.raised, borderColor: c.border },
            ]}
          >
            <Row>
              <Field
                label={tUiPolish(locale, 'uiPolish.fasting.customFastingHours')}
                value={customFastingHoursText}
                keyboardType="decimal-pad"
                editable={!busy}
                onChangeText={(next) => {
                  setCustomFastingHoursText(next);
                  setCustomError(null);
                }}
              />
              <Field
                label={tUiPolish(locale, 'uiPolish.fasting.customEatingHours')}
                value={customEatingHoursText}
                keyboardType="decimal-pad"
                editable={!busy}
                onChangeText={(next) => {
                  setCustomEatingHoursText(next);
                  setCustomError(null);
                }}
              />
            </Row>
            <Label muted>
              {tUiPolish(locale, 'uiPolish.fasting.customHint')}
            </Label>
            {customError ? (
              <Text
                testID="fasting-custom-error"
                accessibilityRole="alert"
                style={[styles.errorText, { color: c.danger }]}
              >
                {customError}
              </Text>
            ) : null}
          </View>
        ) : null}
        <Button
          title={t('healthActivity.fasting.savePlan')}
          secondary
          disabled={busy}
          onPress={() => {
            void handleSavePlan();
          }}
        />
      </View>

      {enabled || activeFast ? (
        <View style={styles.section}>
          {activeFast && activeProgress ? (
            <View
              style={[
                styles.activeBox,
                { backgroundColor: c.background, borderColor: c.border },
              ]}
            >
              <Label large>{t('healthActivity.fasting.activeTitle')}</Label>
              <View
                accessibilityRole="progressbar"
                accessibilityValue={{
                  min: 0,
                  max: Math.round(activeProgress.targetMinutes),
                  now: Math.round(activeProgress.elapsedMinutes),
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
                      width: `${Math.min(100, Math.max(0, activeProgress.percent))}%`,
                      backgroundColor: c.accent,
                    },
                  ]}
                />
              </View>
              <Label>
                {t('healthActivity.fasting.elapsed', {
                  duration: formatFastingDuration(
                    activeProgress.elapsedMinutes,
                  ),
                })}
              </Label>
              <Label muted>
                {activeProgress.isTargetReached
                  ? t('healthActivity.fasting.targetReached', {
                      percent: Math.round(activeProgress.percent),
                    })
                  : t('healthActivity.fasting.remaining', {
                      duration: formatFastingDuration(
                        activeProgress.remainingMinutes,
                      ),
                    })}
              </Label>
              <Row>
                <Button
                  title={t('healthActivity.fasting.completeButton')}
                  disabled={busy}
                  onPress={() => {
                    void handleEnd();
                  }}
                />
                <Button
                  title={t('healthActivity.fasting.cancelButton')}
                  secondary
                  disabled={busy}
                  onPress={() => {
                    void handleCancel();
                  }}
                />
              </Row>
            </View>
          ) : (
            <View style={styles.section}>
              {!isOptInSaved ? (
                <Label muted>
                  {locale === 'fr'
                    ? 'Enregistrez d’abord le protocole pour débloquer le démarrage.'
                    : 'Save your protocol first to unlock starting a fast.'}
                </Label>
              ) : null}
              <Button
                title={t('healthActivity.fasting.startButton')}
                disabled={busy || !canStartFast}
                onPress={() => {
                  void handleStart();
                }}
              />
            </View>
          )}
        </View>
      ) : null}

      <View style={styles.section}>
        <Label muted>{t('healthActivity.fasting.historyTitle')}</Label>
        {history.length === 0 ? (
          <Label muted>{t('healthActivity.fasting.emptyHistory')}</Label>
        ) : (
          history.map((log) => {
            const progress = computeFastingProgress(log, effectiveNowIso);
            const startLabel = log.startedAt.slice(0, 16).replace('T', ' ');
            return (
              <View
                key={log.id}
                style={[
                  styles.historyRow,
                  { backgroundColor: c.background, borderColor: c.border },
                ]}
              >
                <Label>{startLabel}</Label>
                <Label muted>
                  {`${t(`healthActivity.fasting.status.${log.status}`)} · ${formatFastingDuration(progress.elapsedMinutes)} / ${formatFastingDuration(progress.targetMinutes)}`}
                </Label>
              </View>
            );
          })
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  disclaimerBox: {
    padding: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  section: {
    gap: spacing.sm,
  },
  activeBox: {
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.sm,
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
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  historyRow: {
    padding: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: 2,
  },
});
