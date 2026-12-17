import { router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Keyboard, type ScrollView, View } from 'react-native';
import {
  CircleAction,
  Group,
  Heading,
  MenuRow,
  SectionTitle,
  Sheet,
} from '../src/components/mobile';
import { Page, Label, Button, Card } from '../src/components/ui';
import { useTranslation } from '../src/i18n/useTranslation';
import { tMineral } from '../src/i18n/mineralCopy';
import { usePreferences, type Preferences } from '../src/store/preferences';
import { useServices } from '../src/providers/AppProvider';
import { useAction } from '../src/hooks/useAction';
import { reportError } from '../src/utils/errors';
import { ConnectedAccountView } from '../src/features/auth/ConnectedAccountView';
import { RestNotificationPreference } from '../src/features/training/RestNotificationPreference';
import { restTime } from '../src/features/training/RestTimerControls';
import { restPresets } from '../src/services/restTimer';
import { ConnectedSocialView } from '../src/features/social/ConnectedSocialView';
import {
  ConnectedEcosystemView,
  type EcosystemSubTab,
} from '../src/features/platform/ConnectedEcosystemView';

export default function PreferencesScreen() {
  const { section: requestedSection } = useLocalSearchParams<{
    section?: string;
  }>();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const theme = usePreferences((s) => s.theme);
  const locale = usePreferences((s) => s.locale);
  const weightUnit = usePreferences((s) => s.weightUnit);
  const effort = usePreferences((s) => s.effort);
  const showStrength = usePreferences((s) => s.trainingInterest !== 'running');
  const hapticsEnabled = usePreferences((s) => s.hapticsEnabled);
  const setHapticsEnabled = usePreferences((s) => s.setHapticsEnabled);
  const t = useTranslation(),
    { settings, restTimer, training, authSync } = useServices();
  const { run, retry, clearError, error, pending } = useAction(null);
  const [defaultRestSeconds, setDefaultRestSeconds] = useState<number>(90);
  const [restSheetOpen, setRestSheetOpen] = useState(false);
  useEffect(() => {
    let active = true;
    const loadSettings = restTimer?.settings;
    if (typeof loadSettings !== 'function') return undefined;
    void loadSettings
      .call(restTimer)
      .then((loaded) => {
        if (active) setDefaultRestSeconds(loaded.seconds);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [restTimer]);
  async function saveDefaultRest(seconds: number) {
    if (
      await run(
        async () => {
          if (typeof training?.saveDefaultRestSeconds === 'function') {
            await training.saveDefaultRestSeconds(seconds);
          }
          setDefaultRestSeconds(seconds);
        },
        'default-rest',
        [['restSettings']],
      )
    ) {
      setRestSheetOpen(false);
    }
  }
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
    const invalidateKeys =
      (key === 'weightUnit' || key === 'locale') && authSync?.ownerId
        ? ([['authSync', authSync.ownerId]] as const)
        : undefined;
    if (
      await run(
        async () => {
          await settings.save(next);
          usePreferences.setState(next);
          if (
            (key === 'weightUnit' || key === 'locale') &&
            typeof authSync?.updateUserProfile === 'function'
          ) {
            await authSync
              .updateUserProfile(
                key === 'weightUnit'
                  ? { weightUnit: next.weightUnit }
                  : { locale: next.locale },
              )
              .catch((cause: unknown) => {
                reportError(`preference.profile:${key}`, cause);
              });
          }
        },
        `preference:${key}`,
        invalidateKeys,
      )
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
    }, 'preference:haptics');
  }
  const titles = {
    settings: tMineral(locale, 'mineral.profile.preferences'),
    account: tMineral(locale, 'mineral.preferences.accountAndMigration'),
    training: tMineral(locale, 'mineral.profile.trainingProfile'),
    sync: tMineral(locale, 'mineral.profile.sync'),
    social: tMineral(locale, 'mineral.profile.community'),
    privacy: tMineral(locale, 'mineral.profile.privacyAndData'),
    foodSources: tMineral(locale, 'mineral.preferences.foodSources'),
    tools: tMineral(locale, 'mineral.profile.integrationsAndTools'),
    integrations: t('moreSubIntegrations'),
    subscription: t('moreSubSubscription'),
    export: t('moreSubExportImport'),
    consent: t('moreSubPrivacy'),
  };
  const go = (next: string) =>
    router.push({ pathname: '/preferences', params: { section: next } });
  const back = () =>
    router.canGoBack() ? router.back() : router.replace('/profile');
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
      onPress={() => {
        clearError?.();
        choose(key);
      }}
      testID={'preference-' + key}
    />
  );
  const backButton = (
    <CircleAction
      testID="preferences-back"
      icon="arrow-left"
      label={tMineral(locale, 'mineral.common.back')}
      onPress={back}
    />
  );
  const section =
    requestedSection && Object.keys(titles).includes(requestedSection)
      ? (requestedSection as keyof typeof titles)
      : 'settings';
  const title = titles[section];
  return (
    <Page scrollRef={scroll}>
      {section === 'training' || section === 'account' || section === 'sync' ? (
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          {backButton}
          <View accessible style={{ flex: 1 }} accessibilityRole="header">
            <Label large>{title}</Label>
          </View>
        </View>
      ) : (
        <>
          {backButton}
          <Heading title={title} />
        </>
      )}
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
            {showStrength && prefRow('effort')}
            {showStrength && (
              <MenuRow
                label={t('defaultRestDuration')}
                trailing={restTime(defaultRestSeconds)}
                disabled={pending}
                onPress={() => {
                  clearError?.();
                  setRestSheetOpen(true);
                }}
                testID="preference-default-rest"
              />
            )}
            {showStrength && <RestNotificationPreference />}
          </Group>
        </>
      )}
      {section === 'account' && (
        <ConnectedAccountView initialSection="account" sectionOnly />
      )}
      {section === 'training' && (
        <ConnectedAccountView
          initialSection="onboarding"
          sectionOnly
          onStepChange={() => {
            Keyboard.dismiss();
            scroll.current?.scrollTo({ y: 0, animated: false });
          }}
          onOnboardingFinished={back}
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
          <MenuRow
            label={titles.foodSources}
            icon="book-open"
            onPress={() => go('foodSources')}
          />
        </Group>
      )}
      {section === 'foodSources' && (
        <Card>
          <Label large>Anses · Ciqual 2025</Label>
          <Label muted>Licence Ouverte Etalab 2.0</Label>
          <Label large>© Open Food Facts</Label>
          <Label muted>Open Database License (ODbL) 1.0</Label>
        </Card>
      )}
      {section === 'tools' && (
        <Group>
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
      {ecos[section] && (
        <ConnectedEcosystemView
          key={section}
          initialTab={ecos[section]}
          sectionOnly
        />
      )}
      <Sheet
        visible={restSheetOpen}
        title={t('defaultRestDuration')}
        onClose={() => {
          clearError?.();
          setRestSheetOpen(false);
        }}
      >
        <Group>
          {restPresets.map((seconds) => (
            <MenuRow
              key={seconds}
              testID={`preference-rest-preset-${seconds}`}
              label={`${seconds}s · ${restTime(seconds)}`}
              selected={seconds === defaultRestSeconds}
              disabled={pending}
              onPress={() => void saveDefaultRest(seconds)}
            />
          ))}
        </Group>
      </Sheet>
      <Sheet
        visible={choice !== null}
        title={choice ? names[choice] : ''}
        onClose={() => {
          clearError?.();
          choose(null);
        }}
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
