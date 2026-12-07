import { AppState } from 'react-native';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createLocalQueryClient } from './localQueryClient';
import { getLocales } from 'expo-localization';
import { bootstrap, type Services } from '../services/bootstrap';
import { parseDeepLink } from '../services/personalization';
import { usePreferences } from '../store/preferences';
import { reportError } from '../utils/errors';
import { useTranslation } from '../i18n/useTranslation';
import { Button, Label, Page } from '../components/ui';

const Context = createContext<Services | null>(null);
const queryClient = createLocalQueryClient();
let initialization: ReturnType<typeof bootstrap> | null = null;
function initialize() {
  initialization ??= bootstrap().catch((error: unknown) => {
    initialization = null;
    throw error;
  });
  return initialization;
}
export function AppProvider({ children }: PropsWithChildren) {
  const [services, setServices] = useState<Services | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const t = useTranslation();
  useEffect(() => {
    let mounted = true;
    initialize()
      .then((value) => {
        if (!mounted) return;
        usePreferences.setState(
          value.preferences ?? {
            locale: getLocales()[0]?.languageCode === 'fr' ? 'fr' : 'en',
          },
        );
        setServices(value);
      })
      .catch((error: unknown) => {
        reportError('bootstrap', error);
        if (mounted) setFailed(true);
      });
    return () => {
      mounted = false;
    };
  }, [attempt]);
  useEffect(() => {
    if (!services) return;
    void services.restNotifications.reconcile();
    const subscription = AppState.addEventListener('change', () => {
      void services.restNotifications.reconcile();
    });
    const stop = usePreferences.subscribe(() => {
      void services.restNotifications.reconcile();
    });
    const handleIncomingUrl = (rawUrl: string | null | undefined) => {
      if (!rawUrl) return;
      try {
        const parsed = parseDeepLink(rawUrl);
        if (typeof router?.navigate !== 'function') return;
        switch (parsed.route) {
          case 'today':
          case 'diary':
            router.navigate('/');
            break;
          case 'train':
          case 'workout':
            router.navigate('/train');
            break;
          case 'plan':
            router.navigate('/plan');
            break;
          case 'profile':
            router.navigate('/profile');
            break;
        }
      } catch (error: unknown) {
        reportError('deep-link', error);
      }
    };
    if (typeof Linking?.getInitialURL === 'function') {
      void Linking.getInitialURL()
        .then((url) => handleIncomingUrl(url))
        .catch((error: unknown) => reportError('deep-link', error));
    }
    const linkingSub =
      typeof Linking?.addEventListener === 'function'
        ? Linking.addEventListener('url', (event) => {
            handleIncomingUrl(event?.url);
          })
        : null;
    return () => {
      subscription.remove();
      stop();
      linkingSub?.remove();
    };
  }, [services]);
  if (!services)
    return (
      <Page>
        <Label>{t(failed ? 'startupError' : 'loading')}</Label>
        {failed && (
          <Button
            title={t('retry')}
            onPress={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          />
        )}
      </Page>
    );
  return (
    <Context.Provider value={services}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </Context.Provider>
  );
}
export function useServices() {
  const services = useContext(Context);
  if (!services) throw new Error('SERVICES_NOT_READY');
  return services;
}
