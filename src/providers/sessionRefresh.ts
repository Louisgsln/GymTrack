import type { AppStateStatus } from 'react-native';
import type { AuthSyncServices } from '../services/authSync';

const REFRESH_LEAD_MS = 60_000;
const RETRY_DELAY_MS = 30_000;

/** Keep the signed-in Supabase session current only while the app is visible. */
export function watchSessionRefresh(
  account: Pick<AuthSyncServices, 'auth' | 'ownerId' | 'isCloudConfigured'>,
  app: {
    currentState: string | null | undefined;
    addEventListener(
      event: 'change',
      listener: (state: AppStateStatus) => void,
    ): { remove(): void };
  },
) {
  const { auth, ownerId } = account;
  const initial = auth.getState().session;
  if (
    !account.isCloudConfigured() ||
    !initial?.refreshToken ||
    initial.accountId !== ownerId
  )
    return;

  let active = app.currentState === 'active';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let refreshing = false;

  const check = (minDelay = 0) => {
    clearTimeout(timer);
    if (!active || refreshing) return;
    const session = auth.getState().session;
    if (session?.accountId !== ownerId || !session.refreshToken) return;

    // Re-read the expiry on every wakeup. Sync may have rotated the token.
    const remaining = Date.parse(session.expiresAt) - Date.now();
    const delay = Math.max(minDelay, remaining - REFRESH_LEAD_MS);
    if (delay > 0) {
      timer = setTimeout(() => check(), Math.min(delay, 2_147_483_647));
      return;
    }

    refreshing = true;
    void auth
      .refreshSession()
      .catch(() => {
        // AuthService handles confirmed revocation. A failed connection keeps
        // the local session usable and a later check can retry the refresh.
      })
      .finally(() => {
        refreshing = false;
        check(RETRY_DELAY_MS);
      });
  };

  const subscription = app.addEventListener('change', (state) => {
    if (active === (state === 'active')) return;
    active = state === 'active';
    check();
  });
  // bootstrap already attempted a refresh for expired credentials.
  check(Date.parse(initial.expiresAt) <= Date.now() ? RETRY_DELAY_MS : 0);
  return () => {
    active = false;
    clearTimeout(timer);
    subscription.remove();
  };
}
