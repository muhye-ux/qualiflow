import type pg from "pg";
import { z } from "zod";
import { withTenant, writeAudit } from "@qualiflow/db";
import { requirePermission, type ActorContext } from "../context";
import { DomainError } from "../errors";

import { RISK_CLASSES, SUPPLIER_STATUSES, STATUS_LABEL, type RiskClass, type SupplierStatus } from "./labels";
export { RISK_CLASSES, RISK_LABEL, STATUS_LABEL, SUPPLIER_STATUSES, type RiskClass, type SupplierStatus } from "./labels";

const optionalText = (max: number) =>
  z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));
const optionalDate = z
  .string().trim().optional().nullable()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))), "Use a date like 2026-12-31");

export const supplierInput = z.object({
  name: z.string().trim().min(1, "Enter the supplier's name").max(200),
  country: z.string().trim().length(2, "Choose a country").transform((c) => c.toUpperCase()),
  addressLine1: optionalText(200),
  addressLine2: optionalText(200),
  city: optionalText(100),
  region: optionalText(100),
  postalCode: optionalText(20),
  phone: optionalText(50),
  email: z.string().trim().toLowerCase().max(320).optional().nullable()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || z.string().email().safeParse(v).success, "Enter a valid email address"),
  website: optionalText(300),
  categoryId: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => (v ? v : null)),
  productsServices: optionalText(2000),
  riskClass: z.enum(RISK_CLASSES).optional().nullable().or(z.literal("")).transform((v) => (v ? v : null)),
  initialQualificationDate: optionalDate,
  lastEvaluationDate: optionalDate,
  nextEvaluationDate: optionalDate,
});
export type SupplierInput = z.input<typeof supplierInput>;
type ParsedSupplier = z.output<typeof supplierInput>;

export interface SupplierListItem {
  id: string;
  number: string;
  name: string;
  country: string;
  category: string | null;
  approvalStatus: SupplierStatus;
  riskClass: RiskClass | null;
  nextEvaluationDate: string | null;
  currentScore: number | null;
  archived: boolean;
}

export interface SupplierDetail extends SupplierListItem {
  categoryId: string | null;
  address: { line1?: string; line2?: string; city?: string; region?: string; postalCode?: string };
  phone: string | null;
  email: string | null;
  website: string | null;
  productsServices: string | null;
  initialQualificationDate: string | null;
  lastEvaluationDate: string | null;
  scoreClass: string | null;
  scoreComputedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  contacts: SupplierContact[];
  statusHistory: { fromStatus: SupplierStatus | null; toStatus: SupplierStatus; reason: string | null; changedBy: string | null; changedAt: Date }[];
}

export interface SupplierContact {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  jobTitle: string | null;
  isPrimary: boolean;
}

function parse<T extends z.ZodTypeAny>(schema: T, raw: unknown): z.output<T> {
  const r = schema.safeParse(raw);
  if (!r.success) {
    const issue = r.error.issues[0];
    throw new DomainError("validation", issue?.message ?? "Invalid input", { field: issue?.path.join("."), issues: r.error.issues });
  }
  return r.data;
}

/** Translate database errors from supplier writes into user-facing errors. */
export function mapSupplierDbError(err: unknown): never {
  const e = err as { code?: string; message?: string; constraint?: string; detail?: string };
  if (e.code === "P0001" && e.message === "supplier_limit_reached") {
    throw new DomainError("limit_reached", `Your plan includes up to ${e.detail} suppliers. Upgrade to add more.`, { limit: Number(e.detail) });
  }
  if (e.code === "23505" && e.constraint === "suppliers_org_unique_name") {
    throw new DomainError("conflict", "A supplier with this name already exists.");
  }
  if (e.code === "23503" && e.constraint?.includes("category")) {
    throw new DomainError("validation", "Choose a valid category.");
  }
  throw err;
}

const DATE = (col: string) => `to_char(${col}, 'YYYY-MM-DD')`;

function addressJson(s: ParsedSupplier) {
  const a: Record<string, string> = {};
  if (s.addressLine1) a.line1 = s.addressLine1;
  if (s.addressLine2) a.line2 = s.addressLine2;
  if (s.city) a.city = s.city;
  if (s.region) a.region = s.region;
  if (s.postalCode) a.postalCode = s.postalCode;
  return a;
}

async function assertCategoryVisible(c: pg.PoolClient, categoryId: string | null) {
  if (!categoryId) return;
  const r = await c.query(`select 1 from supplier_categories where id = $1 and archived_at is null`, [categoryId]);
  if (!r.rowCount) throw new DomainError("validation", "Choose a valid category.");
}

export async function createSupplier(pool: pg.Pool, ctx: ActorContext, raw: SupplierInput & { approvalStatus?: SupplierStatus }) {
  requirePermission(ctx, "supplier.write");
  const s = parse(supplierInput, raw);
  const status = raw.approvalStatus ? parse(z.enum(SUPPLIER_STATUSES), raw.approvalStatus) : "pending_approval";
  try {
    return await withTenant(pool, ctx, async (c) => insertSupplier(c, ctx, s, status));
  } catch (err) {
    mapSupplierDbError(err);
  }
}

/** Insert inside an existing tenant transaction (used by create and CSV import). */
export async function insertSupplier(c: pg.PoolClient, ctx: ActorContext, s: ParsedSupplier, status: SupplierStatus) {
  await assertCategoryVisible(c, s.categoryId);
  const { rows } = await c.query<{ id: string; number: string }>(
    `insert into suppliers (organization_id, name, country, address, phone, email, website, category_id,
       products_services, approval_status, risk_class, initial_qualification_date, last_evaluation_date,
       next_evaluation_date, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     returning id, number`,
    [ctx.organizationId, s.name, s.country, addressJson(s), s.phone, s.email, s.website, s.categoryId,
      s.productsServices, status, s.riskClass, s.initialQualificationDate, s.lastEvaluationDate,
      s.nextEvaluationDate, ctx.userId],
  );
  const { id, number } = rows[0]!;
  await c.query(
    `insert into supplier_status_history (organization_id, supplier_id, from_status, to_status, reason, changed_by)
     values ($1, $2, null, $3, 'Supplier created', $4)`,
    [ctx.organizationId, id, status, ctx.userId],
  );
  await writeAudit(c, ctx, { action: "supplier.created", entityType: "supplier", entityId: id, after: { number, ...s, approvalStatus: status } });
  return { id, number };
}

export async function updateSupplier(pool: pg.Pool, ctx: ActorContext, id: string, raw: SupplierInput) {
  requirePermission(ctx, "supplier.write");
  const s = parse(supplierInput, raw);
  try {
    await withTenant(pool, ctx, async (c) => {
      const before = await c.query(`select * from suppliers where id = $1 and organization_id = $2 for update`, [id, ctx.organizationId]);
      if (!before.rowCount) throw new DomainError("not_found", "Supplier not found.");
      await assertCategoryVisible(c, s.categoryId);
      const after = await c.query(
        `update suppliers set name = $3, country = $4, address = $5, phone = $6, email = $7, website = $8,
           category_id = $9, products_services = $10, risk_class = $11, initial_qualification_date = $12,
           last_evaluation_date = $13, next_evaluation_date = $14
         where id = $1 and organization_id = $2 returning *`,
        [id, ctx.organizationId, s.name, s.country, addressJson(s), s.phone, s.email, s.website, s.categoryId,
          s.productsServices, s.riskClass, s.initialQualificationDate, s.lastEvaluationDate, s.nextEvaluationDate],
      );
      const changed = diff(before.rows[0], after.rows[0]);
      if (Object.keys(changed.after).length) {
        await writeAudit(c, ctx, { action: "supplier.updated", entityType: "supplier", entityId: id, ...changed });
      }
    });
  } catch (err) {
    mapSupplierDbError(err);
  }
}

const IGNORED = new Set(["updated_at", "created_at"]);
function diff(before: Record<string, unknown>, after: Record<string, unknown>) {
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const k of Object.keys(after)) {
    if (IGNORED.has(k)) continue;
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) { b[k] = before[k]; a[k] = after[k]; }
  }
  return { before: b, after: a };
}

/** Change approval status. A reason is required and kept in the status history (traceability). */
export async function changeSupplierStatus(pool: pg.Pool, ctx: ActorContext, id: string, toStatus: SupplierStatus, reason: string) {
  requirePermission(ctx, "supplier.write");
  const status = parse(z.enum(SUPPLIER_STATUSES), toStatus);
  const why = parse(z.string().trim().min(3, "Give a reason for the status change").max(1000), reason);
  return withTenant(pool, ctx, async (c) => {
    const cur = await c.query<{ approval_status: SupplierStatus; name: string }>(
      `select approval_status, name from suppliers where id = $1 and organization_id = $2 for update`, [id, ctx.organizationId]);
    if (!cur.rowCount) throw new DomainError("not_found", "Supplier not found.");
    const from = cur.rows[0]!.approval_status;
    if (from === status) throw new DomainError("conflict", `The supplier is already ${STATUS_LABEL[status]}.`);
    await c.query(`update suppliers set approval_status = $3 where id = $1 and organization_id = $2`, [id, ctx.organizationId, status]);
    await c.query(
      `insert into supplier_status_history (organization_id, supplier_id, from_status, to_status, reason, changed_by)
       values ($1, $2, $3, $4, $5, $6)`,
      [ctx.organizationId, id, from, status, why, ctx.userId],
    );
    await writeAudit(c, ctx, {
      action: "supplier.status_changed", entityType: "supplier", entityId: id,
      before: { approvalStatus: from }, after: { approvalStatus: status, reason: why },
    });
    return { from, to: status, supplierName: cur.rows[0]!.name };
  });
}

export async function setSupplierArchived(pool: pg.Pool, ctx: ActorContext, id: string, archived: boolean) {
  requirePermission(ctx, "supplier.write");
  try {
    await withTenant(pool, ctx, async (c) => {
      const r = await c.query(
        `update suppliers set archived_at = ${archived ? "now()" : "null"}
         where id = $1 and organization_id = $2 and (archived_at is null) = $3 returning id`,
        [id, ctx.organizationId, archived],
      );
      if (!r.rowCount) throw new DomainError("not_found", "Supplier not found.");
      await writeAudit(c, ctx, { action: archived ? "supplier.archived" : "supplier.restored", entityType: "supplier", entityId: id });
    });
  } catch (err) {
    mapSupplierDbError(err);
  }
}

export const SORTS = { name: "lower(s.name)", number: "s.number", status: "s.approval_status", next_evaluation: "s.next_evaluation_date", country: "s.country", created: "s.created_at" } as const;
export type SupplierSort = keyof typeof SORTS;

export interface SupplierQuery {
  q?: string;
  status?: SupplierStatus | "";
  risk?: RiskClass | "";
  categoryId?: string;
  country?: string;
  includeArchived?: boolean;
  sort?: SupplierSort;
  dir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export async function listSuppliers(pool: pg.Pool, ctx: ActorContext, query: SupplierQuery = {}) {
  requirePermission(ctx, "supplier.read");
  const where = ["s.organization_id = $1"];
  const params: unknown[] = [ctx.organizationId];
  const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace("?", `$${params.length}`)); };
  if (!query.includeArchived) where.push("s.archived_at is null");
  if (query.q?.trim()) {
    const term = `%${query.q.trim().replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    add("(s.name ilike ? or s.number ilike $X or s.products_services ilike $X or s.email ilike $X)".replaceAll("$X", `$${params.length + 1}`), term);
  }
  if (query.status && (SUPPLIER_STATUSES as readonly string[]).includes(query.status)) add("s.approval_status = ?", query.status);
  if (query.risk && (RISK_CLASSES as readonly string[]).includes(query.risk)) add("s.risk_class = ?", query.risk);
  if (query.categoryId && z.string().uuid().safeParse(query.categoryId).success) add("s.category_id = ?", query.categoryId);
  if (query.country && /^[A-Za-z]{2}$/.test(query.country)) add("s.country = ?", query.country.toUpperCase());

  const sort = SORTS[query.sort ?? "name"] ?? SORTS.name;
  const dir = query.dir === "desc" ? "desc" : "asc";
  const pageSize = Math.min(Math.max(query.pageSize ?? 25, 1), 200);
  const page = Math.max(query.page ?? 1, 1);

  return withTenant(pool, ctx, async (c) => {
    const base = `from suppliers s left join supplier_categories sc on sc.id = s.category_id where ${where.join(" and ")}`;
    const total = Number((await c.query(`select count(*) as n ${base}`, params)).rows[0].n);
    const { rows } = await c.query(
      `select s.id, s.number, s.name, s.country, sc.name as category, s.approval_status, s.risk_class,
              ${DATE("s.next_evaluation_date")} as next_evaluation_date, s.current_score, s.archived_at
       ${base} order by ${sort} ${dir} nulls last, s.number limit ${pageSize} offset ${(page - 1) * pageSize}`,
      params,
    );
    return {
      total, page, pageSize,
      items: rows.map((r): SupplierListItem => ({
        id: r.id, number: r.number, name: r.name, country: r.country, category: r.category,
        approvalStatus: r.approval_status, riskClass: r.risk_class, nextEvaluationDate: r.next_evaluation_date,
        currentScore: r.current_score === null ? null : Number(r.current_score), archived: r.archived_at !== null,
      })),
    };
  });
}

export async function getSupplier(pool: pg.Pool, ctx: ActorContext, id: string): Promise<SupplierDetail | null> {
  requirePermission(ctx, "supplier.read");
  if (!z.string().uuid().safeParse(id).success) return null;
  return withTenant(pool, ctx, async (c) => {
    const { rows } = await c.query(
      `select s.*, sc.name as category, ${DATE("s.next_evaluation_date")} as next_eval,
              ${DATE("s.last_evaluation_date")} as last_eval, ${DATE("s.initial_qualification_date")} as initial_q
       from suppliers s left join supplier_categories sc on sc.id = s.category_id
       where s.id = $1 and s.organization_id = $2`,
      [id, ctx.organizationId],
    );
    const r = rows[0];
    if (!r) return null;
    const contacts = await c.query(
      `select id, name, email, phone, job_title, is_primary from supplier_contacts
       where supplier_id = $1 and organization_id = $2 order by is_primary desc, name`, [id, ctx.organizationId]);
    const history = await c.query(
      `select h.from_status, h.to_status, h.reason, h.changed_at, u.name as changed_by
       from supplier_status_history h left join users u on u.id = h.changed_by
       where h.supplier_id = $1 and h.organization_id = $2 order by h.changed_at desc`, [id, ctx.organizationId]);
    return {
      id: r.id, number: r.number, name: r.name, country: r.country, category: r.category, categoryId: r.category_id,
      approvalStatus: r.approval_status, riskClass: r.risk_class, nextEvaluationDate: r.next_eval,
      lastEvaluationDate: r.last_eval, initialQualificationDate: r.initial_q,
      currentScore: r.current_score === null ? null : Number(r.current_score), scoreClass: r.current_score_class,
      scoreComputedAt: r.score_computed_at, archived: r.archived_at !== null,
      address: r.address ?? {}, phone: r.phone, email: r.email, website: r.website, productsServices: r.products_services,
      createdAt: r.created_at, updatedAt: r.updated_at,
      contacts: contacts.rows.map((x) => ({ id: x.id, name: x.name, email: x.email, phone: x.phone, jobTitle: x.job_title, isPrimary: x.is_primary })),
      statusHistory: history.rows.map((h) => ({ fromStatus: h.from_status, toStatus: h.to_status, reason: h.reason, changedBy: h.changed_by, changedAt: h.changed_at })),
    };
  });
}

// ---------------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------------
export const contactInput = z.object({
  name: z.string().trim().min(1, "Enter the contact's name").max(200),
  email: z.string().trim().toLowerCase().max(320).optional().nullable().transform((v) => (v ? v : null))
    .refine((v) => v === null || z.string().email().safeParse(v).success, "Enter a valid email address"),
  phone: optionalText(50),
  jobTitle: optionalText(120),
  isPrimary: z.boolean().optional().default(false),
});
export type ContactInput = z.input<typeof contactInput>;

export async function saveContact(pool: pg.Pool, ctx: ActorContext, supplierId: string, raw: ContactInput, contactId?: string) {
  requirePermission(ctx, "supplier.write");
  const ct = parse(contactInput, raw);
  return withTenant(pool, ctx, async (c) => {
    const sup = await c.query(`select 1 from suppliers where id = $1 and organization_id = $2`, [supplierId, ctx.organizationId]);
    if (!sup.rowCount) throw new DomainError("not_found", "Supplier not found.");
    if (ct.isPrimary) {
      await c.query(`update supplier_contacts set is_primary = false where supplier_id = $1 and organization_id = $2 and is_primary`, [supplierId, ctx.organizationId]);
    }
    if (contactId) {
      const before = await c.query(`select name, email, phone, job_title, is_primary from supplier_contacts where id = $1 and supplier_id = $2 and organization_id = $3`, [contactId, supplierId, ctx.organizationId]);
      if (!before.rowCount) throw new DomainError("not_found", "Contact not found.");
      await c.query(
        `update supplier_contacts set name = $4, email = $5, phone = $6, job_title = $7, is_primary = $8
         where id = $1 and supplier_id = $2 and organization_id = $3`,
        [contactId, supplierId, ctx.organizationId, ct.name, ct.email, ct.phone, ct.jobTitle, ct.isPrimary]);
      await writeAudit(c, ctx, { action: "supplier.contact_updated", entityType: "supplier", entityId: supplierId, before: before.rows[0], after: ct });
      return contactId;
    }
    const { rows } = await c.query<{ id: string }>(
      `insert into supplier_contacts (organization_id, supplier_id, name, email, phone, job_title, is_primary)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [ctx.organizationId, supplierId, ct.name, ct.email, ct.phone, ct.jobTitle, ct.isPrimary]);
    await writeAudit(c, ctx, { action: "supplier.contact_added", entityType: "supplier", entityId: supplierId, after: ct });
    return rows[0]!.id;
  });
}

export async function removeContact(pool: pg.Pool, ctx: ActorContext, supplierId: string, contactId: string) {
  requirePermission(ctx, "supplier.write");
  await withTenant(pool, ctx, async (c) => {
    const r = await c.query(
      `delete from supplier_contacts where id = $1 and supplier_id = $2 and organization_id = $3 returning name, email`,
      [contactId, supplierId, ctx.organizationId]);
    if (!r.rowCount) throw new DomainError("not_found", "Contact not found.");
    await writeAudit(c, ctx, { action: "supplier.contact_removed", entityType: "supplier", entityId: supplierId, before: r.rows[0] });
  });
}

// ---------------------------------------------------------------------------
// Categories and plan usage
// ---------------------------------------------------------------------------
export async function listCategories(pool: pg.Pool, ctx: ActorContext) {
  return withTenant(pool, ctx, async (c) =>
    (await c.query<{ id: string; name: string; custom: boolean }>(
      `select id, name, organization_id is not null as custom from supplier_categories
       where archived_at is null order by name`)).rows);
}

export async function createCategory(pool: pg.Pool, ctx: ActorContext, name: string) {
  requirePermission(ctx, "supplier.write");
  const n = parse(z.string().trim().min(1, "Enter a category name").max(100), name);
  return withTenant(pool, ctx, async (c) => {
    const existing = await c.query<{ id: string }>(`select id from supplier_categories where lower(name) = lower($1) and archived_at is null limit 1`, [n]);
    if (existing.rowCount) return existing.rows[0]!.id;
    const { rows } = await c.query<{ id: string }>(`insert into supplier_categories (organization_id, name) values ($1, $2) returning id`, [ctx.organizationId, n]);
    await writeAudit(c, ctx, { action: "supplier_category.created", entityType: "supplier_category", entityId: rows[0]!.id, after: { name: n } });
    return rows[0]!.id;
  });
}

export async function supplierUsage(pool: pg.Pool, ctx: ActorContext) {
  return withTenant(pool, ctx, async (c) => {
    const { rows } = await c.query(
      `select (select count(*)::int from suppliers where organization_id = $1 and archived_at is null) as used,
              (p.limits ->> 'max_suppliers')::int as limit, p.name as plan
       from subscriptions s join subscription_plans p on p.id = s.plan_id where s.organization_id = $1`,
      [ctx.organizationId]);
    const r = rows[0] ?? { used: 0, limit: null, plan: null };
    return { used: Number(r.used), limit: r.limit as number | null, plan: r.plan as string | null };
  });
}
