import { BrandPhoto, RidgeBackdrop } from '../../src/components/BrandArt';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { ProfileAvatar } from '../../src/features/profile/ProfileAvatar';
import { AppText } from '../../src/components/AppText';
import { Icon } from '../../src/components/Icon';
import {
  CircleAction,
  Group,
  Heading,
  MenuRow,
  SectionTitle,
  Sheet,
} from '../../src/components/mobile';
import { Page, Button, Field, Label } from '../../src/components/ui';
import { tAuth } from '../../src/i18n/auth';
import { tMineral } from '../../src/i18n/mineralCopy';
import { tOnboarding } from '../../src/i18n/onboarding';
import { useAppSession, useServices } from '../../src/providers/AppProvider';
import { ACCOUNT_DELETION_CONFIRMATION_PHRASE } from '../../src/services/gdpr';
import { usePreferences } from '../../src/store/preferences';
import { radius } from '../../src/theme/radius';
import { palettes } from '../../src/theme/colors';
import { heroShadow } from '../../src/theme/shadows';
import { panel, iconTile } from '../../src/theme/surfaces';
import { useTheme } from '../../src/theme/useTheme';
import { useTranslation } from '../../src/i18n/useTranslation';
import { GarminRow } from '../../src/features/integrations/GarminRow';
import { PhoneStepsRow } from '../../src/features/integrations/PhoneStepsRow';

export default function Profile() {
  const { authSync, ecosystemPlatform, garmin, phoneSteps } = useServices(),
    { reloadAccount } = useAppSession();
  const t = useTranslation(),
    locale = usePreferences((s) => s.locale),
    c = useTheme();
  const interest = usePreferences((s) => s.trainingInterest);
  const session = authSync.auth.getState().session;
  const { data: profile } = useQuery({
    queryKey: ['authSync', authSync.ownerId, 'training-profile'],
    queryFn: () => authSync.getUserProfile(),
  });
  const goal =
    profile?.fitnessGoal &&
    tOnboarding(locale, `onboarding.goal.${profile.fitnessGoal}`);
  const frequency =
    profile?.weeklySessions != null &&
    tOnboarding(
      locale,
      profile.weeklySessions === 1
        ? 'onboarding.review.oneSession'
        : 'onboarding.review.sessionsPerWeek',
      { count: profile.weeklySessions },
    );
  const [action, setAction] = useState<'account' | 'delete' | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false),
    [deleteConfirmed, setDeleteConfirmed] = useState(false),
    [deletePhrase, setDeletePhrase] = useState(''),
    [deleteValidationError, setDeleteValidationError] = useState<string | null>(
      null,
    );
  const expectedPhrase = tAuth(locale, 'auth.deletion.phraseExpected');
  const normalizedDeletePhrase = deletePhrase.trim().toUpperCase();
  const isDeletionPhraseValid =
    normalizedDeletePhrase === expectedPhrase.toUpperCase() ||
    normalizedDeletePhrase === ACCOUNT_DELETION_CONFIRMATION_PHRASE;
  const canConfirmDeletion = deleteConfirmed && isDeletionPhraseValid;

  const resetDeleteConfirmation = () => {
    setDeleteConfirmed(false);
    setDeletePhrase('');
    setDeleteValidationError(null);
  };

  const prefs = (section: string) =>
    router.push({ pathname: '/preferences', params: { section } });
  async function leave(remove: boolean) {
    if (busy) return;
    if (remove && !canConfirmDeletion) {
      setDeleteValidationError(
        tAuth(locale, 'auth.deletion.errorRequired', {
          phrase: expectedPhrase,
        }),
      );
      return;
    }
    setBusy(true);
    setError(false);
    setDeleteValidationError(null);
    try {
      if (remove)
        await ecosystemPlatform.gdpr.requestAccountDeletion({
          confirmed: true,
          confirmationPhrase: ACCOUNT_DELETION_CONFIRMATION_PHRASE,
          cloudDeleter: {
            async deleteAccountData(ownerId) {
              if (phoneSteps?.platform.bridge) {
                await phoneSteps.disconnect();
                if (phoneSteps.getSnapshot().error)
                  throw new Error('PHONE_STEPS_DISCONNECT_FAILED');
              }
              if (garmin) {
                await garmin.disconnect();
                if (garmin.getSnapshot().error)
                  throw new Error('GARMIN_DISCONNECT_FAILED');
              }
              await authSync.auth.deleteRemoteAccount(ownerId);
              return {};
            },
          },
        });
      await authSync.auth.signOut();
      await reloadAccount();
      resetDeleteConfirmation();
      setAction(null);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const accountLabel = tMineral(locale, 'mineral.profile.myAccount'),
    removeLabel = tMineral(locale, 'mineral.profile.deleteMyAccount');
  const trainingLabel = tMineral(locale, 'mineral.profile.trainingProfile');
  const detail = session
    ? session.email || tAuth(locale, 'auth.status.AUTHENTICATED')
    : tMineral(locale, 'mineral.profile.guestHint');
  const sports =
    locale === 'fr'
      ? {
          strength: 'Musculation',
          running: 'Course à pied',
          both: 'Musculation et course',
        }
      : {
          strength: 'Strength',
          running: 'Running',
          both: 'Strength and running',
        };
  const summary = [
    sports[interest],
    frequency || (interest !== 'running' && goal),
  ]
    .filter(Boolean)
    .join(' · ');
  const name = profile?.displayName?.trim();
  const preferencesLabel = tMineral(locale, 'mineral.profile.preferences');
  const dark = c === palettes.dark;
  const coverFadeXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 220" preserveAspectRatio="none">
    <defs>
      <linearGradient id="pfFade" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${c.surface}" stop-opacity="${dark ? '0.26' : '0.18'}"/>
        <stop offset="54%" stop-color="${c.surface}" stop-opacity="${dark ? '0.78' : '0.76'}"/>
        <stop offset="100%" stop-color="${c.surface}" stop-opacity="0.99"/>
      </linearGradient>
    </defs>
    <rect width="400" height="220" fill="url(#pfFade)"/>
  </svg>`;
  return (
    <Page>
      <Heading
        title={t('profileModeSettings')}
        testID="profile-screen"
        action={
          <CircleAction
            icon="settings"
            label={preferencesLabel}
            testID="profile-preferences"
            onPress={() => prefs('settings')}
          />
        }
      />
      <View style={[styles.identityCard, panel(c), heroShadow(c)]}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <BrandPhoto
            scene="summit"
            width="100%"
            style={styles.identityCoverPhoto}
          />
          <SvgXml
            xml={coverFadeXml}
            width="100%"
            height="100%"
            accessible={false}
          />
        </View>
        <View
          style={[
            styles.avatarHalo,
            {
              borderColor: dark
                ? 'rgba(112, 232, 255, 0.35)'
                : 'rgba(0, 104, 158, 0.22)',
              backgroundColor: dark
                ? 'rgba(6, 26, 42, 0.45)'
                : 'rgba(255, 255, 255, 0.72)',
            },
          ]}
        >
          <ProfileAvatar
            db={authSync.db}
            ownerId={authSync.ownerId}
            name={name ?? ''}
            locale={locale}
          />
        </View>
        <View style={styles.copy}>
          <AppText
            style={[styles.name, { color: c.text }]}
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {name || accountLabel}
          </AppText>
          <AppText
            selectable
            numberOfLines={2}
            style={[styles.email, { color: c.muted }]}
          >
            {detail}
          </AppText>
          {!!summary && (
            <View
              style={[
                styles.sportPill,
                {
                  backgroundColor: dark
                    ? 'rgba(18, 73, 94, 0.78)'
                    : 'rgba(226, 248, 253, 0.92)',
                  borderColor: dark ? 'rgba(112, 232, 255, 0.28)' : c.iconEdge,
                },
              ]}
            >
              <Icon
                name={
                  interest === 'running'
                    ? 'runner'
                    : interest === 'strength'
                      ? 'dumbbell'
                      : 'calendar-days'
                }
                size={13}
                color={c.accent}
              />
              <AppText style={[styles.sportPillText, { color: c.accent }]}>
                {summary}
              </AppText>
            </View>
          )}
        </View>
      </View>
      {!session && (
        <View style={{ gap: 10 }}>
          <Button
            testID="profile-login"
            title={tMineral(locale, 'mineral.profile.signIn')}
            onPress={() => router.push('/account/login')}
          />
          <Button
            testID="profile-register"
            secondary
            title={tMineral(locale, 'mineral.profile.createAccount')}
            onPress={() => router.push('/account/register')}
          />
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={trainingLabel}
        accessibilityValue={summary ? { text: summary } : undefined}
        testID="profile-training"
        onPress={() => prefs('training')}
        style={({ pressed }) => [
          styles.training,
          panel(c),
          {
            opacity: pressed ? 0.85 : 1,
            transform: pressed ? [{ scale: 0.985 }] : undefined,
          },
        ]}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <RidgeBackdrop />
        </View>
        <View style={iconTile(c, 46)}>
          <Icon
            name={
              interest === 'running'
                ? 'runner'
                : interest === 'strength'
                  ? 'dumbbell'
                  : 'calendar-days'
            }
            size={22}
            color={c.accent}
          />
        </View>
        <View style={styles.sportText}>
          <AppText style={[styles.trainingTitle, { color: c.text }]}>
            {trainingLabel}
          </AppText>
          {!!summary && (
            <AppText style={[styles.summary, { color: c.muted }]}>
              {summary}
            </AppText>
          )}
        </View>
        <View
          style={[
            styles.trainingArrow,
            { backgroundColor: c.iconSurface, borderColor: c.iconEdge },
          ]}
        >
          <Icon name="arrow-right" color={c.accent} size={17} />
        </View>
      </Pressable>
      <SectionTitle>{locale === 'fr' ? 'Compte' : 'Account'}</SectionTitle>
      <Group>
        {session && (
          <MenuRow
            icon="circle-user-round"
            label={tMineral(locale, 'mineral.profile.manageAccount')}
            onPress={() => {
              setError(false);
              resetDeleteConfirmation();
              setAction('account');
            }}
          />
        )}
        <MenuRow
          icon="lock"
          label={tMineral(locale, 'mineral.profile.privacyAndData')}
          onPress={() => prefs('privacy')}
        />
        <MenuRow
          icon="users"
          label={tMineral(locale, 'mineral.profile.community')}
          onPress={() => prefs('social')}
        />
      </Group>
      <SectionTitle>
        {locale === 'fr' ? 'Connexions' : 'Connections'}
      </SectionTitle>
      <Group>
        {session && phoneSteps && (
          <PhoneStepsRow service={phoneSteps} locale={locale} />
        )}
        {session && garmin && <GarminRow service={garmin} locale={locale} />}
        <MenuRow
          icon="layers"
          label={tMineral(locale, 'mineral.profile.integrationsAndTools')}
          onPress={() => prefs('tools')}
        />
      </Group>
      <Sheet
        visible={action !== null}
        title={action === 'delete' ? removeLabel : accountLabel}
        onClose={() => {
          if (!busy) {
            resetDeleteConfirmation();
            setAction(null);
          }
        }}
      >
        {action === 'delete' ? (
          <>
            <Label>{tAuth(locale, 'auth.deletion.warning')}</Label>
            <Pressable
              testID="profile-delete-checkbox"
              accessibilityRole="checkbox"
              accessibilityLabel={tAuth(locale, 'auth.deletion.checkboxLabel')}
              accessibilityState={{ checked: deleteConfirmed, disabled: busy }}
              disabled={busy}
              onPress={() => {
                setDeleteConfirmed((prev) => !prev);
                setDeleteValidationError(null);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 48,
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: deleteConfirmed ? c.danger : c.border,
                backgroundColor: c.surface,
              }}
            >
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 6,
                  borderWidth: 1.5,
                  borderColor: deleteConfirmed ? c.danger : c.muted,
                  backgroundColor: deleteConfirmed ? c.danger : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {deleteConfirmed ? (
                  <Icon name="check" size={14} color={c.accentText} />
                ) : null}
              </View>
              <AppText style={{ flex: 1, color: c.text, fontSize: 14 }}>
                {tAuth(locale, 'auth.deletion.checkboxLabel')}
              </AppText>
            </Pressable>
            <Field
              testID="profile-delete-phrase"
              label={tAuth(locale, 'auth.deletion.phraseLabel', {
                phrase: expectedPhrase,
              })}
              placeholder={tAuth(locale, 'auth.deletion.phrasePlaceholder')}
              value={deletePhrase}
              onChangeText={(value) => {
                setDeletePhrase(value);
                setDeleteValidationError(null);
              }}
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!busy}
            />
            {deleteValidationError ? (
              <AppText
                accessibilityRole="alert"
                style={{ color: c.danger, fontSize: 13 }}
              >
                {deleteValidationError}
              </AppText>
            ) : null}
            <Button
              testID="profile-delete-confirm"
              title={tAuth(locale, 'auth.deletion.confirmCta')}
              disabled={busy || !canConfirmDeletion}
              onPress={() => void leave(true)}
            />
            <Button
              secondary
              disabled={busy}
              title={t('cancel')}
              onPress={() => {
                resetDeleteConfirmation();
                setAction('account');
              }}
            />
          </>
        ) : (
          <Group>
            {session?.email && (
              <View
                style={[
                  styles.accountEmail,
                  { backgroundColor: c.raised, borderBottomColor: c.edge },
                ]}
              >
                <View style={iconTile(c)}>
                  <Icon name="mail" color={c.accent} size={20} />
                </View>
                <AppText
                  selectable
                  style={[styles.emailText, { color: c.text }]}
                >
                  {session.email}
                </AppText>
              </View>
            )}
            {session && (
              <MenuRow
                icon="notebook"
                label={tAuth(locale, 'auth.action.reviewLocalData')}
                onPress={() => {
                  setAction(null);
                  prefs('account');
                }}
              />
            )}
            {session && authSync.isCloudConfigured() && (
              <MenuRow
                icon="layers"
                label={tMineral(locale, 'mineral.profile.sync')}
                onPress={() => {
                  setAction(null);
                  prefs('sync');
                }}
              />
            )}
            <MenuRow
              icon="log-out"
              label={tMineral(locale, 'mineral.profile.signOut')}
              disabled={busy}
              onPress={() => void leave(false)}
            />
            <MenuRow
              icon="trash"
              destructive
              label={removeLabel}
              disabled={busy}
              onPress={() => {
                setError(false);
                resetDeleteConfirmation();
                setAction('delete');
              }}
            />
          </Group>
        )}
        {error && (
          <Label>{tMineral(locale, 'mineral.profile.actionError')}</Label>
        )}
      </Sheet>
    </Page>
  );
}

const styles = StyleSheet.create({
  identityCard: {
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingTop: 26,
    paddingBottom: 22,
    overflow: 'hidden',
  },
  identityCoverPhoto: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: '100%',
    aspectRatio: undefined,
    borderRadius: 0,
  },
  avatarHalo: {
    padding: 5,
    borderRadius: radius.pill,
    borderWidth: 1.5,
  },
  copy: { alignItems: 'center', gap: 5, width: '100%' },
  name: {
    fontWeight: '800',
    fontSize: 27,
    letterSpacing: -1.0,
    lineHeight: 33,
    textAlign: 'center',
  },
  email: { fontSize: 14, fontWeight: '500', textAlign: 'center' },
  sportPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginTop: 4,
  },
  sportPillText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  training: {
    minHeight: 82,
    paddingHorizontal: 16,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    overflow: 'hidden',
  },
  sportText: { flex: 1, gap: 3 },
  trainingTitle: { fontSize: 17, fontWeight: '800', letterSpacing: -0.4 },
  summary: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    letterSpacing: -0.15,
  },
  trainingArrow: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountEmail: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  emailText: { flex: 1, fontWeight: '600', fontSize: 15 },
});
