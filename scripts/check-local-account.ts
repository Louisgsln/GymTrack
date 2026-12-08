import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createSupabaseAuthTransport } from '../src/providers/supabaseAuth';

const api = 'http://127.0.0.1:54321',
  inbox = 'http://127.0.0.1:54324';
async function openEmail(email: string, flow: 'signup' | 'recovery') {
  for (let attempt = 0; attempt < 30; attempt++) {
    const list = (await (await fetch(inbox + '/api/v1/messages')).json()) as {
      messages: { ID: string; To: { Address: string }[] }[];
    };
    for (const item of list.messages.filter((m) =>
      m.To.some((to) => to.Address === email),
    )) {
      const message = (await (
        await fetch(inbox + '/api/v1/message/' + item.ID)
      ).json()) as { HTML: string };
      const links = [...message.HTML.matchAll(/href="([^"]+)"/g)].map(
        (m) => new URL(m[1]!.replaceAll('&amp;', '&'), api),
      );
      const link = links.find(
        (url) =>
          url.pathname.endsWith('/verify') &&
          url.searchParams.get('type') === flow,
      );
      if (link) {
        assert.equal(link.origin, api);
        const response = await fetch(link, { redirect: 'manual' });
        assert.ok(
          [302, 303].includes(response.status),
          'Expected mail link to redirect to the app',
        );
        return new URL(response.headers.get('location')!);
      }
    }
    await delay(400);
  }
  throw new Error('Missing local confirmation email for ' + flow);
}
/** Only the ephemeral loopback stack and its local mailbox are exercised. */
export async function runCli() {
  const key = process.env.ANON_KEY;
  assert.ok(key, 'Missing Supabase CLI local anon key');
  const transport = createSupabaseAuthTransport({ url: api, anonKey: key });
  const email = `gymtrack-${randomUUID()}@example.com`,
    password = randomBytes(20).toString('hex'),
    next = randomBytes(20).toString('hex');
  await assert.rejects(transport.signUpWithEmail(email, password), {
    code: 'AUTH_CONFIRM_EMAIL',
  });
  await assert.rejects(transport.signInWithEmail(email, password), {
    code: 'AUTH_EMAIL_UNCONFIRMED',
  });
  const confirmation = await openEmail(email, 'signup');
  assert.equal(
    confirmation.protocol + '//' + confirmation.host + confirmation.pathname,
    'gymtrack://account/login',
  );
  const session = await transport.signInWithEmail(email, password);
  assert.equal(session.email, email);
  assert.equal(session.emailVerified, true);
  const renewed = await transport.refreshSession(session.refreshToken!);
  assert.equal(renewed.accountId, session.accountId);
  await transport.signOut(renewed.accessToken);
  const verifier = randomBytes(32).toString('hex'),
    challenge = createHash('sha256').update(verifier).digest('base64url');
  await delay(1100);
  await transport.requestPasswordReset(email, challenge);
  const recovery = await openEmail(email, 'recovery');
  assert.equal(
    recovery.protocol + '//' + recovery.host + recovery.pathname,
    'gymtrack://account/recovery',
  );
  const code = recovery.searchParams.get('code');
  assert.ok(code);
  const reset = await transport.exchangeRecoveryCode!(code, verifier);
  assert.equal(reset.accountId, session.accountId);
  await transport.updatePassword!(reset.accessToken, next);
  await assert.rejects(transport.signInWithEmail(email, password), {
    code: 'AUTH_INVALID_CREDENTIALS',
  });
  assert.equal(
    (await transport.signInWithEmail(email, next)).accountId,
    session.accountId,
  );
  console.log(
    'Email confirmation, sign-in, session refresh, sign-out and password recovery passed.',
  );
}
