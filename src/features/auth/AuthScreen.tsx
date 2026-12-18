import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Button, Field, Label } from '../../components/ui';
import { tAuth, type AuthMessageKey } from '../../i18n/auth';
import type { OAuthProviderKind } from '../../providers/supabaseAuth';
import { validateEmail, validatePasswordStrength } from '../../services/auth';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { iconTile, inset, panel, selectedSurface } from '../../theme/surfaces';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type { AuthProviderKind, AuthState } from '../../types/authSync';
import { DomainError } from '../../utils/errors';

export type AuthScreenTab = 'signIn' | 'signUp' | 'reset';

export interface AuthScreenProps {
  authState: AuthState;
  locale?: 'fr' | 'en';
  busy?: boolean;
  errorCode?: string | null;
  infoMessage?: string | null;
  onSignInWithEmail?: (email: string, password: string) => Promise<void> | void;
  onSignUpWithEmail?: (email: string, password: string) => Promise<void> | void;
  onRequestPasswordReset?: (email: string) => Promise<void> | void;
  onSignInWithOAuth?: (provider: OAuthProviderKind) => Promise<void> | void;
  onSignOut?: () => Promise<void> | void;
  onOpenLocalMigration?: () => void;
}

const STATUS_KEYS: Record<AuthState['status'], AuthMessageKey> = {
  LOCAL_ONLY: 'auth.status.LOCAL_ONLY',
  AUTHENTICATED: 'auth.status.AUTHENTICATED',
  UNCONFIGURED: 'auth.status.UNCONFIGURED',
};

const PROVIDER_KEYS: Record<AuthProviderKind, AuthMessageKey> = {
  EMAIL: 'auth.provider.EMAIL',
  APPLE: 'auth.provider.APPLE',
  GOOGLE: 'auth.provider.GOOGLE',
};

const ERROR_KEYS: Record<string, AuthMessageKey> = {
  CONFIG_REQUIRED: 'auth.error.CONFIG_REQUIRED',
  AUTH_INVALID_CREDENTIALS: 'auth.error.AUTH_INVALID_CREDENTIALS',
  AUTH_EMAIL_IN_USE: 'auth.error.AUTH_EMAIL_IN_USE',
  AUTH_WEAK_PASSWORD: 'auth.error.AUTH_WEAK_PASSWORD',
  AUTH_SESSION_EXPIRED: 'auth.error.AUTH_SESSION_EXPIRED',
  AUTH_UNAVAILABLE: 'auth.error.AUTH_UNAVAILABLE',
  AUTH_PROVIDER_UNSUPPORTED: 'auth.error.AUTH_PROVIDER_UNSUPPORTED',
};

function resolveAuthErrorMessage(
  locale: 'fr' | 'en',
  code: string | null | undefined,
): string | null {
  if (!code) return null;
  const key = ERROR_KEYS[code] ?? 'auth.error.UNKNOWN';
  return tAuth(locale, key);
}

function avatarInitial(email: string | null | undefined): string {
  const clean = email?.trim();
  if (!clean) return 'C';
  return clean[0]!.toUpperCase();
}

/**
 * Prop-driven Account & Authentication screen (§10, §167).
 * Shows honest `CONFIG_REQUIRED` notice when cloud auth is not configured,
 * per-account database isolation, email/password tabs, OAuth hooks, and sign-out.
 */
export function AuthScreen({
  authState,
  locale = 'fr',
  busy = false,
  errorCode = null,
  infoMessage = null,
  onSignInWithEmail,
  onSignUpWithEmail,
  onRequestPasswordReset,
  onSignInWithOAuth,
  onSignOut,
  onOpenLocalMigration,
}: AuthScreenProps) {
  const c = useTheme();
  const [tab, setTab] = useState<AuthScreenTab>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localErrorCode, setLocalErrorCode] = useState<string | null>(null);
  const [localInfo, setLocalInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isWorking = busy || submitting;
  const isUnconfigured = authState.status === 'UNCONFIGURED';
  const isAuthenticated =
    authState.status === 'AUTHENTICATED' && authState.session !== null;

  const activeErrorMessage = resolveAuthErrorMessage(
    locale,
    localErrorCode ?? errorCode,
  );
  const activeInfoMessage = localInfo ?? infoMessage;

  const statusColor = isAuthenticated
    ? c.success
    : isUnconfigured
      ? c.warning
      : c.accent;

  const switchTab = (next: AuthScreenTab) => {
    setTab(next);
    setLocalErrorCode(null);
    setLocalInfo(null);
  };

  const handleSubmit = async () => {
    setLocalErrorCode(null);
    setLocalInfo(null);

    if (isUnconfigured) {
      setLocalErrorCode('CONFIG_REQUIRED');
      return;
    }

    let normalizedEmail: string;
    try {
      normalizedEmail = validateEmail(email);
      if (tab === 'signUp') {
        validatePasswordStrength(password);
      } else if (tab === 'signIn' && password.length === 0) {
        throw new DomainError('AUTH_INVALID_CREDENTIALS');
      }
    } catch (error) {
      setLocalErrorCode(
        error instanceof DomainError ? error.code : 'AUTH_INVALID_CREDENTIALS',
      );
      return;
    }

    setSubmitting(true);
    try {
      if (tab === 'signIn') {
        await onSignInWithEmail?.(normalizedEmail, password);
      } else if (tab === 'signUp') {
        await onSignUpWithEmail?.(normalizedEmail, password);
      } else {
        await onRequestPasswordReset?.(normalizedEmail);
        setLocalInfo(
          tAuth(locale, 'auth.resetSent', { email: normalizedEmail }),
        );
      }
    } catch (error) {
      setLocalErrorCode(error instanceof DomainError ? error.code : 'UNKNOWN');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOAuth = async (provider: OAuthProviderKind) => {
    setLocalErrorCode(null);
    setLocalInfo(null);

    if (isUnconfigured) {
      setLocalErrorCode('CONFIG_REQUIRED');
      return;
    }

    setSubmitting(true);
    try {
      await onSignInWithOAuth?.(provider);
    } catch (error) {
      setLocalErrorCode(error instanceof DomainError ? error.code : 'UNKNOWN');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setLocalErrorCode(null);
    setLocalInfo(null);
    setSubmitting(true);
    try {
      await onSignOut?.();
    } catch (error) {
      setLocalErrorCode(error instanceof DomainError ? error.code : 'UNKNOWN');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Hero identity & status card */}
      <View style={[panel(c), styles.heroCard]}>
        <View style={styles.heroHeader}>
          <View style={iconTile(c, 46)}>
            <Icon
              name={isAuthenticated ? 'circle-user-round' : 'lock'}
              size={22}
              color={c.accent}
            />
          </View>
          <View style={styles.heroCopy}>
            <Label large>{tAuth(locale, 'auth.title')}</Label>
            <Label muted>{tAuth(locale, 'auth.subtitle')}</Label>
          </View>
        </View>

        <View
          style={[
            styles.statusPill,
            inset(c),
            { borderColor: statusColor + '55', borderWidth: 1 },
          ]}
        >
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          <Text style={[styles.statusText, { color: c.text }]}>
            {tAuth(locale, STATUS_KEYS[authState.status])}
          </Text>
        </View>

        {isAuthenticated && authState.session ? (
          <View style={styles.section}>
            <View style={[styles.identityRow, inset(c)]}>
              <View
                style={[
                  styles.avatarCircle,
                  { backgroundColor: c.selected, borderColor: c.accent },
                ]}
              >
                <Text style={[styles.avatarText, { color: c.accent }]}>
                  {avatarInitial(authState.session.email)}
                </Text>
              </View>
              <View style={styles.identityCopy}>
                <Label>
                  {authState.session.email
                    ? tAuth(locale, 'auth.signedInAs', {
                        email: authState.session.email,
                      })
                    : tAuth(locale, 'auth.signedInNoEmail', {
                        provider: tAuth(
                          locale,
                          PROVIDER_KEYS[authState.session.provider],
                        ),
                      })}
                </Label>
              </View>
            </View>

            <View style={[styles.infoStrip, inset(c)]}>
              <Icon name="lock" size={15} color={c.muted} />
              <Text style={[styles.infoStripText, { color: c.muted }]}>
                {tAuth(locale, 'auth.isolationNote')}
              </Text>
            </View>
            <Label muted>{tAuth(locale, 'auth.signOutNote')}</Label>

            {authState.hasUnmigratedLocalData ? (
              <View style={[styles.noticeBox, selectedSurface(c)]}>
                <View style={styles.noticeRow}>
                  <Icon name="layers" size={18} color={c.accent} />
                  <Text style={[styles.noticeText, { color: c.text }]}>
                    {tAuth(locale, 'auth.unmigratedBanner')}
                  </Text>
                </View>
                {onOpenLocalMigration ? (
                  <Button
                    title={tAuth(locale, 'auth.action.reviewLocalData')}
                    onPress={onOpenLocalMigration}
                    disabled={isWorking}
                  />
                ) : null}
              </View>
            ) : null}

            <Button
              title={
                isWorking
                  ? tAuth(locale, 'auth.action.working')
                  : tAuth(locale, 'auth.action.signOut')
              }
              secondary
              disabled={isWorking}
              onPress={() => {
                void handleSignOut();
              }}
            />
          </View>
        ) : (
          <View style={[styles.infoStrip, inset(c)]}>
            <Icon name="lock" size={15} color={c.muted} />
            <Text style={[styles.infoStripText, { color: c.muted }]}>
              {tAuth(locale, 'auth.isolationNote')}
            </Text>
          </View>
        )}
      </View>

      {isUnconfigured ? (
        <View
          style={[
            panel(c),
            styles.unconfiguredCard,
            { borderColor: c.warning + '66' },
          ]}
        >
          <View style={iconTile(c, 40)}>
            <Icon name="info" size={19} color={c.warning} />
          </View>
          <View style={styles.heroCopy}>
            <Label large>{tAuth(locale, 'auth.unconfiguredTitle')}</Label>
            <Label muted>{tAuth(locale, 'auth.unconfiguredBody')}</Label>
          </View>
        </View>
      ) : null}

      {!isAuthenticated ? (
        <View style={[panel(c), styles.formCard]}>
          {/* Segmented 3-tab bar */}
          <View style={[styles.tabTrack, inset(c)]}>
            {(
              [
                {
                  key: 'signIn' as const,
                  label: tAuth(locale, 'auth.tab.signIn'),
                },
                {
                  key: 'signUp' as const,
                  label: tAuth(locale, 'auth.tab.signUp'),
                },
                {
                  key: 'reset' as const,
                  label: tAuth(locale, 'auth.tab.reset'),
                },
              ] as const
            ).map((item) => {
              const selected = tab === item.key;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  accessibilityState={{ selected, disabled: isWorking }}
                  disabled={isWorking}
                  onPress={() => switchTab(item.key)}
                  style={({ pressed }) => [
                    styles.tabItem,
                    selected && selectedSurface(c),
                    { opacity: isWorking ? 0.5 : pressed ? 0.75 : 1 },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.tabLabel,
                      { color: selected ? c.accent : c.muted },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Field
            label={tAuth(locale, 'auth.field.email')}
            placeholder={tAuth(locale, 'auth.field.emailPlaceholder')}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            editable={!isWorking && !isUnconfigured}
          />

          {tab !== 'reset' ? (
            <View style={styles.section}>
              <Field
                label={tAuth(locale, 'auth.field.password')}
                placeholder={tAuth(locale, 'auth.field.passwordPlaceholder')}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                editable={!isWorking && !isUnconfigured}
              />
              {tab === 'signUp' ? (
                <View style={styles.ruleRow}>
                  <Icon name="info" size={14} color={c.muted} />
                  <Text style={[styles.ruleText, { color: c.muted }]}>
                    {tAuth(locale, 'auth.passwordRule')}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {activeErrorMessage ? (
            <View
              accessibilityRole="alert"
              style={[
                styles.alertBanner,
                { backgroundColor: c.raised, borderColor: c.danger },
              ]}
            >
              <Icon name="info" size={16} color={c.danger} />
              <Text style={[styles.errorText, { color: c.danger }]}>
                {activeErrorMessage}
              </Text>
            </View>
          ) : null}

          {activeInfoMessage ? (
            <View style={[styles.alertBanner, selectedSurface(c)]}>
              <Icon name="check" size={16} color={c.accent} />
              <Text style={[styles.infoText, { color: c.text }]}>
                {activeInfoMessage}
              </Text>
            </View>
          ) : null}

          <Button
            title={
              isWorking
                ? tAuth(locale, 'auth.action.working')
                : tab === 'signIn'
                  ? tAuth(locale, 'auth.action.signIn')
                  : tab === 'signUp'
                    ? tAuth(locale, 'auth.action.signUp')
                    : tAuth(locale, 'auth.action.reset')
            }
            disabled={isWorking || isUnconfigured}
            onPress={() => {
              void handleSubmit();
            }}
          />

          <View style={styles.dividerRow}>
            <View style={[styles.dividerLine, { backgroundColor: c.edge }]} />
            <Text style={[styles.dividerText, { color: c.muted }]}>
              {tAuth(locale, 'auth.oauthDivider')}
            </Text>
            <View style={[styles.dividerLine, { backgroundColor: c.edge }]} />
          </View>

          <View style={styles.oauthRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tAuth(locale, 'auth.action.oauthApple')}
              accessibilityState={{ disabled: isWorking || isUnconfigured }}
              disabled={isWorking || isUnconfigured}
              onPress={() => {
                void handleOAuth('APPLE');
              }}
              style={({ pressed }) => [
                styles.oauthBtn,
                inset(c),
                {
                  borderColor: c.edge,
                  borderWidth: 1,
                  opacity:
                    isWorking || isUnconfigured ? 0.45 : pressed ? 0.72 : 1,
                },
              ]}
            >
              <Text style={[styles.oauthText, { color: c.text }]}>
                {tAuth(locale, 'auth.action.oauthApple')}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tAuth(locale, 'auth.action.oauthGoogle')}
              accessibilityState={{ disabled: isWorking || isUnconfigured }}
              disabled={isWorking || isUnconfigured}
              onPress={() => {
                void handleOAuth('GOOGLE');
              }}
              style={({ pressed }) => [
                styles.oauthBtn,
                inset(c),
                {
                  borderColor: c.edge,
                  borderWidth: 1,
                  opacity:
                    isWorking || isUnconfigured ? 0.45 : pressed ? 0.72 : 1,
                },
              ]}
            >
              <Text style={[styles.oauthText, { color: c.text }]}>
                {tAuth(locale, 'auth.action.oauthGoogle')}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  heroCard: {
    padding: 18,
    gap: 14,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroCopy: {
    flex: 1,
    gap: 3,
  },
  statusPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 13,
    fontWeight: '700',
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
  },
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '800',
  },
  identityCopy: {
    flex: 1,
  },
  infoStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 11,
  },
  infoStripText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  unconfiguredCard: {
    padding: 16,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  formCard: {
    padding: 18,
    gap: 14,
  },
  tabTrack: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: radius.pill,
  },
  tabItem: {
    flex: 1,
    minHeight: 42,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  section: {
    gap: spacing.sm,
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  ruleText: {
    flex: 1,
    fontSize: typography.caption,
  },
  noticeBox: {
    borderRadius: radius.md,
    padding: 12,
    gap: spacing.sm,
  },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  noticeText: {
    flex: 1,
    fontSize: typography.caption,
    fontWeight: '600',
  },
  alertBanner: {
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
  infoText: {
    flex: 1,
    fontSize: typography.caption,
    fontWeight: '600',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 2,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: 12,
    fontWeight: '600',
  },
  oauthRow: {
    flexDirection: 'row',
    gap: 10,
  },
  oauthBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  oauthText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
