import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type TenantContext } from "../src/tenant";
import { createOrg, pools } from "./helpers";

const { admin, app } = pools();
let a: Awaited<ReturnType<typeof createOrg>>;
let b: Awaited<ReturnType<typeof createOrg>>;
let ctxA: TenantContext;
let ctxB: TenantContext;
let facilityB: string;

beforeAll(async () => {
  a = await createOrg(admin, "Org A");
  b = await createOrg(admin, "Org B");
  ctxA = { actorKind: "internal", organizationId: a.orgId, userId: a.userId };
  ctxB = { actorKind: "internal", organizationId: b.orgId, userId: b.userId };
  facilityB = await withTenant(app, ctxB, async (c) =>
    (await c.query<{ id: string }>(`insert into facilities (organization_id, name) values ($1, 'B plant') returning id`,
      [b.orgId])).rows[0]!.id);
});
afterAll(async () => { await admin.end(); await app.end(); });

describe("tenant isolation (AC 13)", () => {
  it("an organization sees only itself", async () => {
    const rows = await withTenant(app, ctxA, async (c) => (await c.query("select id from organizations")).rows);
    expect(rows.map((r) => r.id)).toEqual([a.orgId]);
  });

  it("cannot read another organization's rows even by id", async () => {
    const rows = await withTenant(app, ctxA, async (c) =>
      (await c.query("select * from facilities where id = $1", [facilityB])).rows);
    expect(rows).toEqual([]);
  });

  it("cannot insert rows into another organization", async () => {
    await expect(
      withTenant(app, ctxA, (c) =>
        c.query(`insert into facilities (organization_id, name) values ($1, 'sneaky')`, [b.orgId])),
    ).rejects.toThrow(/row-level security/);
  });

  it("cannot update or delete another organization's rows", async () => {
    const updated = await withTenant(app, ctxA, async (c) =>
      (await c.query(`update facilities set name = 'hacked' where id = $1`, [facilityB])).rowCount);
    const deleted = await withTenant(app, ctxA, async (c) =>
      (await c.query(`delete from facilities where id = $1`, [facilityB])).rowCount);
    expect(updated).toBe(0);
    expect(deleted).toBe(0);
    const still = await withTenant(app, ctxB, async (c) =>
      (await c.query(`select name from facilities where id = $1`, [facilityB])).rows[0]);
    expect(still).toEqual({ name: "B plant" });
  });

  it("cannot move a row into another organization", async () => {
    const own = await withTenant(app, ctxA, async (c) =>
      (await c.query<{ id: string }>(`insert into facilities (organization_id, name) values ($1, 'A plant') returning id`,
        [a.orgId])).rows[0]!.id);
    await expect(
      withTenant(app, ctxA, (c) => c.query(`update facilities set organization_id = $1 where id = $2`, [b.orgId, own])),
    ).rejects.toThrow(/row-level security/);
  });

  it("sees only members of its own organization", async () => {
    const emails = await withTenant(app, ctxA, async (c) => (await c.query("select id from users")).rows);
    expect(emails.map((r) => r.id)).toEqual([a.userId]);
  });

  it("cannot create organizations from the application role", async () => {
    await expect(
      withTenant(app, ctxA, (c) =>
        c.query(`insert into organizations (name, slug, country, data_region) values ('x', 'x-new', 'DE', 'eu')`)),
    ).rejects.toThrow(/permission denied/);
  });

  it("a supplier session cannot read internal tables", async () => {
    const supplierCtx: TenantContext = {
      actorKind: "supplier", organizationId: a.orgId, userId: null, supplierId: "00000000-0000-0000-0000-000000000001",
    };
    const rows = await withTenant(app, supplierCtx, async (c) => ({
      facilities: (await c.query("select 1 from facilities")).rowCount,
      members: (await c.query("select 1 from organization_users")).rowCount,
      audit: (await c.query("select 1 from audit_logs")).rowCount,
    }));
    expect(rows).toEqual({ facilities: 0, members: 0, audit: 0 });
  });

  it("does not leak tenant context between transactions on a pooled connection", async () => {
    const { default: pg } = await import("pg");
    const single = new pg.Pool({ connectionString: (app.options as { connectionString: string }).connectionString, max: 1 });
    await withTenant(single, ctxB, (c) => c.query("select 1"));
    const c = await single.connect();
    const { rows } = await c.query(`select current_setting('app.org_id', true) as org, count(*)::int as n from facilities`);
    c.release();
    await single.end();
    expect(rows[0].org ?? "").toBe("");
    expect(rows[0].n).toBe(0);
  });

  it("a user role from another organization cannot be assigned", async () => {
    const customRoleB = await withTenant(app, ctxB, async (c) =>
      (await c.query<{ id: string }>(`insert into roles (organization_id, key, name) values ($1, 'auditor', 'Auditor') returning id`,
        [b.orgId])).rows[0]!.id);
    await expect(
      withTenant(app, ctxA, (c) =>
        c.query(`insert into user_roles (organization_id, organization_user_id, role_id) values ($1, $2, $3)`,
          [a.orgId, a.membershipId, customRoleB])),
    ).rejects.toThrow(/another organization/);
  });
});
