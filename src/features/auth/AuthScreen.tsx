import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tAuth, type AuthMessageKey } from '../../i18n/auth';
import type { OAuthProviderKind } from '../../providers/supabaseAuth';
import { validateEmail, validatePasswordStrength } from '../../services/auth';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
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
      <Card>
        <Label large>{tAuth(locale, 'auth.title')}</Label>
        <Label muted>{tAuth(locale, 'auth.subtitle')}</Label>

        <View
          style={[
            styles.statusBadge,
            { backgroundColor: c.raised, borderColor: c.border },
          ]}
        >
          <Text style={[styles.statusText, { color: c.text }]}>
            {tAuth(locale, STATUS_KEYS[authState.status])}
          </Text>
          <Text style={[styles.metaText, { color: c.muted }]}>
            {tAuth(locale, 'auth.databaseLabel', {
              name: authState.databaseName,
            })}
          </Text>
        </View>

        {isAuthenticated && authState.session ? (
          <View style={styles.section}>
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
            <Label muted>{tAuth(locale, 'auth.isolationNote')}</Label>
            <Label muted>{tAuth(locale, 'auth.signOutNote')}</Label>

            {authState.hasUnmigratedLocalData ? (
              <View
                style={[
                  styles.noticeBox,
                  { backgroundColor: c.raised, borderColor: c.border },
                ]}
              >
                <Text style={[styles.noticeText, { color: c.text }]}>
                  {tAuth(locale, 'auth.unmigratedBanner')}
                </Text>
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
          <Label muted>{tAuth(locale, 'auth.isolationNote')}</Label>
        )}
      </Card>

      {isUnconfigured ? (
        <Card>
          <Label large>{tAuth(locale, 'auth.unconfiguredTitle')}</Label>
          <Label muted>{tAuth(locale, 'auth.unconfiguredBody')}</Label>
        </Card>
      ) : null}

      {!isAuthenticated ? (
        <Card>
          <Row>
            <Button
              title={tAuth(locale, 'auth.tab.signIn')}
              secondary={tab !== 'signIn'}
              selected={tab === 'signIn'}
              disabled={isWorking}
              onPress={() => switchTab('signIn')}
            />
            <Button
              title={tAuth(locale, 'auth.tab.signUp')}
              secondary={tab !== 'signUp'}
              selected={tab === 'signUp'}
              disabled={isWorking}
              onPress={() => switchTab('signUp')}
            />
            <Button
              title={tAuth(locale, 'auth.tab.reset')}
              secondary={tab !== 'reset'}
              selected={tab === 'reset'}
              disabled={isWorking}
              onPress={() => switchTab('reset')}
            />
          </Row>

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
                <Label muted>{tAuth(locale, 'auth.passwordRule')}</Label>
              ) : null}
            </View>
          ) : null}

          {activeErrorMessage ? (
            <Text style={[styles.errorText, { color: c.danger }]}>
              {activeErrorMessage}
            </Text>
          ) : null}

          {activeInfoMessage ? (
            <Text style={[styles.infoText, { color: c.text }]}>
              {activeInfoMessage}
            </Text>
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

          <Label muted>{tAuth(locale, 'auth.oauthDivider')}</Label>
          <Row>
            <Button
              title={tAuth(locale, 'auth.action.oauthApple')}
              secondary
              disabled={isWorking || isUnconfigured}
              onPress={() => {
                void handleOAuth('APPLE');
              }}
            />
            <Button
              title={tAuth(locale, 'auth.action.oauthGoogle')}
              secondary
              disabled={isWorking || isUnconfigured}
              onPress={() => {
                void handleOAuth('GOOGLE');
              }}
            />
          </Row>
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  section: {
    gap: spacing.sm,
  },
  statusBadge: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  statusText: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  metaText: {
    fontSize: typography.caption,
  },
  noticeBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
  },
  noticeText: {
    fontSize: typography.caption,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  infoText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
