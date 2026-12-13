import { createHash, randomBytes } from "node:crypto";
import type pg from "pg";
import { z } from "zod";
import { withTenant, writeAudit } from "@qualiflow/db";
import { requirePermission, type ActorContext } from "../context";
import { DomainError } from "../errors";

export const INVITATION_TTL_DAYS = 7;
export const ASSIGNABLE_ROLE_KEYS = ["org_admin", "quality_manager", "quality_officer", "procurement_manager"] as const;
export type RoleKey = (typeof ASSIGNABLE_ROLE_KEYS)[number];

export function hashToken(token: string): Buffer {
  return createHash("sha256").update(token, "utf8").digest();
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

const inviteInput = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(320),
  roles: z.array(z.enum(ASSIGNABLE_ROLE_KEYS)).min(1, "Choose at least one role"),
});
export type InviteInput = z.input<typeof inviteInput>;

export interface Member {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  status: "invited" | "active" | "removed";
  roles: RoleKey[];
  joinedAt: Date | null;
}

export interface PendingInvitation {
  id: string;
  email: string;
  roles: RoleKey[];
  expiresAt: Date;
  invitedByName: string;
  createdAt: Date;
}

async function roleIdsForKeys(c: pg.PoolClient, keys: readonly string[]): Promise<string[]> {
  const { rows } = await c.query<{ id: string }>(
    `select id from roles where organization_id is null and key = any($1::text[])`,
    [keys],
  );
  return rows.map((r) => r.id);
}

/** Internal-user limit from the organization's plan; null means unlimited. */
async function seatLimit(c: pg.PoolClient, orgId: string): Promise<number | null> {
  const { rows } = await c.query<{ limit: number | null }>(
    `select (p.limits->>'max_internal_users')::int as limit
     from subscriptions s join subscription_plans p on p.id = s.plan_id
     where s.organization_id = $1`,
    [orgId],
  );
  return rows[0]?.limit ?? null;
}

export async function listMembers(pool: pg.Pool, ctx: ActorContext): Promise<Member[]> {
  return withTenant(pool, ctx, async (c) => {
    const { rows } = await c.query(
      `select ou.id, ou.user_id, u.name, u.email, ou.status, ou.joined_at,
              coalesce(array_agg(r.key order by r.key) filter (where r.key is not null), '{}') as roles
       from organization_users ou
       join users u on u.id = ou.user_id
       left join user_roles ur on ur.organization_user_id = ou.id
       left join roles r on r.id = ur.role_id
       where ou.organization_id = $1 and ou.status <> 'removed'
       group by ou.id, u.name, u.email
       order by u.name, u.email`,
      [ctx.organizationId],
    );
    return rows.map((r) => ({
      membershipId: r.id, userId: r.user_id, name: r.name, email: r.email,
      status: r.status, roles: r.roles, joinedAt: r.joined_at,
    }));
  });
}

export async function listPendingInvitations(pool: pg.Pool, ctx: ActorContext): Promise<PendingInvitation[]> {
  requirePermission(ctx, "org.users.manage");
  return withTenant(pool, ctx, async (c) => {
    const { rows } = await c.query(
      `select i.id, i.email, i.expires_at, i.created_at, u.name as invited_by_name,
              coalesce((select array_agg(r.key order by r.key) from roles r where r.id = any(i.role_ids)), '{}') as roles
       from invitations i join users u on u.id = i.invited_by
       where i.organization_id = $1 and i.accepted_at is null and i.revoked_at is null
       order by i.created_at desc`,
      [ctx.organizationId],
    );
    return rows.map((r) => ({
      id: r.id, email: r.email, roles: r.roles, expiresAt: r.expires_at,
      invitedByName: r.invited_by_name, createdAt: r.created_at,
    }));
  });
}

/**
 * Invite an employee (AC 2). Returns the one-time token to put in the invitation email link;
 * only its hash is stored.
 */
export async function inviteMember(pool: pg.Pool, ctx: ActorContext, raw: InviteInput) {
  requirePermission(ctx, "org.users.manage");
  const parsed = inviteInput.safeParse(raw);
  if (!parsed.success) throw new DomainError("validation", parsed.error.issues[0]?.message ?? "Invalid input");
  const { email, roles } = parsed.data;

  return withTenant(pool, ctx, async (c) => {
    const existing = await c.query(
      `select 1 from organization_users ou join users u on u.id = ou.user_id
       where ou.organization_id = $1 and u.email = $2 and ou.status = 'active'`,
      [ctx.organizationId, email],
    );
    if (existing.rowCount) throw new DomainError("conflict", `${email} is already a member of this organization.`);

    const limit = await seatLimit(c, ctx.organizationId);
    if (limit !== null) {
      const { rows } = await c.query<{ n: number }>(
        `select (select count(*) from organization_users where organization_id = $1 and status = 'active')
              + (select count(*) from invitations where organization_id = $1
                   and accepted_at is null and revoked_at is null and expires_at > now()) as n`,
        [ctx.organizationId],
      );
      if (Number(rows[0]!.n) >= limit) {
        throw new DomainError("limit_reached", `Your plan includes up to ${limit} users. Upgrade to invite more.`);
      }
    }

    // Re-inviting replaces any open invitation for the same address.
    await c.query(
      `update invitations set revoked_at = now()
       where organization_id = $1 and email = $2 and accepted_at is null and revoked_at is null`,
      [ctx.organizationId, email],
    );
    const token = newToken();
    const roleIds = await roleIdsForKeys(c, roles);
    const expiresAt = new Date(Date.now() + INVITATION_TTL_DAYS * 86_400_000);
    const { rows } = await c.query<{ id: string }>(
      `insert into invitations (organization_id, email, role_ids, token_hash, expires_at, invited_by)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [ctx.organizationId, email, roleIds, hashToken(token), expiresAt, ctx.userId],
    );
    const invitationId = rows[0]!.id;
    await writeAudit(c, ctx, {
      action: "invitation.created", entityType: "invitation", entityId: invitationId, after: { email, roles },
    });
    const org = await c.query<{ name: string }>(`select name from organizations where id = $1`, [ctx.organizationId]);
    const inviter = await c.query<{ name: string }>(`select name from users where id = $1`, [ctx.userId]);
    return {
      invitationId, token, email, expiresAt,
      organizationName: org.rows[0]!.name, inviterName: inviter.rows[0]?.name ?? "",
    };
  });
}

export async function revokeInvitation(pool: pg.Pool, ctx: ActorContext, invitationId: string): Promise<void> {
  requirePermission(ctx, "org.users.manage");
  await withTenant(pool, ctx, async (c) => {
    const { rows } = await c.query(
      `update invitations set revoked_at = now()
       where id = $1 and organization_id = $2 and accepted_at is null and revoked_at is null
       returning email`,
      [invitationId, ctx.organizationId],
    );
    if (!rows.length) throw new DomainError("not_found", "Invitation not found.");
    await writeAudit(c, ctx, {
      action: "invitation.revoked", entityType: "invitation", entityId: invitationId, before: { email: rows[0].email },
    });
  });
}

async function activeAdminCount(c: pg.PoolClient, orgId: string, excludingMembership?: string): Promise<number> {
  const { rows } = await c.query<{ n: string }>(
    `select count(distinct ou.id) as n
     from organization_users ou
     join user_roles ur on ur.organization_user_id = ou.id
     join roles r on r.id = ur.role_id and r.key = 'org_admin' and r.organization_id is null
     where ou.organization_id = $1 and ou.status = 'active' and ($2::uuid is null or ou.id <> $2::uuid)`,
    [orgId, excludingMembership ?? null],
  );
  return Number(rows[0]!.n);
}

/** Replace a member's roles. An organization always keeps at least one administrator. */
export async function setMemberRoles(pool: pg.Pool, ctx: ActorContext, membershipId: string, roles: RoleKey[]) {
  requirePermission(ctx, "org.users.manage");
  const parsed = z.array(z.enum(ASSIGNABLE_ROLE_KEYS)).min(1, "Choose at least one role").safeParse(roles);
  if (!parsed.success) throw new DomainError("validation", parsed.error.issues[0]?.message ?? "Invalid roles");

  await withTenant(pool, ctx, async (c) => {
    const locked = await c.query(
      `select id from organization_users where id = $1 and organization_id = $2 and status = 'active' for update`,
      [membershipId, ctx.organizationId],
    );
    if (!locked.rowCount) throw new DomainError("not_found", "Member not found.");
    const member = await c.query(
      `select coalesce(array_agg(r.key order by r.key), '{}') as roles
       from user_roles ur join roles r on r.id = ur.role_id where ur.organization_user_id = $1`,
      [membershipId],
    );
    if (!parsed.data.includes("org_admin") && (await activeAdminCount(c, ctx.organizationId, membershipId)) === 0) {
      throw new DomainError("conflict", "The organization needs at least one administrator.");
    }
    await c.query(`delete from user_roles where organization_user_id = $1`, [membershipId]);
    const roleIds = await roleIdsForKeys(c, parsed.data);
    for (const roleId of roleIds) {
      await c.query(
        `insert into user_roles (organization_id, organization_user_id, role_id) values ($1, $2, $3)`,
        [ctx.organizationId, membershipId, roleId],
      );
    }
    await writeAudit(c, ctx, {
      action: "member.roles_changed", entityType: "organization_user", entityId: membershipId,
      before: { roles: member.rows[0].roles }, after: { roles: [...parsed.data].sort() },
    });
  });
}

/** Remove a member from the organization. Their history stays in the audit log. */
export async function removeMember(pool: pg.Pool, ctx: ActorContext, membershipId: string) {
  requirePermission(ctx, "org.users.manage");
  await withTenant(pool, ctx, async (c) => {
    const member = await c.query(
      `select ou.id, u.email from organization_users ou join users u on u.id = ou.user_id
       where ou.id = $1 and ou.organization_id = $2 and ou.status = 'active' for update of ou`,
      [membershipId, ctx.organizationId],
    );
    if (!member.rowCount) throw new DomainError("not_found", "Member not found.");
    if ((await activeAdminCount(c, ctx.organizationId, membershipId)) === 0) {
      throw new DomainError("conflict", "The organization needs at least one administrator.");
    }
    await c.query(`update organization_users set status = 'removed' where id = $1`, [membershipId]);
    await c.query(`delete from user_roles where organization_user_id = $1`, [membershipId]);
    await writeAudit(c, ctx, {
      action: "member.removed", entityType: "organization_user", entityId: membershipId,
      before: { email: member.rows[0].email },
    });
  });
}

export type InvitationPreview =
  | { state: "open"; organizationName: string; email: string; expiresAt: Date }
  | { state: "expired" | "accepted" | "revoked"; organizationName: string; email: string }
  | { state: "not_found" };

/** What the accept page shows before sign-in. */
export async function previewInvitation(pool: pg.Pool, token: string): Promise<InvitationPreview> {
  return withTenant(pool, { actorKind: "internal", organizationId: null, userId: null }, async (c) => {
    const { rows } = await c.query(`select * from invitation_preview($1)`, [hashToken(token)]);
    const r = rows[0];
    if (!r) return { state: "not_found" };
    if (r.state === "open") {
      return { state: "open", organizationName: r.organization_name, email: r.email, expiresAt: r.expires_at };
    }
    return { state: r.state, organizationName: r.organization_name, email: r.email };
  });
}

/** Accept an invitation as the signed-in user; their email must match the invitation. */
export async function acceptInvitation(pool: pg.Pool, userId: string, token: string): Promise<string> {
  try {
    return await withTenant(pool, { actorKind: "internal", organizationId: null, userId }, async (c) =>
      (await c.query<{ id: string }>(`select accept_invitation($1) as id`, [hashToken(token)])).rows[0]!.id);
  } catch (err) {
    const e = err as { code?: string; message?: string };
    const map: Record<string, DomainError["code"]> = {
      P0002: "not_found", P0001: "conflict", "42501": "forbidden", "28000": "unauthenticated",
    };
    const code = e.code ? map[e.code] : undefined;
    if (code) throw new DomainError(code, e.message ?? "Could not accept invitation");
    throw err;
  }
}
