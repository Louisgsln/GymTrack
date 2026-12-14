import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../../src/components/AppText';
import { PlateStack, StudioLight } from '../../src/components/PlateArt';
import { BrandWordmark } from '../../src/components/WorkoutHero';
import { Icon } from '../../src/components/Icon';
import { EntryButton, EntryInput } from '../../src/components/EntryDesign';
import { useAppSession, useServices } from '../../src/providers/AppProvider';
import { usePreferences } from '../../src/store/preferences';
import { tMineral, type MineralCopyKey } from '../../src/i18n/mineralCopy';
import { useTranslation } from '../../src/i18n/useTranslation';
import { useTheme } from '../../src/theme/useTheme';
import { createDeviceAuthTransport } from '../../src/providers/deviceAuth';
import { createExpoSecureSessionStore } from '../../src/providers/supabaseAuth';
import {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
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
function AccountForm({
  mode,
  code,
  initialDeviceOnly = false,
}: {
  mode: Mode;
  code?: string;
  initialDeviceOnly?: boolean;
}) {
  const c = useTheme(),
    t = useTranslation(),
    locale = usePreferences((s) => s.locale),
    m = (key: MineralCopyKey) => tMineral(locale, key),
    { authSync } = useServices(),
    { reloadAccount } = useAppSession();
  const cloud = authSync.isCloudConfigured();
  const [deviceOnly, setDeviceOnly] = useState(initialDeviceOnly);
  const { width, height, fontScale } = useWindowDimensions();
  const compact = width < 360 || height < 710 || fontScale > 1.25;
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [visible, setVisible] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [done, setDone] = useState<'confirm' | 'sent' | 'changed' | null>(null);
  const lock = useRef(false),
    passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const go = (next: Mode) =>
    router.replace({
      pathname: '/account/[mode]',
      params:
        deviceOnly && (next === 'login' || next === 'register')
          ? { mode: next, storage: 'device' }
          : { mode: next },
    });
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
        if (mode === 'register') {
          if (cloud && deviceOnly) {
            const localTransport = createDeviceAuthTransport(
              createExpoSecureSessionStore(),
            );
            await localTransport.signUpWithEmail(email, password);
            await authSync.auth.signInWithEmail(email, password, true);
          } else {
            await authSync.auth.signUpWithEmail(email, password);
          }
        } else {
          await authSync.auth.signInWithEmail(email, password, deviceOnly);
        }
        await reloadAccount();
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

  const local = !cloud || deviceOnly;
  const lengthOK =
    password.length >= MIN_PASSWORD_LENGTH &&
    password.length <= MAX_PASSWORD_LENGTH;
  const credentials = mode === 'login' || mode === 'register';
  const resetExpired = mode === 'recovery' && !code;
  const hint =
    done === 'confirm'
      ? 'mineral.account.confirmHint'
      : done === 'sent'
        ? 'mineral.account.sentHint'
        : done === 'changed'
          ? 'mineral.account.changedHint'
          : mode === 'forgot'
            ? 'mineral.account.forgotHint'
            : mode === 'recovery'
              ? 'mineral.account.recoveryHint'
              : local
                ? 'mineral.account.deviceNote'
                : mode === 'login'
                  ? 'mineral.account.loginHint'
                  : 'mineral.account.registerHint';
  const action = resetExpired
    ? 'mineral.account.retry'
    : mode === 'login'
      ? 'mineral.account.signIn'
      : mode === 'register'
        ? 'mineral.account.signUp'
        : mode === 'forgot'
          ? 'mineral.account.reset'
          : 'mineral.account.save';
  const switchTitle = m(
    mode === 'login' ? 'mineral.account.register' : 'mineral.account.signIn',
  );
  const stacked = width / fontScale < 378 || !!done || !credentials;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      <StudioLight height={495} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.page, compact && styles.compact]}
        >
          <View style={styles.top}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={m('mineral.common.back')}
              disabled={busy}
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace('/welcome')
              }
              style={({ pressed }) => [
                styles.circle,
                { backgroundColor: c.surface, opacity: pressed ? 0.65 : 1 },
              ]}
            >
              <Icon name="arrow-left" color={c.text} size={22} />
            </Pressable>
            <BrandWordmark />
            <View style={{ width: 44 }} />
          </View>
          <View style={[styles.content, { gap: compact ? 16 : 24 }]}>
            <View style={[styles.intro, stacked && styles.stacked]}>
              <View style={[styles.copy, !stacked && { flex: 1 }]}>
                <AppText
                  accessibilityRole="header"
                  accessibilityLiveRegion="polite"
                  testID={
                    mode === 'forgot' ? 'auth-forgot-screen' : 'auth-' + mode
                  }
                  style={[
                    styles.title,
                    { color: c.text },
                    compact && { fontSize: 30, lineHeight: 35 },
                    stacked && { textAlign: 'center' },
                  ]}
                >
                  {m(done ? DONE_TITLE_KEYS[done] : MODE_TITLE_KEYS[mode])}
                </AppText>
                <AppText
                  testID={
                    local && credentials && !done
                      ? 'auth-device-note'
                      : undefined
                  }
                  style={[
                    styles.hint,
                    { color: c.muted },
                    stacked && { textAlign: 'center' },
                  ]}
                >
                  {m(hint)}
                </AppText>
              </View>
              <PlateStack
                pose={
                  mode === 'register'
                    ? 'progress'
                    : mode === 'login'
                      ? 'plates'
                      : 'stack'
                }
                width={stacked ? (compact ? 100 : 138) : '42%'}
                maxWidth={186}
              />
            </View>
            {done ? (
              <View style={styles.stack}>
                {done !== 'changed' && (
                  <View
                    style={[styles.address, { backgroundColor: c.surface }]}
                  >
                    <Icon name="mail" color={c.accent} size={18} />
                    <AppText style={[styles.addressText, { color: c.text }]}>
                      {email.trim()}
                    </AppText>
                  </View>
                )}
                <EntryButton
                  title={m('mineral.account.signIn')}
                  onPress={() => go('login')}
                />
              </View>
            ) : (
              <>
                <View
                  style={[
                    styles.form,
                    {
                      backgroundColor: c.surface + 'EC',
                      borderColor: c.surface,
                    },
                    compact && { padding: 16 },
                  ]}
                >
                  {mode !== 'recovery' && (
                    <EntryInput
                      icon="mail"
                      label={m('mineral.account.email')}
                      inputID="auth-email"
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
                  {mode !== 'forgot' && !resetExpired && (
                    <View style={{ gap: 6 }}>
                      <EntryInput
                        label={m('mineral.account.password')}
                        icon="lock"
                        inputID="auth-password"
                        containerID="auth-password-container"
                        inputRef={passwordRef}
                        secureTextEntry={!visible}
                        autoCapitalize="none"
                        autoCorrect={false}
                        textContentType={
                          mode === 'login' ? 'password' : 'newPassword'
                        }
                        autoComplete={
                          mode === 'login' ? 'current-password' : 'new-password'
                        }
                        placeholder="••••••••"
                        value={password}
                        editable={!busy}
                        returnKeyType="go"
                        onSubmitEditing={() => void submit()}
                        onChangeText={(value) => {
                          setPassword(value);
                          setError('');
                        }}
                        trailing={
                          <Pressable
                            testID="auth-password-toggle"
                            accessibilityRole="button"
                            accessibilityLabel={m(
                              visible
                                ? 'mineral.account.hide'
                                : 'mineral.account.show',
                            )}
                            accessibilityState={{
                              disabled: busy,
                              selected: visible,
                            }}
                            disabled={busy}
                            onPress={() => setVisible(!visible)}
                            style={({ pressed }) => [
                              styles.circle,
                              { opacity: pressed ? 0.55 : 1 },
                            ]}
                          >
                            <Icon
                              name={visible ? 'eye-off' : 'eye'}
                              color={visible ? c.accent : c.muted}
                              size={20}
                            />
                          </Pressable>
                        }
                      />
                      {mode !== 'login' && (
                        <View style={styles.help}>
                          {lengthOK ? (
                            <Icon name="check" size={16} color={c.success} />
                          ) : (
                            <View
                              style={{
                                width: 11,
                                height: 11,
                                borderWidth: 1.2,
                                borderRadius: 6,
                                borderColor: c.muted,
                              }}
                            />
                          )}
                          <AppText
                            style={[
                              styles.caption,
                              {
                                color: lengthOK ? c.success : c.muted,
                              },
                            ]}
                          >
                            {m('mineral.account.passwordHint')}
                          </AppText>
                        </View>
                      )}
                      {mode === 'login' && cloud && !deviceOnly && (
                        <Pressable
                          testID="auth-forgot"
                          accessibilityRole="button"
                          disabled={busy}
                          onPress={() => go('forgot')}
                          style={({ pressed }) => [
                            styles.forgot,
                            { opacity: pressed ? 0.65 : 1 },
                          ]}
                        >
                          <AppText
                            style={[
                              styles.link,
                              { color: c.accent, fontSize: 14 },
                            ]}
                          >
                            {m('mineral.account.forgot')}
                          </AppText>
                        </Pressable>
                      )}
                    </View>
                  )}
                  {(!!error || resetExpired) && (
                    <AppText
                      accessibilityRole="alert"
                      accessibilityLiveRegion="polite"
                      style={{ color: c.danger, fontSize: 14, lineHeight: 20 }}
                    >
                      {error || m('mineral.account.expired')}
                    </AppText>
                  )}
                  <EntryButton
                    testID={resetExpired ? undefined : 'auth-submit'}
                    title={busy ? m('mineral.account.waiting') : m(action)}
                    disabled={busy}
                    onPress={() =>
                      resetExpired ? go('forgot') : void submit()
                    }
                  />
                </View>
                <View style={styles.links}>
                  <View style={styles.switchLine}>
                    {credentials && (
                      <AppText style={[styles.switchLabel, { color: c.muted }]}>
                        {m(
                          mode === 'login'
                            ? 'mineral.account.newHere'
                            : 'mineral.account.alreadyHere',
                        )}
                      </AppText>
                    )}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={switchTitle}
                      testID="auth-switch-mode"
                      accessibilityState={{ disabled: busy }}
                      disabled={busy}
                      onPress={() =>
                        go(mode === 'login' ? 'register' : 'login')
                      }
                      style={({ pressed }) => [
                        styles.linkButton,
                        { opacity: busy ? 0.45 : pressed ? 0.65 : 1 },
                      ]}
                    >
                      <AppText style={[styles.link, { color: c.accent }]}>
                        {switchTitle}
                      </AppText>
                    </Pressable>
                  </View>
                  {cloud && credentials && (
                    <Pressable
                      testID="auth-switch-storage"
                      accessibilityRole="button"
                      accessibilityLabel={
                        deviceOnly
                          ? m('mineral.account.useCloud')
                          : t('continueOnDevice')
                      }
                      accessibilityState={{
                        disabled: busy,
                        selected: deviceOnly,
                      }}
                      disabled={busy}
                      onPress={() => {
                        setPassword('');
                        setError('');
                        setVisible(false);
                        setDeviceOnly(!deviceOnly);
                      }}
                      style={({ pressed }) => [
                        styles.switchStorage,
                        { opacity: busy ? 0.45 : pressed ? 0.65 : 1 },
                      ]}
                    >
                      <Icon name="layers" size={15} color={c.muted} />
                      <AppText style={[styles.caption, { color: c.muted }]}>
                        {deviceOnly
                          ? m('mineral.account.useCloud')
                          : t('continueOnDevice')}
                      </AppText>
                    </Pressable>
                  )}
                </View>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: {
    width: '100%',
    maxWidth: 510,
    alignSelf: 'center',
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  compact: { paddingHorizontal: 14, paddingVertical: 8 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingTop: 14,
    paddingBottom: 24,
  },
  intro: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stacked: { flexDirection: 'column-reverse' },
  copy: { gap: 10 },
  title: {
    fontSize: 36,
    fontWeight: '800',
    lineHeight: 42,
    letterSpacing: -1.45,
  },
  hint: {
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: -0.2,
    maxWidth: 320,
  },
  stack: { gap: 18 },
  form: {
    gap: 18,
    padding: 20,
    borderRadius: 28,
    borderWidth: 1,
    boxShadow: '0 9px 28px rgba(13, 57, 141, 0.075)',
  },
  address: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    padding: 18,
    justifyContent: 'center',
    borderRadius: 18,
  },
  addressText: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  help: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 2 },
  caption: { fontSize: 13, fontWeight: '600', lineHeight: 18, flexShrink: 1 },
  forgot: {
    alignSelf: 'flex-end',
    minHeight: 44,
    justifyContent: 'center',
    marginTop: -6,
    marginBottom: -9,
  },
  links: { gap: 2, marginTop: -10 },
  switchLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    columnGap: 5,
  },
  switchLabel: { fontSize: 15, letterSpacing: -0.2 },
  linkButton: { minHeight: 44, justifyContent: 'center' },
  link: { fontSize: 15, fontWeight: '700', letterSpacing: -0.25 },
  switchStorage: {
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 7,
    minHeight: 44,
    alignItems: 'center',
    paddingHorizontal: 4,
  },
});
export default function AccountRoute() {
  const { mode, code, storage } = useLocalSearchParams<{
    mode: string;
    code?: string;
    storage?: string;
  }>();
  const { authSync } = useServices();
  if (
    (mode === 'forgot' || mode === 'recovery') &&
    !authSync.isCloudConfigured()
  )
    return <Redirect href="/account/login" />;
  if (
    mode !== 'login' &&
    mode !== 'register' &&
    mode !== 'forgot' &&
    mode !== 'recovery'
  )
    return <Redirect href="/account/login" />;
  return (
    <AccountForm
      key={`${mode}:${storage ?? ''}`}
      mode={mode}
      code={code}
      initialDeviceOnly={storage === 'device'}
    />
  );
}
