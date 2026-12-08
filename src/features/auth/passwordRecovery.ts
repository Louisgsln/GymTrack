import {
  CryptoDigestAlgorithm,
  CryptoEncoding,
  digestStringAsync,
  getRandomBytesAsync,
} from 'expo-crypto';
import {
  createExpoSecureSessionStore,
  createSupabaseAuthTransport,
} from '../../providers/supabaseAuth';
import { validateEmail, validatePasswordStrength } from '../../services/auth';
import { authSessionSchema } from '../../types/authSync';
import { DomainError } from '../../utils/errors';
import { z } from 'zod';

const store = createExpoSecureSessionStore();
const key = 'gymtrack.auth.recovery.v1';
const sessionKey = 'gymtrack.auth.recovery.session.v1';
const pending = z.object({
  verifier: z.string(),
  email: z.string(),
  sentAt: z.number(),
  codeHash: z.string().optional(),
  session: authSessionSchema.optional(),
});
const recoveryTokenSchema = z.object({
  accessToken: z.string().min(1),
  email: z.string().nullable(),
  expiresAt: z.string().min(1),
});
const sha = (value: string) =>
  digestStringAsync(CryptoDigestAlgorithm.SHA256, value, {
    encoding: CryptoEncoding.BASE64,
  });

async function readSavedRecoveryToken() {
  const raw = await store.getItem(sessionKey);
  if (!raw) return null;
  try {
    const parsed = recoveryTokenSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function sendRecovery(emailInput: string) {
  const email = validateEmail(emailInput),
    transport = createSupabaseAuthTransport();
  const verifier = Array.from(await getRandomBytesAsync(32), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('');
  const challenge = (await sha(verifier))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  await transport.requestPasswordReset(email, challenge);
  await store.deleteItem(sessionKey);
  await store.setItem(
    key,
    JSON.stringify({ verifier, email, sentAt: Date.now() }),
  );
}
export async function finishRecovery(code: string, password: string) {
  validatePasswordStrength(password);
  const saved = await store.getItem(key);
  let record: unknown;
  try {
    record = saved && JSON.parse(saved);
  } catch {
    throw new DomainError('AUTH_SESSION_EXPIRED');
  }
  const value = pending.safeParse(record);
  if (
    !code ||
    !value.success ||
    Date.now() - value.data.sentAt > 24 * 60 * 60 * 1000
  )
    throw new DomainError('AUTH_SESSION_EXPIRED');
  const transport = createSupabaseAuthTransport(),
    codeHash = await sha(code);
  const savedToken =
    value.data.codeHash === codeHash
      ? ((await readSavedRecoveryToken()) ??
        (value.data.session
          ? {
              accessToken: value.data.session.accessToken,
              email: value.data.session.email,
              expiresAt: value.data.session.expiresAt,
            }
          : null))
      : null;
  const recoveryToken =
    savedToken ??
    (await (async () => {
      const exchanged = await transport.exchangeRecoveryCode!(
        code,
        value.data.verifier,
      );
      return {
        accessToken: exchanged.accessToken,
        email: exchanged.email,
        expiresAt: exchanged.expiresAt,
      };
    })());
  if (
    recoveryToken.email?.toLowerCase() !== value.data.email.toLowerCase() ||
    Date.parse(recoveryToken.expiresAt) <= Date.now()
  )
    throw new DomainError('AUTH_SESSION_EXPIRED');
  await store.setItem(
    key,
    JSON.stringify({
      verifier: value.data.verifier,
      email: value.data.email,
      sentAt: value.data.sentAt,
      codeHash,
    }),
  );
  await store.setItem(sessionKey, JSON.stringify(recoveryToken));
  await transport.updatePassword!(recoveryToken.accessToken, password);
  await store.deleteItem(sessionKey);
  await store.deleteItem(key);
}
