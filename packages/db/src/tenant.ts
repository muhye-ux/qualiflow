import pg from "pg";

export type ActorKind = "internal" | "supplier" | "platform" | "system";

export interface TenantContext {
  actorKind: ActorKind;
  organizationId: string | null;
  userId: string | null;
  /** Only for supplier sessions. */
  supplierId?: string | null;
  requestId?: string;
}

/**
 * Run `fn` in a transaction with the tenant context applied via set_config(..., true),
 * which is transaction-local, so a pooled connection never carries context to the next user.
 * All application queries must go through this (see docs/architecture.md s.5).
 */
export async function withTenant<T>(
  pool: pg.Pool,
  ctx: TenantContext,
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  if (ctx.actorKind === "supplier" && !ctx.supplierId) {
    throw new Error("Supplier context requires supplierId");
  }
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      `select set_config('app.actor_kind', $1, true), set_config('app.org_id', $2, true),
              set_config('app.user_id', $3, true), set_config('app.supplier_id', $4, true)`,
      [ctx.actorKind, ctx.organizationId ?? "", ctx.userId ?? "", ctx.supplierId ?? ""],
    );
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
