import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tPrivacy, type PrivacyMessageKey } from '../../i18n/privacy';
import {
  ACCOUNT_DELETION_CONFIRMATION_PHRASE,
  DATA_RETENTION_POLICY,
  type AccountDeletionResult,
  type DataRetentionRule,
} from '../../services/gdpr';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  consentTypes,
  type ConsentRecord,
  type ConsentType,
} from '../../types/ecosystemPlatform';
import { DomainError } from '../../utils/errors';

export interface ConsentToggleInput {
  consentType: ConsentType;
  granted: boolean;
  version: string;
}

export interface AccountDeletionFormInput {
  confirmed: boolean;
  confirmationPhrase: string;
}

export interface PrivacyCenterViewProps {
  locale: 'fr' | 'en';
  activeConsents: readonly ConsentRecord[];
  localOnly?: boolean;
  hideDeletion?: boolean;
  policyVersion?: string;
  isSubmitting?: boolean;
  deletionResult?: AccountDeletionResult | null;
  onToggleConsent(input: ConsentToggleInput): Promise<void> | void;
  onRequestDeletion(
    input: AccountDeletionFormInput,
  ): Promise<AccountDeletionResult | void> | AccountDeletionResult | void;
}

const CONSENT_LABEL_KEY: Record<ConsentType, PrivacyMessageKey> = {
  TERMS: 'privacy.consents.type.TERMS',
  PRIVACY: 'privacy.consents.type.PRIVACY',
  ANALYTICS: 'privacy.consents.type.ANALYTICS',
  ERROR_TELEMETRY: 'privacy.consents.type.ERROR_TELEMETRY',
  AI_PROCESSING: 'privacy.consents.type.AI_PROCESSING',
  HEALTH_SYNC: 'privacy.consents.type.HEALTH_SYNC',
  MARKETING: 'privacy.consents.type.MARKETING',
};

const RETENTION_RULE_KEY: Record<DataRetentionRule['id'], PrivacyMessageKey> = {
  TEMP_AI_IMAGES: 'privacy.retention.rule.TEMP_AI_IMAGES',
  SYNC_QUEUE: 'privacy.retention.rule.SYNC_QUEUE',
  PRIVATE_NOTES: 'privacy.retention.rule.PRIVATE_NOTES',
  OPTIONAL_MEDICATION: 'privacy.retention.rule.OPTIONAL_MEDICATION',
  PROGRESS_PHOTOS: 'privacy.retention.rule.PROGRESS_PHOTOS',
  CONSENT_AUDIT: 'privacy.retention.rule.CONSENT_AUDIT',
};

export function PrivacyCenterView({
  locale,
  activeConsents,
  localOnly = false,
  hideDeletion = false,
  policyVersion = DATA_RETENTION_POLICY.version,
  isSubmitting = false,
  deletionResult: externalDeletionResult = null,
  onToggleConsent,
  onRequestDeletion,
}: PrivacyCenterViewProps) {
  const theme = useTheme();
  const t = (
    key: PrivacyMessageKey,
    params?: Record<string, string | number>,
  ) => tPrivacy(locale, key, params);

  const [busyLocal, setBusyLocal] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [deletionStepOpen, setDeletionStepOpen] = useState(false);
  const [deletionConfirmed, setDeletionConfirmed] = useState(false);
  const [confirmationPhrase, setConfirmationPhrase] = useState('');
  const [deletionError, setDeletionError] = useState<string | null>(null);
  const [localDeletionResult, setLocalDeletionResult] =
    useState<AccountDeletionResult | null>(null);

  const busy = isSubmitting || busyLocal;
  const effectiveDeletionResult = externalDeletionResult ?? localDeletionResult;

  const activeByType = useMemo(() => {
    const map = new Map<ConsentType, ConsentRecord>();
    for (const consent of activeConsents) {
      if (consent.granted && !consent.revokedAt && !consent.deletedAt) {
        map.set(consent.consentType, consent);
      }
    }
    return map;
  }, [activeConsents]);

  const handleToggleConsent = async (consentType: ConsentType) => {
    if (busy) return;
    setConsentError(null);
    setBusyLocal(true);
    try {
      const currentlyGranted = activeByType.has(consentType);
      await onToggleConsent({
        consentType,
        granted: !currentlyGranted,
        version: policyVersion,
      });
    } catch {
      setConsentError(t('privacy.consents.error'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleSubmitDeletion = async () => {
    if (busy) return;
    setDeletionError(null);

    const normalizedPhrase = confirmationPhrase.trim().toUpperCase();
    if (
      !deletionConfirmed ||
      normalizedPhrase !== ACCOUNT_DELETION_CONFIRMATION_PHRASE
    ) {
      setDeletionError(t('privacy.deletion.errorRequired'));
      return;
    }

    setBusyLocal(true);
    try {
      const result = await onRequestDeletion({
        confirmed: deletionConfirmed,
        confirmationPhrase,
      });
      if (result) {
        setLocalDeletionResult(result);
      }
      setDeletionStepOpen(false);
      setDeletionConfirmed(false);
      setConfirmationPhrase('');
    } catch (err) {
      if (
        err instanceof DomainError &&
        err.code === 'DELETION_CONFIRMATION_REQUIRED'
      ) {
        setDeletionError(t('privacy.deletion.errorRequired'));
      } else {
        setDeletionError(t('privacy.deletion.errorGeneric'));
      }
    } finally {
      setBusyLocal(false);
    }
  };

  return (
    <View style={styles.container}>
      <Card>
        <Label large>{t('privacy.center.title')}</Label>
        <Label muted>{t('privacy.center.subtitle')}</Label>
      </Card>

      <Card>
        <Label large>{t('privacy.consents.title')}</Label>
        <Label muted>{t('privacy.consents.subtitle')}</Label>
        {consentError ? (
          <View
            style={[
              styles.banner,
              { borderColor: theme.danger, backgroundColor: theme.background },
            ]}
          >
            <Text style={{ color: theme.danger, fontSize: typography.caption }}>
              {consentError}
            </Text>
          </View>
        ) : null}

        {consentTypes.map((consentType) => {
          const record = activeByType.get(consentType);
          const checked = Boolean(record);
          const label = t(CONSENT_LABEL_KEY[consentType]);
          return (
            <Pressable
              key={consentType}
              accessibilityRole="switch"
              accessibilityLabel={label}
              accessibilityState={{ checked, disabled: busy }}
              disabled={busy}
              onPress={() => {
                void handleToggleConsent(consentType);
              }}
              style={[
                styles.consentRow,
                {
                  borderColor: checked ? theme.accent : theme.border,
                  backgroundColor: theme.background,
                },
              ]}
            >
              <View style={styles.consentMeta}>
                <Text
                  style={{
                    color: theme.text,
                    fontSize: typography.body,
                    fontWeight: '600',
                  }}
                >
                  {label}
                </Text>
                <Text
                  style={{
                    color: checked ? theme.accent : theme.muted,
                    fontSize: typography.caption,
                  }}
                >
                  {checked
                    ? `${t('privacy.consents.granted')} · ${t('privacy.consents.version', { version: record!.version })}`
                    : t('privacy.consents.notGranted')}
                </Text>
              </View>
              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor: checked ? theme.accent : theme.raised,
                  },
                ]}
              >
                <Text
                  style={{
                    color: checked ? theme.accentText : theme.muted,
                    fontSize: typography.caption,
                    fontWeight: '700',
                  }}
                >
                  {checked
                    ? t('privacy.consents.granted')
                    : t('privacy.consents.notGranted')}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </Card>

      <Card>
        <Label large>{t('privacy.retention.title')}</Label>
        <Label muted>
          {t('privacy.retention.version', {
            version: DATA_RETENTION_POLICY.version,
          })}
        </Label>
        {DATA_RETENTION_POLICY.rules.map((rule) => (
          <View
            key={rule.id}
            style={[
              styles.ruleItem,
              {
                borderColor: theme.border,
                backgroundColor: theme.background,
              },
            ]}
          >
            <Text style={{ color: theme.text, fontSize: typography.caption }}>
              {t(RETENTION_RULE_KEY[rule.id])}
            </Text>
          </View>
        ))}
      </Card>

      {!hideDeletion && (
        <Card>
          <Label large>
            {localOnly
              ? locale === 'fr'
                ? 'Données sur cet appareil'
                : 'Data on this device'
              : t('privacy.deletion.title')}
          </Label>
          <Label muted>{t('privacy.deletion.warning')}</Label>

          {effectiveDeletionResult ? (
            <View
              style={[
                styles.banner,
                { borderColor: theme.accent, backgroundColor: theme.raised },
              ]}
            >
              <Text
                style={{
                  color: theme.text,
                  fontSize: typography.body,
                  fontWeight: '600',
                }}
              >
                {t('privacy.deletion.successLocal', {
                  count: effectiveDeletionResult.totalLocalRowsDeleted,
                })}
              </Text>
              {!localOnly && (
                <Text
                  style={{ color: theme.muted, fontSize: typography.caption }}
                >
                  {effectiveDeletionResult.cloudPurgeStatus === 'DELETED'
                    ? t('privacy.deletion.cloudDeleted')
                    : t('privacy.deletion.cloudPending')}
                </Text>
              )}
            </View>
          ) : null}

          {!deletionStepOpen ? (
            <Button
              secondary
              disabled={busy}
              title={
                localOnly
                  ? locale === 'fr'
                    ? 'Effacer mes données locales'
                    : 'Erase local data'
                  : t('privacy.deletion.startButton')
              }
              onPress={() => {
                setDeletionError(null);
                setDeletionStepOpen(true);
              }}
            />
          ) : (
            <View
              style={[
                styles.deletionBox,
                {
                  borderColor: theme.danger,
                  backgroundColor: theme.background,
                },
              ]}
            >
              <Text
                style={{
                  color: theme.danger,
                  fontSize: typography.body,
                  fontWeight: '700',
                }}
              >
                {t('privacy.deletion.stepTitle')}
              </Text>

              <Pressable
                accessibilityRole="checkbox"
                accessibilityLabel={t('privacy.deletion.checkboxLabel')}
                accessibilityState={{
                  checked: deletionConfirmed,
                  disabled: busy,
                }}
                disabled={busy}
                onPress={() => setDeletionConfirmed((prev) => !prev)}
                style={[
                  styles.checkboxRow,
                  {
                    borderColor: deletionConfirmed
                      ? theme.danger
                      : theme.border,
                    backgroundColor: theme.surface,
                  },
                ]}
              >
                <Text
                  style={{ color: theme.text, fontSize: typography.caption }}
                >
                  {`${deletionConfirmed ? '[x]' : '[ ]'} ${t('privacy.deletion.checkboxLabel')}`}
                </Text>
              </Pressable>

              <Field
                label={t('privacy.deletion.phraseLabel')}
                placeholder={t('privacy.deletion.phrasePlaceholder')}
                value={confirmationPhrase}
                onChangeText={setConfirmationPhrase}
                autoCapitalize="characters"
              />

              {deletionError ? (
                <Text
                  style={{ color: theme.danger, fontSize: typography.caption }}
                >
                  {deletionError}
                </Text>
              ) : null}

              <Row>
                <Button
                  secondary
                  disabled={busy}
                  title={t('privacy.deletion.cancelButton')}
                  onPress={() => {
                    setDeletionStepOpen(false);
                    setDeletionConfirmed(false);
                    setConfirmationPhrase('');
                    setDeletionError(null);
                  }}
                />
                <Button
                  disabled={busy}
                  title={
                    busy
                      ? t('privacy.deletion.submitting')
                      : localOnly
                        ? locale === 'fr'
                          ? 'Effacer définitivement'
                          : 'Erase permanently'
                        : t('privacy.deletion.confirmButton')
                  }
                  onPress={() => {
                    void handleSubmitDeletion();
                  }}
                />
              </Row>
            </View>
          )}
        </Card>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    minHeight: 48,
  },
  consentMeta: {
    flex: 1,
    gap: spacing.xs,
  },
  statusPill: {
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  ruleItem: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  deletionBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.md,
  },
  checkboxRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    minHeight: 44,
    justifyContent: 'center',
  },
  banner: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
});
