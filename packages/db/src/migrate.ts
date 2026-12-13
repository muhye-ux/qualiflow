import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

export const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations", import.meta.url));

export interface RoleUrls {
  /** Connection URL for app_user: the application. Owns nothing, cannot bypass RLS. */
  appUrl: string;
  /** Connection URL for auth_service: Better Auth. Identity and session tables only. */
  authUrl: string;
}

/** Ensure a restricted login role exists, with the password from its connection URL. */
export async function ensureRole(admin: pg.Client, connectionUrl: string, expected: "app_user" | "auth_service"): Promise<void> {
  const url = new URL(connectionUrl);
  const roleName = decodeURIComponent(url.username);
  if (roleName !== expected) throw new Error(`Connection URL for ${expected} connects as "${roleName}"`);
  const password = decodeURIComponent(url.password);
  const exists = await admin.query("select 1 from pg_roles where rolname = $1", [expected]);
  const pw = password ? ` password ${admin.escapeLiteral(password)}` : "";
  const attrs = `login nosuperuser nobypassrls nocreatedb nocreaterole${pw}`;
  await admin.query(exists.rowCount === 0 ? `create role ${expected} ${attrs}` : `alter role ${expected} ${attrs}`);
}

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

/** Apply pending SQL migrations in order, each in its own transaction. Refuses edited migrations. */
export async function migrate(adminUrl: string, roles: RoleUrls, dir = MIGRATIONS_DIR): Promise<MigrationResult> {
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock(727001)");
    await ensureRole(client, roles.appUrl, "app_user");
    await ensureRole(client, roles.authUrl, "auth_service");
    await client.query(`create table if not exists schema_migrations (
      name text primary key, checksum text not null, applied_at timestamptz not null default now())`);
    const done = new Map(
      (await client.query<{ name: string; checksum: string }>("select name, checksum from schema_migrations"))
        .rows.map((r) => [r.name, r.checksum]),
    );
    const files = (await readdir(dir)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
    const result: MigrationResult = { applied: [], skipped: [] };
    for (const file of files) {
      const sql = await readFile(join(dir, file), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const previous = done.get(file);
      if (previous) {
        if (previous !== checksum) throw new Error(`Migration ${file} was edited after being applied`);
        result.skipped.push(file);
        continue;
      }
      await client.query("begin");
      try {
        await client.query(sql);
        await client.query("insert into schema_migrations (name, checksum) values ($1, $2)", [file, checksum]);
        await client.query("commit");
        result.applied.push(file);
      } catch (err) {
        await client.query("rollback");
        throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
      }
    }
    return result;
  } finally {
    await client.query("select pg_advisory_unlock(727001)").catch(() => {});
    await client.end();
  }
}
