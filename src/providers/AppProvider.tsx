import { AppState, View } from 'react-native';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createLocalQueryClient } from './localQueryClient';
import { watchSessionRefresh } from './sessionRefresh';
import { bootstrap, type Services } from '../services/bootstrap';
import { finishAccountSetup } from '../services/accountEntry';
import { clearRegisteredCompanionSnapshot } from '../services/gdpr';
import { usePreferences } from '../store/preferences';
import { DomainError, reportError } from '../utils/errors';
import { useTranslation } from '../i18n/useTranslation';
import { useTheme } from '../theme/useTheme';
import { Button, Card, Label, Page } from '../components/ui';
import { BrandWordmark } from '../components/WorkoutHero';
import { BrandPhoto, StudioLight } from '../components/BrandArt';

const Context = createContext<Services | null>(null);
const SessionContext = createContext<{
  finishSetup(): Promise<void>;
  reloadAccount(): Promise<void>;
} | null>(null);
let initialization: ReturnType<typeof bootstrap> | null = null;
function initialize() {
  initialization ??= bootstrap().catch((error: unknown) => {
    initialization = null;
    throw error;
  });
  return initialization;
}
function startupMessage(error: unknown) {
  return error instanceof DomainError && error.code === 'AUTH_UNAVAILABLE'
    ? 'startupSessionError'
    : 'startupError';
}
export function AppProvider({
  children,
  onReady,
}: PropsWithChildren<{ onReady?: () => void }>) {
  const [services, setServices] = useState<Services | null>(null);
  const [failure, setFailure] = useState<ReturnType<
    typeof startupMessage
  > | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [queryClient, setQueryClient] = useState(createLocalQueryClient);
  const switching = useRef<Promise<void> | null>(null);
  const servicesRef = useRef<Services | null>(null);
  const pendingCloseRef = useRef<Services[]>([]);
  const mountedRef = useRef(true);
  const queryClientRef = useRef(queryClient);
  const readyNotifiedRef = useRef(false);
  const t = useTranslation();
  const c = useTheme();

  useEffect(() => {
    mountedRef.current = true;
    const pendingClose = pendingCloseRef.current;
    return () => {
      mountedRef.current = false;
      const stale = pendingClose.splice(0);
      for (const previous of stale) {
        void previous
          .close()
          .catch((error: unknown) => reportError('close-account', error));
      }
    };
  }, []);

  useEffect(() => {
    servicesRef.current = services;
    const stale = pendingCloseRef.current.splice(0);
    for (const previous of stale) {
      if (previous.close !== services?.close) {
        void previous
          .close()
          .catch((error: unknown) => reportError('close-account', error));
      }
    }
  }, [services]);

  useEffect(() => {
    queryClientRef.current = queryClient;
  }, [queryClient]);

  useEffect(() => {
    if ((services !== null || failure) && !readyNotifiedRef.current) {
      readyNotifiedRef.current = true;
      onReady?.();
    }
  }, [services, failure, onReady]);

  useEffect(() => {
    let mounted = true;
    initialize()
      .then((value) => {
        if (!mounted) return;
        usePreferences.setState({
          ...value.preferences,
          trainingInterest: value.trainingInterest,
        });
        setServices(value);
      })
      .catch((error: unknown) => {
        reportError('bootstrap', error);
        if (mounted) setFailure(startupMessage(error));
      });
    return () => {
      mounted = false;
    };
  }, [attempt]);
  useEffect(() => {
    if (!services) return;
    void services.restNotifications.reconcile();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void services.restNotifications.reconcile();
    });
    let lastLocale = usePreferences.getState().locale;
    const stop = usePreferences.subscribe((state) => {
      if (state.locale !== lastLocale) {
        lastLocale = state.locale;
        void services.restNotifications.reconcile();
      }
    });
    return () => {
      subscription.remove();
      stop();
    };
  }, [services]);

  const finishSetup = useCallback(async () => {
    const active = servicesRef.current;
    if (!active || active.entryStage !== 'onboarding')
      throw new Error('SERVICES_NOT_READY');
    const profile = await finishAccountSetup(active.authSync, active.settings);
    if (active !== servicesRef.current || switching.current) return;
    const trainingInterest = profile.trainingInterest ?? 'both';
    usePreferences.setState({ trainingInterest });
    const next: Services = { ...active, entryStage: 'ready', trainingInterest };
    initialization = Promise.resolve(next);
    setServices(next);
  }, []);

  const reloadAccount = useCallback(() => {
    if (!switching.current)
      switching.current = (async () => {
        const active = servicesRef.current;
        const currentClient = queryClientRef.current;
        try {
          await currentClient.cancelQueries();
          const next = await bootstrap({
            initialLocale: usePreferences.getState().locale,
          });
          if (!next.authSync.auth.getState().session) {
            void clearRegisteredCompanionSnapshot();
          }
          initialization = Promise.resolve(next);
          usePreferences.setState({
            ...next.preferences,
            trainingInterest: next.trainingInterest,
          });
          setQueryClient(createLocalQueryClient());
          setServices(next);
        } catch (error) {
          initialization = null;
          setServices(null);
          setFailure(startupMessage(error));
          throw error;
        } finally {
          currentClient.clear();
          if (active) {
            if (mountedRef.current) {
              pendingCloseRef.current.push(active);
            } else {
              void active
                .close()
                .catch((error: unknown) => reportError('close-account', error));
            }
          }
          switching.current = null;
        }
      })();
    return switching.current;
  }, []);

  useEffect(
    () =>
      services?.authSync.auth.onSessionExpired(() => {
        void reloadAccount().catch((error: unknown) =>
          reportError('session.expired', error),
        );
      }),
    [services, reloadAccount],
  );

  const account = services?.authSync;
  useEffect(() => account && watchSessionRefresh(account, AppState), [account]);

  useEffect(() => {
    if (services?.entryStage !== 'ready' || !account?.isCloudConfigured())
      return;
    let active = true;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const isDeviceOnline = () =>
      typeof navigator === 'undefined' || navigator.onLine !== false;

    const runAutoSync = () => {
      if (!active || !isDeviceOnline() || !account.isCloudConfigured()) return;
      void account
        .syncNow()
        .then(async (summary) => {
          if (
            active &&
            summary &&
            (summary.pull.rowsApplied > 0 || summary.pull.conflictsDetected > 0)
          ) {
            void queryClientRef.current.invalidateQueries();
            if (summary.pull.rowsApplied > 0) {
              const profile = await account.getUserProfile();
              if (active && account === servicesRef.current?.authSync) {
                usePreferences.setState({
                  trainingInterest: profile?.trainingInterest ?? 'both',
                });
              }
            }
          }
        })
        .catch((error: unknown) => reportError('account.autosync', error));
    };

    const scheduleDebouncedSync = () => {
      if (!active || !isDeviceOnline()) return;
      if (debounceTimer !== null) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        runAutoSync();
      }, 2_000);
    };

    if (AppState.currentState === 'active') runAutoSync();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') runAutoSync();
    });
    const unsubscribeWrites = services.subscribeSyncWrites(() => {
      scheduleDebouncedSync();
    });
    return () => {
      active = false;
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      unsubscribeWrites();
      subscription.remove();
    };
  }, [account, services]);

  const sessionValue = useMemo(
    () => ({ finishSetup, reloadAccount }),
    [finishSetup, reloadAccount],
  );

  if (!services) {
    if (!failure && onReady && attempt === 0) {
      return <View style={{ flex: 1, backgroundColor: c.background }} />;
    }
    return (
      <Page backdrop={<StudioLight />}>
        <BrandWordmark />
        <BrandPhoto width="62%" maxWidth={236} scene="run" />
        <Card>
          <Label testID="startup-status">{t(failure ?? 'loading')}</Label>
          {failure && (
            <Button
              testID="startup-retry"
              title={t('retry')}
              onPress={() => {
                setFailure(null);
                setAttempt((n) => n + 1);
              }}
            />
          )}
        </Card>
      </Page>
    );
  }
  return (
    <Context.Provider value={services}>
      <SessionContext.Provider value={sessionValue}>
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </SessionContext.Provider>
    </Context.Provider>
  );
}
export function useAppSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('SERVICES_NOT_READY');
  return value;
}
export function useServices() {
  const services = useContext(Context);
  if (!services) throw new Error('SERVICES_NOT_READY');
  return services;
}
