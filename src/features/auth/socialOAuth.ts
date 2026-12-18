import {
  CryptoDigestAlgorithm,
  CryptoEncoding,
  digestStringAsync,
  getRandomBytesAsync,
} from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import {
  buildSupabaseOAuthAuthorizeUrl,
  createSupabaseAuthTransport,
  isRemoteOAuthProviderEnabled,
  type OAuthProviderKind,
} from '../../providers/supabaseAuth';
import type { AuthSession } from '../../types/authSync';
import { DomainError } from '../../utils/errors';

if (typeof WebBrowser.maybeCompleteAuthSession === 'function') {
  WebBrowser.maybeCompleteAuthSession();
}

export type OAuthCallbackResult =
  { kind: 'code'; code: string } | { kind: 'error'; error: string };

/**
 * Pure parser for Supabase PKCE OAuth redirect URLs (query or hash params).
 */
export function parseOAuthCallbackUrl(
  rawUrl: string,
): OAuthCallbackResult | null {
  try {
    const parsed = new URL(rawUrl);
    const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
    const code =
      parsed.searchParams.get('code')?.trim() ||
      hashParams.get('code')?.trim() ||
      '';
    if (code) return { kind: 'code', code };
    const error =
      parsed.searchParams.get('error')?.trim() ||
      hashParams.get('error')?.trim() ||
      '';
    if (error) return { kind: 'error', error };
    return null;
  } catch {
    return null;
  }
}

async function generatePkcePair(): Promise<{
  verifier: string;
  challenge: string;
}> {
  const bytes = await getRandomBytesAsync(32);
  const verifier = Array.from(bytes, (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
  const digest = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    verifier,
    { encoding: CryptoEncoding.BASE64 },
  );
  const challenge = digest
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return { verifier, challenge };
}

/**
 * Launches Supabase Auth PKCE flow in an in-app browser session.
 * Works across Expo Go, iOS, and Android once the provider is enabled in Supabase.
 * Returns `null` when the user cancels/dismisses the browser window.
 */
export async function startSupabaseOAuthSignIn(
  provider: OAuthProviderKind,
): Promise<AuthSession | null> {
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
  const supabaseAnonKey =
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new DomainError('CONFIG_REQUIRED');
  }

  const enabled = await isRemoteOAuthProviderEnabled(provider, {
    url: supabaseUrl,
    anonKey: supabaseAnonKey,
  });
  if (!enabled) {
    throw new DomainError('AUTH_PROVIDER_UNSUPPORTED');
  }

  const { verifier, challenge } = await generatePkcePair();
  const redirectTo = Linking.createURL('auth/callback');
  const authorizeUrl = buildSupabaseOAuthAuthorizeUrl({
    url: supabaseUrl,
    provider,
    redirectTo,
    codeChallenge: challenge,
  });

  const browserResult = await WebBrowser.openAuthSessionAsync(
    authorizeUrl,
    redirectTo,
  );
  if (browserResult.type !== 'success' || !browserResult.url) {
    return null;
  }

  const callback = parseOAuthCallbackUrl(browserResult.url);
  if (!callback || callback.kind !== 'code') {
    throw new DomainError('AUTH_UNAVAILABLE');
  }

  const transport = createSupabaseAuthTransport({
    url: supabaseUrl,
    anonKey: supabaseAnonKey,
  });
  return transport.exchangeOAuthCode!(callback.code, verifier, provider);
}
