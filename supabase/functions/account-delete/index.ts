import {
  corsPreflightResponse,
  errorResponse,
  extractBearerToken,
  jsonResponse,
  registerEdgeHandler,
  type EnvRecord,
} from '../_shared/http';

export const ACCOUNT_DELETE_BUCKETS = [
  'avatars',
  'workout-media',
  'progress-photos',
  'meal-scan-temp',
  'recipe-images',
  'community-media',
] as const;

export type AccountDeleteBucket = (typeof ACCOUNT_DELETE_BUCKETS)[number];

export type DeletionRequestStatus =
  'REQUESTED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface AccountDeletionRequestRecord {
  id: string;
  ownerId: string;
  status: DeletionRequestStatus;
  requestedAt: string;
  completedAt: string | null;
}

export type TokenVerifier = (
  token: string,
) => Promise<{ ownerId: string } | null>;
export type DeletionRequestRecorder = (
  record: AccountDeletionRequestRecord,
) => Promise<void>;
export type StorageBucketPurger = (
  ownerId: string,
  bucket: AccountDeleteBucket,
) => Promise<{ deletedCount: number }>;
export type DatabaseCascadeDeleter = (
  ownerId: string,
) => Promise<{ deletedUser: boolean }>;

export interface AccountDeleteDeps {
  verifyToken?: TokenVerifier;
  recordDeletionRequest?: DeletionRequestRecorder;
  purgeStorageBucket?: StorageBucketPurger;
  deleteAccountCascade?: DatabaseCascadeDeleter;
  now?: () => string;
  generateId?: () => string;
  fetchFn?: typeof fetch;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getSupabaseAdminConfig(env: EnvRecord): {
  supabaseUrl: string;
  serviceRoleKey: string;
} | null {
  const supabaseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, '') ?? '';
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
  if (supabaseUrl.length === 0 || serviceRoleKey.length === 0) {
    return null;
  }
  return { supabaseUrl, serviceRoleKey };
}

function createDefaultVerifyToken(
  env: EnvRecord,
  fetchFn: typeof fetch,
): TokenVerifier {
  return async (token: string) => {
    const cfg = getSupabaseAdminConfig(env);
    if (!cfg) {
      throw new Error('SUPABASE_NOT_CONFIGURED');
    }
    const res = await fetchFn(`${cfg.supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: cfg.serviceRoleKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) {
      return null;
    }
    const user = (await res.json()) as { id?: unknown };
    if (typeof user.id !== 'string' || user.id.trim().length === 0) {
      return null;
    }
    return { ownerId: user.id.trim() };
  };
}

function createDefaultRecordDeletionRequest(
  env: EnvRecord,
  fetchFn: typeof fetch,
): DeletionRequestRecorder {
  return async (record: AccountDeletionRequestRecord) => {
    const cfg = getSupabaseAdminConfig(env);
    if (!cfg) {
      throw new Error('SUPABASE_NOT_CONFIGURED');
    }
    const res = await fetchFn(
      `${cfg.supabaseUrl}/rest/v1/account_deletion_requests`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: cfg.serviceRoleKey,
          Authorization: `Bearer ${cfg.serviceRoleKey}`,
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          id: record.id,
          owner_id: record.ownerId,
          status: record.status,
          requested_at: record.requestedAt,
          completed_at: record.completedAt,
        }),
      },
    );
    if (!res.ok) {
      throw new Error(`DELETION_REQUEST_UPSERT_FAILED_${res.status}`);
    }
  };
}

function createDefaultPurgeStorageBucket(
  env: EnvRecord,
  fetchFn: typeof fetch,
): StorageBucketPurger {
  return async (ownerId: string, bucket: AccountDeleteBucket) => {
    const cfg = getSupabaseAdminConfig(env);
    if (!cfg) {
      throw new Error('SUPABASE_NOT_CONFIGURED');
    }
    const listRes = await fetchFn(
      `${cfg.supabaseUrl}/storage/v1/object/list/${encodeURIComponent(bucket)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: cfg.serviceRoleKey,
          Authorization: `Bearer ${cfg.serviceRoleKey}`,
        },
        body: JSON.stringify({
          prefix: `${ownerId}/`,
          limit: 1000,
          offset: 0,
        }),
      },
    );
    if (!listRes.ok) {
      throw new Error(`STORAGE_LIST_FAILED_${bucket}_${listRes.status}`);
    }
    const objects = (await listRes.json()) as { name?: string }[];
    const prefixes = objects
      .map((obj) =>
        typeof obj.name === 'string' ? `${ownerId}/${obj.name}` : '',
      )
      .filter((path) => path.length > 0);
    if (prefixes.length === 0) {
      return { deletedCount: 0 };
    }
    const delRes = await fetchFn(
      `${cfg.supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}`,
      {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          apikey: cfg.serviceRoleKey,
          Authorization: `Bearer ${cfg.serviceRoleKey}`,
        },
        body: JSON.stringify({ prefixes }),
      },
    );
    if (!delRes.ok) {
      throw new Error(`STORAGE_DELETE_FAILED_${bucket}_${delRes.status}`);
    }
    return { deletedCount: prefixes.length };
  };
}

function createDefaultDeleteAccountCascade(
  env: EnvRecord,
  fetchFn: typeof fetch,
): DatabaseCascadeDeleter {
  return async (ownerId: string) => {
    const cfg = getSupabaseAdminConfig(env);
    if (!cfg) {
      throw new Error('SUPABASE_NOT_CONFIGURED');
    }
    const res = await fetchFn(
      `${cfg.supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(ownerId)}`,
      {
        method: 'DELETE',
        headers: {
          apikey: cfg.serviceRoleKey,
          Authorization: `Bearer ${cfg.serviceRoleKey}`,
        },
      },
    );
    if (!res.ok) {
      throw new Error(`AUTH_ADMIN_DELETE_FAILED_${res.status}`);
    }
    return { deletedUser: true };
  };
}

export async function handleAccountDeleteRequest(
  request: Request,
  env: EnvRecord,
  deps?: AccountDeleteDeps,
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

  const fetchFn = deps?.fetchFn ?? fetch;
  const verifyToken =
    deps?.verifyToken ?? createDefaultVerifyToken(env, fetchFn);

  let verifiedUser: { ownerId: string } | null;
  try {
    verifiedUser = await verifyToken(token);
  } catch (err) {
    if (err instanceof Error && err.message === 'SUPABASE_NOT_CONFIGURED') {
      return errorResponse(
        503,
        'CONFIG_REQUIRED',
        'Supabase admin credentials are not configured on the server.',
      );
    }
    return errorResponse(
      401,
      'INVALID_TOKEN',
      'Unable to verify Bearer token.',
    );
  }

  const ownerId = verifiedUser?.ownerId?.trim() ?? '';
  if (ownerId.length === 0) {
    return errorResponse(
      401,
      'INVALID_TOKEN',
      'Bearer token is invalid or expired.',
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

  if (
    !isPlainObject(body) ||
    body.confirmed !== true ||
    body.confirmationPhrase !== 'DELETE'
  ) {
    return errorResponse(
      400,
      'CONFIRMATION_REQUIRED',
      'Explicit confirmation { confirmed: true, confirmationPhrase: "DELETE" } is required.',
    );
  }

  const now = deps?.now ?? (() => new Date().toISOString());
  const requestId = deps?.generateId ? deps.generateId() : crypto.randomUUID();
  const requestedAt = now();

  const recordDeletionRequest =
    deps?.recordDeletionRequest ??
    createDefaultRecordDeletionRequest(env, fetchFn);
  const purgeStorageBucket =
    deps?.purgeStorageBucket ?? createDefaultPurgeStorageBucket(env, fetchFn);
  const deleteAccountCascade =
    deps?.deleteAccountCascade ??
    createDefaultDeleteAccountCascade(env, fetchFn);

  try {
    await recordDeletionRequest({
      id: requestId,
      ownerId,
      status: 'REQUESTED',
      requestedAt,
      completedAt: null,
    });

    await recordDeletionRequest({
      id: requestId,
      ownerId,
      status: 'PROCESSING',
      requestedAt,
      completedAt: null,
    });

    const purgedBuckets: Record<AccountDeleteBucket, number> = {
      avatars: 0,
      'workout-media': 0,
      'progress-photos': 0,
      'meal-scan-temp': 0,
      'recipe-images': 0,
      'community-media': 0,
    };

    let totalFilesPurged = 0;
    for (const bucket of ACCOUNT_DELETE_BUCKETS) {
      const result = await purgeStorageBucket(ownerId, bucket);
      purgedBuckets[bucket] = result.deletedCount;
      totalFilesPurged += result.deletedCount;
    }

    const cascadeResult = await deleteAccountCascade(ownerId);
    if (!cascadeResult.deletedUser) {
      throw new Error('CASCADE_DELETE_NOT_CONFIRMED');
    }

    const completedAt = now();
    await recordDeletionRequest({
      id: requestId,
      ownerId,
      status: 'COMPLETED',
      requestedAt,
      completedAt,
    });

    return jsonResponse(200, {
      deleted: true,
      requestId,
      ownerId,
      status: 'COMPLETED',
      requestedAt,
      completedAt,
      bucketsPurged: [...ACCOUNT_DELETE_BUCKETS],
      purgedBuckets,
      totalFilesPurged,
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'SUPABASE_NOT_CONFIGURED') {
      return errorResponse(
        503,
        'CONFIG_REQUIRED',
        'Supabase admin credentials are not configured on the server.',
      );
    }

    try {
      await recordDeletionRequest({
        id: requestId,
        ownerId,
        status: 'FAILED',
        requestedAt,
        completedAt: null,
      });
    } catch {
      // Best-effort failure audit record.
    }

    return errorResponse(
      500,
      'DELETION_FAILED',
      'Account deletion failed before completion. No partial completion was acknowledged.',
    );
  }
}

registerEdgeHandler(handleAccountDeleteRequest);
