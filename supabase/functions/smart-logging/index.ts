import {
  assertSafePublicHttpsUrl,
  corsPreflightResponse,
  errorResponse,
  extractBearerToken,
  jsonResponse,
  registerEdgeHandler,
  SsrfGuardError,
  type EnvRecord,
} from '../_shared/http';

export type SmartLogMode = 'MEAL_SCAN' | 'VOICE';

const DEFAULT_TIMEOUT_MS = 12_000;
const MAX_BASE64_PAYLOAD_CHARS = 10 * 1024 * 1024; // ~7.5 MB binary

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

export interface SmartLoggingDeps {
  providerClient?: SmartLogProviderClient;
  fetchFn?: typeof fetch;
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

export async function handleSmartLoggingRequest(
  request: Request,
  env: EnvRecord,
  deps?: SmartLoggingDeps,
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return corsPreflightResponse();
  }
  if (request.method !== 'POST') {
    return errorResponse(
      405,
      'METHOD_NOT_ALLOWED',
      'Only POST requests are supported.',
    );
  }

  const token = extractBearerToken(request);
  if (!token) {
    return errorResponse(
      401,
      'UNAUTHORIZED',
      'A valid Bearer token is required.',
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(
      400,
      'INVALID_JSON',
      'Request body must be valid JSON.',
    );
  }

  if (!isPlainObject(body)) {
    return errorResponse(
      400,
      'INVALID_BODY',
      'Request body must be a JSON object.',
    );
  }

  const mode = body.mode;
  if (mode !== 'MEAL_SCAN' && mode !== 'VOICE') {
    return errorResponse(
      400,
      'INVALID_MODE',
      'mode must be either "MEAL_SCAN" or "VOICE".',
    );
  }

  if (!isPlainObject(body.payload)) {
    return errorResponse(
      400,
      'INVALID_PAYLOAD',
      'payload must be a JSON object.',
    );
  }

  const payloadError = validateModePayload(mode, body.payload);
  if (payloadError) {
    return errorResponse(400, 'INVALID_PAYLOAD', payloadError);
  }

  const providerUrl = env.SMART_LOG_PROVIDER_URL?.trim() ?? '';
  const providerApiKey = env.SMART_LOG_API_KEY?.trim() ?? '';
  if (providerUrl.length === 0 || providerApiKey.length === 0) {
    return errorResponse(
      503,
      'CONFIG_REQUIRED',
      'Smart logging provider credentials are not configured on the server.',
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

  try {
    let providerResponse: SmartLogProviderResponse;

    if (deps?.providerClient) {
      providerResponse = await deps.providerClient(providerRequest);
    } else {
      const safeProviderUrl = assertSafePublicHttpsUrl(providerUrl);
      const fetchFn = deps?.fetchFn ?? fetch;
      const timeoutMs = deps?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
      const upstream = await fetchFn(safeProviderUrl.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${providerApiKey}`,
          Accept: 'application/json',
        },
        body: JSON.stringify(providerRequest),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!upstream.ok) {
        return errorResponse(
          502,
          'UPSTREAM_ERROR',
          `Smart logging provider returned HTTP ${upstream.status}.`,
        );
      }

      providerResponse = (await upstream.json()) as SmartLogProviderResponse;
    }

    const items = normalizeProposalItems(providerResponse.items);

    // Non-negotiable product & privacy invariants (§76–§81, §179):
    // Smart logging NEVER auto-logs, ALWAYS marks results as estimates requiring confirmation,
    // and ALWAYS confirms ephemeral media deletion.
    return jsonResponse(200, {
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
      ephemeralMediaDeleted: true,
      autoLogged: false,
    });
  } catch (err) {
    if (err instanceof SsrfGuardError) {
      return errorResponse(
        503,
        'CONFIG_INVALID',
        'Configured SMART_LOG_PROVIDER_URL failed SSRF validation.',
      );
    }
    return errorResponse(
      502,
      'UPSTREAM_UNAVAILABLE',
      'Smart logging provider request failed.',
    );
  }
}

registerEdgeHandler(handleSmartLoggingRequest);
