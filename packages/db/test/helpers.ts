import { randomUUID } from "node:crypto";
import pg from "pg";
import { inject } from "vitest";

export function pools() {
  const admin = new pg.Pool({ connectionString: inject("adminUrl"), max: 4 });
  const app = new pg.Pool({ connectionString: inject("appUrl"), max: 4 });
  return { admin, app };
}

/** Create an organization with one internal user (admin connection; mirrors the registration service). */
export async function createOrg(admin: pg.Pool, name: string) {
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${randomUUID().slice(0, 8)}`;
  const org = await admin.query<{ id: string }>(
    `insert into organizations (name, slug, country, data_region) values ($1, $2, 'DE', 'eu') returning id`,
    [name, slug],
  );
  const user = await admin.query<{ id: string }>(
    `insert into users (email, name) values ($1, $2) returning id`,
    [`${slug}@example.test`, `${name} admin`],
  );
  const orgId = org.rows[0]!.id;
  const userId = user.rows[0]!.id;
  const ou = await admin.query<{ id: string }>(
    `insert into organization_users (organization_id, user_id, status, joined_at) values ($1, $2, 'active', now()) returning id`,
    [orgId, userId],
  );
  return { orgId, userId, membershipId: ou.rows[0]!.id };
}
