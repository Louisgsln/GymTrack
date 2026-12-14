import {
  corsPreflightResponse,
  errorResponse,
  jsonResponse,
  registerEdgeHandler,
  verifyHmacSha256Signature,
  type EnvRecord,
} from '../_shared/http';

export type SubscriptionTier = 'FREE' | 'PRO' | 'PRO_PLUS';
export type SubscriptionStatus =
  'ACTIVE' | 'TRIALING' | 'GRACE_PERIOD' | 'EXPIRED' | 'CANCELLED';
export type WebhookBillingProvider =
  'REVENUECAT' | 'STRIPE' | 'APP_STORE' | 'PLAY_STORE' | 'SERVER_GRANT';
export type CanonicalBillingProvider =
  'APP_STORE' | 'PLAY_STORE' | 'STRIPE' | 'SERVER_GRANT';

export const ENTITLEMENT_FEATURE_KEYS = [
  'MEAL_SCAN',
  'VOICE_LOGGING',
  'MEAL_PLANNER',
  'ADVANCED_ANALYTICS',
  'UNLIMITED_ROUTINES',
  'DATA_EXPORT',
  'SOCIAL_LEADERBOARDS',
  'HEALTH_INTEGRATIONS',
  'GLP1_TRACKING',
  'WEB_COMPANION',
] as const;

export type EntitlementFeatureKey = (typeof ENTITLEMENT_FEATURE_KEYS)[number];

const TIER_ENTITLEMENTS: Readonly<
  Record<SubscriptionTier, Readonly<Record<EntitlementFeatureKey, boolean>>>
> = {
  FREE: {
    MEAL_SCAN: false,
    VOICE_LOGGING: false,
    MEAL_PLANNER: false,
    ADVANCED_ANALYTICS: false,
    UNLIMITED_ROUTINES: false,
    DATA_EXPORT: true,
    SOCIAL_LEADERBOARDS: true,
    HEALTH_INTEGRATIONS: true,
    GLP1_TRACKING: false,
    WEB_COMPANION: false,
  },
  PRO: {
    MEAL_SCAN: false,
    VOICE_LOGGING: false,
    MEAL_PLANNER: true,
    ADVANCED_ANALYTICS: true,
    UNLIMITED_ROUTINES: true,
    DATA_EXPORT: true,
    SOCIAL_LEADERBOARDS: true,
    HEALTH_INTEGRATIONS: true,
    GLP1_TRACKING: true,
    WEB_COMPANION: true,
  },
  PRO_PLUS: {
    MEAL_SCAN: true,
    VOICE_LOGGING: true,
    MEAL_PLANNER: true,
    ADVANCED_ANALYTICS: true,
    UNLIMITED_ROUTINES: true,
    DATA_EXPORT: true,
    SOCIAL_LEADERBOARDS: true,
    HEALTH_INTEGRATIONS: true,
    GLP1_TRACKING: true,
    WEB_COMPANION: true,
  },
};

const VALID_TIERS = new Set<string>(['FREE', 'PRO', 'PRO_PLUS']);
const VALID_STATUSES = new Set<string>([
  'ACTIVE',
  'TRIALING',
  'GRACE_PERIOD',
  'EXPIRED',
  'CANCELLED',
]);
const VALID_PROVIDERS = new Set<string>([
  'REVENUECAT',
  'STRIPE',
  'APP_STORE',
  'PLAY_STORE',
  'SERVER_GRANT',
]);
const ENTITLED_STATUSES = new Set<SubscriptionStatus>([
  'ACTIVE',
  'TRIALING',
  'GRACE_PERIOD',
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface NormalizedBillingWebhookEvent {
  eventId: string;
  ownerId: string;
  tier: SubscriptionTier;
  status: SubscriptionStatus;
  provider: WebhookBillingProvider;
  store?: string | null;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  eventType: string;
}

export interface ServerVerifiedEntitlementUpdate {
  featureKey: EntitlementFeatureKey;
  enabled: boolean;
  sourceTier: SubscriptionTier;
  expiresAt: string | null;
  verifiedAt: string;
}

export interface ServerVerifiedSubscriptionUpdate {
  ownerId: string;
  tier: SubscriptionTier;
  effectiveTier: SubscriptionTier;
  status: SubscriptionStatus;
  billingProvider: CanonicalBillingProvider;
  rawProvider: WebhookBillingProvider;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  verifiedAt: string;
}

export interface PersistBillingEventInput {
  event: NormalizedBillingWebhookEvent;
  subscription: ServerVerifiedSubscriptionUpdate;
  entitlements: readonly ServerVerifiedEntitlementUpdate[];
}

export interface PersistBillingEventResult {
  status: 'APPLIED' | 'DUPLICATE';
}

export interface BillingWebhookDeps {
  persistBillingEvent?: (
    input: PersistBillingEventInput,
  ) => Promise<PersistBillingEventResult>;
  now?: () => string;
  fetchFn?: typeof fetch;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidIsoTimestamp(value: string): boolean {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed);
}

export function mapCanonicalProvider(
  provider: WebhookBillingProvider,
  store?: string | null,
): CanonicalBillingProvider {
  if (provider === 'REVENUECAT') {
    const normalizedStore =
      typeof store === 'string' ? store.trim().toUpperCase() : '';
    if (
      normalizedStore === 'PLAY_STORE' ||
      normalizedStore === 'GOOGLE_PLAY' ||
      normalizedStore === 'GOOGLE_PLAY_STORE'
    ) {
      return 'PLAY_STORE';
    }
    if (
      normalizedStore === 'APP_STORE' ||
      normalizedStore === 'MAC_APP_STORE' ||
      normalizedStore === 'APPLE_APP_STORE'
    ) {
      return 'APP_STORE';
    }
    if (normalizedStore === 'STRIPE') {
      return 'STRIPE';
    }
    if (
      normalizedStore === 'PROMOTIONAL' ||
      normalizedStore === 'SERVER_GRANT'
    ) {
      return 'SERVER_GRANT';
    }
    return 'APP_STORE';
  }
  return provider;
}

function parseWebhookPayload(
  raw: unknown,
):
  | { ok: true; event: NormalizedBillingWebhookEvent }
  | { ok: false; message: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, message: 'Webhook body must be a JSON object.' };
  }

  const eventId = typeof raw.eventId === 'string' ? raw.eventId.trim() : '';
  if (eventId.length === 0 || eventId.length > 160) {
    return {
      ok: false,
      message: 'eventId must be a non-empty string (max 160 chars).',
    };
  }

  const ownerId = typeof raw.ownerId === 'string' ? raw.ownerId.trim() : '';
  if (!UUID_REGEX.test(ownerId)) {
    return { ok: false, message: 'ownerId must be a valid UUID.' };
  }

  if (typeof raw.tier !== 'string' || !VALID_TIERS.has(raw.tier)) {
    return { ok: false, message: 'tier must be FREE, PRO, or PRO_PLUS.' };
  }

  if (typeof raw.status !== 'string' || !VALID_STATUSES.has(raw.status)) {
    return {
      ok: false,
      message:
        'status must be ACTIVE, TRIALING, GRACE_PERIOD, EXPIRED, or CANCELLED.',
    };
  }

  if (typeof raw.provider !== 'string' || !VALID_PROVIDERS.has(raw.provider)) {
    return {
      ok: false,
      message:
        'provider must be REVENUECAT, STRIPE, APP_STORE, PLAY_STORE, or SERVER_GRANT.',
    };
  }

  let periodEnd: string | null = null;
  if (raw.periodEnd !== undefined && raw.periodEnd !== null) {
    if (
      typeof raw.periodEnd !== 'string' ||
      !isValidIsoTimestamp(raw.periodEnd)
    ) {
      return {
        ok: false,
        message: 'periodEnd must be null or a valid ISO-8601 timestamp.',
      };
    }
    periodEnd = raw.periodEnd;
  }

  const cancelAtPeriodEnd =
    typeof raw.cancelAtPeriodEnd === 'boolean' ? raw.cancelAtPeriodEnd : false;
  const eventType =
    typeof raw.eventType === 'string' && raw.eventType.trim().length > 0
      ? raw.eventType.trim().slice(0, 120)
      : `BILLING_${raw.status}`;

  const nestedEvent = isPlainObject(raw.event) ? raw.event : null;
  const rawStoreValue =
    typeof raw.store === 'string'
      ? raw.store
      : typeof nestedEvent?.store === 'string'
        ? nestedEvent.store
        : null;
  const store =
    rawStoreValue && rawStoreValue.trim().length > 0
      ? rawStoreValue.trim().toUpperCase().slice(0, 64)
      : null;

  return {
    ok: true,
    event: {
      eventId,
      ownerId,
      tier: raw.tier as SubscriptionTier,
      status: raw.status as SubscriptionStatus,
      provider: raw.provider as WebhookBillingProvider,
      ...(store ? { store } : {}),
      periodEnd,
      cancelAtPeriodEnd,
      eventType,
    },
  };
}

function buildEntitlements(
  effectiveTier: SubscriptionTier,
  periodEnd: string | null,
  verifiedAt: string,
): ServerVerifiedEntitlementUpdate[] {
  const matrix = TIER_ENTITLEMENTS[effectiveTier];
  return ENTITLEMENT_FEATURE_KEYS.map((featureKey) => ({
    featureKey,
    enabled: matrix[featureKey],
    sourceTier: effectiveTier,
    expiresAt: effectiveTier === 'FREE' ? null : periodEnd,
    verifiedAt,
  }));
}

async function persistViaSupabaseRest(
  env: EnvRecord,
  input: PersistBillingEventInput,
  fetchFn: typeof fetch,
): Promise<PersistBillingEventResult> {
  const supabaseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, '') ?? '';
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
  if (supabaseUrl.length === 0 || serviceRoleKey.length === 0) {
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }

  const res = await fetchFn(
    `${supabaseUrl}/rest/v1/rpc/apply_billing_webhook_event`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
      body: JSON.stringify({
        p_event_id: crypto.randomUUID(),
        p_owner_id: input.event.ownerId,
        p_billing_provider: input.subscription.billingProvider,
        p_event_type: input.event.eventType,
        p_external_event_id: input.event.eventId,
        p_event_payload: input.event,
        p_tier: input.subscription.tier,
        p_status: input.subscription.status,
        p_current_period_end: input.subscription.currentPeriodEnd,
        p_cancel_at_period_end: input.subscription.cancelAtPeriodEnd,
        p_verified_at: input.subscription.verifiedAt,
        p_entitlements: input.entitlements,
      }),
    },
  );

  if (res.status === 409) {
    return { status: 'DUPLICATE' };
  }
  if (!res.ok) {
    throw new Error(`SUBSCRIPTION_EVENT_PERSIST_FAILED_${res.status}`);
  }

  const rpcOutcome = (await res.json()) as unknown;
  if (rpcOutcome === 'DUPLICATE') {
    return { status: 'DUPLICATE' };
  }
  if (rpcOutcome === 'APPLIED') {
    return { status: 'APPLIED' };
  }
  throw new Error('SUBSCRIPTION_EVENT_PERSIST_INVALID_OUTCOME');
}

export async function handleBillingWebhookRequest(
  request: Request,
  env: EnvRecord,
  deps?: BillingWebhookDeps,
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

  const secret = env.BILLING_WEBHOOK_SECRET?.trim() ?? '';
  if (secret.length === 0) {
    return errorResponse(
      503,
      'CONFIG_REQUIRED',
      'BILLING_WEBHOOK_SECRET is not configured on the server.',
      undefined,
      cors,
    );
  }

  const rawBody = await request.text();
  const signature = request.headers.get('x-gymtrack-signature')?.trim() ?? '';
  const isValidSignature = await verifyHmacSha256Signature(
    rawBody,
    signature,
    secret,
  );
  if (!isValidSignature) {
    return errorResponse(
      401,
      'INVALID_SIGNATURE',
      'Missing or invalid x-gymtrack-signature header.',
      undefined,
      cors,
    );
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return errorResponse(
      400,
      'INVALID_JSON',
      'Webhook body must be valid JSON.',
      undefined,
      cors,
    );
  }

  const validated = parseWebhookPayload(parsedBody);
  if (!validated.ok) {
    return errorResponse(
      400,
      'INVALID_PAYLOAD',
      validated.message,
      undefined,
      cors,
    );
  }

  const event = validated.event;
  const verifiedAt = deps?.now ? deps.now() : new Date().toISOString();
  const effectiveTier: SubscriptionTier = ENTITLED_STATUSES.has(event.status)
    ? event.tier
    : 'FREE';

  const subscription: ServerVerifiedSubscriptionUpdate = {
    ownerId: event.ownerId,
    tier: event.tier,
    effectiveTier,
    status: event.status,
    billingProvider: mapCanonicalProvider(event.provider, event.store),
    rawProvider: event.provider,
    currentPeriodEnd: event.periodEnd,
    cancelAtPeriodEnd: event.cancelAtPeriodEnd,
    verifiedAt,
  };

  const entitlements = buildEntitlements(
    effectiveTier,
    event.periodEnd,
    verifiedAt,
  );
  const persistInput: PersistBillingEventInput = {
    event,
    subscription,
    entitlements,
  };

  try {
    const persistResult = deps?.persistBillingEvent
      ? await deps.persistBillingEvent(persistInput)
      : await persistViaSupabaseRest(env, persistInput, deps?.fetchFn ?? fetch);

    return jsonResponse(
      200,
      {
        processed: true,
        idempotentDuplicate: persistResult.status === 'DUPLICATE',
        eventId: event.eventId,
        ownerId: event.ownerId,
        serverVerified: true,
        source: 'SERVER_WEBHOOK',
        subscription,
        entitlements,
      },
      undefined,
      cors,
    );
  } catch (err) {
    if (err instanceof Error && err.message === 'SUPABASE_NOT_CONFIGURED') {
      return errorResponse(
        503,
        'CONFIG_REQUIRED',
        'Supabase service role credentials are not configured for webhook persistence.',
        undefined,
        cors,
      );
    }
    return errorResponse(
      500,
      'PERSISTENCE_FAILED',
      'Failed to persist verified billing webhook event.',
      undefined,
      cors,
    );
  }
}

registerEdgeHandler(handleBillingWebhookRequest);
