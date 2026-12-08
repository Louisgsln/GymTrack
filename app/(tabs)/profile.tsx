import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AppText } from '../../src/components/AppText';
import { Icon } from '../../src/components/Icon';
import {
  Group,
  Heading,
  MenuRow,
  SectionTitle,
  Sheet,
} from '../../src/components/mobile';
import { Page, Button, Label } from '../../src/components/ui';
import { useAppSession, useServices } from '../../src/providers/AppProvider';
import { usePreferences } from '../../src/store/preferences';
import { useTheme } from '../../src/theme/useTheme';
import { useTranslation } from '../../src/i18n/useTranslation';

export default function Profile() {
  const { authSync, ecosystemPlatform } = useServices(),
    { reloadAccount } = useAppSession();
  const t = useTranslation(),
    fr = usePreferences((s) => s.locale) === 'fr',
    c = useTheme();
  const session = authSync.auth.getState().session;
  const [action, setAction] = useState<'account' | 'delete' | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  const prefs = (section: string) =>
    router.push({ pathname: '/preferences', params: { section } });
  async function leave(remove: boolean) {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      if (remove)
        await ecosystemPlatform.gdpr.requestAccountDeletion({
          confirmed: true,
          confirmationPhrase: 'DELETE',
          cloudDeleter: {
            async deleteAccountData(ownerId) {
              await authSync.auth.deleteRemoteAccount(ownerId);
              return {};
            },
          },
        });
      await authSync.auth.signOut();
      await reloadAccount();
      setAction(null);
      router.replace('/');
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const accountLabel = fr ? 'Mon compte' : 'My account',
    removeLabel = fr ? 'Supprimer mon compte' : 'Delete my account';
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
              {session?.email ??
                (fr
                  ? 'Vous utilisez GymTrack sans compte.'
                  : 'You’re using GymTrack as a guest.')}
            </AppText>
          </View>
        </View>
        {session ? (
          <Button
            title={fr ? 'Gérer mon compte' : 'Manage account'}
            onPress={() => {
              setError(false);
              setAction('account');
            }}
          />
        ) : (
          <View style={{ gap: 6 }}>
            <Button
              testID="profile-login"
              title={fr ? 'Me connecter' : 'Sign in'}
              onPress={() => router.push('/account/login')}
            />
            <Button
              secondary
              title={fr ? 'Créer un compte' : 'Create an account'}
              onPress={() => router.push('/account/register')}
            />
          </View>
        )}
      </View>
      <SectionTitle>{fr ? 'Personnel' : 'Personal'}</SectionTitle>
      <Group>
        <MenuRow
          icon="circle-user-round"
          label={fr ? 'Mon profil sportif' : 'Training profile'}
          onPress={() => prefs('training')}
        />
        <MenuRow
          icon="sliders-horizontal"
          label={fr ? 'Préférences' : 'Preferences'}
          testID="profile-preferences"
          onPress={() => prefs('settings')}
        />
        <MenuRow
          icon="lock"
          label={fr ? 'Confidentialité et données' : 'Privacy and data'}
          onPress={() => prefs('privacy')}
        />
      </Group>
      <SectionTitle>{fr ? 'Plus' : 'More'}</SectionTitle>
      <Group>
        <MenuRow
          icon="users"
          label={fr ? 'Communauté' : 'Community'}
          onPress={() => prefs('social')}
        />
        <MenuRow
          icon="layers"
          label={fr ? 'Intégrations et outils' : 'Integrations and tools'}
          onPress={() => prefs('tools')}
        />
      </Group>
      <Sheet
        visible={action !== null}
        title={action === 'delete' ? removeLabel : accountLabel}
        onClose={() => {
          if (!busy) setAction(null);
        }}
      >
        {action === 'delete' ? (
          <>
            <Label>
              {fr
                ? 'Votre compte et les données associées seront définitivement supprimés.'
                : 'Your account and its associated data will be permanently deleted.'}
            </Label>
            <Button
              title={removeLabel}
              disabled={busy}
              onPress={() => void leave(true)}
            />
            <Button
              secondary
              disabled={busy}
              title={t('cancel')}
              onPress={() => setAction('account')}
            />
          </>
        ) : (
          <Group>
            {session && authSync.isCloudConfigured() && (
              <MenuRow
                icon="layers"
                label={fr ? 'Synchronisation' : 'Sync'}
                onPress={() => {
                  setAction(null);
                  prefs('sync');
                }}
              />
            )}
            <MenuRow
              icon="arrow-left"
              label={fr ? 'Me déconnecter' : 'Sign out'}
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
                setAction('delete');
              }}
            />
          </Group>
        )}
        {error && (
          <Label>
            {fr
              ? 'Impossible de terminer. Réessayez.'
              : 'Couldn’t finish. Please try again.'}
          </Label>
        )}
      </Sheet>
    </Page>
  );
}
