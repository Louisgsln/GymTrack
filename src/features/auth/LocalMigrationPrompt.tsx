import { Modal, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Label } from '../../components/ui';
import { tAuth } from '../../i18n/auth';
import type { LocalMigrationCandidates } from '../../services/accountMigration';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';

export interface LocalMigrationPromptProps {
  visible: boolean;
  candidates: LocalMigrationCandidates;
  targetEmail?: string | null;
  locale?: 'fr' | 'en';
  busy?: boolean;
  errorMessage?: string | null;
  asModal?: boolean;
  onConfirmMigrate: () => Promise<void> | void;
  onKeepSeparate: () => void;
}

/**
 * Explicit user confirmation prompt for local-to-account migration (§10, §167).
 * Displays per-domain counts of local Training, Nutrition, Health & Profile
 * entities and requires explicit confirmation before any data is copied.
 */
export function LocalMigrationPrompt({
  visible,
  candidates,
  targetEmail = null,
  locale = 'fr',
  busy = false,
  errorMessage = null,
  asModal = true,
  onConfirmMigrate,
  onKeepSeparate,
}: LocalMigrationPromptProps) {
  const c = useTheme();

  if (!visible) return null;

  const content = (
    <Card>
      <Label large>{tAuth(locale, 'auth.migration.title')}</Label>
      <Label muted>{tAuth(locale, 'auth.migration.subtitle')}</Label>

      {targetEmail ? (
        <Text style={[styles.targetText, { color: c.text }]}>
          {tAuth(locale, 'auth.migration.targetAccount', {
            email: targetEmail,
          })}
        </Text>
      ) : null}

      <View
        style={[
          styles.warningBox,
          { backgroundColor: c.raised, borderColor: c.border },
        ]}
      >
        <Text style={[styles.warningText, { color: c.text }]}>
          {tAuth(locale, 'auth.migration.neverAutoClaimWarning')}
        </Text>
        <Text style={[styles.metaText, { color: c.muted }]}>
          {tAuth(locale, 'auth.migration.localPreservedNote')}
        </Text>
      </View>

      <View style={styles.countsSection}>
        <Text style={[styles.headingText, { color: c.text }]}>
          {tAuth(locale, 'auth.migration.summaryHeading')}
        </Text>

        {candidates.totalEntities === 0 ? (
          <Label muted>{tAuth(locale, 'auth.migration.empty')}</Label>
        ) : (
          <View style={styles.domainList}>
            <View
              style={[
                styles.domainRow,
                { borderColor: c.border, backgroundColor: c.background },
              ]}
            >
              <Text style={[styles.domainLabel, { color: c.text }]}>
                {tAuth(locale, 'auth.migration.domain.training')}
              </Text>
              <Text style={[styles.domainCount, { color: c.muted }]}>
                {tAuth(locale, 'auth.migration.countItems', {
                  count: candidates.domains.training,
                })}
              </Text>
            </View>

            <View
              style={[
                styles.domainRow,
                { borderColor: c.border, backgroundColor: c.background },
              ]}
            >
              <Text style={[styles.domainLabel, { color: c.text }]}>
                {tAuth(locale, 'auth.migration.domain.nutrition')}
              </Text>
              <Text style={[styles.domainCount, { color: c.muted }]}>
                {tAuth(locale, 'auth.migration.countItems', {
                  count: candidates.domains.nutrition,
                })}
              </Text>
            </View>

            <View
              style={[
                styles.domainRow,
                { borderColor: c.border, backgroundColor: c.background },
              ]}
            >
              <Text style={[styles.domainLabel, { color: c.text }]}>
                {tAuth(locale, 'auth.migration.domain.health')}
              </Text>
              <Text style={[styles.domainCount, { color: c.muted }]}>
                {tAuth(locale, 'auth.migration.countItems', {
                  count: candidates.domains.health,
                })}
              </Text>
            </View>

            {candidates.domains.profile > 0 ? (
              <View
                style={[
                  styles.domainRow,
                  { borderColor: c.border, backgroundColor: c.background },
                ]}
              >
                <Text style={[styles.domainLabel, { color: c.text }]}>
                  {tAuth(locale, 'auth.migration.domain.profile')}
                </Text>
                <Text style={[styles.domainCount, { color: c.muted }]}>
                  {tAuth(locale, 'auth.migration.countItems', {
                    count: candidates.domains.profile,
                  })}
                </Text>
              </View>
            ) : null}

            <Text style={[styles.totalText, { color: c.text }]}>
              {tAuth(locale, 'auth.migration.totalItems', {
                count: candidates.totalEntities,
              })}
            </Text>
          </View>
        )}
      </View>

      {errorMessage ? (
        <Text style={[styles.errorText, { color: c.danger }]}>
          {errorMessage}
        </Text>
      ) : null}

      <View style={styles.actions}>
        <Button
          title={
            busy
              ? tAuth(locale, 'auth.migration.migrating')
              : tAuth(locale, 'auth.migration.confirmCta')
          }
          disabled={busy || candidates.totalEntities === 0}
          onPress={() => {
            void onConfirmMigrate();
          }}
        />
        <Button
          title={tAuth(locale, 'auth.migration.keepSeparateCta')}
          secondary
          disabled={busy}
          onPress={onKeepSeparate}
        />
      </View>
    </Card>
  );

  if (!asModal) return content;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onKeepSeparate}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>{content}</View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  sheet: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  targetText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  warningBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  warningText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  metaText: {
    fontSize: typography.caption,
  },
  countsSection: {
    gap: spacing.sm,
  },
  headingText: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  domainList: {
    gap: spacing.xs,
  },
  domainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  domainLabel: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  domainCount: {
    fontSize: typography.caption,
  },
  totalText: {
    fontSize: typography.caption,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  actions: {
    gap: spacing.sm,
  },
});
