import { useQuery } from '@tanstack/react-query';
import { type ComponentRef, useRef, useState } from 'react';
import { Keyboard, Pressable, type ScrollView, View } from 'react-native';
import { AppText } from '../src/components/AppText';
import { Icon } from '../src/components/Icon';
import { BrandWordmark } from '../src/components/WorkoutHero';
import { StudioLight } from '../src/components/BrandArt';
import { Button, Label, Page } from '../src/components/ui';
import { LocalMigrationPrompt } from '../src/features/auth/LocalMigrationPrompt';
import { withNativeLocalGuestDb } from '../src/features/auth/guestDatabase';
import { OnboardingFlow } from '../src/features/onboarding/OnboardingFlow';
import type { OnboardingProfilePatch } from '../src/features/onboarding/model';
import { useAppSession, useServices } from '../src/providers/AppProvider';
import { tMineral } from '../src/i18n/mineralCopy';
import { useTranslation } from '../src/i18n/useTranslation';
import { applyOnboarding } from '../src/services/applyOnboarding';
import { readInitialProfile } from '../src/services/accountEntry';
import { hasUserCreatedLocalData } from '../src/services/auth';
import { usePreferences } from '../src/store/preferences';
import { useTheme } from '../src/theme/useTheme';

export default function Onboarding() {
  const services = useServices();
  const { authSync, settings } = services;
  const { finishSetup, reloadAccount } = useAppSession();
  const locale = usePreferences((s) => s.locale);
  const c = useTheme();
  const t = useTranslation();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [separate, setSeparate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const session = authSync.auth.getState().session;

  async function savePreferences(patch: OnboardingProfilePatch) {
    const current = usePreferences.getState();
    const changed = {
      locale: patch.locale ?? current.locale,
      weightUnit: patch.weightUnit ?? current.weightUnit,
    };
    await settings.save({ ...current, ...changed });
    usePreferences.setState(changed);
  }

  // Resolve the account profile first, including on a second device. Never
  // replace an existing profile with a blank draft while a read is pending.
  const setup = useQuery({
    queryKey: ['initial-profile', authSync.ownerId],
    staleTime: Infinity,
    queryFn: async () => {
      const { profile, pendingSchema } = await readInitialProfile(authSync);
      if (profile?.onboardingCompleted) {
        await savePreferences(profile);
        await finishSetup();
      } else if (profile && (profile.locale || profile.weightUnit)) {
        usePreferences.setState({
          ...(profile.locale ? { locale: profile.locale } : {}),
          ...(profile.weightUnit ? { weightUnit: profile.weightUnit } : {}),
        });
      }
      const candidates = profile
        ? null
        : await withNativeLocalGuestDb(async (source) => {
            if (
              await authSync.hasCompletedMigration(
                authSync.db,
                source.ownerId,
                authSync.ownerId,
              )
            )
              return null;
            const found = await authSync.inspectLocalMigrationCandidates(
              source.db,
              source.ownerId,
            );
            return hasUserCreatedLocalData(found) ? found : null;
          });
      return { profile, candidates, pendingSchema };
    },
  });

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await action();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const { candidates, profile } = setup.data ?? {};

  async function migrate() {
    const migrated = await withNativeLocalGuestDb(async (source) => {
      if (
        source.ownerId !== candidates?.sourceOwnerId ||
        authSync.auth.getState().session?.accountId !== authSync.ownerId
      )
        return false;
      await authSync.migrateLocalOwnerToAccount(source.db, authSync.db, {
        sourceOwnerId: source.ownerId,
        targetAccountId: authSync.ownerId,
        confirmed: true,
      });
      return true;
    });
    if (!migrated) throw new Error('MIGRATION_FAILED');
    await setup.refetch();
  }
  const error = tMineral(locale, 'mineral.profile.actionError');
  return (
    <Page scrollRef={scroll} backdrop={<StudioLight height={440} />}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
        }}
      >
        <BrandWordmark />
        <Pressable
          testID="setup-sign-out"
          accessibilityRole="button"
          disabled={busy}
          style={({ pressed }) => ({
            minHeight: 44,
            flexDirection: 'row',
            flexShrink: 1,
            gap: 6,
            alignItems: 'center',
            opacity: busy || pressed ? 0.6 : 1,
          })}
          onPress={() =>
            void run(async () => {
              await authSync.auth.signOut();
              await reloadAccount();
            })
          }
        >
          <Icon name="log-out" size={16} color={c.muted} />
          <AppText
            style={{
              color: c.muted,
              fontSize: 13,
              fontWeight: '600',
              flexShrink: 1,
            }}
          >
            {tMineral(locale, 'mineral.profile.signOut')}
          </AppText>
        </Pressable>
      </View>
      {failed && <Label>{error}</Label>}
      {setup.data?.pendingSchema && (
        <Label muted>{tMineral(locale, 'mineral.account.profileLocal')}</Label>
      )}
      {setup.isError ? (
        <>
          <Label>{error}</Label>
          <Button title={t('retry')} onPress={() => void setup.refetch()} />
        </>
      ) : !setup.data || profile?.onboardingCompleted || setup.isFetching ? (
        <Label muted>{t('loading')}</Label>
      ) : candidates && !separate ? (
        <LocalMigrationPrompt
          visible
          asModal={false}
          candidates={candidates}
          targetEmail={session?.email}
          locale={locale}
          busy={busy}
          onConfirmMigrate={() => run(migrate)}
          onKeepSeparate={() => {
            setSeparate(true);
            setFailed(false);
          }}
        />
      ) : (
        <OnboardingFlow
          firstRun
          cloudProfile={
            authSync.isCloudConfigured() && !setup.data.pendingSchema
          }
          initialProfile={profile}
          locale={locale}
          nowDate={authSync.repo.runtime.now().slice(0, 10)}
          onStepChange={() => {
            Keyboard.dismiss();
            scroll.current?.scrollTo({ y: 0, animated: false });
          }}
          onLocaleChange={(value) => usePreferences.setState({ locale: value })}
          onSaveStep={async (step, patch) => {
            if (step === 0) await savePreferences(patch);
            const saved = await authSync.saveOnboardingStep({ step, patch });
            usePreferences.setState({
              trainingInterest: saved.trainingInterest ?? 'both',
            });
          }}
          onComplete={async (draft, applyNutritionGoal) => {
            await applyOnboarding(services, draft, { applyNutritionGoal });
            await savePreferences(draft);
            await finishSetup();
          }}
        />
      )}
    </Page>
  );
}
