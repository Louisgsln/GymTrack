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
const pending = z.object({
  verifier: z.string(),
  email: z.string(),
  sentAt: z.number(),
  codeHash: z.string().optional(),
  session: authSessionSchema.optional(),
});
const sha = (value: string) =>
  digestStringAsync(CryptoDigestAlgorithm.SHA256, value, {
    encoding: CryptoEncoding.BASE64,
  });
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
  await store.setItem(
    key,
    JSON.stringify({ verifier, email, sentAt: Date.now() }),
  );
  await transport.requestPasswordReset(email, challenge);
}
export async function finishRecovery(code: string, password: string) {
  validatePasswordStrength(password);
  const saved = await store.getItem(key);
  const value = saved ? pending.safeParse(JSON.parse(saved)) : null;
  if (
    !code ||
    !value?.success ||
    Date.now() - value.data.sentAt > 24 * 60 * 60 * 1000
  )
    throw new DomainError('AUTH_SESSION_EXPIRED');
  const transport = createSupabaseAuthTransport(),
    codeHash = await sha(code);
  const session =
    value.data.codeHash === codeHash && value.data.session
      ? value.data.session
      : await transport.exchangeRecoveryCode!(code, value.data.verifier);
  if (
    session.email?.toLowerCase() !== value.data.email.toLowerCase() ||
    Date.parse(session.expiresAt) <= Date.now()
  )
    throw new DomainError('AUTH_SESSION_EXPIRED');
  await store.setItem(
    key,
    JSON.stringify({ ...value.data, codeHash, session }),
  );
  await transport.updatePassword!(session.accessToken, password);
  await store.deleteItem(key);
}
