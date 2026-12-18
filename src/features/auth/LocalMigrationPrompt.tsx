import { Modal, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Button, Label } from '../../components/ui';
import { tAuth } from '../../i18n/auth';
import type { LocalMigrationCandidates } from '../../services/accountMigration';
import type { IconName } from '../../theme/icons';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { iconTile, inset, panel, selectedSurface } from '../../theme/surfaces';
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

  const domainRows: { icon: IconName; label: string; count: number }[] = [
    {
      icon: 'dumbbell',
      label: tAuth(locale, 'auth.migration.domain.training'),
      count: candidates.domains.training,
    },
    {
      icon: 'apple',
      label: tAuth(locale, 'auth.migration.domain.nutrition'),
      count: candidates.domains.nutrition,
    },
    {
      icon: 'activity',
      label: tAuth(locale, 'auth.migration.domain.health'),
      count: candidates.domains.health,
    },
    ...(candidates.domains.profile > 0
      ? [
          {
            icon: 'circle-user-round' as const,
            label: tAuth(locale, 'auth.migration.domain.profile'),
            count: candidates.domains.profile,
          },
        ]
      : []),
  ];

  const content = (
    <View style={[panel(c), styles.card]}>
      <View style={styles.heroRow}>
        <View style={iconTile(c, 48)}>
          <Icon name="layers" size={22} color={c.accent} />
        </View>
        <View style={styles.heroCopy}>
          <Label large>{tAuth(locale, 'auth.migration.title')}</Label>
          <Label muted>{tAuth(locale, 'auth.migration.subtitle')}</Label>
        </View>
      </View>

      {targetEmail ? (
        <View style={[styles.targetChip, inset(c)]}>
          <Icon name="mail" size={15} color={c.accent} />
          <Text style={[styles.targetText, { color: c.text }]}>
            {tAuth(locale, 'auth.migration.targetAccount', {
              email: targetEmail,
            })}
          </Text>
        </View>
      ) : null}

      <View
        style={[
          styles.warningBox,
          inset(c),
          { borderColor: c.edge, borderWidth: 1 },
        ]}
      >
        <View style={styles.warningHeader}>
          <Icon name="lock" size={15} color={c.accent} />
          <Text style={[styles.warningText, { color: c.text }]}>
            {tAuth(locale, 'auth.migration.neverAutoClaimWarning')}
          </Text>
        </View>
        <Text style={[styles.metaText, { color: c.muted }]}>
          {tAuth(locale, 'auth.migration.localPreservedNote')}
        </Text>
      </View>

      <View style={styles.countsSection}>
        <Text style={[styles.headingText, { color: c.muted }]}>
          {tAuth(locale, 'auth.migration.summaryHeading')}
        </Text>

        {candidates.totalEntities === 0 ? (
          <Label muted>{tAuth(locale, 'auth.migration.empty')}</Label>
        ) : (
          <View style={styles.domainList}>
            {domainRows.map((row) => (
              <View key={row.label} style={[styles.domainRow, inset(c)]}>
                <View style={styles.domainLeft}>
                  <View style={iconTile(c, 34)}>
                    <Icon name={row.icon} size={17} color={c.accent} />
                  </View>
                  <Text style={[styles.domainLabel, { color: c.text }]}>
                    {row.label}
                  </Text>
                </View>
                <Text style={[styles.domainCount, { color: c.accent }]}>
                  {tAuth(locale, 'auth.migration.countItems', {
                    count: row.count,
                  })}
                </Text>
              </View>
            ))}

            <View style={[styles.totalBar, selectedSurface(c)]}>
              <Icon name="check" size={16} color={c.accent} />
              <Text style={[styles.totalText, { color: c.text }]}>
                {tAuth(locale, 'auth.migration.totalItems', {
                  count: candidates.totalEntities,
                })}
              </Text>
            </View>
          </View>
        )}
      </View>

      {errorMessage ? (
        <View
          accessibilityRole="alert"
          style={[
            styles.errorBox,
            { backgroundColor: c.raised, borderColor: c.danger },
          ]}
        >
          <Icon name="info" size={15} color={c.danger} />
          <Text style={[styles.errorText, { color: c.danger }]}>
            {errorMessage}
          </Text>
        </View>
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
    </View>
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
    backgroundColor: 'rgba(6, 26, 42, 0.72)',
  },
  sheet: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  card: {
    padding: 20,
    gap: 16,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroCopy: {
    flex: 1,
    gap: 3,
  },
  targetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  targetText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  warningBox: {
    borderRadius: radius.md,
    padding: 13,
    gap: 6,
  },
  warningHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  warningText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  metaText: {
    fontSize: 12,
    lineHeight: 17,
    paddingLeft: 23,
  },
  countsSection: {
    gap: 10,
  },
  headingText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  domainList: {
    gap: 8,
  },
  domainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 11,
  },
  domainLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  domainLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
  domainCount: {
    fontSize: 13,
    fontWeight: '700',
  },
  totalBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 2,
  },
  totalText: {
    fontSize: 13,
    fontWeight: '800',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    flex: 1,
    fontSize: typography.caption,
    fontWeight: '600',
  },
  actions: {
    gap: 10,
  },
});
