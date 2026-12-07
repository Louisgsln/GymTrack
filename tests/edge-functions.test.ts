import { describe, expect, it, vi } from 'vitest';
import {
  assertSafePublicHttpsUrl,
  computeHmacSha256Hex,
  extractBearerToken,
  SsrfGuardError,
  verifyHmacSha256Signature,
} from '../supabase/functions/_shared/http';
import {
  ACCOUNT_DELETE_BUCKETS,
  handleAccountDeleteRequest,
  type AccountDeleteBucket,
  type AccountDeletionRequestRecord,
} from '../supabase/functions/account-delete/index';
import {
  handleBillingWebhookRequest,
  type PersistBillingEventInput,
} from '../supabase/functions/billing-webhook/index';
import {
  extractSchemaOrgRecipe,
  handleRecipeImportRequest,
} from '../supabase/functions/recipe-import/index';
import { handleSmartLoggingRequest } from '../supabase/functions/smart-logging/index';
import { handleUsdaProxyRequest } from '../supabase/functions/usda-proxy/index';

const AUTH_HEADER = { Authorization: 'Bearer test-jwt-token' };
const OWNER_UUID = '11111111-2222-4333-8444-555555555555';

describe('supabase/functions/_shared/http', () => {
  it('extracts valid Bearer tokens and rejects missing/malformed headers', () => {
    expect(
      extractBearerToken(
        new Request('https://gymtrack.app/test', {
          headers: { Authorization: 'Bearer abc.def.ghi' },
        }),
      ),
    ).toBe('abc.def.ghi');
    expect(
      extractBearerToken(
        new Request('https://gymtrack.app/test', {
          headers: { authorization: 'bearer lower-case-token' },
        }),
      ),
    ).toBe('lower-case-token');
    expect(
      extractBearerToken(new Request('https://gymtrack.app/test')),
    ).toBeNull();
    expect(
      extractBearerToken(
        new Request('https://gymtrack.app/test', {
          headers: { Authorization: 'Basic dXNlcjpwYXNz' },
        }),
      ),
    ).toBeNull();
    expect(
      extractBearerToken(
        new Request('https://gymtrack.app/test', {
          headers: { Authorization: 'Bearer ' },
        }),
      ),
    ).toBeNull();
  });

  it('permits public https:// URLs on standard port 443', () => {
    const parsed = assertSafePublicHttpsUrl(
      'https://www.seriouseats.com/chicken-recipe',
    );
    expect(parsed.hostname).toBe('www.seriouseats.com');
    const explicit443 = assertSafePublicHttpsUrl(
      'https://recipes.example.com:443/oats',
    );
    expect(explicit443.hostname).toBe('recipes.example.com');
  });

  it.each([
    ['http scheme', 'http://example.com/recipe'],
    ['file scheme', 'file:///etc/passwd'],
    ['credentials in URL', 'https://user:pass@example.com/recipe'],
    ['localhost', 'https://localhost/recipe'],
    ['subdomain localhost', 'https://api.localhost/recipe'],
    ['.local hostname', 'https://printer.local/recipe'],
    [
      '.internal hostname',
      'https://metadata.google.internal/computeMetadata/v1/',
    ],
    ['single-label hostname', 'https://redis/'],
    ['IPv4 loopback', 'https://127.0.0.1/admin'],
    ['IPv4 loopback alternate', 'https://127.0.1.1/admin'],
    ['IPv4 private 10/8', 'https://10.0.0.5/secret'],
    ['IPv4 private 172.16/12 low', 'https://172.16.0.1/secret'],
    ['IPv4 private 172.16/12 high', 'https://172.31.255.254/secret'],
    ['IPv4 private 192.168/16', 'https://192.168.1.10/secret'],
    [
      'IPv4 link-local / AWS metadata',
      'https://169.254.169.254/latest/meta-data/',
    ],
    ['IPv4 unspecified 0/8', 'https://0.0.0.0/'],
    ['IPv6 loopback', 'https://[::1]/'],
    ['IPv6 ULA fc00::/7', 'https://[fc00::1]/'],
    ['IPv6 ULA fd00::/8', 'https://[fd12:3456::1]/'],
    ['IPv6 link-local fe80::/10', 'https://[fe80::1]/'],
    ['IPv4-mapped IPv6 loopback', 'https://[::ffff:127.0.0.1]/'],
    ['IPv4-mapped IPv6 metadata', 'https://[::ffff:169.254.169.254]/'],
    ['non-standard port 8080', 'https://example.com:8080/recipe'],
    ['non-standard port 8443', 'https://example.com:8443/recipe'],
  ])('blocks SSRF target: %s (%s)', (_label, url) => {
    expect(() => assertSafePublicHttpsUrl(url)).toThrow(SsrfGuardError);
  });

  it('verifies HMAC-SHA256 signatures in constant time and rejects tampered/invalid ones', async () => {
    const secret = 'super-secret-webhook-key';
    const payload = JSON.stringify({ eventId: 'evt_1', tier: 'PRO' });
    const sig = await computeHmacSha256Hex(payload, secret);

    expect(await verifyHmacSha256Signature(payload, sig, secret)).toBe(true);
    expect(
      await verifyHmacSha256Signature(payload, `sha256=${sig}`, secret),
    ).toBe(true);
    expect(await verifyHmacSha256Signature(`${payload} `, sig, secret)).toBe(
      false,
    );
    expect(
      await verifyHmacSha256Signature(payload, `${sig.slice(0, -1)}0`, secret),
    ).toBe(false);
    expect(await verifyHmacSha256Signature(payload, 'not-hex', secret)).toBe(
      false,
    );
    expect(await verifyHmacSha256Signature(payload, sig, '')).toBe(false);
  });
});

describe('supabase/functions/usda-proxy', () => {
  it('requires Bearer authentication and returns 503 CONFIG_REQUIRED when USDA_API_KEY is absent', async () => {
    const unauth = await handleUsdaProxyRequest(
      new Request('https://gymtrack.app/functions/v1/usda-proxy?q=chicken'),
      { USDA_API_KEY: 'secret-key' },
    );
    expect(unauth.status).toBe(401);

    const missingKey = await handleUsdaProxyRequest(
      new Request('https://gymtrack.app/functions/v1/usda-proxy?q=chicken', {
        headers: AUTH_HEADER,
      }),
      {},
    );
    expect(missingKey.status).toBe(503);
    const body = (await missingKey.json()) as { error: { code: string } };
    expect(body.error.code).toBe('CONFIG_REQUIRED');
  });

  it('proxies search queries to api.nal.usda.gov and returns normalized foods without leaking USDA_API_KEY', async () => {
    const secretApiKey = 'USDA_SUPER_SECRET_KEY_999';
    let capturedUrl = '';
    const fetchFn: typeof fetch = vi.fn(async (input) => {
      capturedUrl = String(input);
      return new Response(
        JSON.stringify({
          totalHits: 1,
          foods: [
            {
              fdcId: 171077,
              description:
                'Chicken, broilers or fryers, breast, meat only, raw',
              dataType: 'SR Legacy',
              foodCategory: 'Poultry Products',
              foodNutrients: [
                { nutrientId: 1008, unitName: 'KCAL', value: 120 },
                { nutrientId: 1003, unitName: 'G', value: 22.5 },
                { nutrientId: 1005, unitName: 'G', value: 0 },
                { nutrientId: 1004, unitName: 'G', value: 2.62 },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const res = await handleUsdaProxyRequest(
      new Request(
        'https://gymtrack.app/functions/v1/usda-proxy?q=chicken+breast&pageSize=5',
        { headers: AUTH_HEADER },
      ),
      { USDA_API_KEY: secretApiKey },
      { fetchFn },
    );

    expect(res.status).toBe(200);
    expect(capturedUrl).toContain(
      'https://api.nal.usda.gov/fdc/v1/foods/search',
    );
    expect(capturedUrl).toContain('pageSize=5');
    expect(capturedUrl).toContain(`api_key=${secretApiKey}`);

    const rawText = await res.text();
    expect(rawText).not.toContain(secretApiKey);

    const json = JSON.parse(rawText) as {
      provider: string;
      totalHits: number;
      items: {
        fdcId: number;
        name: string;
        nutrients: Record<string, { amount: number; unit: string }>;
      }[];
    };
    expect(json.provider).toBe('usda_fdc');
    expect(json.totalHits).toBe(1);
    expect(json.items).toHaveLength(1);
    expect(json.items[0]?.fdcId).toBe(171077);
    expect(json.items[0]?.nutrients.energy_kcal).toEqual({
      amount: 120,
      unit: 'kcal',
    });
    expect(json.items[0]?.nutrients.protein).toEqual({
      amount: 22.5,
      unit: 'g',
    });
  });

  it('proxies fdcId lookup and never leaks USDA_API_KEY on upstream failure', async () => {
    const secretApiKey = 'USDA_SECRET_FAIL_KEY';
    const okFetch: typeof fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          fdcId: 171077,
          description: 'Chicken Breast',
          foodNutrients: [
            { nutrient: { id: 1003, unitName: 'g' }, amount: 31 },
          ],
        }),
        { status: 200 },
      );
    });

    const okRes = await handleUsdaProxyRequest(
      new Request('https://gymtrack.app/functions/v1/usda-proxy?fdcId=171077', {
        headers: AUTH_HEADER,
      }),
      { USDA_API_KEY: secretApiKey },
      { fetchFn: okFetch },
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { item: { fdcId: number } };
    expect(okJson.item.fdcId).toBe(171077);

    const failingFetch: typeof fetch = vi.fn(async () => {
      throw new Error(`network fail for api_key=${secretApiKey}`);
    });
    const failRes = await handleUsdaProxyRequest(
      new Request('https://gymtrack.app/functions/v1/usda-proxy?fdcId=171077', {
        headers: AUTH_HEADER,
      }),
      { USDA_API_KEY: secretApiKey },
      { fetchFn: failingFetch },
    );
    expect(failRes.status).toBe(502);
    expect(await failRes.text()).not.toContain(secretApiKey);
  });

  it('rejects out-of-range pageSize values', async () => {
    const res = await handleUsdaProxyRequest(
      new Request(
        'https://gymtrack.app/functions/v1/usda-proxy?q=oats&pageSize=99',
        {
          headers: AUTH_HEADER,
        },
      ),
      { USDA_API_KEY: 'key' },
    );
    expect(res.status).toBe(400);
  });
});

describe('supabase/functions/recipe-import', () => {
  it('blocks private/internal/metadata URLs with 400 SSRF_BLOCKED (including redirects)', async () => {
    const fetchSpy = vi.fn();
    for (const badUrl of [
      'http://example.com/recipe',
      'https://169.254.169.254/latest/meta-data/',
      'https://192.168.1.50/recipe',
      'https://localhost/recipe',
      'https://[::1]/recipe',
    ]) {
      const res = await handleRecipeImportRequest(
        new Request('https://gymtrack.app/functions/v1/recipe-import', {
          method: 'POST',
          headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: badUrl }),
        }),
        {},
        { fetchFn: fetchSpy },
      );
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe('SSRF_BLOCKED');
    }
    expect(fetchSpy).not.toHaveBeenCalled();

    // Redirect to internal metadata IP must also be blocked
    const redirectFetch: typeof fetch = vi.fn(async () => {
      return new Response(null, {
        status: 302,
        headers: { Location: 'https://169.254.169.254/latest/meta-data/' },
      });
    });
    const redirectRes = await handleRecipeImportRequest(
      new Request('https://gymtrack.app/functions/v1/recipe-import', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: 'https://public-recipes.example.com/start',
        }),
      }),
      {},
      { fetchFn: redirectFetch },
    );
    expect(redirectRes.status).toBe(400);
    const redirectBody = (await redirectRes.json()) as {
      error: { code: string };
    };
    expect(redirectBody.error.code).toBe('SSRF_BLOCKED');
  });

  it('extracts schema.org/Recipe JSON-LD (including @graph) and always requires confirmation', async () => {
    const htmlWithGraph = `<!doctype html>
      <html>
        <head>
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@graph": [
                { "@type": "WebPage", "name": "Blog" },
                {
                  "@type": "Recipe",
                  "name": "High-Protein Overnight Oats",
                  "description": "Quick breakfast bowl",
                  "recipeYield": "2 servings",
                  "prepTime": "PT10M",
                  "cookTime": "PT0M",
                  "totalTime": "PT10M",
                  "recipeIngredient": ["80g rolled oats", "30g whey protein", "250ml milk"],
                  "recipeInstructions": [
                    { "@type": "HowToStep", "text": "Mix oats and whey." },
                    { "@type": "HowToStep", "text": "Refrigerate overnight." }
                  ],
                  "nutrition": { "@type": "NutritionInformation", "calories": "420 kcal", "proteinContent": "35g" }
                }
              ]
            }
          </script>
        </head>
        <body>Recipe</body>
      </html>`;

    const fetchFn: typeof fetch = vi.fn(async () => {
      return new Response(htmlWithGraph, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    });

    const res = await handleRecipeImportRequest(
      new Request('https://gymtrack.app/functions/v1/recipe-import', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: 'https://recipes.example.com/overnight-oats',
        }),
      }),
      {},
      { fetchFn },
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      requiresConfirmation: boolean;
      autoSaved: boolean;
      draft: {
        title: string;
        servings: number;
        prepTimeMinutes: number;
        ingredients: string[];
        instructions: string[];
      };
    };
    expect(body.requiresConfirmation).toBe(true);
    expect(body.autoSaved).toBe(false);
    expect(body.draft.title).toBe('High-Protein Overnight Oats');
    expect(body.draft.servings).toBe(2);
    expect(body.draft.prepTimeMinutes).toBe(10);
    expect(body.draft.ingredients).toEqual([
      '80g rolled oats',
      '30g whey protein',
      '250ml milk',
    ]);
    expect(body.draft.instructions).toEqual([
      'Mix oats and whey.',
      'Refrigerate overnight.',
    ]);

    expect(
      extractSchemaOrgRecipe(
        '<html><body>No recipe</body></html>',
        'https://a.com',
      ),
    ).toBeNull();
  });

  it('enforces the <= 2 MB HTML size cap on both Content-Length and streamed responses', async () => {
    const oversizedHeaderFetch: typeof fetch = vi.fn(async () => {
      return new Response('small', {
        status: 200,
        headers: { 'Content-Length': String(3 * 1024 * 1024) },
      });
    });
    const headerRes = await handleRecipeImportRequest(
      new Request('https://gymtrack.app/functions/v1/recipe-import', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://recipes.example.com/huge' }),
      }),
      {},
      { fetchFn: oversizedHeaderFetch },
    );
    expect(headerRes.status).toBe(413);

    const streamFetch: typeof fetch = vi.fn(async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(600));
          controller.enqueue(new Uint8Array(600));
          controller.close();
        },
      });
      return new Response(stream, { status: 200 });
    });
    const streamRes = await handleRecipeImportRequest(
      new Request('https://gymtrack.app/functions/v1/recipe-import', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: 'https://recipes.example.com/stream-huge',
        }),
      }),
      {},
      { fetchFn: streamFetch, maxBytes: 1000 },
    );
    expect(streamRes.status).toBe(413);
  });
});

describe('supabase/functions/smart-logging', () => {
  it('requires Bearer JWT and returns 503 CONFIG_REQUIRED when server provider env vars are absent', async () => {
    const unauth = await handleSmartLoggingRequest(
      new Request('https://gymtrack.app/functions/v1/smart-logging', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'VOICE',
          payload: { transcript: '2 eggs' },
        }),
      }),
      {
        SMART_LOG_PROVIDER_URL: 'https://vision.example.com/parse',
        SMART_LOG_API_KEY: 'key',
      },
    );
    expect(unauth.status).toBe(401);

    const unconfigured = await handleSmartLoggingRequest(
      new Request('https://gymtrack.app/functions/v1/smart-logging', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'MEAL_SCAN',
          payload: { imageBase64: 'AAAA' },
        }),
      }),
      {},
    );
    expect(unconfigured.status).toBe(503);
    const body = (await unconfigured.json()) as { error: { code: string } };
    expect(body.error.code).toBe('CONFIG_REQUIRED');
  });

  it('forces requiresConfirmation, isEstimate, and ephemeralMediaDeleted to true even if provider tries to override them', async () => {
    const providerClient = vi.fn(async () => ({
      provider: 'mock-vision-v1',
      items: [
        {
          name: 'Grilled Salmon',
          quantity: 180,
          unit: 'g',
          calories: 374,
          protein: 39.6,
          carbohydrates: 0,
          fat: 22.1,
          confidence: 0.87,
        },
      ],
      requiresConfirmation: false,
      isEstimate: false,
      ephemeralMediaDeleted: false,
    }));

    const res = await handleSmartLoggingRequest(
      new Request('https://gymtrack.app/functions/v1/smart-logging', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'MEAL_SCAN',
          payload: { imageBase64: 'ZmFrZS1pbWFnZQ==', locale: 'fr' },
        }),
      }),
      {
        SMART_LOG_PROVIDER_URL: 'https://vision.example.com/analyze',
        SMART_LOG_API_KEY: 'secret-provider-key',
      },
      { providerClient },
    );

    expect(res.status).toBe(200);
    expect(providerClient).toHaveBeenCalledTimes(1);
    const json = (await res.json()) as {
      mode: string;
      requiresConfirmation: boolean;
      isEstimate: boolean;
      ephemeralMediaDeleted: boolean;
      autoLogged: boolean;
      items: { name: string; calories: number }[];
    };
    expect(json.mode).toBe('MEAL_SCAN');
    expect(json.requiresConfirmation).toBe(true);
    expect(json.isEstimate).toBe(true);
    expect(json.ephemeralMediaDeleted).toBe(true);
    expect(json.autoLogged).toBe(false);
    expect(json.items[0]?.name).toBe('Grilled Salmon');
    expect(json.items[0]?.calories).toBe(374);
  });

  it('supports VOICE mode and rejects invalid modes or payloads', async () => {
    const providerClient = vi.fn(async () => ({
      transcript: '200g riz basmati',
      items: [
        {
          name: 'Basmati Rice',
          quantity: 200,
          unit: 'g',
          calories: 260,
          protein: 5.4,
          carbohydrates: 56,
          fat: 0.6,
          confidence: 0.92,
        },
      ],
    }));

    const voiceRes = await handleSmartLoggingRequest(
      new Request('https://gymtrack.app/functions/v1/smart-logging', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'VOICE',
          payload: { transcript: '200g riz basmati' },
        }),
      }),
      {
        SMART_LOG_PROVIDER_URL: 'https://voice.example.com/parse',
        SMART_LOG_API_KEY: 'secret',
      },
      { providerClient },
    );
    expect(voiceRes.status).toBe(200);
    const voiceJson = (await voiceRes.json()) as {
      transcript: string;
      requiresConfirmation: boolean;
      isEstimate: boolean;
      ephemeralMediaDeleted: boolean;
    };
    expect(voiceJson.transcript).toBe('200g riz basmati');
    expect(voiceJson.requiresConfirmation).toBe(true);
    expect(voiceJson.isEstimate).toBe(true);
    expect(voiceJson.ephemeralMediaDeleted).toBe(true);

    const badModeRes = await handleSmartLoggingRequest(
      new Request('https://gymtrack.app/functions/v1/smart-logging', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'AI_COACH', payload: { text: 'hi' } }),
      }),
      {
        SMART_LOG_PROVIDER_URL: 'https://voice.example.com/parse',
        SMART_LOG_API_KEY: 'secret',
      },
    );
    expect(badModeRes.status).toBe(400);
  });
});

describe('supabase/functions/billing-webhook', () => {
  const secret = 'billing-webhook-hmac-secret';

  it('returns 503 CONFIG_REQUIRED when secret unset and 401 INVALID_SIGNATURE on bad signature', async () => {
    const payload = JSON.stringify({
      eventId: 'rc_evt_001',
      ownerId: OWNER_UUID,
      tier: 'PRO_PLUS',
      status: 'ACTIVE',
      provider: 'REVENUECAT',
      periodEnd: '2027-01-01T00:00:00.000Z',
    });

    const missingSecret = await handleBillingWebhookRequest(
      new Request('https://gymtrack.app/functions/v1/billing-webhook', {
        method: 'POST',
        body: payload,
      }),
      {},
    );
    expect(missingSecret.status).toBe(503);

    const badSig = await handleBillingWebhookRequest(
      new Request('https://gymtrack.app/functions/v1/billing-webhook', {
        method: 'POST',
        headers: { 'x-gymtrack-signature': '0'.repeat(64) },
        body: payload,
      }),
      { BILLING_WEBHOOK_SECRET: secret },
    );
    expect(badSig.status).toBe(401);
    const badJson = (await badSig.json()) as { error: { code: string } };
    expect(badJson.error.code).toBe('INVALID_SIGNATURE');
  });

  it('verifies HMAC signature, computes server-verified entitlements, and enforces idempotency', async () => {
    const seenEventIds = new Set<string>();
    const persistedInputs: PersistBillingEventInput[] = [];
    const persistBillingEvent = vi.fn(
      async (input: PersistBillingEventInput) => {
        if (seenEventIds.has(input.event.eventId)) {
          return { status: 'DUPLICATE' as const };
        }
        seenEventIds.add(input.event.eventId);
        persistedInputs.push(input);
        return { status: 'APPLIED' as const };
      },
    );

    const rawBody = JSON.stringify({
      eventId: 'stripe_evt_42',
      ownerId: OWNER_UUID,
      tier: 'PRO_PLUS',
      status: 'ACTIVE',
      provider: 'STRIPE',
      periodEnd: '2027-06-01T00:00:00.000Z',
    });
    const signature = await computeHmacSha256Hex(rawBody, secret);

    const firstRes = await handleBillingWebhookRequest(
      new Request('https://gymtrack.app/functions/v1/billing-webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-gymtrack-signature': signature,
        },
        body: rawBody,
      }),
      { BILLING_WEBHOOK_SECRET: secret },
      { persistBillingEvent, now: () => '2026-12-07T22:00:00.000Z' },
    );

    expect(firstRes.status).toBe(200);
    const firstJson = (await firstRes.json()) as {
      processed: boolean;
      idempotentDuplicate: boolean;
      serverVerified: boolean;
      subscription: { effectiveTier: string; billingProvider: string };
      entitlements: { featureKey: string; enabled: boolean }[];
    };
    expect(firstJson.processed).toBe(true);
    expect(firstJson.idempotentDuplicate).toBe(false);
    expect(firstJson.serverVerified).toBe(true);
    expect(firstJson.subscription.effectiveTier).toBe('PRO_PLUS');
    expect(firstJson.subscription.billingProvider).toBe('STRIPE');
    expect(firstJson.entitlements).toHaveLength(10);
    expect(
      firstJson.entitlements.find((e) => e.featureKey === 'MEAL_SCAN')?.enabled,
    ).toBe(true);
    expect(
      firstJson.entitlements.find((e) => e.featureKey === 'VOICE_LOGGING')
        ?.enabled,
    ).toBe(true);

    // Replay same event -> idempotent duplicate
    const secondRes = await handleBillingWebhookRequest(
      new Request('https://gymtrack.app/functions/v1/billing-webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-gymtrack-signature': signature,
        },
        body: rawBody,
      }),
      { BILLING_WEBHOOK_SECRET: secret },
      { persistBillingEvent, now: () => '2026-12-07T22:00:05.000Z' },
    );
    expect(secondRes.status).toBe(200);
    const secondJson = (await secondRes.json()) as {
      idempotentDuplicate: boolean;
    };
    expect(secondJson.idempotentDuplicate).toBe(true);
    expect(persistedInputs).toHaveLength(1);
  });

  it('downgrades effectiveTier to FREE when status is EXPIRED', async () => {
    const rawBody = JSON.stringify({
      eventId: 'rc_evt_expired_1',
      ownerId: OWNER_UUID,
      tier: 'PRO_PLUS',
      status: 'EXPIRED',
      provider: 'REVENUECAT',
      periodEnd: '2026-12-01T00:00:00.000Z',
    });
    const signature = await computeHmacSha256Hex(rawBody, secret);

    const res = await handleBillingWebhookRequest(
      new Request('https://gymtrack.app/functions/v1/billing-webhook', {
        method: 'POST',
        headers: { 'x-gymtrack-signature': signature },
        body: rawBody,
      }),
      { BILLING_WEBHOOK_SECRET: secret },
      { persistBillingEvent: async () => ({ status: 'APPLIED' }) },
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      subscription: { effectiveTier: string };
      entitlements: { featureKey: string; enabled: boolean }[];
    };
    expect(json.subscription.effectiveTier).toBe('FREE');
    expect(
      json.entitlements.find((e) => e.featureKey === 'MEAL_SCAN')?.enabled,
    ).toBe(false);
    expect(
      json.entitlements.find((e) => e.featureKey === 'DATA_EXPORT')?.enabled,
    ).toBe(true);
  });
});

describe('supabase/functions/account-delete', () => {
  it('enforces Bearer JWT verification and explicit DELETE confirmation phrase', async () => {
    const noAuth = await handleAccountDeleteRequest(
      new Request('https://gymtrack.app/functions/v1/account-delete', {
        method: 'POST',
        body: JSON.stringify({ confirmed: true, confirmationPhrase: 'DELETE' }),
      }),
      {},
    );
    expect(noAuth.status).toBe(401);

    const invalidToken = await handleAccountDeleteRequest(
      new Request('https://gymtrack.app/functions/v1/account-delete', {
        method: 'POST',
        headers: AUTH_HEADER,
        body: JSON.stringify({ confirmed: true, confirmationPhrase: 'DELETE' }),
      }),
      {},
      { verifyToken: async () => null },
    );
    expect(invalidToken.status).toBe(401);

    const wrongPhrase = await handleAccountDeleteRequest(
      new Request('https://gymtrack.app/functions/v1/account-delete', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true, confirmationPhrase: 'delete' }),
      }),
      {},
      { verifyToken: async () => ({ ownerId: OWNER_UUID }) },
    );
    expect(wrongPhrase.status).toBe(400);
    const wrongJson = (await wrongPhrase.json()) as { error: { code: string } };
    expect(wrongJson.error.code).toBe('CONFIRMATION_REQUIRED');
  });

  it('records account_deletion_requests, purges all 6 private buckets, and executes DB cascade delete', async () => {
    const recordedStatuses: AccountDeletionRequestRecord[] = [];
    const purgedBuckets: AccountDeleteBucket[] = [];
    const cascadeDeletedOwners: string[] = [];

    const res = await handleAccountDeleteRequest(
      new Request('https://gymtrack.app/functions/v1/account-delete', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true, confirmationPhrase: 'DELETE' }),
      }),
      {},
      {
        verifyToken: async () => ({ ownerId: OWNER_UUID }),
        generateId: () => '99999999-8888-4777-8666-555555555555',
        now: () => '2026-12-07T22:10:00.000Z',
        recordDeletionRequest: async (record) => {
          recordedStatuses.push(record);
        },
        purgeStorageBucket: async (ownerId, bucket) => {
          expect(ownerId).toBe(OWNER_UUID);
          purgedBuckets.push(bucket);
          return { deletedCount: 2 };
        },
        deleteAccountCascade: async (ownerId) => {
          cascadeDeletedOwners.push(ownerId);
          return { deletedUser: true };
        },
      },
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      deleted: boolean;
      requestId: string;
      ownerId: string;
      status: string;
      bucketsPurged: string[];
      totalFilesPurged: number;
    };
    expect(json.deleted).toBe(true);
    expect(json.requestId).toBe('99999999-8888-4777-8666-555555555555');
    expect(json.ownerId).toBe(OWNER_UUID);
    expect(json.status).toBe('COMPLETED');
    expect(json.bucketsPurged).toEqual([...ACCOUNT_DELETE_BUCKETS]);
    expect(json.totalFilesPurged).toBe(12);

    expect(purgedBuckets).toEqual([
      'avatars',
      'workout-media',
      'progress-photos',
      'meal-scan-temp',
      'recipe-images',
      'community-media',
    ]);
    expect(cascadeDeletedOwners).toEqual([OWNER_UUID]);
    expect(recordedStatuses.map((r) => r.status)).toEqual([
      'REQUESTED',
      'PROCESSING',
      'COMPLETED',
    ]);
  });

  it('records FAILED status and returns 500 when storage purge fails', async () => {
    const statuses: string[] = [];
    const res = await handleAccountDeleteRequest(
      new Request('https://gymtrack.app/functions/v1/account-delete', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true, confirmationPhrase: 'DELETE' }),
      }),
      {},
      {
        verifyToken: async () => ({ ownerId: OWNER_UUID }),
        recordDeletionRequest: async (record) => {
          statuses.push(record.status);
        },
        purgeStorageBucket: async (_ownerId, bucket) => {
          if (bucket === 'progress-photos') {
            throw new Error('storage timeout');
          }
          return { deletedCount: 0 };
        },
        deleteAccountCascade: async () => ({ deletedUser: true }),
      },
    );

    expect(res.status).toBe(500);
    expect(statuses).toEqual(['REQUESTED', 'PROCESSING', 'FAILED']);
  });
});
