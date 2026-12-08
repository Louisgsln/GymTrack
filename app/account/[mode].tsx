import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../../src/components/AppText';
import { CircleAction, Heading } from '../../src/components/mobile';
import {
  Button,
  Field,
  inputBorderColor,
  Label,
} from '../../src/components/ui';
import { spacing } from '../../src/theme/spacing';
import { useAppSession, useServices } from '../../src/providers/AppProvider';
import { usePreferences } from '../../src/store/preferences';
import { tMineral, type MineralCopyKey } from '../../src/i18n/mineralCopy';
import { useTheme } from '../../src/theme/useTheme';
import { fontFace } from '../../src/theme/typography';
import {
  hasUserCreatedLocalData,
  validateEmail,
  validatePasswordStrength,
} from '../../src/services/auth';
import {
  finishRecovery,
  sendRecovery,
} from '../../src/features/auth/passwordRecovery';
import { DomainError } from '../../src/utils/errors';

type Mode = 'login' | 'register' | 'forgot' | 'recovery';
const MODE_TITLE_KEYS: Record<Mode, MineralCopyKey> = {
  login: 'mineral.account.login',
  register: 'mineral.account.register',
  forgot: 'mineral.account.forgot',
  recovery: 'mineral.account.recovery',
};
const DONE_TITLE_KEYS: Record<'confirm' | 'sent' | 'changed', MineralCopyKey> =
  {
    confirm: 'mineral.account.confirm',
    sent: 'mineral.account.sent',
    changed: 'mineral.account.changed',
  };
function TextAction({
  text,
  onPress,
  disabled,
  testID,
}: {
  text: string;
  onPress: () => void;
  disabled: boolean;
  testID?: string;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityState={{ disabled }}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 6,
        opacity: disabled ? 0.45 : pressed ? 0.65 : 1,
      })}
    >
      <AppText style={{ fontWeight: '600', color: c.accent, fontSize: 15 }}>
        {text}
      </AppText>
    </Pressable>
  );
}
function AccountForm({ mode, code }: { mode: Mode; code?: string }) {
  const c = useTheme(),
    locale = usePreferences((s) => s.locale),
    m = (key: MineralCopyKey) => tMineral(locale, key),
    { authSync } = useServices(),
    { enter, reloadAccount } = useAppSession();
  const { width, height, fontScale } = useWindowDimensions();
  const compact = width < 360 || height < 710 || fontScale > 1.25;
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [visible, setVisible] = useState(false),
    [passwordFocused, setPasswordFocused] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [done, setDone] = useState<'confirm' | 'sent' | 'changed' | null>(null);
  const lock = useRef(false),
    passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const go = (next: Mode) =>
    router.replace({ pathname: '/account/[mode]', params: { mode: next } });
  const guest = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await enter();
      let onboardingCompleted = false;
      try {
        const profile = await authSync.getUserProfile();
        onboardingCompleted = Boolean(profile?.onboardingCompleted);
      } catch {
        onboardingCompleted = false;
      }
      if (!onboardingCompleted) {
        router.replace({
          pathname: '/preferences',
          params: { section: 'training', firstRun: '1' },
        });
      } else {
        router.replace('/');
      }
    } catch {
      setError(m('mineral.account.unavailable'));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  async function submit() {
    if (lock.current) return;
    setError('');
    if (mode !== 'recovery') {
      try {
        validateEmail(email);
      } catch {
        setError(m('mineral.account.invalid'));
        return;
      }
    }
    if (mode === 'register' || mode === 'recovery') {
      try {
        validatePasswordStrength(password);
      } catch {
        setError(m('mineral.account.short'));
        return;
      }
    }
    if (mode === 'login' && !password) {
      setError(m('mineral.account.empty'));
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      if (mode === 'forgot') {
        await sendRecovery(email);
        setDone('sent');
      } else if (mode === 'recovery') {
        await finishRecovery(code ?? '', password);
        setDone('changed');
      } else {
        let hasGuestLocalData = false;
        if (!authSync.auth.getState().session) {
          try {
            const candidates = await authSync.inspectLocalMigrationCandidates();
            hasGuestLocalData = hasUserCreatedLocalData(candidates);
          } catch {
            hasGuestLocalData = false;
          }
        }
        if (mode === 'register')
          await authSync.auth.signUpWithEmail(email, password);
        else await authSync.auth.signInWithEmail(email, password);
        await enter();
        await reloadAccount();
        if (hasGuestLocalData) {
          router.replace({
            pathname: '/preferences',
            params: {
              section: 'account',
              promptMigration: '1',
              ...(mode === 'register' ? { nextOnboarding: '1' } : {}),
            },
          });
        } else if (mode === 'register') {
          router.replace({
            pathname: '/preferences',
            params: { section: 'training', firstRun: '1' },
          });
        } else {
          router.replace('/');
        }
      }
      setPassword('');
    } catch (e) {
      const reason = e instanceof DomainError ? e.code : 'AUTH_UNAVAILABLE';
      if (
        reason === 'AUTH_CONFIRM_EMAIL' ||
        reason === 'AUTH_EMAIL_UNCONFIRMED'
      ) {
        setPassword('');
        setDone('confirm');
      } else
        setError(
          reason === 'AUTH_INVALID_CREDENTIALS'
            ? m('mineral.account.wrong')
            : reason === 'AUTH_EMAIL_IN_USE'
              ? m('mineral.account.used')
              : reason === 'AUTH_WEAK_PASSWORD'
                ? m('mineral.account.short')
                : reason === 'AUTH_SESSION_EXPIRED'
                  ? m('mineral.account.expired')
                  : m('mineral.account.unavailable'),
        );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            width: '100%',
            maxWidth: 550,
            alignSelf: 'center',
            flexGrow: 1,
            paddingHorizontal: compact ? 18 : 24,
            paddingVertical: 14,
            gap: compact ? 12 : 20,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <CircleAction
              icon="arrow-left"
              label={m('mineral.common.back')}
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace('/')
              }
            />
            <AppText
              style={{
                color: c.accent,
                fontSize: 18,
                fontWeight: '700',
                letterSpacing: -0.8,
              }}
            >
              GymTrack
            </AppText>
          </View>
          <View style={{ marginTop: compact ? 10 : 30, gap: 10 }}>
            <Heading
              title={m(done ? DONE_TITLE_KEYS[done] : MODE_TITLE_KEYS[mode])}
              testID={mode === 'forgot' ? 'auth-forgot-screen' : 'auth-' + mode}
            />
            {done || mode === 'forgot' ? (
              <AppText style={{ color: c.muted, fontSize: 16, lineHeight: 24 }}>
                {done === 'confirm'
                  ? m('mineral.account.confirmHint')
                  : done === 'sent'
                    ? m('mineral.account.sentHint')
                    : done === 'changed'
                      ? m('mineral.account.changedHint')
                      : m('mineral.account.forgotHint')}
              </AppText>
            ) : null}
          </View>
          {done ? (
            <>
              {done !== 'changed' && (
                <AppText style={{ color: c.text, fontWeight: '600' }}>
                  {email.trim()}
                </AppText>
              )}
              <Button
                title={m('mineral.account.signIn')}
                onPress={() => go('login')}
              />
            </>
          ) : (
            <>
              {mode !== 'recovery' && (
                <Field
                  label={m('mineral.account.email')}
                  testID="auth-email"
                  value={email}
                  onChangeText={(value) => {
                    setEmail(value);
                    setError('');
                  }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  autoComplete="email"
                  textContentType="emailAddress"
                  returnKeyType={mode === 'forgot' ? 'go' : 'next'}
                  onSubmitEditing={() =>
                    mode === 'forgot'
                      ? void submit()
                      : passwordRef.current?.focus()
                  }
                  placeholder={m('mineral.account.emailPlaceholder')}
                  editable={!busy}
                />
              )}
              {mode !== 'forgot' && (
                <View style={{ gap: spacing.xs }}>
                  <Label muted>{m('mineral.account.password')}</Label>
                  <View
                    testID="auth-password-container"
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      backgroundColor: c.surface,
                      borderColor: inputBorderColor(c, passwordFocused),
                      borderWidth: 1,
                      borderRadius: 14,
                      minHeight: 48,
                      paddingRight: 2,
                    }}
                  >
                    <TextInput
                      ref={passwordRef}
                      accessibilityLabel={m('mineral.account.password')}
                      testID="auth-password"
                      value={password}
                      onChangeText={(v) => {
                        setPassword(v);
                        setError('');
                      }}
                      onFocus={() => setPasswordFocused(true)}
                      onBlur={() => setPasswordFocused(false)}
                      secureTextEntry={!visible}
                      autoCapitalize="none"
                      autoCorrect={false}
                      textContentType={
                        mode === 'login' ? 'password' : 'newPassword'
                      }
                      autoComplete={
                        mode === 'login' ? 'current-password' : 'new-password'
                      }
                      style={{
                        flex: 1,
                        color: c.text,
                        fontSize: 16,
                        minHeight: 48,
                        paddingHorizontal: spacing.md,
                        fontFamily: fontFace(500),
                      }}
                      editable={!busy}
                      returnKeyType="go"
                      onSubmitEditing={() => void submit()}
                    />
                    <CircleAction
                      testID="auth-password-toggle"
                      icon="eye"
                      primary={visible}
                      selected={visible}
                      disabled={busy}
                      label={m(
                        visible
                          ? 'mineral.account.hide'
                          : 'mineral.account.show',
                      )}
                      onPress={() => setVisible(!visible)}
                    />
                  </View>
                  {mode !== 'login' && (
                    <AppText style={{ fontSize: 13, color: c.muted }}>
                      {m('mineral.account.short')}
                    </AppText>
                  )}
                </View>
              )}
              {mode === 'login' && (
                <View style={{ alignItems: 'flex-end', marginTop: -12 }}>
                  <TextAction
                    text={m('mineral.account.forgot')}
                    disabled={busy}
                    onPress={() => go('forgot')}
                    testID="auth-forgot"
                  />
                </View>
              )}
              {(error || (mode === 'recovery' && !code)) && (
                <AppText
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                  style={{ color: c.danger, fontSize: 14 }}
                >
                  {error || m('mineral.account.expired')}
                </AppText>
              )}
              {mode === 'recovery' && !code ? (
                <Button
                  title={m('mineral.account.retry')}
                  onPress={() => go('forgot')}
                />
              ) : (
                <Button
                  testID="auth-submit"
                  title={
                    busy
                      ? m('mineral.account.waiting')
                      : mode === 'login'
                        ? m('mineral.account.signIn')
                        : mode === 'register'
                          ? m('mineral.account.signUp')
                          : mode === 'forgot'
                            ? m('mineral.account.reset')
                            : m('mineral.account.save')
                  }
                  disabled={busy}
                  onPress={() => void submit()}
                />
              )}
              <TextAction
                text={m(
                  mode === 'login'
                    ? 'mineral.account.register'
                    : 'mineral.account.signIn',
                )}
                disabled={busy}
                onPress={() => go(mode === 'login' ? 'register' : 'login')}
              />
            </>
          )}
          <View style={{ marginTop: 'auto' }}>
            <TextAction
              text={m('mineral.account.guest')}
              disabled={busy}
              onPress={() => void guest()}
              testID="auth-guest"
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export default function AccountRoute() {
  const { mode, code } = useLocalSearchParams<{
    mode: string;
    code?: string;
  }>();
  if (
    mode !== 'login' &&
    mode !== 'register' &&
    mode !== 'forgot' &&
    mode !== 'recovery'
  )
    return <Redirect href="/account/login" />;
  return <AccountForm key={mode} mode={mode} code={code} />;
}
