import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_OPENAI_RESPONSES_URL,
  DEFAULT_SMART_LOG_MODEL,
  DEFAULT_SMART_LOG_REASONING_EFFORT,
  handleSmartLoggingRequest,
  resetSmartLoggingRateLimiter,
} from '../supabase/functions/smart-logging/index';
import { createSupabaseEdgeMealVisionProvider } from '../src/providers/supabaseMealVision';
import type { AuthService } from '../src/services/auth';
import type { AuthSession } from '../src/types/authSync';

function makeAuthStub(
  session: AuthSession | null,
  refreshedSession?: AuthSession | null,
): AuthService {
  let current = session;
  return {
    getState: () => ({
      mode: current ? 'AUTHENTICATED' : 'LOCAL_ONLY',
      activeOwnerId:
        current?.accountId ?? '00000000-0000-4000-8000-000000000001',
      localOwnerId: '00000000-0000-4000-8000-000000000001',
      databaseName: 'test.db',
      session: current,
    }),
    refreshSession: vi.fn(async () => {
      if (refreshedSession !== undefined) {
        current = refreshedSession;
      }
      return {
        mode: current ? 'AUTHENTICATED' : 'LOCAL_ONLY',
        activeOwnerId:
          current?.accountId ?? '00000000-0000-4000-8000-000000000001',
        localOwnerId: '00000000-0000-4000-8000-000000000001',
        databaseName: 'test.db',
        session: current,
      };
    }),
  } as unknown as AuthService;
}

const cloudSession: AuthSession = {
  accountId: '11111111-1111-4111-8111-111111111111',
  email: 'louis@example.com',
  provider: 'EMAIL',
  accessToken: 'jwt-initial',
  refreshToken: 'refresh-initial',
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
};

describe('smart-logging Edge Function — OpenAI GPT-6 Luna max photo mode', () => {
  beforeEach(() => {
    resetSmartLoggingRateLimiter();
  });

  it('calls OpenAI Responses API with gpt-6-luna, reasoning effort max, high-detail input_image, and strict JSON schema when OPENAI_API_KEY is set', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          id: 'resp_123',
          output: [
            {
              type: 'reasoning',
              summary: [],
            },
            {
              type: 'message',
              content: [
                {
                  type: 'output_text',
                  text: JSON.stringify({
                    items: [
                      {
                        name: 'Blanc de poulet grillé',
                        quantity: 180,
                        unit: 'g',
                        calories: 297,
                        protein: 55.8,
                        carbohydrates: 0,
                        fat: 6.5,
                        confidence: 0.91,
                      },
                      {
                        name: 'Riz basmati cuit',
                        quantity: 200,
                        unit: 'g',
                        calories: 260,
                        protein: 5.4,
                        carbohydrates: 56.2,
                        fat: 0.6,
                        confidence: 0.87,
                      },
                    ],
                  }),
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const res = await handleSmartLoggingRequest(
      new Request(
        'https://ehmoruaqjkyizelrkgzf.supabase.co/functions/v1/smart-logging',
        {
          method: 'POST',
          headers: {
            Authorization: 'Bearer user-jwt',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            mode: 'MEAL_SCAN',
            payload: {
              imageBase64: '/9j/4AAQSkZJRg==',
              mimeType: 'image/jpeg',
              locale: 'fr',
            },
          }),
        },
      ),
      {
        OPENAI_API_KEY: 'sk-test-openai',
      },
      {
        verifyToken: async () => ({ ownerId: cloudSession.accountId }),
        fetchFn: fetchMock as unknown as typeof fetch,
      },
    );

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(calledUrl).toBe(DEFAULT_OPENAI_RESPONSES_URL);
    expect((calledInit.headers as Record<string, string>).Authorization).toBe(
      'Bearer sk-test-openai',
    );
    const sentBody = JSON.parse(String(calledInit.body)) as {
      model: string;
      instructions: string;
      reasoning: { effort: string };
      input: { role: string; content: Record<string, unknown>[] }[];
      text: { format: { type: string; strict: boolean } };
    };
    expect(sentBody.model).toBe(DEFAULT_SMART_LOG_MODEL);
    expect(sentBody.instructions).toContain('French');
    expect(sentBody.reasoning).toEqual({
      effort: DEFAULT_SMART_LOG_REASONING_EFFORT,
    });
    expect(sentBody.text.format.type).toBe('json_schema');
    expect(sentBody.text.format.strict).toBe(true);
    const imageBlock = sentBody.input[0]?.content.find(
      (c) => c.type === 'input_image',
    );
    expect(imageBlock).toEqual({
      type: 'input_image',
      image_url: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      detail: 'high',
    });

    const json = (await res.json()) as {
      provider: string;
      requiresConfirmation: boolean;
      isEstimate: boolean;
      autoLogged: boolean;
      items: { name: string; calories: number; protein: number }[];
    };
    expect(json.provider).toBe('openai:gpt-6-luna');
    expect(json.requiresConfirmation).toBe(true);
    expect(json.isEstimate).toBe(true);
    expect(json.autoLogged).toBe(false);
    expect(json.items).toHaveLength(2);
    expect(json.items[0]?.name).toBe('Blanc de poulet grillé');
    expect(json.items[0]?.calories).toBe(297);
  });

  it('supports SMART_LOG_PROVIDER_URL pointing to OpenAI /v1/responses with SMART_LOG_API_KEY and effort override', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          output_text: JSON.stringify({
            items: [
              {
                name: 'Avocado toast',
                quantity: 1,
                unit: 'slice',
                calories: 240,
                protein: 6,
                carbohydrates: 22,
                fat: 14,
                confidence: 0.82,
              },
            ],
          }),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const res = await handleSmartLoggingRequest(
      new Request('https://gymtrack.app/functions/v1/smart-logging', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer user-jwt',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: 'MEAL_SCAN',
          payload: {
            imageBase64: 'data:image/webp;base64,UklGRg==',
            locale: 'en',
          },
        }),
      }),
      {
        SMART_LOG_PROVIDER_URL: 'https://api.openai.com/v1/responses',
        SMART_LOG_API_KEY: 'sk-smart-log',
        SMART_LOG_REASONING_EFFORT: 'high',
      },
      {
        verifyToken: async () => ({ ownerId: cloudSession.accountId }),
        fetchFn: fetchMock as unknown as typeof fetch,
      },
    );

    expect(res.status).toBe(200);
    const sentBody = JSON.parse(
      String(
        (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body,
      ),
    ) as {
      reasoning: { effort: string };
      input: { content: Record<string, unknown>[] }[];
    };
    expect(sentBody.reasoning).toEqual({ effort: 'high' });
    const imageBlock = sentBody.input[0]?.content.find(
      (c) => c.type === 'input_image',
    );
    expect(imageBlock?.image_url).toBe('data:image/webp;base64,UklGRg==');
  });
});

describe('SupabaseEdgeMealVisionProvider (mobile client)', () => {
  it('isConfigured only when Supabase URL, anon key, and cloud session are present', () => {
    const cloudAuth = makeAuthStub(cloudSession);
    const guestAuth = makeAuthStub(null);
    const deviceAuth = makeAuthStub({
      ...cloudSession,
      accessToken: 'device:local-token',
      refreshToken: 'device:local-refresh',
    });

    expect(
      createSupabaseEdgeMealVisionProvider(cloudAuth, {
        url: 'https://ehmoruaqjkyizelrkgzf.supabase.co',
        anonKey: 'sb_publishable_test',
      }).isConfigured(),
    ).toBe(true);

    expect(
      createSupabaseEdgeMealVisionProvider(guestAuth, {
        url: 'https://ehmoruaqjkyizelrkgzf.supabase.co',
        anonKey: 'sb_publishable_test',
      }).isConfigured(),
    ).toBe(false);

    expect(
      createSupabaseEdgeMealVisionProvider(deviceAuth, {
        url: 'https://ehmoruaqjkyizelrkgzf.supabase.co',
        anonKey: 'sb_publishable_test',
      }).isConfigured(),
    ).toBe(false);
  });

  it('sends base64 JPEG to /functions/v1/smart-logging, retries on 401 refresh, and maps canonical nutrients', async () => {
    const refreshed: AuthSession = {
      ...cloudSession,
      accessToken: 'jwt-refreshed',
    };
    const auth = makeAuthStub(cloudSession, refreshed);
    let calls = 0;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      calls += 1;
      const authHeader = (init?.headers as Record<string, string>)
        ?.Authorization;
      if (calls === 1) {
        expect(authHeader).toBe('Bearer jwt-initial');
        return new Response(
          JSON.stringify({ error: { code: 'INVALID_TOKEN' } }),
          { status: 401 },
        );
      }
      expect(authHeader).toBe('Bearer jwt-refreshed');
      return new Response(
        JSON.stringify({
          provider: 'openai:gpt-6-luna',
          items: [
            {
              name: 'Saumon grillé',
              quantity: 150,
              unit: 'g',
              calories: 312,
              protein: 30,
              carbohydrates: 0,
              fat: 20.4,
              confidence: 0.9,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const provider = createSupabaseEdgeMealVisionProvider(auth, {
      url: 'https://ehmoruaqjkyizelrkgzf.supabase.co',
      anonKey: 'sb_publishable_test',
      fetchFn: fetchMock as unknown as typeof fetch,
      prepareImageBase64: async () => ({
        base64: '/9j/clean-jpeg',
        mimeType: 'image/jpeg',
      }),
    });

    const result = await provider.analyzeMealPhoto({
      localUri: 'file:///tmp/meal.heic',
      mimeType: 'image/heic',
      byteSize: 204800,
      locale: 'fr',
    });

    expect(result.status).toBe('OK');
    expect(result.providerId).toBe('openai:gpt-6-luna');
    expect(result.isEstimate).toBe(true);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      foodName: 'Saumon grillé',
      quantity: 150,
      unit: 'g',
      estimatedGrams: 150,
      confidence: 0.9,
      confidenceLabel: 'HIGH',
      estimatedNutrients: {
        energy_kcal: { value: 312, unit: 'kcal' },
        protein: { value: 30, unit: 'g' },
        carbohydrates: { value: 0, unit: 'g' },
        fat: { value: 20.4, unit: 'g' },
      },
    });
  });

  it('maps 503 CONFIG_REQUIRED and network failures honestly', async () => {
    const auth = makeAuthStub(cloudSession);
    const provider503 = createSupabaseEdgeMealVisionProvider(auth, {
      url: 'https://ehmoruaqjkyizelrkgzf.supabase.co',
      anonKey: 'sb_publishable_test',
      prepareImageBase64: async () => ({
        base64: '/9j/test',
        mimeType: 'image/jpeg',
      }),
      fetchFn: (async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'CONFIG_REQUIRED',
              message: 'Provider credentials missing.',
            },
          }),
          { status: 503 },
        )) as unknown as typeof fetch,
    });

    const res503 = await provider503.analyzeMealPhoto({
      localUri: 'file:///tmp/meal.jpg',
      mimeType: 'image/jpeg',
      byteSize: 1024,
    });
    expect(res503.status).toBe('CONFIG_REQUIRED');

    const providerOffline = createSupabaseEdgeMealVisionProvider(auth, {
      url: 'https://ehmoruaqjkyizelrkgzf.supabase.co',
      anonKey: 'sb_publishable_test',
      prepareImageBase64: async () => ({
        base64: '/9j/test',
        mimeType: 'image/jpeg',
      }),
      fetchFn: (async () => {
        throw new TypeError('Network request failed');
      }) as unknown as typeof fetch,
    });
    const resOffline = await providerOffline.analyzeMealPhoto({
      localUri: 'file:///tmp/meal.jpg',
      mimeType: 'image/jpeg',
      byteSize: 1024,
    });
    expect(resOffline.status).toBe('OFFLINE');
  });
});
