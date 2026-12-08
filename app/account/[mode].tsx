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
import { Button, Field } from '../../src/components/ui';
import { useAppSession, useServices } from '../../src/providers/AppProvider';
import { usePreferences } from '../../src/store/preferences';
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
const copy = {
  fr: {
    login: 'Connexion',
    register: 'Créer un compte',
    forgot: 'Mot de passe oublié',
    recovery: 'Nouveau mot de passe',
    email: 'Adresse e-mail',
    password: 'Mot de passe',
    signIn: 'Me connecter',
    signUp: 'Créer mon compte',
    reset: 'Envoyer le lien',
    save: 'Enregistrer le mot de passe',
    back: 'Retour',
    show: 'Afficher le mot de passe',
    hide: 'Masquer le mot de passe',
    short: 'Utilisez au moins 8 caractères.',
    invalid: 'Saisissez une adresse e-mail valide.',
    empty: 'Saisissez votre mot de passe.',
    wrong: 'Vérifiez votre adresse e-mail et votre mot de passe.',
    used: 'Un compte utilise déjà cette adresse.',
    unavailable: 'Le service de compte est momentanément indisponible.',
    expired: 'Ce lien a expiré. Demandez un nouveau lien sur cet appareil.',
    confirm: 'Confirmez votre adresse',
    confirmHint: 'Ouvrez le message reçu à cette adresse, puis connectez-vous.',
    sent: 'Consultez votre messagerie',
    sentHint:
      'Si un compte existe, un lien vous permettra de choisir un nouveau mot de passe sur cet appareil.',
    changed: 'Mot de passe mis à jour',
    changedHint: 'Vous pouvez maintenant vous connecter.',
    guest: 'Continuer sans compte',
    waiting: 'Un instant…',
    forgotHint: 'Recevez un lien de réinitialisation par e-mail.',
    retry: 'Demander un nouveau lien',
  },
  en: {
    login: 'Sign in',
    register: 'Create an account',
    forgot: 'Forgot password',
    recovery: 'New password',
    email: 'Email address',
    password: 'Password',
    signIn: 'Sign in',
    signUp: 'Create my account',
    reset: 'Send reset link',
    save: 'Save password',
    back: 'Back',
    show: 'Show password',
    hide: 'Hide password',
    short: 'Use at least 8 characters.',
    invalid: 'Enter a valid email address.',
    empty: 'Enter your password.',
    wrong: 'Check your email and password.',
    used: 'An account already uses this email.',
    unavailable: 'The account service is temporarily unavailable.',
    expired: 'This link has expired. Request a new link on this device.',
    confirm: 'Confirm your email',
    confirmHint: 'Open the message sent to this address, then sign in.',
    sent: 'Check your inbox',
    sentHint:
      'If an account exists, use the link to choose a new password on this device.',
    changed: 'Password updated',
    changedHint: 'You can now sign in.',
    guest: 'Continue without an account',
    waiting: 'One moment…',
    forgotHint: 'Get a password reset link by email.',
    retry: 'Request a new link',
  },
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
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 44,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 6,
      }}
    >
      <AppText style={{ fontWeight: '600', color: c.accent, fontSize: 15 }}>
        {text}
      </AppText>
    </Pressable>
  );
}
function AccountForm({ mode, code }: { mode: Mode; code?: string }) {
  const c = useTheme(),
    l = copy[usePreferences((s) => s.locale)],
    { authSync } = useServices(),
    { enter, reloadAccount } = useAppSession();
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
      setError(l.unavailable);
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
        setError(l.invalid);
        return;
      }
    }
    if (mode === 'register' || mode === 'recovery') {
      try {
        validatePasswordStrength(password);
      } catch {
        setError(l.short);
        return;
      }
    }
    if (mode === 'login' && !password) {
      setError(l.empty);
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
            ? l.wrong
            : reason === 'AUTH_EMAIL_IN_USE'
              ? l.used
              : reason === 'AUTH_WEAK_PASSWORD'
                ? l.short
                : reason === 'AUTH_SESSION_EXPIRED'
                  ? l.expired
                  : l.unavailable,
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
              label={l.back}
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
              title={done ? l[done] : l[mode]}
              testID={mode === 'forgot' ? 'auth-forgot-screen' : 'auth-' + mode}
            />
            {done || mode === 'forgot' ? (
              <AppText style={{ color: c.muted, fontSize: 16, lineHeight: 24 }}>
                {done === 'confirm'
                  ? l.confirmHint
                  : done === 'sent'
                    ? l.sentHint
                    : done === 'changed'
                      ? l.changedHint
                      : l.forgotHint}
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
              <Button title={l.signIn} onPress={() => go('login')} />
            </>
          ) : (
            <>
              {mode !== 'recovery' && (
                <Field
                  label={l.email}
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
                  placeholder={
                    l === copy.fr ? 'nom@exemple.com' : 'name@example.com'
                  }
                  editable={!busy}
                />
              )}
              {mode !== 'forgot' && (
                <View style={{ gap: 6 }}>
                  <AppText
                    style={{ fontSize: 14, color: c.text, fontWeight: '600' }}
                  >
                    {l.password}
                  </AppText>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      backgroundColor: c.surface,
                      borderColor: c.border,
                      borderWidth: 1,
                      borderRadius: 14,
                      paddingRight: 3,
                    }}
                  >
                    <TextInput
                      ref={passwordRef}
                      accessibilityLabel={l.password}
                      testID="auth-password"
                      value={password}
                      onChangeText={(v) => {
                        setPassword(v);
                        setError('');
                      }}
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
                        minHeight: 52,
                        paddingHorizontal: 14,
                        fontFamily: fontFace(500),
                      }}
                      editable={!busy}
                      returnKeyType="go"
                      onSubmitEditing={() => void submit()}
                    />
                    <CircleAction
                      icon="eye"
                      label={visible ? l.hide : l.show}
                      onPress={() => setVisible(!visible)}
                    />
                  </View>
                  {mode !== 'login' && (
                    <AppText style={{ fontSize: 13, color: c.muted }}>
                      {l.short}
                    </AppText>
                  )}
                </View>
              )}
              {mode === 'login' && (
                <View style={{ alignItems: 'flex-end', marginTop: -12 }}>
                  <TextAction
                    text={l.forgot}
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
                  {error || l.expired}
                </AppText>
              )}
              {mode === 'recovery' && !code ? (
                <Button title={l.retry} onPress={() => go('forgot')} />
              ) : (
                <Button
                  testID="auth-submit"
                  title={
                    busy
                      ? l.waiting
                      : mode === 'login'
                        ? l.signIn
                        : mode === 'register'
                          ? l.signUp
                          : mode === 'forgot'
                            ? l.reset
                            : l.save
                  }
                  disabled={busy}
                  onPress={() => void submit()}
                />
              )}
              <TextAction
                text={mode === 'login' ? l.register : l.signIn}
                disabled={busy}
                onPress={() => go(mode === 'login' ? 'register' : 'login')}
              />
            </>
          )}
          <View style={{ marginTop: 'auto' }}>
            <TextAction
              text={l.guest}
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
