import { AppState } from 'react-native';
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
import { bootstrap, type Services } from '../services/bootstrap';
import { usePreferences } from '../store/preferences';
import { reportError } from '../utils/errors';
import { useTranslation } from '../i18n/useTranslation';
import { Button, Label, Page } from '../components/ui';

const Context = createContext<Services | null>(null);
const SessionContext = createContext<{
  enter(): Promise<void>;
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
export function AppProvider({
  children,
  onReady,
}: PropsWithChildren<{ onReady?: () => void }>) {
  const [services, setServices] = useState<Services | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [queryClient, setQueryClient] = useState(createLocalQueryClient);
  const switching = useRef<Promise<void> | null>(null);
  const servicesRef = useRef<Services | null>(null);
  const queryClientRef = useRef(queryClient);
  const readyNotifiedRef = useRef(false);
  const t = useTranslation();

  useEffect(() => {
    servicesRef.current = services;
  }, [services]);

  useEffect(() => {
    queryClientRef.current = queryClient;
  }, [queryClient]);

  useEffect(() => {
    if ((services !== null || failed) && !readyNotifiedRef.current) {
      readyNotifiedRef.current = true;
      onReady?.();
    }
  }, [services, failed, onReady]);

  useEffect(() => {
    let mounted = true;
    initialize()
      .then((value) => {
        if (!mounted) return;
        usePreferences.setState(value.preferences);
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
    return () => {
      subscription.remove();
      stop();
    };
  }, [services]);

  const enter = useCallback(async () => {
    const active = servicesRef.current;
    if (!active) throw new Error('SERVICES_NOT_READY');
    await active.settings.finishWelcome();
    if (active.needsWelcome) {
      const next = { ...active, needsWelcome: false };
      initialization = Promise.resolve(next);
      setServices(next);
    }
  }, []);

  const reloadAccount = useCallback(() => {
    if (!switching.current)
      switching.current = (async () => {
        const active = servicesRef.current;
        const currentClient = queryClientRef.current;
        try {
          await currentClient.cancelQueries();
          const next = await bootstrap();
          initialization = Promise.resolve(next);
          usePreferences.setState(next.preferences);
          setQueryClient(createLocalQueryClient());
          setServices(next);
        } catch (error) {
          initialization = null;
          setServices(null);
          setFailed(true);
          throw error;
        } finally {
          currentClient.clear();
          if (active) {
            void active
              .close()
              .catch((error: unknown) => reportError('close-account', error));
          }
          switching.current = null;
        }
      })();
    return switching.current;
  }, []);

  const sessionValue = useMemo(
    () => ({ enter, reloadAccount }),
    [enter, reloadAccount],
  );

  if (!services) {
    if (!failed && onReady) return null;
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
