import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { writeAudit } from "../src/audit";
import { withTenant, type TenantContext } from "../src/tenant";
import { createOrg, pools } from "./helpers";

const { admin, app } = pools();
let ctx: TenantContext;
let otherCtx: TenantContext;

beforeAll(async () => {
  const o = await createOrg(admin, "Audit Org");
  const p = await createOrg(admin, "Other Org");
  ctx = { actorKind: "internal", organizationId: o.orgId, userId: o.userId, requestId: "req-1" };
  otherCtx = { actorKind: "internal", organizationId: p.orgId, userId: p.userId };
});
afterAll(async () => { await admin.end(); await app.end(); });

describe("audit log (AC 15)", () => {
  it("records entries and links them in a hash chain", async () => {
    await withTenant(app, ctx, async (c) => {
      await writeAudit(c, ctx, { action: "facility.created", entityType: "facility", after: { name: "One" } });
      await writeAudit(c, ctx, { action: "facility.renamed", entityType: "facility", before: { name: "One" }, after: { name: "Two" } });
    });
    const rows = await withTenant(app, ctx, async (c) =>
      (await c.query(`select encode(prev_hash, 'hex') as prev, encode(hash, 'hex') as hash from audit_logs order by id`)).rows);
    expect(rows).toHaveLength(2);
    expect(rows[0].prev).toBeNull();
    expect(rows[1].prev).toBe(rows[0].hash);
  });

  it("rejects updates and deletes, even for the admin role", async () => {
    await expect(admin.query(`update audit_logs set action = 'tampered'`)).rejects.toThrow(/append-only/);
    await expect(admin.query(`delete from audit_logs`)).rejects.toThrow(/append-only/);
    await expect(
      withTenant(app, ctx, (c) => c.query(`update audit_logs set action = 'tampered'`)),
    ).rejects.toThrow(/permission denied/);
  });

  it("cannot write audit entries for another organization", async () => {
    await expect(
      withTenant(app, otherCtx, (c) => writeAudit(c, ctx, { action: "x", entityType: "y" })),
    ).rejects.toThrow(/row-level security/);
  });

  it("rolls back the audit entry when the change fails", async () => {
    const before = await withTenant(app, ctx, async (c) => (await c.query(`select count(*)::int as n from audit_logs`)).rows[0].n);
    await expect(withTenant(app, ctx, async (c) => {
      await writeAudit(c, ctx, { action: "will.rollback", entityType: "facility" });
      throw new Error("boom");
    })).rejects.toThrow("boom");
    const after = await withTenant(app, ctx, async (c) => (await c.query(`select count(*)::int as n from audit_logs`)).rows[0].n);
    expect(after).toBe(before);
  });
});

describe("numbering", () => {
  it("formats year-scoped and plain numbers", async () => {
    const [scar, sup] = await withTenant(app, ctx, async (c) => [
      (await c.query(`select next_number($1, 'SCAR', 2026) as n`, [ctx.organizationId])).rows[0].n,
      (await c.query(`select next_number($1, 'SUP') as n`, [ctx.organizationId])).rows[0].n,
    ]);
    expect(scar).toBe("SCAR-2026-0001");
    expect(sup).toBe("SUP-0001");
  });

  it("allocates unique, gap-free numbers under concurrency", async () => {
    const results = await Promise.all(
      Array.from({ length: 40 }, () =>
        withTenant(app, ctx, async (c) => (await c.query(`select next_number($1, 'INC', 2026) as n`, [ctx.organizationId])).rows[0].n as string)),
    );
    const nums = results.map((r) => Number(r.split("-")[2])).sort((x, y) => x - y);
    expect(nums).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
  });

  it("keeps separate sequences per organization", async () => {
    const n = await withTenant(app, otherCtx, async (c) =>
      (await c.query(`select next_number($1, 'SCAR', 2026) as n`, [otherCtx.organizationId])).rows[0].n);
    expect(n).toBe("SCAR-2026-0001");
  });
});
