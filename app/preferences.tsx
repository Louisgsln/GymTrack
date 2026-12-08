import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  CircleAction,
  Group,
  Heading,
  MenuRow,
  SectionTitle,
  Sheet,
} from '../src/components/mobile';
import { Page, Label, Button } from '../src/components/ui';
import { useTranslation } from '../src/i18n/useTranslation';
import { tMineral } from '../src/i18n/mineralCopy';
import { usePreferences, type Preferences } from '../src/store/preferences';
import { useServices } from '../src/providers/AppProvider';
import { useAction } from '../src/hooks/useAction';
import { ConnectedAccountView } from '../src/features/auth/ConnectedAccountView';
import { ConnectedSocialView } from '../src/features/social/ConnectedSocialView';
import {
  ConnectedEcosystemView,
  type EcosystemSubTab,
} from '../src/features/platform/ConnectedEcosystemView';
import { PlateCalculator } from '../src/features/calculators/PlateCalculator';

export default function PreferencesScreen() {
  const {
    section = 'settings',
    firstRun,
    promptMigration,
    nextOnboarding,
  } = useLocalSearchParams<{
    section?: string;
    firstRun?: string;
    promptMigration?: string;
    nextOnboarding?: string;
  }>();
  const theme = usePreferences((s) => s.theme);
  const locale = usePreferences((s) => s.locale);
  const weightUnit = usePreferences((s) => s.weightUnit);
  const effort = usePreferences((s) => s.effort);
  const hapticsEnabled = usePreferences((s) => s.hapticsEnabled);
  const setHapticsEnabled = usePreferences((s) => s.setHapticsEnabled);
  const t = useTranslation(),
    { authSync, settings } = useServices();
  const { run, retry, error, pending } = useAction();
  type Choice = 'theme' | 'locale' | 'weightUnit' | 'effort';
  const prefValues: Record<Choice, string> = {
    theme,
    locale,
    weightUnit,
    effort,
  };
  const [choice, choose] = useState<Choice | null>(null);
  const names: Record<Choice, string> = {
    theme: t('theme'),
    locale: t('language'),
    weightUnit: t('units'),
    effort: t('effort'),
  };
  const options = {
    theme: ['system', 'light', 'dark'],
    locale: ['fr', 'en'],
    weightUnit: ['kg', 'lb'],
    effort: ['RPE', 'RIR', 'OFF'],
  } as const;
  const valueLabel = (value: string) => {
    switch (value) {
      case 'fr':
        return t('french');
      case 'en':
        return t('english');
      case 'system':
      case 'light':
      case 'dark':
        return t(value);
      case 'OFF':
        return t('off');
      default:
        return value;
    }
  };
  async function update(key: Choice, value: string) {
    const current = usePreferences.getState();
    const next: Preferences = {
      locale: current.locale,
      theme: current.theme,
      weightUnit: current.weightUnit,
      effort: current.effort,
      hapticsEnabled: current.hapticsEnabled,
      [key]: value,
    };
    if (
      await run(async () => {
        await settings.save(next);
        usePreferences.setState(next);
      })
    )
      choose(null);
  }
  async function toggleHaptics() {
    const current = usePreferences.getState();
    const nextEnabled = !current.hapticsEnabled;
    const next: Preferences = {
      locale: current.locale,
      theme: current.theme,
      weightUnit: current.weightUnit,
      effort: current.effort,
      hapticsEnabled: nextEnabled,
    };
    await run(async () => {
      await settings.save(next);
      setHapticsEnabled(nextEnabled);
    });
  }
  const titles = {
    settings: tMineral(locale, 'mineral.profile.preferences'),
    account: tMineral(locale, 'mineral.preferences.accountAndMigration'),
    training: tMineral(locale, 'mineral.profile.trainingProfile'),
    sync: tMineral(locale, 'mineral.profile.sync'),
    social: tMineral(locale, 'mineral.profile.community'),
    privacy: tMineral(locale, 'mineral.profile.privacyAndData'),
    tools: tMineral(locale, 'mineral.profile.integrationsAndTools'),
    plates: t('plateCalculator'),
    integrations: t('moreSubIntegrations'),
    subscription: t('moreSubSubscription'),
    export: t('moreSubExportImport'),
    consent: t('moreSubPrivacy'),
  };
  const go = (next: string) =>
    router.push({ pathname: '/preferences', params: { section: next } });
  const isFirstRun = firstRun === '1';
  const back = () =>
    isFirstRun
      ? router.replace('/')
      : router.canGoBack()
        ? router.back()
        : router.replace('/profile');
  const handleMigrationFinished = () => {
    if (nextOnboarding === '1') {
      void authSync
        .getUserProfile()
        .then((profile) => {
          if (!profile?.onboardingCompleted) {
            router.replace({
              pathname: '/preferences',
              params: { section: 'training', firstRun: '1' },
            });
          } else {
            router.replace('/');
          }
        })
        .catch(() => {
          router.replace('/');
        });
      return;
    }
    if (promptMigration === '1') {
      router.replace('/');
    }
  };
  const ecos: Record<string, EcosystemSubTab> = {
    integrations: 'INTEGRATIONS',
    subscription: 'SUBSCRIPTION',
    export: 'EXPORT_IMPORT',
    consent: 'PRIVACY',
  };
  const prefRow = (key: Choice) => (
    <MenuRow
      label={names[key]}
      trailing={valueLabel(prefValues[key])}
      onPress={() => choose(key)}
      testID={'preference-' + key}
    />
  );
  return (
    <Page>
      <CircleAction
        testID="preferences-back"
        icon="arrow-left"
        label={tMineral(locale, 'mineral.common.back')}
        onPress={back}
      />
      <Heading
        title={titles[section as keyof typeof titles] ?? titles.settings}
      />
      {section === 'settings' && (
        <>
          <SectionTitle>
            {tMineral(locale, 'mineral.preferences.sectionApp')}
          </SectionTitle>
          <Group>
            {prefRow('theme')}
            {prefRow('locale')}
            <MenuRow
              label={tMineral(locale, 'mineral.preferences.haptics')}
              detail={tMineral(locale, 'mineral.preferences.hapticsDetail')}
              trailing={tMineral(
                locale,
                hapticsEnabled
                  ? 'mineral.preferences.hapticsOn'
                  : 'mineral.preferences.hapticsOff',
              )}
              selected={hapticsEnabled}
              disabled={pending}
              onPress={() => void toggleHaptics()}
              testID="preference-haptics"
            />
          </Group>
          {error && choice === null && (
            <>
              <Label>{t('error')}</Label>
              <Button title={t('retry')} onPress={() => void retry()} />
            </>
          )}
          <SectionTitle>
            {tMineral(locale, 'mineral.preferences.sectionTraining')}
          </SectionTitle>
          <Group>
            {prefRow('weightUnit')}
            {prefRow('effort')}
          </Group>
        </>
      )}
      {section === 'account' && (
        <ConnectedAccountView
          initialSection="account"
          sectionOnly
          autoPromptMigration={promptMigration === '1'}
          onMigrationFinished={handleMigrationFinished}
        />
      )}
      {section === 'training' && (
        <ConnectedAccountView
          initialSection="onboarding"
          sectionOnly
          onOnboardingFinished={
            isFirstRun ? () => router.replace('/') : undefined
          }
        />
      )}
      {section === 'sync' && (
        <ConnectedAccountView initialSection="sync" sectionOnly />
      )}
      {section === 'social' && <ConnectedSocialView />}
      {section === 'privacy' && (
        <Group>
          <MenuRow
            label={tMineral(
              locale,
              'mineral.preferences.permissionsAndPrivacy',
            )}
            icon="lock"
            onPress={() => go('consent')}
          />
          <MenuRow
            label={titles.export}
            icon="notebook"
            onPress={() => go('export')}
          />
        </Group>
      )}
      {section === 'tools' && (
        <Group>
          <MenuRow
            label={titles.plates}
            icon="dumbbell"
            onPress={() => go('plates')}
          />
          <MenuRow
            label={titles.integrations}
            icon="layers"
            onPress={() => go('integrations')}
          />
          <MenuRow
            label={titles.subscription}
            icon="circle-user-round"
            onPress={() => go('subscription')}
          />
        </Group>
      )}
      {section === 'plates' && <PlateCalculator onClose={back} />}
      {ecos[section] && (
        <ConnectedEcosystemView
          key={section}
          initialTab={ecos[section]}
          sectionOnly
        />
      )}
      <Sheet
        visible={choice !== null}
        title={choice ? names[choice] : ''}
        onClose={() => choose(null)}
      >
        {choice && (
          <Group>
            {options[choice].map((value) => (
              <MenuRow
                key={value}
                label={valueLabel(value)}
                selected={value === prefValues[choice]}
                disabled={pending || error}
                onPress={() => void update(choice, value)}
              />
            ))}
          </Group>
        )}
        {error && (
          <>
            <Label>{t('error')}</Label>
            <Button title={t('retry')} onPress={() => void retry()} />
          </>
        )}
      </Sheet>
    </Page>
  );
}
