import { describe, expect, it, vi } from 'vitest';
import {
  buildSupabaseOAuthAuthorizeUrl,
  createSupabaseAuthTransport,
  isRemoteOAuthProviderEnabled,
} from '../src/providers/supabaseAuth';
import { parseOAuthCallbackUrl } from '../src/features/auth/socialOAuth';

vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { BASE64: 'base64' },
  digestStringAsync: vi.fn(async () => 'abc'),
  getRandomBytesAsync: vi.fn(async () => new Uint8Array(32)),
}));
vi.mock('expo-linking', () => ({
  createURL: vi.fn((path: string) => `gymtrack://${path}`),
}));
vi.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: vi.fn(),
  openAuthSessionAsync: vi.fn(),
}));

describe('Supabase PKCE OAuth (Apple & Google)', () => {
  it('builds a valid S256 PKCE authorize URL', () => {
    const url = new URL(
      buildSupabaseOAuthAuthorizeUrl({
        url: 'https://demo.supabase.co/',
        provider: 'GOOGLE',
        redirectTo: 'gymtrack://auth/callback',
        codeChallenge: 'challenge-xyz',
      }),
    );
    expect(url.origin + url.pathname).toBe(
      'https://demo.supabase.co/auth/v1/authorize',
    );
    expect(url.searchParams.get('provider')).toBe('google');
    expect(url.searchParams.get('redirect_to')).toBe(
      'gymtrack://auth/callback',
    );
    expect(url.searchParams.get('code_challenge')).toBe('challenge-xyz');
    expect(url.searchParams.get('code_challenge_method')).toBe('s256');
  });

  it('parses code and error from query or hash callback URLs', () => {
    expect(
      parseOAuthCallbackUrl('gymtrack://auth/callback?code=pkce-123'),
    ).toEqual({ kind: 'code', code: 'pkce-123' });
    expect(
      parseOAuthCallbackUrl('exp://127.0.0.1:8081/--/auth/callback#code=h-456'),
    ).toEqual({ kind: 'code', code: 'h-456' });
    expect(
      parseOAuthCallbackUrl('gymtrack://auth/callback?error=access_denied'),
    ).toEqual({ kind: 'error', error: 'access_denied' });
    expect(parseOAuthCallbackUrl('not a url')).toBeNull();
  });

  it('checks enabled providers from Supabase public settings endpoint', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      json: async () => ({ external: { google: true, apple: false } }),
    })) as unknown as typeof fetch;

    expect(
      await isRemoteOAuthProviderEnabled('GOOGLE', {
        url: 'https://demo.supabase.co',
        anonKey: 'anon-key',
        fetchFn,
      }),
    ).toBe(true);
    expect(
      await isRemoteOAuthProviderEnabled('APPLE', {
        url: 'https://demo.supabase.co',
        anonKey: 'anon-key',
        fetchFn,
      }),
    ).toBe(false);
  });

  it('exchanges PKCE auth code for a validated AuthSession preserving provider', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          access_token: 'access-jwt',
          refresh_token: 'refresh-jwt',
          expires_in: 3600,
          user: {
            id: '11111111-1111-4111-8111-111111111111',
            email: 'athlete@example.com',
            email_confirmed_at: '2026-12-18T10:00:00.000Z',
          },
        }),
    })) as unknown as typeof fetch;

    const transport = createSupabaseAuthTransport({
      url: 'https://demo.supabase.co',
      anonKey: 'anon-key',
      fetchFn,
    });

    const session = await transport.exchangeOAuthCode!(
      'pkce-code',
      'pkce-verifier',
      'APPLE',
    );
    expect(session.provider).toBe('APPLE');
    expect(session.accountId).toBe('11111111-1111-4111-8111-111111111111');
    expect(session.email).toBe('athlete@example.com');
    expect(fetchFn).toHaveBeenCalledWith(
      'https://demo.supabase.co/auth/v1/token?grant_type=pkce',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          auth_code: 'pkce-code',
          code_verifier: 'pkce-verifier',
        }),
      }),
    );
  });
});
