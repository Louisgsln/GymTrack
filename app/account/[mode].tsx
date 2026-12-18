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
import { useTranslation } from '../../src/i18n/useTranslation';
import {
  iconTile,
  inset,
  panel,
  selectedSurface,
} from '../../src/theme/surfaces';
import { useTheme } from '../../src/theme/useTheme';
import { radius } from '../../src/theme/radius';
import { palettes } from '../../src/theme/colors';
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

const heroFadeXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" preserveAspectRatio="none">
  <defs>
    <linearGradient id="scrim" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#061A2A" stop-opacity="0.16"/>
      <stop offset="55%" stop-color="#061A2A" stop-opacity="0.52"/>
      <stop offset="100%" stop-color="#061A2A" stop-opacity="0.92"/>
    </linearGradient>
  </defs>
  <rect width="400" height="200" fill="url(#scrim)"/>
</svg>`;

function passwordScore(value: string): {
  level: 0 | 1 | 2 | 3;
  label: 'weak' | 'ok' | 'strong';
} {
  if (!value) return { level: 0, label: 'weak' };
  const hasLen =
    value.length >= MIN_PASSWORD_LENGTH && value.length <= MAX_PASSWORD_LENGTH;
  if (!hasLen) return { level: 1, label: 'weak' };
  const hasUpper = /[A-Z]/.test(value);
  const hasDigit = /\d/.test(value);
  const hasSymbol = /[^A-Za-z0-9]/.test(value);
  const variety = Number(hasUpper) + Number(hasDigit) + Number(hasSymbol);
  if (value.length >= 12 && variety >= 2) return { level: 3, label: 'strong' };
  if (variety >= 1) return { level: 2, label: 'ok' };
  return { level: 2, label: 'ok' };
}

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
          await authSync.auth.signUpWithEmail(email, password, deviceOnly);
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
  const strength = passwordScore(password);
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
    mode === 'register' ? 'run' : mode === 'login' ? 'strength' : 'lake';
  const storageBadge = local
    ? locale === 'fr'
      ? 'Appareil'
      : 'Device'
    : 'Cloud';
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
            <View
              style={[
                styles.storageChip,
                local ? inset(c) : selectedSurface(c),
              ]}
            >
              <Icon
                name={local ? 'layers' : 'globe'}
                size={12}
                color={local ? c.muted : c.accent}
              />
              <AppText
                style={[
                  styles.storageChipText,
                  { color: local ? c.muted : c.accent },
                ]}
              >
                {storageBadge}
              </AppText>
            </View>
          </View>

          <View style={[styles.content, { gap: compact ? 14 : 18 }]}>
            {/* Cinematic Hero Banner */}
            {!done ? (
              <View
                style={[
                  styles.heroBanner,
                  panel(palettes.dark),
                  { height: compact ? 148 : 176 },
                ]}
              >
                <BrandPhoto
                  scene={scene}
                  width="100%"
                  style={styles.heroPhoto}
                />
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <SvgXml
                    xml={heroFadeXml}
                    width="100%"
                    height="100%"
                    accessible={false}
                  />
                </View>
                <View style={styles.heroOverlay}>
                  <View style={styles.heroEyebrow}>
                    <Icon
                      name={
                        mode === 'register'
                          ? 'user-plus'
                          : mode === 'login'
                            ? 'zap'
                            : 'lock'
                      }
                      size={12}
                      color={palettes.dark.accent}
                    />
                    <AppText style={styles.heroEyebrowText}>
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
                      compact && { fontSize: 27, lineHeight: 31 },
                    ]}
                  >
                    {m(MODE_TITLE_KEYS[mode])}
                  </AppText>
                  <AppText
                    testID={
                      local && credentials ? 'auth-device-note' : undefined
                    }
                    numberOfLines={2}
                    style={styles.heroHint}
                  >
                    {m(hint)}
                  </AppText>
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
                {/* Segmented Login / Register switcher */}
                {credentials && (
                  <View style={[panel(c), styles.segmentBar]}>
                    {(
                      [
                        {
                          key: 'login' as const,
                          label: m('mineral.account.login'),
                        },
                        {
                          key: 'register' as const,
                          label: m('mineral.account.register'),
                        },
                      ] as const
                    ).map((item) => {
                      const active = mode === item.key;
                      return (
                        <Pressable
                          key={item.key}
                          accessibilityRole="tab"
                          accessibilityState={{
                            selected: active,
                            disabled: busy,
                          }}
                          disabled={busy}
                          onPress={() => {
                            if (!active) go(item.key);
                          }}
                          style={({ pressed }) => [
                            styles.segmentItem,
                            active && selectedSurface(c),
                            { opacity: pressed ? 0.78 : 1 },
                          ]}
                        >
                          <AppText
                            numberOfLines={1}
                            style={[
                              styles.segmentText,
                              { color: active ? c.accent : c.muted },
                            ]}
                          >
                            {item.label}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                )}

                {/* Form card */}
                <View
                  style={[
                    panel(c),
                    styles.form,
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
                          <View style={styles.help}>
                            {lengthOK ? (
                              <Icon name="check" size={14} color={c.success} />
                            ) : (
                              <View
                                style={[
                                  styles.helpDot,
                                  { borderColor: c.muted },
                                ]}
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
                    disabled={busy}
                    onPress={() =>
                      resetExpired ? go('forgot') : void submit()
                    }
                  />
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
                        inset(c),
                        { opacity: busy ? 0.45 : pressed ? 0.72 : 1 },
                      ]}
                    >
                      <Icon
                        name={deviceOnly ? 'globe' : 'layers'}
                        size={15}
                        color={c.muted}
                      />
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
    paddingHorizontal: 18,
    paddingVertical: 12,
    gap: 14,
  },
  compact: { paddingHorizontal: 14, paddingVertical: 8 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  storageChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
  },
  storageChipText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingTop: 4,
    paddingBottom: 20,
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
    padding: 18,
    gap: 5,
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
    fontSize: 32,
    lineHeight: 36,
    letterSpacing: -1.3,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  heroHint: {
    fontSize: 14,
    lineHeight: 19,
    color: '#D8EEF5',
    maxWidth: 340,
  },
  segmentBar: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: radius.pill,
  },
  segmentItem: {
    flex: 1,
    minHeight: 42,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '700',
  },
  form: {
    gap: 16,
    padding: 20,
    boxShadow: '0 10px 30px rgba(0, 9, 20, 0.22)',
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
  strengthBlock: { gap: 6, paddingTop: 2 },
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
  help: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 2 },
  helpDot: {
    width: 10,
    height: 10,
    borderWidth: 1.4,
    borderRadius: 5,
  },
  caption: { fontSize: 12, fontWeight: '600', lineHeight: 17, flexShrink: 1 },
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
  links: { gap: 8, paddingTop: 2 },
  switchLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    columnGap: 6,
  },
  switchLabel: { fontSize: 14, letterSpacing: -0.15 },
  linkButton: { minHeight: 44, justifyContent: 'center' },
  link: { fontSize: 14, fontWeight: '700', letterSpacing: -0.2 },
  switchStorage: {
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 7,
    minHeight: 42,
    alignItems: 'center',
    paddingHorizontal: 16,
    borderRadius: radius.pill,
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
