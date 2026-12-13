import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

export const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations", import.meta.url));

/**
 * Ensure the restricted application role exists, with the password from its connection URL.
 * app_user owns nothing and cannot bypass Row Level Security.
 */
export async function ensureAppRole(admin: pg.Client, appDatabaseUrl: string): Promise<void> {
  const url = new URL(appDatabaseUrl);
  const roleName = decodeURIComponent(url.username);
  if (roleName !== "app_user") throw new Error(`DATABASE_URL must connect as app_user, got "${roleName}"`);
  const password = decodeURIComponent(url.password);
  const exists = await admin.query("select 1 from pg_roles where rolname = 'app_user'");
  const pw = password ? ` password ${admin.escapeLiteral(password)}` : "";
  if (exists.rowCount === 0) {
    await admin.query(`create role app_user login nosuperuser nobypassrls nocreatedb nocreaterole${pw}`);
  } else {
    await admin.query(`alter role app_user login nosuperuser nobypassrls nocreatedb nocreaterole${pw}`);
  }
}

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

/** Apply pending SQL migrations in order, each in its own transaction. Refuses edited migrations. */
export async function migrate(adminUrl: string, appDatabaseUrl: string, dir = MIGRATIONS_DIR): Promise<MigrationResult> {
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock(727001)");
    await ensureAppRole(client, appDatabaseUrl);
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
