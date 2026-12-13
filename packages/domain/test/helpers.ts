import { randomUUID } from "node:crypto";
import pg from "pg";
import { inject } from "vitest";

export function pools() {
  return {
    admin: new pg.Pool({ connectionString: inject("adminUrl"), max: 3 }),
    app: new pg.Pool({ connectionString: inject("appUrl"), max: 6 }),
  };
}

/** Create a user the way the auth service would (admin connection in tests). */
export async function createUser(admin: pg.Pool, opts: { verified?: boolean; email?: string; name?: string } = {}) {
  const email = opts.email ?? `user-${randomUUID().slice(0, 8)}@example.test`;
  const { rows } = await admin.query<{ id: string }>(
    `insert into users (email, name, email_verified) values ($1, $2, $3) returning id`,
    [email, opts.name ?? email.split("@")[0], opts.verified ?? true],
  );
  return { userId: rows[0]!.id, email };
}
