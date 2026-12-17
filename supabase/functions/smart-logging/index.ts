import {
  assertSafePublicHttpsUrl,
  authenticateBearerRequest,
  corsPreflightResponse,
  enforceRateLimit,
  errorResponse,
  InMemoryRateLimiter,
  jsonResponse,
  registerEdgeHandler,
  SsrfGuardError,
  type EnvRecord,
  type TokenVerifier,
} from '../_shared/http';

export type SmartLogMode = 'MEAL_SCAN' | 'VOICE';

export const MEAL_SCAN_TEMP_BUCKET = 'meal-scan-temp';
export const DEFAULT_OPENAI_RESPONSES_URL =
  'https://api.openai.com/v1/responses';
export const DEFAULT_SMART_LOG_MODEL = 'gpt-6-luna';
export const DEFAULT_SMART_LOG_REASONING_EFFORT = 'max';

const VALID_REASONING_EFFORTS = new Set([
  'none',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
] as const);
type ReasoningEffort = 'none' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';

const DEFAULT_TIMEOUT_MS = 12_000;
const OPENAI_RESPONSES_TIMEOUT_MS = 55_000;
const MAX_BASE64_PAYLOAD_CHARS = 10 * 1024 * 1024; // ~7.5 MB binary

const defaultSmartLoggingRateLimiter = new InMemoryRateLimiter({
  maxRequests: 30,
  windowMs: 60_000,
});

export function resetSmartLoggingRateLimiter(): void {
  defaultSmartLoggingRateLimiter.reset();
}

export interface SmartLogItemProposal {
  name: string;
  quantity: number;
  unit: string;
  calories: number;
  protein: number;
  carbohydrates: number;
  fat: number;
  confidence: number;
}

export interface SmartLogProviderRequest {
  mode: SmartLogMode;
  payload: Record<string, unknown>;
  locale: string;
}

export interface SmartLogProviderResponse {
  items: SmartLogItemProposal[];
  transcript?: string | null;
  provider?: string;
  requiresConfirmation?: boolean;
  isEstimate?: boolean;
  ephemeralMediaDeleted?: boolean;
}

export type SmartLogProviderClient = (
  req: SmartLogProviderRequest,
) => Promise<SmartLogProviderResponse>;

export type EphemeralMediaDeleter = (
  storageObjectPath: string,
  ownerId: string,
) => Promise<boolean>;

export interface SmartLoggingDeps {
  providerClient?: SmartLogProviderClient;
  fetchFn?: typeof fetch;
  authFetchFn?: typeof fetch;
  verifyToken?: TokenVerifier;
  deleteEphemeralMedia?: EphemeralMediaDeleter;
  rateLimiter?: InMemoryRateLimiter;
  timeoutMs?: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampFiniteNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

function normalizeProposalItems(rawItems: unknown): SmartLogItemProposal[] {
  if (!Array.isArray(rawItems)) {
    return [];
  }
  const items: SmartLogItemProposal[] = [];
  for (const raw of rawItems) {
    if (!isPlainObject(raw)) continue;
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (name.length === 0) continue;
    items.push({
      name,
      quantity: clampFiniteNumber(raw.quantity, 0.01, 10_000, 1),
      unit:
        typeof raw.unit === 'string' && raw.unit.trim().length > 0
          ? raw.unit.trim()
          : 'serving',
      calories: Math.round(clampFiniteNumber(raw.calories, 0, 20_000, 0)),
      protein:
        Math.round(clampFiniteNumber(raw.protein, 0, 2_000, 0) * 10) / 10,
      carbohydrates:
        Math.round(clampFiniteNumber(raw.carbohydrates, 0, 2_000, 0) * 10) / 10,
      fat: Math.round(clampFiniteNumber(raw.fat, 0, 2_000, 0) * 10) / 10,
      confidence:
        Math.round(clampFiniteNumber(raw.confidence, 0, 1, 0.5) * 100) / 100,
    });
  }
  return items;
}

function validateModePayload(
  mode: SmartLogMode,
  payload: Record<string, unknown>,
): string | null {
  if (mode === 'MEAL_SCAN') {
    const imageBase64 =
      typeof payload.imageBase64 === 'string' ? payload.imageBase64.trim() : '';
    const storagePath =
      typeof payload.storageObjectPath === 'string'
        ? payload.storageObjectPath.trim()
        : '';
    if (imageBase64.length === 0 && storagePath.length === 0) {
      return 'MEAL_SCAN payload requires either "imageBase64" or "storageObjectPath".';
    }
    if (imageBase64.length > MAX_BASE64_PAYLOAD_CHARS) {
      return 'Image payload exceeds maximum allowed size.';
    }
    return null;
  }

  const transcript =
    typeof payload.transcript === 'string' ? payload.transcript.trim() : '';
  const audioBase64 =
    typeof payload.audioBase64 === 'string' ? payload.audioBase64.trim() : '';
  if (transcript.length === 0 && audioBase64.length === 0) {
    return 'VOICE payload requires either "transcript" or "audioBase64".';
  }
  if (audioBase64.length > MAX_BASE64_PAYLOAD_CHARS) {
    return 'Audio payload exceeds maximum allowed size.';
  }
  return null;
}

function isOwnedStorageObjectPath(path: string, ownerId: string): boolean {
  if (
    path.length === 0 ||
    path.startsWith('/') ||
    path.includes('..') ||
    path.includes('\\')
  ) {
    return false;
  }
  return path.startsWith(`${ownerId}/`) && path.length > ownerId.length + 1;
}

function createDefaultDeleteEphemeralMedia(
  env: EnvRecord,
  fetchFn: typeof fetch,
): EphemeralMediaDeleter {
  return async (storageObjectPath: string, ownerId: string) => {
    if (!isOwnedStorageObjectPath(storageObjectPath, ownerId)) {
      return false;
    }
    const supabaseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, '') ?? '';
    const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
    if (supabaseUrl.length === 0 || serviceRoleKey.length === 0) {
      return false;
    }
    try {
      const res = await fetchFn(
        `${supabaseUrl}/storage/v1/object/${encodeURIComponent(MEAL_SCAN_TEMP_BUCKET)}`,
        {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
          },
          body: JSON.stringify({ prefixes: [storageObjectPath] }),
        },
      );
      return res.ok;
    } catch {
      return false;
    }
  };
}

function isOpenAiResponsesUrl(url: URL): boolean {
  const path = url.pathname.replace(/\/+$/, '');
  return path.endsWith('/v1/responses') || path.endsWith('/responses');
}

function resolveReasoningEffort(env: EnvRecord): ReasoningEffort {
  const raw = env.SMART_LOG_REASONING_EFFORT?.trim().toLowerCase() ?? '';
  if (VALID_REASONING_EFFORTS.has(raw as ReasoningEffort)) {
    return raw as ReasoningEffort;
  }
  return DEFAULT_SMART_LOG_REASONING_EFFORT;
}

function resolveProviderConfig(env: EnvRecord): {
  providerUrl: string;
  providerApiKey: string;
  isOpenAiResponses: boolean;
  model: string;
  reasoningEffort: ReasoningEffort;
} | null {
  const explicitUrl = env.SMART_LOG_PROVIDER_URL?.trim() ?? '';
  const explicitKey = env.SMART_LOG_API_KEY?.trim() ?? '';
  const openAiKey = env.OPENAI_API_KEY?.trim() ?? '';

  const providerApiKey = explicitKey || openAiKey;
  const providerUrl =
    explicitUrl || (openAiKey.length > 0 ? DEFAULT_OPENAI_RESPONSES_URL : '');

  if (providerUrl.length === 0 || providerApiKey.length === 0) {
    return null;
  }

  let openAiMode = false;
  try {
    openAiMode = isOpenAiResponsesUrl(new URL(providerUrl));
  } catch {
    openAiMode = false;
  }

  return {
    providerUrl,
    providerApiKey,
    isOpenAiResponses: openAiMode,
    model: env.SMART_LOG_MODEL?.trim() || DEFAULT_SMART_LOG_MODEL,
    reasoningEffort: resolveReasoningEffort(env),
  };
}

function normalizeImageDataUri(
  rawBase64: string,
  rawMimeType?: string,
): string {
  const trimmed = rawBase64.trim();
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(trimmed)) {
    return trimmed;
  }
  const safeMime =
    rawMimeType && /^image\/(jpeg|jpg|png|webp|gif)$/i.test(rawMimeType.trim())
      ? rawMimeType.trim().toLowerCase().replace('image/jpg', 'image/jpeg')
      : 'image/jpeg';
  return `data:${safeMime};base64,${trimmed}`;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function downloadEphemeralImageAsDataUri(
  env: EnvRecord,
  storageObjectPath: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<string | null> {
  const supabaseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, '') ?? '';
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
  if (supabaseUrl.length === 0 || serviceRoleKey.length === 0) {
    return null;
  }
  const encodedPath = storageObjectPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const res = await fetchFn(
    `${supabaseUrl}/storage/v1/object/${encodeURIComponent(MEAL_SCAN_TEMP_BUCKET)}/${encodedPath}`,
    {
      method: 'GET',
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
      signal: AbortSignal.timeout(Math.min(timeoutMs, 10_000)),
    },
  );
  if (!res.ok) {
    return null;
  }
  const mimeType = res.headers.get('content-type')?.split(';')[0]?.trim();
  const buffer = new Uint8Array(await res.arrayBuffer());
  if (buffer.byteLength === 0) {
    return null;
  }
  return normalizeImageDataUri(bytesToBase64(buffer), mimeType);
}

const MEAL_ITEMS_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'name',
          'quantity',
          'unit',
          'calories',
          'protein',
          'carbohydrates',
          'fat',
          'confidence',
        ],
        properties: {
          name: { type: 'string' },
          quantity: { type: 'number' },
          unit: { type: 'string' },
          calories: { type: 'number' },
          protein: { type: 'number' },
          carbohydrates: { type: 'number' },
          fat: { type: 'number' },
          confidence: { type: 'number' },
        },
      },
    },
  },
} as const;

function buildOpenAiSystemPrompt(locale: string): string {
  const lang = locale.toLowerCase().startsWith('fr') ? 'French' : 'English';
  return [
    `You are an expert clinical nutritionist analyzing meals for a fitness tracking app. Respond with food names in ${lang}.`,
    'Identify every distinct food item, sauce, dressing, oil, and beverage visible or described.',
    'Estimate realistic portion quantities using standard units ("g", "ml", "piece", "slice", "cup", "tbsp", "serving") — prefer "g" for solid foods and "ml" for drinks whenever weight/volume can be visually estimated.',
    'Compute total calories (kcal), protein (g), carbohydrates (g), and fat (g) for the estimated portion of each item.',
    'Set confidence between 0.0 and 1.0 reflecting visual/textual certainty. If no food is visible, return {"items": []}.',
  ].join(' ');
}

function extractOpenAiOutputText(raw: unknown): string | null {
  if (!isPlainObject(raw)) return null;
  if (
    typeof raw.output_text === 'string' &&
    raw.output_text.trim().length > 0
  ) {
    return raw.output_text.trim();
  }
  if (Array.isArray(raw.output)) {
    const parts: string[] = [];
    for (const item of raw.output) {
      if (!isPlainObject(item) || !Array.isArray(item.content)) continue;
      for (const block of item.content) {
        if (!isPlainObject(block)) continue;
        if (
          (block.type === 'output_text' || block.type === 'text') &&
          typeof block.text === 'string' &&
          block.text.trim().length > 0
        ) {
          parts.push(block.text.trim());
        }
      }
    }
    if (parts.length > 0) {
      return parts.join('\n');
    }
  }
  if (Array.isArray(raw.choices)) {
    const first = raw.choices[0];
    if (isPlainObject(first) && isPlainObject(first.message)) {
      if (typeof first.message.content === 'string') {
        return first.message.content.trim();
      }
    }
  }
  return null;
}

function parseJsonPayloadFromText(
  text: string,
): Record<string, unknown> | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(cleaned) as unknown;
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function callOpenAiResponsesProvider(params: {
  url: string;
  apiKey: string;
  model: string;
  reasoningEffort: ReasoningEffort;
  providerRequest: SmartLogProviderRequest;
  storageObjectPath: string;
  env: EnvRecord;
  fetchFn: typeof fetch;
  timeoutMs: number;
}): Promise<
  | { ok: true; response: SmartLogProviderResponse }
  | { ok: false; status: number; code: string; message: string }
> {
  const {
    url,
    apiKey,
    model,
    reasoningEffort,
    providerRequest,
    storageObjectPath,
    env,
    fetchFn,
    timeoutMs,
  } = params;

  const userContent: Record<string, unknown>[] = [];
  if (providerRequest.mode === 'MEAL_SCAN') {
    const rawBase64 =
      typeof providerRequest.payload.imageBase64 === 'string'
        ? providerRequest.payload.imageBase64.trim()
        : '';
    const rawMime =
      typeof providerRequest.payload.mimeType === 'string'
        ? providerRequest.payload.mimeType
        : undefined;
    let imageDataUri: string | null =
      rawBase64.length > 0 ? normalizeImageDataUri(rawBase64, rawMime) : null;
    if (!imageDataUri && storageObjectPath.length > 0) {
      imageDataUri = await downloadEphemeralImageAsDataUri(
        env,
        storageObjectPath,
        fetchFn,
        timeoutMs,
      );
    }
    if (!imageDataUri) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_PAYLOAD',
        message: 'Unable to read meal image payload for analysis.',
      };
    }
    userContent.push(
      {
        type: 'input_text',
        text: 'Analyze this meal photo carefully. Estimate each food item, realistic portion size, calories, protein, carbohydrates, fat, and confidence.',
      },
      {
        type: 'input_image',
        image_url: imageDataUri,
        detail: 'high',
      },
    );
  } else {
    const transcript =
      typeof providerRequest.payload.transcript === 'string'
        ? providerRequest.payload.transcript.trim()
        : '';
    if (transcript.length === 0) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_PAYLOAD',
        message:
          'VOICE mode with OpenAI Responses API requires a "transcript" string.',
      };
    }
    userContent.push({
      type: 'input_text',
      text: `Extract every food item and its nutritional estimate from this meal description: "${transcript}"`,
    });
  }

  const requestBody: Record<string, unknown> = {
    model,
    instructions: buildOpenAiSystemPrompt(providerRequest.locale),
    input: [
      {
        role: 'user',
        content: userContent,
      },
    ],
    text: {
      format: {
        type: 'json_schema',
        name: 'meal_scan_items',
        strict: true,
        schema: MEAL_ITEMS_JSON_SCHEMA,
      },
    },
    reasoning: { effort: reasoningEffort },
  };

  const upstream = await fetchFn(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      Accept: 'application/json',
    },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!upstream.ok) {
    let upstreamDetail = '';
    try {
      const errText = await upstream.text();
      const errJson = JSON.parse(errText) as {
        error?: { code?: unknown; type?: unknown; message?: unknown };
      };
      const errCode =
        typeof errJson.error?.code === 'string'
          ? errJson.error.code
          : typeof errJson.error?.type === 'string'
            ? errJson.error.type
            : '';
      const errMsg =
        typeof errJson.error?.message === 'string'
          ? errJson.error.message.slice(0, 200)
          : errText.slice(0, 200);
      upstreamDetail = [errCode, errMsg].filter(Boolean).join(': ');
    } catch {
      // Ignore unreadable upstream error body.
    }
    console.error(
      `[smart-logging] OpenAI Responses HTTP ${upstream.status}${upstreamDetail ? ` — ${upstreamDetail}` : ''}`,
    );
    return {
      ok: false,
      status: 502,
      code: 'UPSTREAM_ERROR',
      message: upstreamDetail
        ? `Smart logging provider returned HTTP ${upstream.status} (${upstreamDetail}).`
        : `Smart logging provider returned HTTP ${upstream.status}.`,
    };
  }

  const rawJson = (await upstream.json()) as unknown;
  const outputText = extractOpenAiOutputText(rawJson);
  const parsed = outputText ? parseJsonPayloadFromText(outputText) : null;
  if (!parsed || !Array.isArray(parsed.items)) {
    return {
      ok: false,
      status: 502,
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: 'Smart logging provider returned an unexpected response format.',
    };
  }

  return {
    ok: true,
    response: {
      provider: `openai:${model}`,
      items: parsed.items as SmartLogItemProposal[],
      ...(providerRequest.mode === 'VOICE' &&
      typeof providerRequest.payload.transcript === 'string'
        ? { transcript: providerRequest.payload.transcript }
        : {}),
    },
  };
}

export async function handleSmartLoggingRequest(
  request: Request,
  env: EnvRecord,
  deps?: SmartLoggingDeps,
): Promise<Response> {
  const cors = { request, env };
  if (request.method === 'OPTIONS') {
    return corsPreflightResponse(request, env);
  }
  if (request.method !== 'POST') {
    return errorResponse(
      405,
      'METHOD_NOT_ALLOWED',
      'Only POST requests are supported.',
      undefined,
      cors,
    );
  }

  const auth = await authenticateBearerRequest(request, env, {
    verifyToken: deps?.verifyToken,
    authFetchFn: deps?.authFetchFn,
  });
  if (!auth.ok) {
    return auth.response;
  }

  const rateLimited = enforceRateLimit(
    deps?.rateLimiter ?? defaultSmartLoggingRateLimiter,
    request,
    env,
    auth.ownerId,
  );
  if (rateLimited) {
    return rateLimited;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(
      400,
      'INVALID_JSON',
      'Request body must be valid JSON.',
      undefined,
      cors,
    );
  }

  if (!isPlainObject(body)) {
    return errorResponse(
      400,
      'INVALID_BODY',
      'Request body must be a JSON object.',
      undefined,
      cors,
    );
  }

  const mode = body.mode;
  if (mode !== 'MEAL_SCAN' && mode !== 'VOICE') {
    return errorResponse(
      400,
      'INVALID_MODE',
      'mode must be either "MEAL_SCAN" or "VOICE".',
      undefined,
      cors,
    );
  }

  if (!isPlainObject(body.payload)) {
    return errorResponse(
      400,
      'INVALID_PAYLOAD',
      'payload must be a JSON object.',
      undefined,
      cors,
    );
  }

  const payloadError = validateModePayload(mode, body.payload);
  if (payloadError) {
    return errorResponse(400, 'INVALID_PAYLOAD', payloadError, undefined, cors);
  }

  const storageObjectPath =
    mode === 'MEAL_SCAN' && typeof body.payload.storageObjectPath === 'string'
      ? body.payload.storageObjectPath.trim()
      : '';
  if (
    storageObjectPath.length > 0 &&
    !isOwnedStorageObjectPath(storageObjectPath, auth.ownerId)
  ) {
    return errorResponse(
      403,
      'FORBIDDEN',
      'storageObjectPath must be scoped to the authenticated user prefix.',
      undefined,
      cors,
    );
  }

  const providerConfig = resolveProviderConfig(env);
  if (!providerConfig) {
    return errorResponse(
      503,
      'CONFIG_REQUIRED',
      'Smart logging provider credentials are not configured on the server.',
      undefined,
      cors,
    );
  }

  const locale =
    typeof body.payload.locale === 'string' &&
    body.payload.locale.trim().length > 0
      ? body.payload.locale.trim()
      : 'fr';

  const providerRequest: SmartLogProviderRequest = {
    mode,
    payload: body.payload,
    locale,
  };

  const fetchFn = deps?.fetchFn ?? fetch;
  const deleteEphemeralMedia =
    deps?.deleteEphemeralMedia ??
    createDefaultDeleteEphemeralMedia(env, fetchFn);

  const purgeStorageIfNeeded = async (): Promise<boolean> => {
    if (storageObjectPath.length === 0) {
      return true;
    }
    try {
      return await deleteEphemeralMedia(storageObjectPath, auth.ownerId);
    } catch {
      return false;
    }
  };

  try {
    let providerResponse: SmartLogProviderResponse;

    if (deps?.providerClient) {
      providerResponse = await deps.providerClient(providerRequest);
    } else {
      const safeProviderUrl = assertSafePublicHttpsUrl(
        providerConfig.providerUrl,
      );
      if (providerConfig.isOpenAiResponses) {
        const timeoutMs = deps?.timeoutMs ?? OPENAI_RESPONSES_TIMEOUT_MS;
        const result = await callOpenAiResponsesProvider({
          url: safeProviderUrl.toString(),
          apiKey: providerConfig.providerApiKey,
          model: providerConfig.model,
          reasoningEffort: providerConfig.reasoningEffort,
          providerRequest,
          storageObjectPath,
          env,
          fetchFn,
          timeoutMs,
        });
        if (!result.ok) {
          await purgeStorageIfNeeded();
          return errorResponse(
            result.status,
            result.code,
            result.message,
            undefined,
            cors,
          );
        }
        providerResponse = result.response;
      } else {
        const timeoutMs = deps?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
        const upstream = await fetchFn(safeProviderUrl.toString(), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${providerConfig.providerApiKey}`,
            Accept: 'application/json',
          },
          body: JSON.stringify(providerRequest),
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (!upstream.ok) {
          await purgeStorageIfNeeded();
          return errorResponse(
            502,
            'UPSTREAM_ERROR',
            `Smart logging provider returned HTTP ${upstream.status}.`,
            undefined,
            cors,
          );
        }

        providerResponse = (await upstream.json()) as SmartLogProviderResponse;
      }
    }

    const items = normalizeProposalItems(providerResponse.items);
    const ephemeralMediaDeleted = await purgeStorageIfNeeded();

    // Non-negotiable product & privacy invariants (§76–§81, §179):
    // Smart logging NEVER auto-logs, ALWAYS marks results as estimates requiring confirmation,
    // and honestly reports whether ephemeral Storage media was deleted.
    return jsonResponse(
      200,
      {
        mode,
        provider:
          typeof providerResponse.provider === 'string' &&
          providerResponse.provider.trim().length > 0
            ? providerResponse.provider.trim()
            : 'configured_smart_log_provider',
        transcript:
          mode === 'VOICE'
            ? typeof providerResponse.transcript === 'string'
              ? providerResponse.transcript
              : typeof body.payload.transcript === 'string'
                ? body.payload.transcript
                : null
            : null,
        items,
        requiresConfirmation: true,
        isEstimate: true,
        ephemeralMediaDeleted,
        autoLogged: false,
      },
      undefined,
      cors,
    );
  } catch (err) {
    await purgeStorageIfNeeded();
    if (err instanceof SsrfGuardError) {
      return errorResponse(
        503,
        'CONFIG_INVALID',
        'Configured SMART_LOG_PROVIDER_URL failed SSRF validation.',
        undefined,
        cors,
      );
    }
    return errorResponse(
      502,
      'UPSTREAM_UNAVAILABLE',
      'Smart logging provider request failed.',
      undefined,
      cors,
    );
  }
}

registerEdgeHandler(handleSmartLoggingRequest);
