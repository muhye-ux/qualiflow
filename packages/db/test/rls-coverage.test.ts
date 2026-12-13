import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { pools } from "./helpers";

const { admin, app } = pools();
afterAll(async () => { await admin.end(); await app.end(); });

describe("RLS coverage", () => {
  it("every table with an organization_id column has RLS enabled and forced", async () => {
    const { rows } = await admin.query<{ table_name: string; rls: boolean; forced: boolean }>(`
      select c.relname as table_name, c.relrowsecurity as rls, c.relforcerowsecurity as forced
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
      where c.relkind = 'r'
        and exists (select 1 from pg_attribute a
                    where a.attrelid = c.oid and a.attname = 'organization_id' and not a.attisdropped)`);
    expect(rows.length).toBeGreaterThan(5);
    const unprotected = rows.filter((r) => !r.rls || !r.forced).map((r) => r.table_name);
    expect(unprotected).toEqual([]);
  });

  it("the application role cannot bypass RLS and owns no tables", async () => {
    const role = await admin.query(`select rolsuper, rolbypassrls from pg_roles where rolname = 'app_user'`);
    expect(role.rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
    const owned = await admin.query(
      `select count(*)::int as n from pg_tables where schemaname = 'public' and tableowner = 'app_user'`);
    expect(owned.rows[0].n).toBe(0);
  });

  it("app_user cannot read tenant tables without a tenant context", async () => {
    const c = new pg.Client({ connectionString: (app.options as { connectionString: string }).connectionString });
    await c.connect();
    const { rows } = await c.query("select count(*)::int as n from organizations");
    expect(rows[0].n).toBe(0);
    await c.end();
  });
});
