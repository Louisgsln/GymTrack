import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText } from '../../src/components/AppText';
import { Icon } from '../../src/components/Icon';
import {
  Group,
  Heading,
  MenuRow,
  SectionTitle,
  Sheet,
} from '../../src/components/mobile';
import { Page, Button, Field, Label } from '../../src/components/ui';
import { tAuth } from '../../src/i18n/auth';
import { tMineral } from '../../src/i18n/mineralCopy';
import { useAppSession, useServices } from '../../src/providers/AppProvider';
import { ACCOUNT_DELETION_CONFIRMATION_PHRASE } from '../../src/services/gdpr';
import { usePreferences } from '../../src/store/preferences';
import { useTheme } from '../../src/theme/useTheme';
import { useTranslation } from '../../src/i18n/useTranslation';

export default function Profile() {
  const { authSync, ecosystemPlatform } = useServices(),
    { reloadAccount } = useAppSession();
  const t = useTranslation(),
    locale = usePreferences((s) => s.locale),
    c = useTheme();
  const session = authSync.auth.getState().session;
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
              await authSync.auth.deleteRemoteAccount(ownerId);
              return {};
            },
          },
        });
      await authSync.auth.signOut();
      await reloadAccount();
      resetDeleteConfirmation();
      setAction(null);
      router.replace('/');
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const accountLabel = tMineral(locale, 'mineral.profile.myAccount'),
    removeLabel = tMineral(locale, 'mineral.profile.deleteMyAccount');
  return (
    <Page>
      <Heading title={t('profileModeSettings')} testID="profile-screen" />
      <View
        style={{
          backgroundColor: c.soft,
          borderRadius: 22,
          padding: 20,
          gap: 16,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13 }}>
          <View
            style={{
              width: 50,
              height: 50,
              borderRadius: 25,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: c.accent,
            }}
          >
            {session?.email ? (
              <AppText
                style={{ fontWeight: '700', fontSize: 21, color: c.accentText }}
              >
                {session.email.slice(0, 1).toLocaleUpperCase()}
              </AppText>
            ) : (
              <Icon name="circle-user-round" size={26} color={c.accentText} />
            )}
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <AppText
              style={{
                color: c.text,
                fontSize: 23,
                fontWeight: '700',
                letterSpacing: -0.65,
              }}
            >
              {accountLabel}
            </AppText>
            <AppText style={{ color: c.muted, fontSize: 14 }}>
              {session?.email ?? tMineral(locale, 'mineral.profile.guestHint')}
            </AppText>
          </View>
        </View>
        {session ? (
          <Button
            title={tMineral(locale, 'mineral.profile.manageAccount')}
            onPress={() => {
              setError(false);
              resetDeleteConfirmation();
              setAction('account');
            }}
          />
        ) : (
          <View style={{ gap: 6 }}>
            <Button
              testID="profile-login"
              title={tMineral(locale, 'mineral.profile.signIn')}
              onPress={() => router.push('/account/login')}
            />
            <Button
              secondary
              title={tMineral(locale, 'mineral.profile.createAccount')}
              onPress={() => router.push('/account/register')}
            />
          </View>
        )}
      </View>
      <SectionTitle>
        {tMineral(locale, 'mineral.profile.sectionPersonal')}
      </SectionTitle>
      <Group>
        <MenuRow
          icon="circle-user-round"
          label={tMineral(locale, 'mineral.profile.trainingProfile')}
          onPress={() => prefs('training')}
        />
        <MenuRow
          icon="sliders-horizontal"
          label={tMineral(locale, 'mineral.profile.preferences')}
          testID="profile-preferences"
          onPress={() => prefs('settings')}
        />
        <MenuRow
          icon="lock"
          label={tMineral(locale, 'mineral.profile.privacyAndData')}
          onPress={() => prefs('privacy')}
        />
      </Group>
      <SectionTitle>
        {tMineral(locale, 'mineral.profile.sectionMore')}
      </SectionTitle>
      <Group>
        <MenuRow
          icon="users"
          label={tMineral(locale, 'mineral.profile.community')}
          onPress={() => prefs('social')}
        />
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
                borderRadius: 14,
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
            {session && (
              <MenuRow
                icon="circle-user-round"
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
              icon="arrow-left"
              label={tMineral(locale, 'mineral.profile.signOut')}
              disabled={busy}
              onPress={() => void leave(false)}
            />
            <MenuRow
              icon="x"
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
