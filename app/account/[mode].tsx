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
import { SvgXml } from 'react-native-svg';
import { AppText } from '../../src/components/AppText';
import { BrandPhoto, StudioLight } from '../../src/components/BrandArt';
import { BrandWordmark } from '../../src/components/WorkoutHero';
import { Icon } from '../../src/components/Icon';
import { EntryButton, EntryInput } from '../../src/components/EntryDesign';
import { useAppSession, useServices } from '../../src/providers/AppProvider';
import { usePreferences } from '../../src/store/preferences';
import { tMineral, type MineralCopyKey } from '../../src/i18n/mineralCopy';
import { iconTile, inset, panel } from '../../src/theme/surfaces';
import { useTheme } from '../../src/theme/useTheme';
import { radius } from '../../src/theme/radius';
import { palettes } from '../../src/theme/colors';
import {
  checkPasswordRequirements,
  validateEmail,
  validatePasswordStrength,
} from '../../src/services/auth';
import {
  finishRecovery,
  sendRecovery,
} from '../../src/features/auth/passwordRecovery';
import { startSupabaseOAuthSignIn } from '../../src/features/auth/socialOAuth';
import type { OAuthProviderKind } from '../../src/providers/supabaseAuth';
import { softShadow } from '../../src/theme/shadows';
import { DomainError } from '../../src/utils/errors';

const appleLogoXml = (fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${fill}" d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z"/></svg>`;

const googleLogoXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"/><path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"/><path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>`;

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

const darkHeroFadeXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" preserveAspectRatio="none">
  <defs>
    <linearGradient id="scrim" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#061A2A" stop-opacity="0.16"/>
      <stop offset="55%" stop-color="#061A2A" stop-opacity="0.54"/>
      <stop offset="100%" stop-color="#061A2A" stop-opacity="0.94"/>
    </linearGradient>
  </defs>
  <rect width="400" height="200" fill="url(#scrim)"/>
</svg>`;

const lightHeroFadeXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" preserveAspectRatio="none">
  <defs>
    <linearGradient id="scrimFrost" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#E8FBFF" stop-opacity="0.10"/>
      <stop offset="52%" stop-color="#E8FBFF" stop-opacity="0.62"/>
      <stop offset="100%" stop-color="#E8FBFF" stop-opacity="0.96"/>
    </linearGradient>
  </defs>
  <rect width="400" height="200" fill="url(#scrimFrost)"/>
</svg>`;

function passwordScore(value: string): {
  level: 0 | 1 | 2 | 3;
  label: 'weak' | 'ok' | 'strong';
} {
  if (!value) return { level: 0, label: 'weak' };
  const req = checkPasswordRequirements(value);
  const metCount =
    Number(req.length) +
    Number(req.uppercase) +
    Number(req.digit) +
    Number(req.special);
  if (metCount === 4) return { level: 3, label: 'strong' };
  if (metCount >= 2) return { level: 2, label: 'ok' };
  return { level: 1, label: 'weak' };
}

function AccountForm({ mode, code }: { mode: Mode; code?: string }) {
  const c = useTheme(),
    dark = c === palettes.dark,
    locale = usePreferences((s) => s.locale),
    m = (key: MineralCopyKey) => tMineral(locale, key),
    { authSync } = useServices(),
    { reloadAccount } = useAppSession();
  const cloud = authSync.isCloudConfigured();
  const { width, height, fontScale } = useWindowDimensions();
  const compact = width < 360 || height < 710 || fontScale > 1.25;
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [visible, setVisible] = useState(false),
    [busy, setBusy] = useState(false),
    [oauthBusy, setOauthBusy] = useState<OAuthProviderKind | null>(null),
    [error, setError] = useState(''),
    [done, setDone] = useState<'confirm' | 'sent' | 'changed' | null>(null);
  const lock = useRef(false),
    passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const anyBusy = busy || oauthBusy !== null;

  async function submitOAuth(provider: OAuthProviderKind) {
    if (lock.current) return;
    setError('');
    lock.current = true;
    setOauthBusy(provider);
    try {
      const session = await startSupabaseOAuthSignIn(provider);
      if (!session) return;
      await authSync.auth.acceptOAuthSession(session);
      await reloadAccount();
    } catch (e) {
      const reason = e instanceof DomainError ? e.code : 'AUTH_UNAVAILABLE';
      if (reason === 'AUTH_PROVIDER_UNSUPPORTED') {
        const label = provider === 'APPLE' ? 'Apple' : 'Google';
        setError(
          m('mineral.account.oauthNotConfigured').replace('{provider}', label),
        );
      } else {
        setError(m('mineral.account.unavailable'));
      }
    } finally {
      lock.current = false;
      setOauthBusy(null);
    }
  }

  const go = (next: Mode) =>
    router.replace({
      pathname: '/account/[mode]',
      params: { mode: next },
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
          await authSync.auth.signUpWithEmail(email, password, false);
        } else {
          await authSync.auth.signInWithEmail(email, password, false);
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

  const local = !cloud;
  const req = checkPasswordRequirements(password);
  const strength = passwordScore(password);
  const passwordChecklist = [
    { key: 'length', met: req.length, label: m('mineral.account.reqLength') },
    { key: 'upper', met: req.uppercase, label: m('mineral.account.reqUpper') },
    { key: 'digit', met: req.digit, label: m('mineral.account.reqDigit') },
    {
      key: 'special',
      met: req.special,
      label: m('mineral.account.reqSpecial'),
    },
  ] as const;
  const strengthColor =
    strength.level === 3
      ? c.success
      : strength.level === 2
        ? c.accent
        : strength.level === 1
          ? c.warning
          : c.border;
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
  const scene =
    mode === 'register' ? 'summit' : mode === 'login' ? 'lake' : 'security';
  const eyebrowText =
    mode === 'login'
      ? locale === 'fr'
        ? 'Bon retour'
        : 'Welcome back'
      : mode === 'register'
        ? locale === 'fr'
          ? 'Nouveau départ'
          : 'Get started'
        : locale === 'fr'
          ? 'Sécurité'
          : 'Security';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      <StudioLight height={480} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          bounces={false}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.page, compact && styles.compact]}
        >
          {/* Top navigation bar */}
          <View style={styles.top}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={m('mineral.common.back')}
              disabled={busy}
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace('/welcome')
              }
              style={({ pressed }) => [
                iconTile(c, 44),
                { borderRadius: 14, opacity: pressed ? 0.65 : 1 },
              ]}
            >
              <Icon name="arrow-left" color={c.text} size={20} />
            </Pressable>
            <BrandWordmark />
            <View style={styles.topSpacer} />
          </View>

          <View style={[styles.content, { gap: compact ? 10 : 12 }]}>
            {/* Cinematic Hero Banner */}
            {!done ? (
              <View
                style={[
                  styles.heroBanner,
                  panel(c),
                  { height: compact ? 104 : 118 },
                ]}
              >
                <BrandPhoto
                  scene={scene}
                  width="100%"
                  style={styles.heroPhoto}
                />
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <SvgXml
                    xml={dark ? darkHeroFadeXml : lightHeroFadeXml}
                    width="100%"
                    height="100%"
                    accessible={false}
                  />
                </View>
                <View style={styles.heroOverlay}>
                  <View
                    style={[
                      styles.heroEyebrow,
                      {
                        backgroundColor: dark
                          ? 'rgba(18, 73, 94, 0.78)'
                          : 'rgba(255, 255, 255, 0.86)',
                        borderColor: dark
                          ? 'rgba(112, 232, 255, 0.3)'
                          : 'rgba(0, 104, 158, 0.22)',
                      },
                    ]}
                  >
                    <Icon
                      name={
                        mode === 'register'
                          ? 'user-plus'
                          : mode === 'login'
                            ? 'zap'
                            : 'lock'
                      }
                      size={12}
                      color={c.accent}
                    />
                    <AppText
                      style={[styles.heroEyebrowText, { color: c.accent }]}
                    >
                      {eyebrowText}
                    </AppText>
                  </View>
                  <AppText
                    accessibilityRole="header"
                    accessibilityLiveRegion="polite"
                    testID={
                      mode === 'forgot' ? 'auth-forgot-screen' : 'auth-' + mode
                    }
                    style={[
                      styles.heroTitle,
                      { color: dark ? '#FFFFFF' : c.text },
                      compact && { fontSize: 25, lineHeight: 29 },
                    ]}
                  >
                    {m(MODE_TITLE_KEYS[mode])}
                  </AppText>
                  {!compact && (
                    <AppText
                      testID={
                        local && credentials ? 'auth-device-note' : undefined
                      }
                      numberOfLines={1}
                      style={[
                        styles.heroHint,
                        { color: dark ? '#D8EEF5' : c.muted },
                      ]}
                    >
                      {m(hint)}
                    </AppText>
                  )}
                </View>
              </View>
            ) : (
              <View style={[panel(c), styles.doneCard]}>
                <View
                  style={[
                    iconTile(c, 64),
                    {
                      borderRadius: 20,
                      backgroundColor:
                        done === 'changed' ? c.selected : c.iconSurface,
                      borderColor: done === 'changed' ? c.success : c.accent,
                    },
                  ]}
                >
                  <Icon
                    name={done === 'changed' ? 'check' : 'mail'}
                    size={28}
                    color={done === 'changed' ? c.success : c.accent}
                  />
                </View>
                <AppText
                  accessibilityRole="header"
                  accessibilityLiveRegion="polite"
                  testID={
                    mode === 'forgot' ? 'auth-forgot-screen' : 'auth-' + mode
                  }
                  style={[styles.doneTitle, { color: c.text }]}
                >
                  {m(DONE_TITLE_KEYS[done])}
                </AppText>
                <AppText style={[styles.doneHint, { color: c.muted }]}>
                  {m(hint)}
                </AppText>
                {done !== 'changed' && email.trim().length > 0 && (
                  <View style={[styles.address, inset(c)]}>
                    <Icon name="mail" color={c.accent} size={17} />
                    <AppText style={[styles.addressText, { color: c.text }]}>
                      {email.trim()}
                    </AppText>
                  </View>
                )}
                <View style={{ width: '100%', paddingTop: 4 }}>
                  <EntryButton
                    title={m('mineral.account.signIn')}
                    onPress={() => go('login')}
                  />
                </View>
              </View>
            )}

            {!done && (
              <>
                {/* Form card */}
                <View
                  style={[
                    panel(c),
                    styles.form,
                    {
                      boxShadow: dark
                        ? '0 10px 30px rgba(0, 9, 20, 0.28)'
                        : '0 10px 28px rgba(6, 70, 99, 0.10)',
                    },
                    compact && { padding: 16, gap: 14 },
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
                    <View style={{ gap: 8 }}>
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
                              styles.eyeButton,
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
                        <View style={styles.strengthBlock}>
                          <View style={styles.strengthTrack}>
                            {[1, 2, 3].map((step) => (
                              <View
                                key={step}
                                style={[
                                  styles.strengthBar,
                                  {
                                    backgroundColor:
                                      password.length > 0 &&
                                      strength.level >= step
                                        ? strengthColor
                                        : c.border,
                                  },
                                ]}
                              />
                            ))}
                          </View>
                          <View style={styles.reqGrid}>
                            {passwordChecklist.map((item) => (
                              <View
                                key={item.key}
                                testID={`auth-pw-req-${item.key}`}
                                accessibilityState={{ checked: item.met }}
                                style={[
                                  styles.reqChip,
                                  {
                                    backgroundColor: item.met
                                      ? `${c.success}1A`
                                      : c.raised,
                                    borderColor: item.met
                                      ? `${c.success}55`
                                      : c.border,
                                  },
                                ]}
                              >
                                {item.met ? (
                                  <Icon
                                    name="check"
                                    size={12}
                                    color={c.success}
                                  />
                                ) : (
                                  <View
                                    style={[
                                      styles.helpDot,
                                      { borderColor: c.muted },
                                    ]}
                                  />
                                )}
                                <AppText
                                  numberOfLines={1}
                                  adjustsFontSizeToFit
                                  style={[
                                    styles.caption,
                                    {
                                      color: item.met ? c.success : c.muted,
                                    },
                                  ]}
                                >
                                  {item.label}
                                </AppText>
                              </View>
                            ))}
                          </View>
                        </View>
                      )}

                      {mode === 'login' && cloud && (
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
                              { color: c.accent, fontSize: 13 },
                            ]}
                          >
                            {m('mineral.account.forgot')}
                          </AppText>
                        </Pressable>
                      )}
                    </View>
                  )}

                  {(!!error || resetExpired) && (
                    <View
                      accessibilityRole="alert"
                      accessibilityLiveRegion="polite"
                      style={[
                        styles.errorBanner,
                        {
                          backgroundColor: c.raised,
                          borderColor: c.danger,
                        },
                      ]}
                    >
                      <Icon name="info" size={16} color={c.danger} />
                      <AppText style={[styles.errorText, { color: c.danger }]}>
                        {error || m('mineral.account.expired')}
                      </AppText>
                    </View>
                  )}

                  <EntryButton
                    testID={resetExpired ? undefined : 'auth-submit'}
                    title={busy ? m('mineral.account.waiting') : m(action)}
                    disabled={anyBusy}
                    onPress={() =>
                      resetExpired ? go('forgot') : void submit()
                    }
                  />

                  {credentials && cloud && (
                    <View style={styles.oauthBlock}>
                      <View style={styles.orRow}>
                        <View
                          style={[styles.orLine, { backgroundColor: c.border }]}
                        />
                        <AppText style={[styles.orText, { color: c.muted }]}>
                          {m('mineral.account.orDivider')}
                        </AppText>
                        <View
                          style={[styles.orLine, { backgroundColor: c.border }]}
                        />
                      </View>
                      <View style={styles.oauthRow}>
                        <Pressable
                          testID="auth-oauth-apple"
                          accessibilityRole="button"
                          accessibilityLabel={m('mineral.account.apple')}
                          accessibilityState={{
                            disabled: anyBusy,
                            busy: oauthBusy === 'APPLE',
                          }}
                          disabled={anyBusy}
                          onPress={() => void submitOAuth('APPLE')}
                          style={({ pressed }) => [
                            styles.oauthButton,
                            softShadow(c),
                            {
                              backgroundColor: dark ? '#FFFFFF' : '#061A2A',
                              borderColor: dark ? '#FFFFFF' : '#061A2A',
                              opacity: anyBusy ? 0.55 : pressed ? 0.84 : 1,
                              transform: [
                                { scale: pressed && !anyBusy ? 0.985 : 1 },
                              ],
                            },
                          ]}
                        >
                          <SvgXml
                            xml={appleLogoXml(dark ? '#061A2A' : '#FFFFFF')}
                            width={18}
                            height={18}
                            accessible={false}
                          />
                          <AppText
                            numberOfLines={1}
                            style={[
                              styles.oauthText,
                              { color: dark ? '#061A2A' : '#FFFFFF' },
                            ]}
                          >
                            {oauthBusy === 'APPLE' ? '…' : 'Apple'}
                          </AppText>
                        </Pressable>
                        <Pressable
                          testID="auth-oauth-google"
                          accessibilityRole="button"
                          accessibilityLabel={m('mineral.account.google')}
                          accessibilityState={{
                            disabled: anyBusy,
                            busy: oauthBusy === 'GOOGLE',
                          }}
                          disabled={anyBusy}
                          onPress={() => void submitOAuth('GOOGLE')}
                          style={({ pressed }) => [
                            styles.oauthButton,
                            softShadow(c),
                            {
                              backgroundColor: dark ? c.raised : '#FFFFFF',
                              borderColor: c.edge,
                              opacity: anyBusy ? 0.55 : pressed ? 0.84 : 1,
                              transform: [
                                { scale: pressed && !anyBusy ? 0.985 : 1 },
                              ],
                            },
                          ]}
                        >
                          <SvgXml
                            xml={googleLogoXml}
                            width={18}
                            height={18}
                            accessible={false}
                          />
                          <AppText
                            numberOfLines={1}
                            style={[styles.oauthText, { color: c.text }]}
                          >
                            {oauthBusy === 'GOOGLE' ? '…' : 'Google'}
                          </AppText>
                        </Pressable>
                      </View>
                    </View>
                  )}
                </View>

                {/* Footer links */}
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
    paddingHorizontal: 18,
    paddingVertical: 8,
    gap: 8,
  },
  compact: { paddingHorizontal: 14, paddingVertical: 6 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  topSpacer: {
    width: 44,
    height: 44,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingTop: 0,
    paddingBottom: 6,
  },
  heroBanner: {
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  heroPhoto: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
    aspectRatio: undefined,
    borderRadius: 0,
  },
  heroOverlay: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 3,
  },
  heroEyebrow: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(18, 73, 94, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(112, 232, 255, 0.3)',
    marginBottom: 2,
  },
  heroEyebrowText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: palettes.dark.accent,
    textTransform: 'uppercase',
  },
  heroTitle: {
    fontSize: 28,
    lineHeight: 32,
    letterSpacing: -1.1,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  heroHint: {
    fontSize: 13,
    lineHeight: 17,
    color: '#D8EEF5',
    maxWidth: 340,
  },
  form: {
    gap: 12,
    padding: 16,
  },
  doneCard: {
    padding: 24,
    alignItems: 'center',
    gap: 14,
  },
  doneTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '800',
    letterSpacing: -0.8,
    textAlign: 'center',
  },
  doneHint: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    maxWidth: 320,
  },
  address: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    justifyContent: 'center',
    width: '100%',
  },
  addressText: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  eyeButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  strengthBlock: { gap: 6, paddingTop: 1 },
  strengthTrack: {
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 2,
  },
  strengthBar: {
    flex: 1,
    height: 3,
    borderRadius: 2,
  },
  reqGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 5,
    columnGap: 6,
  },
  reqChip: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  helpDot: {
    width: 8,
    height: 8,
    borderWidth: 1.4,
    borderRadius: 4,
  },
  caption: { fontSize: 11, fontWeight: '700', lineHeight: 14, flexShrink: 1 },
  forgot: {
    alignSelf: 'flex-end',
    minHeight: 40,
    justifyContent: 'center',
    marginTop: -4,
    marginBottom: -6,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  links: { gap: 4, paddingTop: 2, paddingBottom: 10 },
  switchLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    columnGap: 6,
  },
  switchLabel: { fontSize: 14, lineHeight: 20, letterSpacing: -0.15 },
  linkButton: { minHeight: 44, justifyContent: 'center' },
  link: { fontSize: 14, fontWeight: '700', letterSpacing: -0.2 },
  oauthBlock: { gap: 8, paddingTop: 0 },
  oauthRow: {
    flexDirection: 'row',
    gap: 10,
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 0,
  },
  orLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  orText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  oauthButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  oauthText: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
});

export default function AccountRoute() {
  const { mode, code } = useLocalSearchParams<{
    mode: string;
    code?: string;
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
  return <AccountForm key={mode} mode={mode} code={code} />;
}
