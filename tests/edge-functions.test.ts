import { describe, expect, it, vi } from 'vitest';
import {
  assertSafePublicHttpsUrl,
  assertSafePublicHttpsUrlWithDns,
  AuthConfigError,
  computeHmacSha256Hex,
  computeSha256Hex,
  corsPreflightResponse,
  extractBearerToken,
  InMemoryRateLimiter,
  resolveCorsHeaders,
  SsrfGuardError,
  verifyHmacSha256Signature,
  verifySupabaseJwt,
} from '../supabase/functions/_shared/http';
import {
  ACCOUNT_DELETE_BUCKETS,
  createDefaultPurgeStorageBucket,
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
const mockVerifyToken = async () => ({ ownerId: OWNER_UUID });
const mockPublicDns = async () => ['93.184.216.34'] as const;
const freshLimiter = (maxRequests = 100) =>
  new InMemoryRateLimiter({ maxRequests, windowMs: 60_000 });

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

  it('verifies Supabase JWT via /auth/v1/user and fails closed without credentials', async () => {
    await expect(verifySupabaseJwt('tok', {})).rejects.toThrow(AuthConfigError);

    const okFetch: typeof fetch = vi.fn(async (input, init) => {
      expect(String(input)).toBe('https://proj.supabase.co/auth/v1/user');
      expect((init?.headers as Record<string, string>).Authorization).toBe(
        'Bearer real-jwt',
      );
      return new Response(JSON.stringify({ id: OWNER_UUID }), { status: 200 });
    });
    expect(
      await verifySupabaseJwt(
        'real-jwt',
        { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_ANON_KEY: 'anon' },
        okFetch,
      ),
    ).toEqual({ ownerId: OWNER_UUID });

    const invalidFetch: typeof fetch = vi.fn(
      async () => new Response('Unauthorized', { status: 401 }),
    );
    expect(
      await verifySupabaseJwt(
        'forged-jwt',
        { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_ANON_KEY: 'anon' },
        invalidFetch,
      ),
    ).toBeNull();
  });

  it('enforces strict ALLOWED_ORIGINS CORS policy without wildcard and blocks unknown origins on preflight', async () => {
    const env = {
      ALLOWED_ORIGINS: 'https://gymtrack.app, *, https://app.gymtrack.app/',
    };
    const allowedReq = new Request('https://gymtrack.app/functions/v1/test', {
      method: 'OPTIONS',
      headers: { Origin: 'https://app.gymtrack.app' },
    });
    const allowedHeaders = resolveCorsHeaders(allowedReq, env);
    expect(allowedHeaders['Access-Control-Allow-Origin']).toBe(
      'https://app.gymtrack.app',
    );
    expect(allowedHeaders.Vary).toBe('Origin');
    expect(corsPreflightResponse(allowedReq, env).status).toBe(204);

    const evilReq = new Request('https://gymtrack.app/functions/v1/test', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.attacker.com' },
    });
    const evilHeaders = resolveCorsHeaders(evilReq, env);
    expect(evilHeaders['Access-Control-Allow-Origin']).toBeUndefined();
    expect(corsPreflightResponse(evilReq, env).status).toBe(403);
  });

  it('blocks DNS rebinding targets (private/loopback/link-local/empty) via assertSafePublicHttpsUrlWithDns', async () => {
    const ok = await assertSafePublicHttpsUrlWithDns(
      'https://recipes.example.com/oats',
      async () => ['93.184.216.34'],
    );
    expect(ok.hostname).toBe('recipes.example.com');

    for (const badResolved of [
      [],
      ['127.0.0.1'],
      ['169.254.169.254'],
      ['10.0.0.4'],
      ['::1'],
      ['fe80::1'],
      ['93.184.216.34', '169.254.169.254'],
    ]) {
      await expect(
        assertSafePublicHttpsUrlWithDns(
          'https://rebind.example.com/recipe',
          async () => badResolved,
        ),
      ).rejects.toThrow(SsrfGuardError);
    }
  });
});

describe('supabase/functions/usda-proxy', () => {
  it('verifies Bearer JWT, rejects forged tokens, enforces rate limits, and returns 503 CONFIG_REQUIRED when USDA_API_KEY is absent', async () => {
    const unauth = await handleUsdaProxyRequest(
      new Request('https://gymtrack.app/functions/v1/usda-proxy?q=chicken'),
      { USDA_API_KEY: 'secret-key' },
    );
    expect(unauth.status).toBe(401);

    // Forged Bearer token rejected via /auth/v1/user
    const forgedAuthFetch: typeof fetch = vi.fn(
      async () => new Response('Invalid JWT', { status: 401 }),
    );
    const forged = await handleUsdaProxyRequest(
      new Request('https://gymtrack.app/functions/v1/usda-proxy?q=chicken', {
        headers: { Authorization: 'Bearer x' },
      }),
      {
        USDA_API_KEY: 'secret-key',
        SUPABASE_URL: 'https://proj.supabase.co',
        SUPABASE_ANON_KEY: 'anon-key',
      },
      { authFetchFn: forgedAuthFetch, rateLimiter: freshLimiter() },
    );
    expect(forged.status).toBe(401);
    expect(
      ((await forged.json()) as { error: { code: string } }).error.code,
    ).toBe('INVALID_TOKEN');

    const missingKey = await handleUsdaProxyRequest(
      new Request('https://gymtrack.app/functions/v1/usda-proxy?q=chicken', {
        headers: AUTH_HEADER,
      }),
      {},
      { verifyToken: mockVerifyToken, rateLimiter: freshLimiter() },
    );
    expect(missingKey.status).toBe(503);
    const body = (await missingKey.json()) as { error: { code: string } };
    expect(body.error.code).toBe('CONFIG_REQUIRED');

    // Rate limiter returns 429 RATE_LIMITED with Retry-After
    const tightLimiter = freshLimiter(1);
    const okFetch: typeof fetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ totalHits: 0, foods: [] }), {
          status: 200,
        }),
    );
    const first = await handleUsdaProxyRequest(
      new Request('https://gymtrack.app/functions/v1/usda-proxy?q=oats', {
        headers: { ...AUTH_HEADER, 'x-forwarded-for': '203.0.113.5' },
      }),
      { USDA_API_KEY: 'key' },
      {
        verifyToken: mockVerifyToken,
        fetchFn: okFetch,
        rateLimiter: tightLimiter,
      },
    );
    expect(first.status).toBe(200);
    const second = await handleUsdaProxyRequest(
      new Request('https://gymtrack.app/functions/v1/usda-proxy?q=oats', {
        headers: { ...AUTH_HEADER, 'x-forwarded-for': '203.0.113.5' },
      }),
      { USDA_API_KEY: 'key' },
      {
        verifyToken: mockVerifyToken,
        fetchFn: okFetch,
        rateLimiter: tightLimiter,
      },
    );
    expect(second.status).toBe(429);
    expect(Number(second.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
    expect(
      ((await second.json()) as { error: { code: string } }).error.code,
    ).toBe('RATE_LIMITED');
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
      { fetchFn, verifyToken: mockVerifyToken, rateLimiter: freshLimiter() },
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
      {
        fetchFn: okFetch,
        verifyToken: mockVerifyToken,
        rateLimiter: freshLimiter(),
      },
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
      {
        fetchFn: failingFetch,
        verifyToken: mockVerifyToken,
        rateLimiter: freshLimiter(),
      },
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
      { verifyToken: mockVerifyToken, rateLimiter: freshLimiter() },
    );
    expect(res.status).toBe(400);
  });
});

describe('supabase/functions/recipe-import', () => {
  it('blocks private/internal/metadata URLs and DNS rebinding with 400 SSRF_BLOCKED (including redirects)', async () => {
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
        {
          fetchFn: fetchSpy,
          verifyToken: mockVerifyToken,
          resolveHostAddresses: mockPublicDns,
          rateLimiter: freshLimiter(),
        },
      );
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe('SSRF_BLOCKED');
    }

    // DNS rebinding on initial hostname must be blocked before fetch
    const rebindRes = await handleRecipeImportRequest(
      new Request('https://gymtrack.app/functions/v1/recipe-import', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://rebind.attacker.example/recipe' }),
      }),
      {},
      {
        fetchFn: fetchSpy,
        verifyToken: mockVerifyToken,
        resolveHostAddresses: async () => ['169.254.169.254'],
        rateLimiter: freshLimiter(),
      },
    );
    expect(rebindRes.status).toBe(400);
    expect(
      ((await rebindRes.json()) as { error: { code: string } }).error.code,
    ).toBe('SSRF_BLOCKED');
    expect(fetchSpy).not.toHaveBeenCalled();

    // Redirect to internal metadata IP or domain resolving to private IP must also be blocked
    const redirectFetch: typeof fetch = vi.fn(async () => {
      return new Response(null, {
        status: 302,
        headers: { Location: 'https://internal-hop.example.com/meta' },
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
      {
        fetchFn: redirectFetch,
        verifyToken: mockVerifyToken,
        resolveHostAddresses: async (hostname) =>
          hostname === 'internal-hop.example.com'
            ? ['10.0.0.15']
            : ['93.184.216.34'],
        rateLimiter: freshLimiter(),
      },
    );
    expect(redirectRes.status).toBe(400);
    const redirectBody = (await redirectRes.json()) as {
      error: { code: string };
    };
    expect(redirectBody.error.code).toBe('SSRF_BLOCKED');
    expect(redirectFetch).toHaveBeenCalledTimes(1);
  });

  it('rejects forged JWT and enforces rate limits on recipe-import', async () => {
    const fetchSpy = vi.fn();
    const forged = await handleRecipeImportRequest(
      new Request('https://gymtrack.app/functions/v1/recipe-import', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer forged',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url: 'https://recipes.example.com/oats' }),
      }),
      {
        SUPABASE_URL: 'https://proj.supabase.co',
        SUPABASE_ANON_KEY: 'anon',
      },
      {
        authFetchFn: async () => new Response('Unauthorized', { status: 401 }),
        fetchFn: fetchSpy,
        resolveHostAddresses: mockPublicDns,
        rateLimiter: freshLimiter(),
      },
    );
    expect(forged.status).toBe(401);
    expect(fetchSpy).not.toHaveBeenCalled();

    const tightLimiter = freshLimiter(1);
    const r1 = await handleRecipeImportRequest(
      new Request('https://gymtrack.app/functions/v1/recipe-import', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'http://bad.example.com' }),
      }),
      {},
      { verifyToken: mockVerifyToken, rateLimiter: tightLimiter },
    );
    expect(r1.status).toBe(400);
    const r2 = await handleRecipeImportRequest(
      new Request('https://gymtrack.app/functions/v1/recipe-import', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://recipes.example.com/oats' }),
      }),
      {},
      { verifyToken: mockVerifyToken, rateLimiter: tightLimiter },
    );
    expect(r2.status).toBe(429);
    expect(r2.headers.get('Retry-After')).toBeTruthy();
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
      {
        fetchFn,
        verifyToken: mockVerifyToken,
        resolveHostAddresses: mockPublicDns,
        rateLimiter: freshLimiter(),
      },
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
      {
        fetchFn: oversizedHeaderFetch,
        verifyToken: mockVerifyToken,
        resolveHostAddresses: mockPublicDns,
        rateLimiter: freshLimiter(),
      },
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
      {
        fetchFn: streamFetch,
        maxBytes: 1000,
        verifyToken: mockVerifyToken,
        resolveHostAddresses: mockPublicDns,
        rateLimiter: freshLimiter(),
      },
    );
    expect(streamRes.status).toBe(413);
  });
});

describe('supabase/functions/smart-logging', () => {
  it('requires verified Bearer JWT and returns 503 CONFIG_REQUIRED when server provider env vars are absent', async () => {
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

    const forged = await handleSmartLoggingRequest(
      new Request('https://gymtrack.app/functions/v1/smart-logging', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer forged',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: 'VOICE',
          payload: { transcript: '2 eggs' },
        }),
      }),
      {
        SMART_LOG_PROVIDER_URL: 'https://vision.example.com/parse',
        SMART_LOG_API_KEY: 'key',
        SUPABASE_URL: 'https://proj.supabase.co',
        SUPABASE_ANON_KEY: 'anon',
      },
      {
        authFetchFn: async () => new Response('Unauthorized', { status: 401 }),
        rateLimiter: freshLimiter(),
      },
    );
    expect(forged.status).toBe(401);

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
      { verifyToken: mockVerifyToken, rateLimiter: freshLimiter() },
    );
    expect(unconfigured.status).toBe(503);
    const body = (await unconfigured.json()) as { error: { code: string } };
    expect(body.error.code).toBe('CONFIG_REQUIRED');
  });

  it('forces requiresConfirmation, isEstimate, and ephemeralMediaDeleted to true for inline payloads even if provider tries to override them', async () => {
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
      {
        providerClient,
        verifyToken: mockVerifyToken,
        rateLimiter: freshLimiter(),
      },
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

  it('deletes storageObjectPath from meal-scan-temp via Supabase Storage DELETE and honestly reports failure', async () => {
    const deletedCalls: { url: string; method: string; body: string }[] = [];
    const storageDeleteFetch: typeof fetch = vi.fn(async (input, init) => {
      deletedCalls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body: String(init?.body ?? ''),
      });
      return new Response(JSON.stringify([{ name: 'scan.jpg' }]), {
        status: 200,
      });
    });

    const storagePath = `${OWNER_UUID}/scan-123.jpg`;
    const okRes = await handleSmartLoggingRequest(
      new Request('https://gymtrack.app/functions/v1/smart-logging', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'MEAL_SCAN',
          payload: { storageObjectPath: storagePath },
        }),
      }),
      {
        SMART_LOG_PROVIDER_URL: 'https://vision.example.com/analyze',
        SMART_LOG_API_KEY: 'secret-provider-key',
        SUPABASE_URL: 'https://proj.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'svc-key',
      },
      {
        verifyToken: mockVerifyToken,
        providerClient: async () => ({ items: [] }),
        fetchFn: storageDeleteFetch,
        rateLimiter: freshLimiter(),
      },
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { ephemeralMediaDeleted: boolean };
    expect(okJson.ephemeralMediaDeleted).toBe(true);
    expect(deletedCalls).toEqual([
      {
        url: 'https://proj.supabase.co/storage/v1/object/meal-scan-temp',
        method: 'DELETE',
        body: JSON.stringify({ prefixes: [storagePath] }),
      },
    ]);

    // When storage DELETE fails, ephemeralMediaDeleted MUST be honestly false
    const failingDeleteFetch: typeof fetch = vi.fn(
      async () => new Response('storage error', { status: 500 }),
    );
    const failRes = await handleSmartLoggingRequest(
      new Request('https://gymtrack.app/functions/v1/smart-logging', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'MEAL_SCAN',
          payload: { storageObjectPath: storagePath },
        }),
      }),
      {
        SMART_LOG_PROVIDER_URL: 'https://vision.example.com/analyze',
        SMART_LOG_API_KEY: 'secret-provider-key',
        SUPABASE_URL: 'https://proj.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'svc-key',
      },
      {
        verifyToken: mockVerifyToken,
        providerClient: async () => ({ items: [] }),
        fetchFn: failingDeleteFetch,
        rateLimiter: freshLimiter(),
      },
    );
    expect(failRes.status).toBe(200);
    const failJson = (await failRes.json()) as {
      ephemeralMediaDeleted: boolean;
    };
    expect(failJson.ephemeralMediaDeleted).toBe(false);

    // Cross-owner storageObjectPath MUST be rejected with 403 FORBIDDEN
    const crossOwnerRes = await handleSmartLoggingRequest(
      new Request('https://gymtrack.app/functions/v1/smart-logging', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'MEAL_SCAN',
          payload: { storageObjectPath: 'other-user-uuid/scan.jpg' },
        }),
      }),
      {
        SMART_LOG_PROVIDER_URL: 'https://vision.example.com/analyze',
        SMART_LOG_API_KEY: 'secret-provider-key',
      },
      {
        verifyToken: mockVerifyToken,
        providerClient: async () => ({ items: [] }),
        rateLimiter: freshLimiter(),
      },
    );
    expect(crossOwnerRes.status).toBe(403);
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
      {
        providerClient,
        verifyToken: mockVerifyToken,
        rateLimiter: freshLimiter(),
      },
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
      { verifyToken: mockVerifyToken, rateLimiter: freshLimiter() },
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

  it('persists subscription_events, subscriptions, and entitlements via transactional apply_billing_webhook_event RPC', async () => {
    const rpcCalls: { url: string; body: Record<string, unknown> }[] = [];
    const seen = new Set<string>();
    const fetchFn: typeof fetch = vi.fn(async (input, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<
        string,
        unknown
      >;
      rpcCalls.push({ url: String(input), body });
      const extId = String(body.p_external_event_id ?? '');
      if (seen.has(extId)) {
        return new Response(JSON.stringify('DUPLICATE'), { status: 200 });
      }
      seen.add(extId);
      return new Response(JSON.stringify('APPLIED'), { status: 200 });
    });

    const rawBody = JSON.stringify({
      eventId: 'stripe_rpc_001',
      ownerId: OWNER_UUID,
      tier: 'PRO',
      status: 'ACTIVE',
      provider: 'STRIPE',
      periodEnd: '2027-03-01T00:00:00.000Z',
    });
    const signature = await computeHmacSha256Hex(rawBody, secret);
    const env = {
      BILLING_WEBHOOK_SECRET: secret,
      SUPABASE_URL: 'https://proj.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'svc-role-key',
    };

    const res1 = await handleBillingWebhookRequest(
      new Request('https://gymtrack.app/functions/v1/billing-webhook', {
        method: 'POST',
        headers: { 'x-gymtrack-signature': signature },
        body: rawBody,
      }),
      env,
      { fetchFn, now: () => '2026-12-08T10:00:00.000Z' },
    );
    expect(res1.status).toBe(200);
    expect(
      ((await res1.json()) as { idempotentDuplicate: boolean })
        .idempotentDuplicate,
    ).toBe(false);
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0]?.url).toBe(
      'https://proj.supabase.co/rest/v1/rpc/apply_billing_webhook_event',
    );
    expect(rpcCalls[0]?.body.p_owner_id).toBe(OWNER_UUID);
    expect(rpcCalls[0]?.body.p_tier).toBe('PRO');
    expect(rpcCalls[0]?.body.p_status).toBe('ACTIVE');
    expect(Array.isArray(rpcCalls[0]?.body.p_entitlements)).toBe(true);
    expect((rpcCalls[0]?.body.p_entitlements as unknown[]).length).toBe(10);

    const res2 = await handleBillingWebhookRequest(
      new Request('https://gymtrack.app/functions/v1/billing-webhook', {
        method: 'POST',
        headers: { 'x-gymtrack-signature': signature },
        body: rawBody,
      }),
      env,
      { fetchFn, now: () => '2026-12-08T10:00:05.000Z' },
    );
    expect(res2.status).toBe(200);
    expect(
      ((await res2.json()) as { idempotentDuplicate: boolean })
        .idempotentDuplicate,
    ).toBe(true);
  });

  it('P1-22: maps RevenueCat store payload accurately (PLAY_STORE / GOOGLE_PLAY / APP_STORE / MAC_APP_STORE / STRIPE)', async () => {
    const cases: {
      store?: string;
      nestedStore?: string;
      expected: string;
    }[] = [
      { store: 'PLAY_STORE', expected: 'PLAY_STORE' },
      { store: 'GOOGLE_PLAY', expected: 'PLAY_STORE' },
      { nestedStore: 'PLAY_STORE', expected: 'PLAY_STORE' },
      { store: 'APP_STORE', expected: 'APP_STORE' },
      { store: 'MAC_APP_STORE', expected: 'APP_STORE' },
      { store: 'STRIPE', expected: 'STRIPE' },
    ];

    for (let i = 0; i < cases.length; i += 1) {
      const tc = cases[i]!;
      const bodyObj: Record<string, unknown> = {
        eventId: `rc_store_${i}`,
        ownerId: OWNER_UUID,
        tier: 'PRO',
        status: 'ACTIVE',
        provider: 'REVENUECAT',
        periodEnd: '2027-06-01T00:00:00.000Z',
        ...(tc.store ? { store: tc.store } : {}),
        ...(tc.nestedStore ? { event: { store: tc.nestedStore } } : {}),
      };
      const rawBody = JSON.stringify(bodyObj);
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
        subscription: { billingProvider: string; rawProvider: string };
      };
      expect(json.subscription.rawProvider).toBe('REVENUECAT');
      expect(json.subscription.billingProvider).toBe(tc.expected);
    }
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
      { rateLimiter: freshLimiter() },
    );
    expect(noAuth.status).toBe(401);

    const invalidToken = await handleAccountDeleteRequest(
      new Request('https://gymtrack.app/functions/v1/account-delete', {
        method: 'POST',
        headers: AUTH_HEADER,
        body: JSON.stringify({ confirmed: true, confirmationPhrase: 'DELETE' }),
      }),
      {},
      { verifyToken: async () => null, rateLimiter: freshLimiter() },
    );
    expect(invalidToken.status).toBe(401);

    const wrongPhrase = await handleAccountDeleteRequest(
      new Request('https://gymtrack.app/functions/v1/account-delete', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true, confirmationPhrase: 'delete' }),
      }),
      {},
      {
        verifyToken: async () => ({ ownerId: OWNER_UUID }),
        rateLimiter: freshLimiter(),
      },
    );
    expect(wrongPhrase.status).toBe(400);
    const wrongJson = (await wrongPhrase.json()) as { error: { code: string } };
    expect(wrongJson.error.code).toBe('CONFIRMATION_REQUIRED');
  });

  it('records account_deletion_requests with owner_id: null + SHA-256 hash on COMPLETED, purges all 6 private buckets, and executes DB cascade delete', async () => {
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
        rateLimiter: freshLimiter(),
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
    const expectedHash = await computeSha256Hex(OWNER_UUID);
    const json = (await res.json()) as {
      deleted: boolean;
      requestId: string;
      ownerId: string;
      ownerIdHash: string;
      status: string;
      bucketsPurged: string[];
      totalFilesPurged: number;
    };
    expect(json.deleted).toBe(true);
    expect(json.requestId).toBe('99999999-8888-4777-8666-555555555555');
    expect(json.ownerId).toBe(OWNER_UUID);
    expect(json.ownerIdHash).toBe(expectedHash);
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
    expect(recordedStatuses[0]?.ownerId).toBe(OWNER_UUID);
    expect(recordedStatuses[1]?.ownerId).toBe(OWNER_UUID);
    expect(recordedStatuses[2]?.ownerId).toBeNull();
    expect(recordedStatuses.every((r) => r.ownerIdHash === expectedHash)).toBe(
      true,
    );
  });

  it('paginates storage/v1/object/list beyond 1000 objects and recurses into subdirectories', async () => {
    const rootItems = [
      ...Array.from({ length: 1005 }, (_, i) => ({
        id: `file-${i}`,
        name: `photo-${i}.jpg`,
      })),
      { id: null, name: '2026' }, // Subdirectory placeholder returned by Supabase Storage
    ];
    const subItems = [
      { id: 'sub-1', name: 'front.jpg' },
      { id: 'sub-2', name: 'side.jpg' },
    ];
    const listCalls: { prefix: string; limit: number; offset: number }[] = [];
    const deletedBatches: string[][] = [];

    const mockFetch: typeof fetch = vi.fn(async (input, init) => {
      const url = String(input);
      if (url.includes('/storage/v1/object/list/')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          prefix: string;
          limit: number;
          offset: number;
        };
        listCalls.push(body);
        const source =
          body.prefix === `${OWNER_UUID}/`
            ? rootItems
            : body.prefix === `${OWNER_UUID}/2026/`
              ? subItems
              : [];
        return new Response(
          JSON.stringify(source.slice(body.offset, body.offset + body.limit)),
          { status: 200 },
        );
      }
      if (init?.method === 'DELETE' && url.includes('/storage/v1/object/')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          prefixes: string[];
        };
        deletedBatches.push(body.prefixes);
        return new Response(JSON.stringify([]), { status: 200 });
      }
      throw new Error(`Unexpected fetch ${url}`);
    });

    const purger = createDefaultPurgeStorageBucket(
      {
        SUPABASE_URL: 'https://proj.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'svc-key',
      },
      mockFetch,
      1000,
    );

    const result = await purger(OWNER_UUID, 'progress-photos');
    expect(result.deletedCount).toBe(1007);
    expect(listCalls).toEqual([
      { prefix: `${OWNER_UUID}/`, limit: 1000, offset: 0 },
      { prefix: `${OWNER_UUID}/`, limit: 1000, offset: 1000 },
      { prefix: `${OWNER_UUID}/2026/`, limit: 1000, offset: 0 },
    ]);
    expect(deletedBatches).toHaveLength(2);
    expect(deletedBatches[0]).toHaveLength(1000);
    expect(deletedBatches[1]).toHaveLength(7);
    expect(deletedBatches[1]).toContain(`${OWNER_UUID}/2026/front.jpg`);
    expect(deletedBatches[1]).toContain(`${OWNER_UUID}/2026/side.jpg`);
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
        rateLimiter: freshLimiter(),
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

  it('tolerates 404 / Bucket not found on unprovisioned Storage buckets (3 of 6) and completes deletion (P0-10)', async () => {
    const missingBuckets = new Set<string>([
      'meal-scan-temp',
      'recipe-images',
      'community-media',
    ]);
    const deletedFromBuckets: Record<string, string[]> = {};
    const statuses: string[] = [];

    const mockFetch: typeof fetch = vi.fn(async (input, init) => {
      const url = String(input);
      if (url.includes('/storage/v1/object/list/')) {
        const bucket = decodeURIComponent(
          url.split('/storage/v1/object/list/')[1] ?? '',
        );
        if (bucket === 'meal-scan-temp') {
          return new Response(
            JSON.stringify({
              statusCode: '404',
              error: 'Bucket not found',
              message: 'Bucket not found',
            }),
            { status: 400 },
          );
        }
        if (missingBuckets.has(bucket)) {
          return new Response('Bucket not found', { status: 404 });
        }
        return new Response(
          JSON.stringify([{ id: `${bucket}-1`, name: 'item.jpg' }]),
          { status: 200 },
        );
      }
      if (init?.method === 'DELETE' && url.includes('/storage/v1/object/')) {
        const bucket = decodeURIComponent(
          url.split('/storage/v1/object/')[1] ?? '',
        );
        const body = JSON.parse(String(init.body ?? '{}')) as {
          prefixes: string[];
        };
        deletedFromBuckets[bucket] = body.prefixes;
        return new Response(JSON.stringify([]), { status: 200 });
      }
      throw new Error(`Unexpected fetch ${url}`);
    });

    const res = await handleAccountDeleteRequest(
      new Request('https://gymtrack.app/functions/v1/account-delete', {
        method: 'POST',
        headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true, confirmationPhrase: 'DELETE' }),
      }),
      {
        SUPABASE_URL: 'https://proj.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'svc-key',
      },
      {
        verifyToken: async () => ({ ownerId: OWNER_UUID }),
        rateLimiter: freshLimiter(),
        fetchFn: mockFetch,
        recordDeletionRequest: async (record) => {
          statuses.push(record.status);
        },
        deleteAccountCascade: async () => ({ deletedUser: true }),
      },
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      deleted: boolean;
      status: string;
      totalFilesPurged: number;
      purgedBuckets: Record<AccountDeleteBucket, number>;
    };
    expect(json.deleted).toBe(true);
    expect(json.status).toBe('COMPLETED');
    expect(json.totalFilesPurged).toBe(3);
    expect(json.purgedBuckets).toEqual({
      avatars: 1,
      'workout-media': 1,
      'progress-photos': 1,
      'meal-scan-temp': 0,
      'recipe-images': 0,
      'community-media': 0,
    });
    expect(Object.keys(deletedFromBuckets).sort()).toEqual([
      'avatars',
      'progress-photos',
      'workout-media',
    ]);
    expect(statuses).toEqual(['REQUESTED', 'PROCESSING', 'COMPLETED']);
  });
});
