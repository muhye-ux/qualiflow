import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  acceptInvitation, changeSupplierStatus, createCategory, createSupplier, exportSuppliersCsv, getSupplier,
  importSuppliersCsv, inviteMember, listCategories, listSuppliers, parseCsv, registerOrganization, removeContact,
  resolveActorContext, saveContact, setSupplierArchived, supplierUsage, updateSupplier, type ActorContext,
} from "../src";
import { createUser, pools } from "./helpers";

const { admin, app } = pools();
let qm: ActorContext;
let officer: ActorContext;
let procurement: ActorContext;
let other: ActorContext;

async function newOrg(name: string) {
  const u = await createUser(admin);
  await registerOrganization(app, u.userId, { name, country: "DE", timezone: "Europe/Berlin" });
  return (await resolveActorContext(app, u.userId))!;
}
async function addMember(owner: ActorContext, role: "quality_officer" | "procurement_manager") {
  const u = await createUser(admin);
  await acceptInvitation(app, u.userId, (await inviteMember(app, owner, { email: u.email, roles: [role] })).token);
  return (await resolveActorContext(app, u.userId, owner.organizationId))!;
}

beforeAll(async () => {
  qm = await newOrg("Supplier Org");
  officer = await addMember(qm, "quality_officer");
  procurement = await addMember(qm, "procurement_manager");
  other = await newOrg("Other Supplier Org");
});
afterAll(async () => { await admin.end(); await app.end(); });

describe("suppliers (AC 3)", () => {
  it("creates suppliers with sequential numbers, history and an audit entry", async () => {
    const cats = await listCategories(app, qm);
    const packaging = cats.find((c) => c.name === "Packaging")!.id;
    const a = await createSupplier(app, qm, {
      name: "Bergmann Verpackung AG", country: "de", categoryId: packaging, city: "Hamburg",
      email: "Quality@Bergmann.example", riskClass: "high", nextEvaluationDate: "2026-12-31",
    });
    const b = await createSupplier(app, qm, { name: "Atlas Chemicals Ltd", country: "GB", approvalStatus: "approved" });
    expect(a!.number).toBe("SUP-0001");
    expect(b!.number).toBe("SUP-0002");
    const d = (await getSupplier(app, qm, a!.id))!;
    expect(d).toMatchObject({
      name: "Bergmann Verpackung AG", country: "DE", category: "Packaging", email: "quality@bergmann.example",
      approvalStatus: "pending_approval", riskClass: "high", nextEvaluationDate: "2026-12-31", currentScore: null,
      address: { city: "Hamburg" },
    });
    expect(d.statusHistory).toHaveLength(1);
    const audit = await admin.query(`select action from audit_logs where entity_id = $1`, [a!.id]);
    expect(audit.rows.map((r) => r.action)).toEqual(["supplier.created"]);
  });

  it("validates input and rejects duplicates", async () => {
    await expect(createSupplier(app, qm, { name: "", country: "DE" })).rejects.toMatchObject({ code: "validation" });
    await expect(createSupplier(app, qm, { name: "X", country: "DE", email: "nope" })).rejects.toMatchObject({ code: "validation" });
    await expect(createSupplier(app, qm, { name: "X", country: "DE", nextEvaluationDate: "31.12.2026" })).rejects.toMatchObject({ code: "validation" });
    await expect(createSupplier(app, qm, { name: "  atlas chemicals ltd ", country: "GB" })).rejects.toMatchObject({ code: "conflict" });
  });

  it("updates suppliers and records only the changed fields", async () => {
    const s = (await createSupplier(app, qm, { name: "Rotterdam Glass", country: "NL" }))!;
    await updateSupplier(app, qm, s.id, { name: "Rotterdam Glass BV", country: "NL", phone: "+31 10 123 4567" });
    const d = (await getSupplier(app, qm, s.id))!;
    expect(d).toMatchObject({ name: "Rotterdam Glass BV", phone: "+31 10 123 4567" });
    const { rows } = await admin.query(`select before, after from audit_logs where entity_id = $1 and action = 'supplier.updated'`, [s.id]);
    expect(rows[0].before).toEqual({ name: "Rotterdam Glass", phone: null });
    expect(rows[0].after).toEqual({ name: "Rotterdam Glass BV", phone: "+31 10 123 4567" });
  });

  it("changes status with a required reason, kept in history", async () => {
    const s = (await createSupplier(app, qm, { name: "Lyon Pompes SAS", country: "FR" }))!;
    await expect(changeSupplierStatus(app, qm, s.id, "approved", "")).rejects.toMatchObject({ code: "validation" });
    await changeSupplierStatus(app, qm, s.id, "approved", "Audit passed on 2 Dec");
    await changeSupplierStatus(app, qm, s.id, "suspended", "Repeated contamination findings");
    await expect(changeSupplierStatus(app, qm, s.id, "suspended", "again")).rejects.toMatchObject({ code: "conflict" });
    const d = (await getSupplier(app, qm, s.id))!;
    expect(d.approvalStatus).toBe("suspended");
    expect(d.statusHistory.map((h) => [h.fromStatus, h.toStatus, h.reason])).toEqual([
      ["approved", "suspended", "Repeated contamination findings"],
      ["pending_approval", "approved", "Audit passed on 2 Dec"],
      [null, "pending_approval", "Supplier created"],
    ]);
  });

  it("manages contacts with a single primary contact", async () => {
    const s = (await createSupplier(app, qm, { name: "Contact Test Co", country: "US" }))!;
    const c1 = await saveContact(app, qm, s.id, { name: "Ann Lee", email: "ann@contact.example", isPrimary: true });
    await saveContact(app, qm, s.id, { name: "Bob Ray", isPrimary: true });
    let d = (await getSupplier(app, qm, s.id))!;
    expect(d.contacts.map((c) => [c.name, c.isPrimary])).toEqual([["Bob Ray", true], ["Ann Lee", false]]);
    await saveContact(app, qm, s.id, { name: "Ann Lee-Smith", email: "ann@contact.example", jobTitle: "QA Lead" }, c1);
    await removeContact(app, qm, s.id, d.contacts[0]!.id);
    d = (await getSupplier(app, qm, s.id))!;
    expect(d.contacts).toEqual([expect.objectContaining({ name: "Ann Lee-Smith", jobTitle: "QA Lead", isPrimary: false })]);
  });

  it("searches, filters, sorts and pages", async () => {
    const all = await listSuppliers(app, qm, { pageSize: 100 });
    expect(all.total).toBeGreaterThanOrEqual(5);
    expect((await listSuppliers(app, qm, { q: "bergmann" })).items.map((s) => s.number)).toEqual(["SUP-0001"]);
    expect((await listSuppliers(app, qm, { q: "SUP-0002" })).items[0]!.name).toBe("Atlas Chemicals Ltd");
    expect((await listSuppliers(app, qm, { status: "approved" })).items.every((s) => s.approvalStatus === "approved")).toBe(true);
    expect((await listSuppliers(app, qm, { country: "fr" })).items.map((s) => s.name)).toEqual(["Lyon Pompes SAS"]);
    expect((await listSuppliers(app, qm, { q: "100%_" })).total).toBe(0);
    const sorted = await listSuppliers(app, qm, { sort: "name", dir: "desc", pageSize: 2, page: 1 });
    expect(sorted.items).toHaveLength(2);
    expect(sorted.items[0]!.name.localeCompare(sorted.items[1]!.name)).toBeGreaterThan(0);
  });

  it("archives and restores suppliers instead of deleting them", async () => {
    const s = (await createSupplier(app, qm, { name: "Archive Me GmbH", country: "DE" }))!;
    await setSupplierArchived(app, qm, s.id, true);
    expect((await listSuppliers(app, qm, { q: "Archive Me" })).total).toBe(0);
    expect((await listSuppliers(app, qm, { q: "Archive Me", includeArchived: true })).items[0]!.archived).toBe(true);
    await setSupplierArchived(app, qm, s.id, false);
    expect((await listSuppliers(app, qm, { q: "Archive Me" })).total).toBe(1);
  });

  it("lets every role view suppliers but only managers and admins change them", async () => {
    expect((await listSuppliers(app, procurement)).total).toBeGreaterThan(0);
    expect((await listSuppliers(app, officer)).total).toBeGreaterThan(0);
    await expect(createSupplier(app, officer, { name: "Nope", country: "DE" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(createSupplier(app, procurement, { name: "Nope", country: "DE" })).rejects.toMatchObject({ code: "forbidden" });
    const id = (await listSuppliers(app, qm)).items[0]!.id;
    await expect(changeSupplierStatus(app, procurement, id, "approved", "because")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("keeps each organization's suppliers private (AC 13)", async () => {
    const mine = (await listSuppliers(app, qm)).items[0]!;
    expect(await getSupplier(app, other, mine.id)).toBeNull();
    expect((await listSuppliers(app, other)).total).toBe(0);
    await expect(updateSupplier(app, other, mine.id, { name: "Hijacked", country: "DE" })).rejects.toMatchObject({ code: "not_found" });
    await expect(changeSupplierStatus(app, other, mine.id, "disqualified", "hostile")).rejects.toMatchObject({ code: "not_found" });
    await expect(saveContact(app, other, mine.id, { name: "Spy" })).rejects.toMatchObject({ code: "not_found" });
    const s = (await createSupplier(app, other, { name: "Bergmann Verpackung AG", country: "DE" }))!;
    expect(s.number).toBe("SUP-0001");
    expect(await exportSuppliersCsv(app, other)).not.toContain("Atlas");
  });

  it("supports custom categories per organization", async () => {
    const id = await createCategory(app, qm, "Fragrance oils");
    expect((await listCategories(app, qm)).some((c) => c.id === id)).toBe(true);
    expect((await listCategories(app, other)).some((c) => c.id === id)).toBe(false);
    await expect(createSupplier(app, other, { name: "Cat Thief", country: "DE", categoryId: id })).rejects.toMatchObject({ code: "validation" });
  });
});

describe("plan supplier limit (AC 14)", () => {
  it("blocks the 11th supplier on Starter through create, import and restore", async () => {
    const org = await newOrg("Starter Plant");
    await admin.query(`update subscriptions set plan_id = (select id from subscription_plans where key = 'starter') where organization_id = $1`, [org.organizationId]);
    for (let i = 1; i <= 10; i++) await createSupplier(app, org, { name: `Supplier ${i}`, country: "DE" });
    expect(await supplierUsage(app, org)).toEqual({ used: 10, limit: 10, plan: "Starter" });
    await expect(createSupplier(app, org, { name: "Supplier 11", country: "DE" })).rejects.toMatchObject({ code: "limit_reached" });
    await expect(importSuppliersCsv(app, org, "Name,Country\nSupplier 12,DE\n", { dryRun: false })).rejects.toMatchObject({ code: "limit_reached" });

    const first = (await listSuppliers(app, org, { q: "Supplier 1", sort: "number" })).items[0]!;
    await setSupplierArchived(app, org, first.id, true);
    await createSupplier(app, org, { name: "Supplier 11", country: "DE" });
    await expect(setSupplierArchived(app, org, first.id, false)).rejects.toMatchObject({ code: "limit_reached" });
  });

  it("cannot be exceeded by concurrent requests", async () => {
    const org = await newOrg("Race Plant");
    await admin.query(`update subscriptions set plan_id = (select id from subscription_plans where key = 'starter') where organization_id = $1`, [org.organizationId]);
    const results = await Promise.allSettled(Array.from({ length: 15 }, (_, i) => createSupplier(app, org, { name: `Racer ${i}`, country: "DE" })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(10);
    expect((await supplierUsage(app, org)).used).toBe(10);
  });
});

describe("CSV import and export", () => {
  let org: ActorContext;
  beforeAll(async () => { org = await newOrg("Import Org"); });

  const good = [
    "Name;Country;City;Category;Approval status;Risk;Next evaluation date;Contact name;Contact email",
    "Müller Etiketten GmbH;DE;Köln;Labels and printed materials;Approved;medium;31.12.2026;Jana Müller;jana@mueller.example",
    "Gulf Aromatics FZE;AE;Dubai;Fragrances;Under evaluation;High;2027-03-01;;",
  ].join("\n");

  it("dry run reports what would happen without saving", async () => {
    const r = await importSuppliersCsv(app, org, good, { dryRun: true });
    expect(r).toMatchObject({ dryRun: true, totalRows: 2, valid: 2, errors: [], created: [], newCategories: ["Fragrances"] });
    expect((await listSuppliers(app, org)).total).toBe(0);
  });

  it("imports valid files with contacts and new categories", async () => {
    const r = await importSuppliersCsv(app, org, good, { dryRun: false });
    expect(r.created).toEqual([{ number: "SUP-0001", name: "Müller Etiketten GmbH" }, { number: "SUP-0002", name: "Gulf Aromatics FZE" }]);
    const m = (await getSupplier(app, org, (await listSuppliers(app, org, { q: "Müller" })).items[0]!.id))!;
    expect(m).toMatchObject({ approvalStatus: "approved", riskClass: "medium", nextEvaluationDate: "2026-12-31", category: "Labels and printed materials" });
    expect(m.contacts).toEqual([expect.objectContaining({ name: "Jana Müller", email: "jana@mueller.example", isPrimary: true })]);
    const g = (await listSuppliers(app, org, { q: "Gulf" })).items[0]!;
    expect(g).toMatchObject({ approvalStatus: "under_evaluation", category: "Fragrances" });
  });

  it("reports every bad row and saves nothing when any row is invalid", async () => {
    const bad = [
      "Name,Country,Approval status,Risk,Next evaluation date,Email",
      "Fine Supplier,US,,,,",
      ",DE,,,,",
      "Bad Status,DE,Maybe,,,",
      "Bad Risk,DE,,extreme,,",
      "Bad Date,DE,,,2026-02-30,",
      "Bad Email,DE,,,,not-an-email",
      "Müller Etiketten GmbH,DE,,,,",
      "Twice,DE,,,,",
      "twice,DE,,,,",
    ].join("\n");
    const dry = await importSuppliersCsv(app, org, bad, { dryRun: true });
    expect(dry.valid).toBe(2);
    expect(dry.errors.map((e) => e.row)).toEqual([3, 4, 5, 6, 7, 8, 10]);
    expect(dry.errors.find((e) => e.row === 8)!.message).toContain("already exists");
    await expect(importSuppliersCsv(app, org, bad, { dryRun: false })).rejects.toMatchObject({ code: "validation" });
    expect((await listSuppliers(app, org, { q: "Fine Supplier" })).total).toBe(0);
  });

  it("rejects files without the required columns", async () => {
    await expect(importSuppliersCsv(app, org, "Company,City\nX,Y\n", { dryRun: true })).rejects.toMatchObject({ code: "validation" });
    await expect(importSuppliersCsv(app, org, "Name,Country\n", { dryRun: true })).rejects.toMatchObject({ code: "validation" });
  });

  it("exports all suppliers in the template's column order, safe for Excel", async () => {
    await createSupplier(app, org, { name: "=cmd|' /C calc'!A0", country: "DE" });
    const csv = await exportSuppliersCsv(app, org);
    const rows = parseCsv(csv);
    expect(rows[0]!.slice(0, 3)).toEqual(["Supplier ID", "Name", "Country"]);
    expect(rows).toHaveLength(4);
    expect(rows[1]).toEqual(expect.arrayContaining(["SUP-0001", "Müller Etiketten GmbH", "Approved", "Medium", "2026-12-31", "Jana Müller"]));
    expect(rows[3]![1]!.startsWith("'=")).toBe(true);
  });

  it("is restricted to users who can edit suppliers", async () => {
    await expect(importSuppliersCsv(app, officer, good, { dryRun: true })).rejects.toMatchObject({ code: "forbidden" });
  });
});
