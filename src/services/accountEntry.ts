import type { AuthSyncServices } from './authSync';
import type { SettingsService } from './settings';
import type { UserProfile } from '../types/authSync';
import { DomainError } from '../utils/errors';
import { SyncRpcError } from '../providers/accountSync';

export type EntryStage = 'welcome' | 'onboarding' | 'ready';

export async function readInitialProfile(
  account: Pick<AuthSyncServices, 'auth' | 'ownerId' | 'restoreProfile'>,
) {
  try {
    return { profile: await account.restoreProfile(), pendingSchema: false };
  } catch (error) {
    // Supabase Auth can be live before the project's first SQL deployment.
    // Never treat other RPC errors, including access denials, as empty data.
    if (
      error instanceof SyncRpcError &&
      error.httpStatus === 404 &&
      error.serverCode === 'PGRST202' &&
      account.auth.getState().session?.accountId === account.ownerId
    ) {
      return { profile: null, pendingSchema: true };
    }
    throw error;
  }
}

/** The guest database's historical welcome flag never grants access. */
export async function accountEntry(
  account: Pick<AuthSyncServices, 'auth' | 'ownerId' | 'getUserProfile'>,
  settings: SettingsService,
): Promise<EntryStage> {
  const session = account.auth.getState().session;
  if (!session || session.accountId !== account.ownerId) return 'welcome';
  if (!(await settings.shouldShowWelcome())) return 'ready';
  const profile = await account.getUserProfile();
  return profile?.onboardingCompleted ? 'ready' : 'onboarding';
}

export async function finishAccountSetup(
  account: Pick<AuthSyncServices, 'auth' | 'ownerId' | 'getUserProfile'>,
  settings: SettingsService,
): Promise<UserProfile> {
  const profile = await account.getUserProfile();
  if (
    !profile?.onboardingCompleted ||
    profile.ownerId !== account.ownerId ||
    account.auth.getState().session?.accountId !== account.ownerId
  ) {
    throw new DomainError('INVALID_PROFILE');
  }
  await settings.finishWelcome();
  return profile;
}
