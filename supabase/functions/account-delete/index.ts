import {
  authenticateBearerRequest,
  computeSha256Hex,
  corsPreflightResponse,
  enforceRateLimit,
  errorResponse,
  InMemoryRateLimiter,
  jsonResponse,
  registerEdgeHandler,
  type EnvRecord,
  type TokenVerifier,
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
  ownerId: string | null;
  ownerIdHash: string;
  status: DeletionRequestStatus;
  requestedAt: string;
  completedAt: string | null;
}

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
  rateLimiter?: InMemoryRateLimiter;
  storageListPageSize?: number;
  now?: () => string;
  generateId?: () => string;
  fetchFn?: typeof fetch;
}

const DEFAULT_STORAGE_LIST_PAGE_SIZE = 1000;
const MAX_STORAGE_DELETE_BATCH = 1000;
const MAX_STORAGE_DIRECTORIES = 500;

const defaultAccountDeleteRateLimiter = new InMemoryRateLimiter({
  maxRequests: 5,
  windowMs: 15 * 60_000,
});

export function resetAccountDeleteRateLimiter(): void {
  defaultAccountDeleteRateLimiter.reset();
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
          owner_id_hash: record.ownerIdHash,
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

interface StorageListEntry {
  name?: string;
  id?: string | null;
  metadata?: unknown;
}

function isDirectoryEntry(entry: StorageListEntry): boolean {
  if (typeof entry.name !== 'string') {
    return false;
  }
  if (entry.name.endsWith('/')) {
    return true;
  }
  // Supabase Storage returns folder placeholders with `id: null`.
  return entry.id === null;
}

function isBucketNotFoundText(text: string): boolean {
  return /bucket\s+not\s+found/i.test(text);
}

async function isMissingStorageBucketResponse(res: Response): Promise<boolean> {
  if (res.status === 404) {
    return true;
  }
  if (res.status === 400) {
    try {
      const text = await res.text();
      if (isBucketNotFoundText(text)) {
        return true;
      }
      const parsed = JSON.parse(text) as {
        statusCode?: string | number;
        error?: string;
        message?: string;
      };
      return (
        String(parsed.statusCode ?? '') === '404' ||
        isBucketNotFoundText(String(parsed.error ?? '')) ||
        isBucketNotFoundText(String(parsed.message ?? ''))
      );
    } catch {
      return false;
    }
  }
  return false;
}

function isMissingStorageBucketError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    /_404$/.test(err.message) ||
    /\b404\b/.test(err.message) ||
    isBucketNotFoundText(err.message)
  );
}

export function createDefaultPurgeStorageBucket(
  env: EnvRecord,
  fetchFn: typeof fetch,
  pageSize: number = DEFAULT_STORAGE_LIST_PAGE_SIZE,
): StorageBucketPurger {
  const effectivePageSize = Math.max(
    1,
    Math.min(DEFAULT_STORAGE_LIST_PAGE_SIZE, Math.floor(pageSize)),
  );

  return async (ownerId: string, bucket: AccountDeleteBucket) => {
    const cfg = getSupabaseAdminConfig(env);
    if (!cfg) {
      throw new Error('SUPABASE_NOT_CONFIGURED');
    }

    const prefixQueue: string[] = [`${ownerId}/`];
    const visitedPrefixes = new Set<string>();
    const filesToDelete: string[] = [];

    while (prefixQueue.length > 0) {
      const currentPrefix = prefixQueue.shift()!;
      if (visitedPrefixes.has(currentPrefix)) {
        continue;
      }
      if (visitedPrefixes.size >= MAX_STORAGE_DIRECTORIES) {
        throw new Error(`STORAGE_TRAVERSAL_LIMIT_EXCEEDED_${bucket}`);
      }
      visitedPrefixes.add(currentPrefix);

      let offset = 0;
      while (true) {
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
              prefix: currentPrefix,
              limit: effectivePageSize,
              offset,
            }),
          },
        );
        if (!listRes.ok) {
          if (await isMissingStorageBucketResponse(listRes)) {
            return { deletedCount: 0 };
          }
          throw new Error(`STORAGE_LIST_FAILED_${bucket}_${listRes.status}`);
        }
        const rawObjects = (await listRes.json()) as StorageListEntry[];
        const objects = Array.isArray(rawObjects) ? rawObjects : [];

        for (const obj of objects) {
          const rawName = typeof obj.name === 'string' ? obj.name.trim() : '';
          if (
            rawName.length === 0 ||
            rawName === '.emptyFolderPlaceholder' ||
            rawName.includes('..')
          ) {
            continue;
          }
          const cleanedName = rawName.replace(/^\/+/, '');
          if (isDirectoryEntry(obj)) {
            const folderName = cleanedName.replace(/\/+$/, '');
            if (folderName.length > 0) {
              prefixQueue.push(`${currentPrefix}${folderName}/`);
            }
          } else {
            filesToDelete.push(`${currentPrefix}${cleanedName}`);
          }
        }

        if (objects.length < effectivePageSize) {
          break;
        }
        offset += effectivePageSize;
      }
    }

    if (filesToDelete.length === 0) {
      return { deletedCount: 0 };
    }

    let deletedCount = 0;
    for (let i = 0; i < filesToDelete.length; i += MAX_STORAGE_DELETE_BATCH) {
      const batch = filesToDelete.slice(i, i + MAX_STORAGE_DELETE_BATCH);
      const delRes = await fetchFn(
        `${cfg.supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}`,
        {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            apikey: cfg.serviceRoleKey,
            Authorization: `Bearer ${cfg.serviceRoleKey}`,
          },
          body: JSON.stringify({ prefixes: batch }),
        },
      );
      if (!delRes.ok) {
        if (await isMissingStorageBucketResponse(delRes)) {
          return { deletedCount };
        }
        throw new Error(`STORAGE_DELETE_FAILED_${bucket}_${delRes.status}`);
      }
      deletedCount += batch.length;
    }

    return { deletedCount };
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

  const fetchFn = deps?.fetchFn ?? fetch;
  const auth = await authenticateBearerRequest(request, env, {
    verifyToken: deps?.verifyToken,
    authFetchFn: fetchFn,
  });
  if (!auth.ok) {
    return auth.response;
  }

  const ownerId = auth.ownerId;
  const rateLimited = enforceRateLimit(
    deps?.rateLimiter ?? defaultAccountDeleteRateLimiter,
    request,
    env,
    ownerId,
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

  if (
    !isPlainObject(body) ||
    body.confirmed !== true ||
    body.confirmationPhrase !== 'DELETE'
  ) {
    return errorResponse(
      400,
      'CONFIRMATION_REQUIRED',
      'Explicit confirmation { confirmed: true, confirmationPhrase: "DELETE" } is required.',
      undefined,
      cors,
    );
  }

  const now = deps?.now ?? (() => new Date().toISOString());
  const requestId = deps?.generateId ? deps.generateId() : crypto.randomUUID();
  const requestedAt = now();
  const ownerIdHash = await computeSha256Hex(ownerId);

  const recordDeletionRequest =
    deps?.recordDeletionRequest ??
    createDefaultRecordDeletionRequest(env, fetchFn);
  const purgeStorageBucket =
    deps?.purgeStorageBucket ??
    createDefaultPurgeStorageBucket(env, fetchFn, deps?.storageListPageSize);
  const deleteAccountCascade =
    deps?.deleteAccountCascade ??
    createDefaultDeleteAccountCascade(env, fetchFn);

  let cascadeDeleted = false;

  try {
    await recordDeletionRequest({
      id: requestId,
      ownerId,
      ownerIdHash,
      status: 'REQUESTED',
      requestedAt,
      completedAt: null,
    });

    await recordDeletionRequest({
      id: requestId,
      ownerId,
      ownerIdHash,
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
      try {
        const result = await purgeStorageBucket(ownerId, bucket);
        purgedBuckets[bucket] = result.deletedCount;
        totalFilesPurged += result.deletedCount;
      } catch (err) {
        if (isMissingStorageBucketError(err)) {
          purgedBuckets[bucket] = 0;
          continue;
        }
        throw err;
      }
    }

    const cascadeResult = await deleteAccountCascade(ownerId);
    if (!cascadeResult.deletedUser) {
      throw new Error('CASCADE_DELETE_NOT_CONFIRMED');
    }
    cascadeDeleted = true;

    const completedAt = now();
    // auth.users row is now deleted (ON DELETE SET NULL on account_deletion_requests.owner_id),
    // so COMPLETED audit record stores ownerId: null alongside SHA-256 ownerIdHash.
    await recordDeletionRequest({
      id: requestId,
      ownerId: null,
      ownerIdHash,
      status: 'COMPLETED',
      requestedAt,
      completedAt,
    });

    return jsonResponse(
      200,
      {
        deleted: true,
        requestId,
        ownerId,
        ownerIdHash,
        status: 'COMPLETED',
        requestedAt,
        completedAt,
        bucketsPurged: [...ACCOUNT_DELETE_BUCKETS],
        purgedBuckets,
        totalFilesPurged,
      },
      undefined,
      cors,
    );
  } catch (err) {
    if (err instanceof Error && err.message === 'SUPABASE_NOT_CONFIGURED') {
      return errorResponse(
        503,
        'CONFIG_REQUIRED',
        'Supabase admin credentials are not configured on the server.',
        undefined,
        cors,
      );
    }

    try {
      await recordDeletionRequest({
        id: requestId,
        ownerId: cascadeDeleted ? null : ownerId,
        ownerIdHash,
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
      undefined,
      cors,
    );
  }
}

registerEdgeHandler(handleAccountDeleteRequest);
