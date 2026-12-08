import { AppState } from 'react-native';
import {
  createContext,
  useContext,
  useEffect,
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
export function AppProvider({ children }: PropsWithChildren) {
  const [services, setServices] = useState<Services | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [queryClient, setQueryClient] = useState(createLocalQueryClient);
  const switching = useRef<Promise<void> | null>(null);
  const t = useTranslation();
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
  const active = services;
  const enter = async () => {
    await active.settings.finishWelcome();
    if (active.needsWelcome) {
      const next = { ...active, needsWelcome: false };
      initialization = Promise.resolve(next);
      setServices(next);
    }
  };
  const reloadAccount = () => {
    if (!switching.current)
      switching.current = (async () => {
        try {
          await queryClient.cancelQueries();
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
          queryClient.clear();
          void active
            .close()
            .catch((error: unknown) => reportError('close-account', error));
          switching.current = null;
        }
      })();
    return switching.current;
  };
  return (
    <Context.Provider value={services}>
      <SessionContext.Provider value={{ enter, reloadAccount }}>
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
