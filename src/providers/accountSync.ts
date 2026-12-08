import { z } from 'zod';
import type { AuthService } from '../services/auth';
import type { BidirectionalSyncTransport } from '../sync/pull';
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
/** Read and write with the same account session that owns the open SQLite database. */
export function createAccountSyncTransport(
  auth: AuthService,
  url = process.env.EXPO_PUBLIC_SUPABASE_URL,
  key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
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
    if (Date.parse(session.expiresAt) <= Date.now() + 15000)
      session = (await auth.refreshSession()).session;
    if (session?.accountId !== owner)
      throw new DomainError('AUTH_SESSION_EXPIRED');
    const response = await fetch(
      url.replace(/\/+$/, '') + '/rest/v1/rpc/' + name,
      {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: 'Bearer ' + session.accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(params),
      },
    );
    if (!response.ok)
      throw new DomainError(
        response.status === 401 ? 'AUTH_SESSION_EXPIRED' : 'SYNC_TRANSPORT',
      );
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
    async applyOperation(op) {
      return z
        .enum(['APPLIED', 'DUPLICATE', 'CONFLICT', 'PERMANENT_ERROR'])
        .parse(
          await rpc(op.owner_id, 'apply_local_operation', {
            p_operation_id: op.operation_id,
            p_entity_type: op.entity_type,
            p_entity_id: op.entity_id,
            p_base_revision: op.base_revision,
            p_payload: JSON.parse(op.payload),
          }),
        );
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
