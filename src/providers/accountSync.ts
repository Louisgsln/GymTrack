import { z } from 'zod';
import type { AuthService } from '../services/auth';
import type {
  BidirectionalSyncTransport,
  PushOperationResult,
} from '../sync/pull';
import { DomainError } from '../utils/errors';

const rowsSchema = z.array(
  z.object({
    id: z.uuid(),
    owner_id: z.uuid(),
    revision: z.number().int(),
    payload: z.record(z.string(), z.unknown()),
    updated_at: z.string(),
  }),
);

export interface RpcErrorDetails {
  status: number;
  code: string | null;
  message: string | null;
  details: string | null;
}

export class SyncRpcError extends DomainError {
  constructor(
    code: 'AUTH_SESSION_EXPIRED' | 'SYNC_TRANSPORT',
    public readonly httpStatus: number,
    public readonly serverCode: string | null = null,
    public readonly serverMessage: string | null = null,
  ) {
    super(code);
    this.name = 'SyncRpcError';
  }
}

const PERMANENT_PG_ERROR_CODES = new Set([
  '23514', // check_violation
  '42501', // insufficient_privilege (after AUTH_REQUIRED check)
  '22P02', // invalid_text_representation
  '23502', // not_null_violation
  '23503', // foreign_key_violation
]);

const PERMANENT_ERROR_TOKENS = [
  'PULL_ONLY_ENTITY',
  'INVALID_PAYLOAD',
  'OPERATION_ID_REUSED',
  'INVALID_ENTITY',
  'OWNER_MISMATCH',
] as const;

const PERMANENT_HTTP_STATUSES = new Set([400, 403, 422]);

const AUTH_EXPIRED_PGRST_CODES = new Set(['PGRST301', 'PGRST302']);

async function readRpcErrorDetails(
  response: Response,
): Promise<RpcErrorDetails> {
  let code: string | null = null;
  let message: string | null = null;
  let details: string | null = null;
  try {
    const text = await response.text();
    if (text.trim().length > 0) {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (typeof parsed.code === 'string' && parsed.code.trim().length > 0) {
        code = parsed.code.trim();
      }
      if (
        typeof parsed.message === 'string' &&
        parsed.message.trim().length > 0
      ) {
        message = parsed.message.trim();
      }
      if (
        typeof parsed.details === 'string' &&
        parsed.details.trim().length > 0
      ) {
        details = parsed.details.trim();
      }
    }
  } catch {
    // Non-JSON or unreadable error body.
  }
  return { status: response.status, code, message, details };
}

export function isAuthExpiredRpcError(err: RpcErrorDetails): boolean {
  if (err.status === 401) {
    return true;
  }
  if (err.code && AUTH_EXPIRED_PGRST_CODES.has(err.code.toUpperCase())) {
    return true;
  }
  if (err.message && err.message.includes('AUTH_REQUIRED')) {
    return true;
  }
  return false;
}

export function isPermanentOperationRpcError(err: RpcErrorDetails): boolean {
  if (isAuthExpiredRpcError(err)) {
    return false;
  }
  if (err.code && PERMANENT_PG_ERROR_CODES.has(err.code.toUpperCase())) {
    return true;
  }
  const combined = `${err.code ?? ''} ${err.message ?? ''} ${err.details ?? ''}`;
  for (const token of PERMANENT_ERROR_TOKENS) {
    if (combined.includes(token)) {
      return true;
    }
  }
  if (PERMANENT_HTTP_STATUSES.has(err.status)) {
    return true;
  }
  return false;
}

/** Read and write with the same account session that owns the open SQLite database. */
export function createAccountSyncTransport(
  auth: AuthService,
  url = process.env.EXPO_PUBLIC_SUPABASE_URL,
  key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  fetchFn: typeof fetch = fetch,
): BidirectionalSyncTransport {
  async function rpc(
    owner: string,
    name: string,
    params: Record<string, unknown>,
  ) {
    if (!url || !key) throw new DomainError('CONFIG_REQUIRED');
    let session = auth.getState().session;
    if (session?.accountId !== owner)
      throw new DomainError('AUTH_SESSION_EXPIRED');
    let refreshedBeforeRequest = false;
    if (Date.parse(session.expiresAt) <= Date.now() + 15000) {
      session = (await auth.refreshSession()).session;
      refreshedBeforeRequest = true;
    }
    if (session?.accountId !== owner)
      throw new DomainError('AUTH_SESSION_EXPIRED');
    const send = (accessToken: string) =>
      fetchFn(url.replace(/\/+$/, '') + '/rest/v1/rpc/' + name, {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: 'Bearer ' + accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(params),
      });
    let response = await send(session.accessToken);
    if (!response.ok) {
      let errDetails = await readRpcErrorDetails(response);
      if (isAuthExpiredRpcError(errDetails) && !refreshedBeforeRequest) {
        const refreshed = (await auth.refreshSession()).session;
        if (refreshed?.accountId !== owner)
          throw new DomainError('AUTH_SESSION_EXPIRED');
        response = await send(refreshed.accessToken);
        if (!response.ok) {
          errDetails = await readRpcErrorDetails(response);
        }
      }
      if (!response.ok) {
        if (isAuthExpiredRpcError(errDetails)) {
          throw new SyncRpcError(
            'AUTH_SESSION_EXPIRED',
            errDetails.status,
            errDetails.code,
            errDetails.message,
          );
        }
        throw new SyncRpcError(
          'SYNC_TRANSPORT',
          errDetails.status,
          errDetails.code,
          errDetails.message,
        );
      }
    }
    return response.json() as Promise<unknown>;
  }
  async function rows(
    owner: string,
    name: string,
    params: Record<string, unknown>,
  ) {
    return rowsSchema.parse(await rpc(owner, name, params)).map((row) => {
      if (row.owner_id !== owner) throw new DomainError('SYNC_TRANSPORT');
      return {
        id: row.id,
        ownerId: owner,
        revision: row.revision,
        payload: row.payload,
        updatedAt: row.updated_at,
      };
    });
  }
  return {
    async applyOperation(op): Promise<PushOperationResult> {
      let parsedPayload: unknown;
      try {
        parsedPayload = JSON.parse(op.payload);
      } catch {
        return 'PERMANENT_ERROR';
      }
      try {
        return z
          .enum(['APPLIED', 'DUPLICATE', 'CONFLICT', 'PERMANENT_ERROR'])
          .parse(
            await rpc(op.owner_id, 'apply_local_operation', {
              p_operation_id: op.operation_id,
              p_entity_type: op.entity_type,
              p_entity_id: op.entity_id,
              p_base_revision: op.base_revision,
              p_payload: parsedPayload,
            }),
          );
      } catch (err) {
        if (err instanceof SyncRpcError) {
          const details: RpcErrorDetails = {
            status: err.httpStatus,
            code: err.serverCode,
            message: err.serverMessage,
            details: null,
          };
          if (isAuthExpiredRpcError(details)) {
            throw err;
          }
          if (isPermanentOperationRpcError(details)) {
            return 'PERMANENT_ERROR';
          }
        }
        throw err;
      }
    },
    async pullOwnerChanges({
      ownerId,
      entityType,
      sinceUpdatedAt,
      sinceId,
      limit,
    }) {
      const pageSize = Math.max(1, Math.min(500, limit));
      const page = await rows(ownerId, 'pull_owner_changes', {
        p_entity_type: entityType,
        p_since_updated_at: sinceUpdatedAt,
        p_since_id: sinceId,
        p_limit: pageSize,
      });
      return { rows: page, hasMore: page.length === pageSize };
    },
    async getRemoteEntity({ ownerId, entityType, entityId }) {
      return (
        (
          await rows(ownerId, 'get_remote_entity', {
            p_entity_type: entityType,
            p_entity_id: entityId,
          })
        )[0] ?? null
      );
    },
  };
}
