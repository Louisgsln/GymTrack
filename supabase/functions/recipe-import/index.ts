import {
  assertSafePublicHttpsUrlWithDns,
  authenticateBearerRequest,
  corsPreflightResponse,
  defaultResolveHostAddresses,
  enforceRateLimit,
  errorResponse,
  InMemoryRateLimiter,
  jsonResponse,
  registerEdgeHandler,
  SsrfGuardError,
  type EnvRecord,
  type HostAddressResolver,
  type TokenVerifier,
} from '../_shared/http';

export const MAX_RECIPE_HTML_BYTES = 2 * 1024 * 1024; // 2 MB
export const RECIPE_FETCH_TIMEOUT_MS = 8_000; // 8 seconds
const MAX_REDIRECTS = 3;

const defaultRecipeImportRateLimiter = new InMemoryRateLimiter({
  maxRequests: 20,
  windowMs: 60_000,
});

export function resetRecipeImportRateLimiter(): void {
  defaultRecipeImportRateLimiter.reset();
}

export interface ImportedRecipeDraft {
  sourceUrl: string;
  title: string;
  description: string | null;
  servings: number | null;
  prepTimeMinutes: number | null;
  cookTimeMinutes: number | null;
  totalTimeMinutes: number | null;
  ingredients: string[];
  instructions: string[];
  imageUrl: string | null;
  nutrition: Readonly<Record<string, string | number>> | null;
}

export interface RecipeImportDeps {
  fetchFn?: typeof fetch;
  authFetchFn?: typeof fetch;
  verifyToken?: TokenVerifier;
  resolveHostAddresses?: HostAddressResolver;
  rateLimiter?: InMemoryRateLimiter;
  maxBytes?: number;
  timeoutMs?: number;
}

class ResponseTooLargeError extends Error {
  constructor() {
    super('Recipe HTML exceeds maximum allowed size.');
    this.name = 'ResponseTooLargeError';
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasRecipeType(node: Record<string, unknown>): boolean {
  const rawType = node['@type'];
  if (typeof rawType === 'string') {
    return rawType === 'Recipe' || rawType.endsWith('/Recipe');
  }
  if (Array.isArray(rawType)) {
    return rawType.some(
      (entry) =>
        typeof entry === 'string' &&
        (entry === 'Recipe' || entry.endsWith('/Recipe')),
    );
  }
  return false;
}

function findRecipeNode(candidate: unknown): Record<string, unknown> | null {
  if (Array.isArray(candidate)) {
    for (const entry of candidate) {
      const found = findRecipeNode(entry);
      if (found) return found;
    }
    return null;
  }
  if (!isPlainObject(candidate)) {
    return null;
  }
  if (hasRecipeType(candidate)) {
    return candidate;
  }
  if (Array.isArray(candidate['@graph'])) {
    const inGraph = findRecipeNode(candidate['@graph']);
    if (inGraph) return inGraph;
  }
  return null;
}

function parseIsoDurationMinutes(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(
    value.trim(),
  );
  if (!match) return null;
  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3] ?? 0);
  const seconds = Number(match[4] ?? 0);
  const total = days * 1440 + hours * 60 + minutes + Math.round(seconds / 60);
  return total > 0 ? total : null;
}

function parseServings(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.round(value);
  }
  if (typeof value === 'string') {
    const match = /(\d+(?:\.\d+)?)/.exec(value);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > 0) {
        return Math.round(parsed);
      }
    }
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const parsed = parseServings(item);
      if (parsed !== null) return parsed;
    }
  }
  return null;
}

function parseStringList(value: unknown): string[] {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? [trimmed] : [];
  }
  if (!Array.isArray(value)) {
    return [];
  }
  const results: string[] = [];
  for (const item of value) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed.length > 0) results.push(trimmed);
    }
  }
  return results;
}

function parseInstructions(value: unknown): string[] {
  if (typeof value === 'string') {
    return value
      .split(/\r?\n+/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }
  if (!Array.isArray(value)) {
    if (isPlainObject(value)) {
      if (typeof value.text === 'string' && value.text.trim().length > 0) {
        return [value.text.trim()];
      }
      if (Array.isArray(value.itemListElement)) {
        return parseInstructions(value.itemListElement);
      }
    }
    return [];
  }
  const steps: string[] = [];
  for (const item of value) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed.length > 0) steps.push(trimmed);
    } else if (isPlainObject(item)) {
      if (typeof item.text === 'string' && item.text.trim().length > 0) {
        steps.push(item.text.trim());
      } else if (Array.isArray(item.itemListElement)) {
        steps.push(...parseInstructions(item.itemListElement));
      } else if (typeof item.name === 'string' && item.name.trim().length > 0) {
        steps.push(item.name.trim());
      }
    }
  }
  return steps;
}

function parseImageUrl(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.startsWith('https://') ? trimmed : null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = parseImageUrl(item);
      if (found) return found;
    }
    return null;
  }
  if (isPlainObject(value) && typeof value.url === 'string') {
    return parseImageUrl(value.url);
  }
  return null;
}

function parseNutrition(
  value: unknown,
): Readonly<Record<string, string | number>> | null {
  if (!isPlainObject(value)) return null;
  const out: Record<string, string | number> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key.startsWith('@')) continue;
    if (typeof entry === 'string' && entry.trim().length > 0) {
      out[key] = entry.trim();
    } else if (typeof entry === 'number' && Number.isFinite(entry)) {
      out[key] = entry;
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function extractSchemaOrgRecipe(
  html: string,
  sourceUrl: string,
): ImportedRecipeDraft | null {
  const scriptRegex =
    /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

  let match: RegExpExecArray | null = scriptRegex.exec(html);
  while (match !== null) {
    const rawJson = match[1]?.trim() ?? '';
    if (rawJson.length > 0) {
      try {
        const parsed: unknown = JSON.parse(rawJson);
        const recipeNode = findRecipeNode(parsed);
        if (recipeNode) {
          const title =
            typeof recipeNode.name === 'string' ? recipeNode.name.trim() : '';
          if (title.length > 0) {
            return {
              sourceUrl,
              title,
              description:
                typeof recipeNode.description === 'string' &&
                recipeNode.description.trim().length > 0
                  ? recipeNode.description.trim()
                  : null,
              servings: parseServings(recipeNode.recipeYield),
              prepTimeMinutes: parseIsoDurationMinutes(recipeNode.prepTime),
              cookTimeMinutes: parseIsoDurationMinutes(recipeNode.cookTime),
              totalTimeMinutes: parseIsoDurationMinutes(recipeNode.totalTime),
              ingredients: parseStringList(recipeNode.recipeIngredient),
              instructions: parseInstructions(recipeNode.recipeInstructions),
              imageUrl: parseImageUrl(recipeNode.image),
              nutrition: parseNutrition(recipeNode.nutrition),
            };
          }
        }
      } catch {
        // Ignore malformed JSON-LD blocks and continue scanning remaining scripts.
      }
    }
    match = scriptRegex.exec(html);
  }

  return null;
}

async function readHtmlWithByteCap(
  response: Response,
  maxBytes: number,
): Promise<string> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new ResponseTooLargeError();
    }
  }

  if (response.body) {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel();
            throw new ResponseTooLargeError();
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder('utf-8').decode(merged);
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > maxBytes) {
    throw new ResponseTooLargeError();
  }
  return new TextDecoder('utf-8').decode(buffer);
}

async function fetchWithSafeRedirects(
  initialUrl: URL,
  fetchFn: typeof fetch,
  timeoutMs: number,
  resolveHostAddresses: HostAddressResolver,
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = initialUrl;

  for (let hops = 0; hops <= MAX_REDIRECTS; hops += 1) {
    const response = await fetchFn(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
        'User-Agent': 'GymTrackRecipeImporter/1.0 (+https://gymtrack.app)',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.get('location')
    ) {
      if (hops === MAX_REDIRECTS) {
        throw new SsrfGuardError(
          'Too many redirects while fetching recipe URL.',
        );
      }
      const location = response.headers.get('location') ?? '';
      const resolved = new URL(location, currentUrl).toString();
      currentUrl = await assertSafePublicHttpsUrlWithDns(
        resolved,
        resolveHostAddresses,
      );
      continue;
    }

    return { response, finalUrl: currentUrl.toString() };
  }

  throw new SsrfGuardError('Too many redirects while fetching recipe URL.');
}

export async function handleRecipeImportRequest(
  request: Request,
  env: EnvRecord,
  deps?: RecipeImportDeps,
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
    deps?.rateLimiter ?? defaultRecipeImportRateLimiter,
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

  if (!isPlainObject(body) || typeof body.url !== 'string') {
    return errorResponse(
      400,
      'INVALID_BODY',
      'Request body must contain a "url" string.',
      undefined,
      cors,
    );
  }

  const resolveHostAddresses =
    deps?.resolveHostAddresses ?? defaultResolveHostAddresses;

  let safeUrl: URL;
  try {
    safeUrl = await assertSafePublicHttpsUrlWithDns(
      body.url,
      resolveHostAddresses,
    );
  } catch (err) {
    const message =
      err instanceof SsrfGuardError
        ? err.message
        : 'URL is blocked by SSRF policy.';
    return errorResponse(400, 'SSRF_BLOCKED', message, undefined, cors);
  }

  const fetchFn = deps?.fetchFn ?? fetch;
  const maxBytes = Math.min(
    deps?.maxBytes ?? MAX_RECIPE_HTML_BYTES,
    MAX_RECIPE_HTML_BYTES,
  );
  const timeoutMs = deps?.timeoutMs ?? RECIPE_FETCH_TIMEOUT_MS;

  try {
    const { response, finalUrl } = await fetchWithSafeRedirects(
      safeUrl,
      fetchFn,
      timeoutMs,
      resolveHostAddresses,
    );

    if (!response.ok) {
      return errorResponse(
        502,
        'UPSTREAM_ERROR',
        `Remote recipe page returned HTTP ${response.status}.`,
        undefined,
        cors,
      );
    }

    const html = await readHtmlWithByteCap(response, maxBytes);
    const draft = extractSchemaOrgRecipe(html, finalUrl);
    if (!draft) {
      return errorResponse(
        422,
        'RECIPE_NOT_FOUND',
        'No valid schema.org/Recipe JSON-LD block was found on the page.',
        undefined,
        cors,
      );
    }

    return jsonResponse(
      200,
      {
        requiresConfirmation: true,
        autoSaved: false,
        draft,
      },
      undefined,
      cors,
    );
  } catch (err) {
    if (err instanceof SsrfGuardError) {
      return errorResponse(400, 'SSRF_BLOCKED', err.message, undefined, cors);
    }
    if (err instanceof ResponseTooLargeError) {
      return errorResponse(
        413,
        'PAYLOAD_TOO_LARGE',
        `Recipe HTML exceeds the ${MAX_RECIPE_HTML_BYTES} byte limit.`,
        undefined,
        cors,
      );
    }
    return errorResponse(
      502,
      'UPSTREAM_UNAVAILABLE',
      'Unable to fetch recipe page within the allowed timeout.',
      undefined,
      cors,
    );
  }
}

registerEdgeHandler(handleRecipeImportRequest);
