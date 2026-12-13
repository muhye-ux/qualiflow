import type pg from "pg";
import { withTenant, type TenantContext } from "@qualiflow/db";
import { DomainError, forbidden } from "./errors";

/** A signed-in internal user acting inside one organization. */
export interface ActorContext extends TenantContext {
  actorKind: "internal";
  organizationId: string;
  userId: string;
  permissions: ReadonlySet<string>;
}

export interface OrganizationSummary {
  organizationId: string;
  name: string;
  slug: string;
  status: "active" | "suspended" | "closed";
}

/** Organizations the user is an active member of. */
export async function listMyOrganizations(pool: pg.Pool, userId: string): Promise<OrganizationSummary[]> {
  return withTenant(pool, { actorKind: "internal", organizationId: null, userId }, async (c) => {
    const { rows } = await c.query(`select organization_id, name, slug, status from my_organizations()`);
    return rows.map((r) => ({ organizationId: r.organization_id, name: r.name, slug: r.slug, status: r.status }));
  });
}

/**
 * Resolve the acting context for a user. Uses the preferred organization when the user belongs to it,
 * otherwise their first organization. Returns null when the user has no organization yet.
 */
export async function resolveActorContext(
  pool: pg.Pool,
  userId: string,
  preferredOrganizationId?: string | null,
  requestId?: string,
): Promise<ActorContext | null> {
  const orgs = await listMyOrganizations(pool, userId);
  const org = orgs.find((o) => o.organizationId === preferredOrganizationId) ?? orgs[0];
  if (!org) return null;
  if (org.status !== "active") {
    throw new DomainError("forbidden", "This organization's account is suspended. Contact support.");
  }
  const permissions = await withTenant(
    pool,
    { actorKind: "internal", organizationId: org.organizationId, userId },
    async (c) => (await c.query<{ p: string[] }>(`select my_permissions() as p`)).rows[0]!.p,
  );
  return {
    actorKind: "internal",
    organizationId: org.organizationId,
    userId,
    requestId,
    permissions: new Set(permissions),
  };
}

export function can(ctx: ActorContext, permission: string): boolean {
  return ctx.permissions.has(permission);
}

/** Server-side permission check. Every mutation calls this; the UI only hides buttons. */
export function requirePermission(ctx: ActorContext, permission: string): void {
  if (!can(ctx, permission)) throw forbidden();
}
