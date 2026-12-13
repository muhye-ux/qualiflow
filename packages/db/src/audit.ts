import type pg from "pg";
import type { TenantContext } from "./tenant";

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
}

/** Write an audit entry inside the caller's transaction, so it commits or rolls back with the change. */
export async function writeAudit(client: pg.ClientBase, ctx: TenantContext, entry: AuditEntry): Promise<void> {
  await client.query(
    `insert into audit_logs (organization_id, actor_user_id, actor_kind, action, entity_type, entity_id,
                             before, after, request_id, ip, user_agent)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      ctx.organizationId, ctx.userId, ctx.actorKind, entry.action, entry.entityType, entry.entityId ?? null,
      entry.before === undefined ? null : JSON.stringify(entry.before),
      entry.after === undefined ? null : JSON.stringify(entry.after),
      ctx.requestId ?? null, entry.ip ?? null, entry.userAgent ?? null,
    ],
  );
}
