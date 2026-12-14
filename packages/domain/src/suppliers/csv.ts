import type pg from "pg";
import { withTenant, writeAudit } from "@qualiflow/db";
import { requirePermission, type ActorContext } from "../context";
import { parseCsv, toCsv } from "../csv";
import { DomainError } from "../errors";
import {
  RISK_CLASSES, RISK_LABEL, STATUS_LABEL, SUPPLIER_STATUSES, insertSupplier, mapSupplierDbError, supplierInput,
  type RiskClass, type SupplierStatus,
} from "./suppliers";

/** Columns of the import template and the export, in order. */
export const SUPPLIER_CSV_COLUMNS = [
  "Supplier ID", "Name", "Country", "Address line 1", "Address line 2", "City", "Region", "Postal code",
  "Phone", "Email", "Website", "Category", "Products or services", "Approval status", "Risk",
  "Initial qualification date", "Last evaluation date", "Next evaluation date",
  "Contact name", "Contact email", "Contact phone", "Contact job title",
] as const;

export const MAX_IMPORT_ROWS = 2000;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

const norm = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const HEADER_ALIASES: Record<string, string> = {
  "supplier name": "Name", "company name": "Name", company: "Name", "country code": "Country",
  status: "Approval status", "risk class": "Risk", "risk classification": "Risk", "e mail": "Email",
  "products services": "Products or services", products: "Products or services",
};

function matchStatus(v: string): SupplierStatus | null | undefined {
  if (!v.trim()) return null;
  const n = norm(v);
  return SUPPLIER_STATUSES.find((s) => norm(s) === n || norm(STATUS_LABEL[s]) === n);
}
function matchRisk(v: string): RiskClass | null | undefined {
  if (!v.trim()) return null;
  const n = norm(v);
  return RISK_CLASSES.find((r) => r === n || norm(RISK_LABEL[r]) === n);
}
/** Accept 2026-12-31, 31.12.2026 and 31/12/2026 (day first, as used in most target markets). */
function normDate(v: string): string | null | undefined {
  const s = v.trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let iso: string | undefined;
  if (m) iso = `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (m) iso = `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  if (!iso) return undefined;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : undefined;
}

export interface ImportRowError { row: number; message: string }
export interface ImportResult {
  dryRun: boolean;
  totalRows: number;
  valid: number;
  errors: ImportRowError[];
  created: { number: string; name: string }[];
  newCategories: string[];
}

/**
 * Import suppliers from CSV. Every row is validated first; nothing is saved unless all rows are valid
 * (all-or-nothing, in one transaction). With dryRun, only validates and reports.
 * Plan limits are enforced by the database for every inserted row (AC 14).
 */
export async function importSuppliersCsv(pool: pg.Pool, ctx: ActorContext, csvText: string, opts: { dryRun: boolean }): Promise<ImportResult> {
  requirePermission(ctx, "supplier.write");
  if (Buffer.byteLength(csvText, "utf8") > MAX_IMPORT_BYTES) throw new DomainError("validation", "The file is larger than 2 MB.");
  let rows: string[][];
  try {
    rows = parseCsv(csvText);
  } catch (e) {
    throw new DomainError("validation", (e as Error).message);
  }
  if (rows.length < 2) throw new DomainError("validation", "The file has no supplier rows. Use the template's first row as headers.");
  const header = rows[0]!.map((h) => {
    const n = norm(h);
    return SUPPLIER_CSV_COLUMNS.find((c) => norm(c) === n) ?? HEADER_ALIASES[n] ?? null;
  });
  if (!header.includes("Name")) throw new DomainError("validation", 'The file needs a "Name" column.');
  if (!header.includes("Country")) throw new DomainError("validation", 'The file needs a "Country" column (two-letter code such as DE or US).');
  const body = rows.slice(1);
  if (body.length > MAX_IMPORT_ROWS) throw new DomainError("validation", `Import at most ${MAX_IMPORT_ROWS} suppliers at a time.`);

  const result: ImportResult = { dryRun: opts.dryRun, totalRows: body.length, valid: 0, errors: [], created: [], newCategories: [] };

  try {
    await withTenant(pool, ctx, async (c) => {
      const cats = new Map((await c.query<{ id: string; name: string }>(
        `select id, name from supplier_categories where archived_at is null`)).rows.map((r) => [r.name.toLowerCase(), r.id]));
      const existingNames = new Set((await c.query<{ n: string }>(
        `select lower(trim(name)) as n from suppliers where organization_id = $1 and archived_at is null`, [ctx.organizationId])).rows.map((r) => r.n));
      const seen = new Set<string>();
      const prepared: { rowNo: number; input: ReturnType<typeof supplierInput.parse>; status: SupplierStatus; category: string | null; contact: Record<string, string> | null }[] = [];

      body.forEach((cells, i) => {
        const rowNo = i + 2; // spreadsheet row number, header is row 1
        const get = (col: string) => { const idx = header.indexOf(col); return idx >= 0 ? (cells[idx] ?? "").trim() : ""; };
        const errs: string[] = [];
        const status = matchStatus(get("Approval status"));
        if (status === undefined) errs.push(`unknown approval status "${get("Approval status")}"`);
        const risk = matchRisk(get("Risk"));
        if (risk === undefined) errs.push(`unknown risk "${get("Risk")}" (use Low, Medium, High or Critical)`);
        const dates: Record<string, string | null> = {};
        for (const [col, key] of [["Initial qualification date", "initialQualificationDate"], ["Last evaluation date", "lastEvaluationDate"], ["Next evaluation date", "nextEvaluationDate"]] as const) {
          const d = normDate(get(col));
          if (d === undefined) errs.push(`"${col}" is not a date (use 2026-12-31 or 31.12.2026)`);
          dates[key] = d ?? null;
        }
        const parsed = supplierInput.safeParse({
          name: get("Name"), country: get("Country"), addressLine1: get("Address line 1"), addressLine2: get("Address line 2"),
          city: get("City"), region: get("Region"), postalCode: get("Postal code"), phone: get("Phone"), email: get("Email"),
          website: get("Website"), productsServices: get("Products or services"), riskClass: risk ?? null, ...dates,
        });
        if (!parsed.success) errs.push(...parsed.error.issues.map((x) => x.message));
        const key = get("Name").toLowerCase();
        if (key && existingNames.has(key)) errs.push(`a supplier named "${get("Name")}" already exists`);
        else if (key && seen.has(key)) errs.push(`"${get("Name")}" appears more than once in the file`);
        seen.add(key);
        const contactName = get("Contact name");
        const contactEmail = get("Contact email");
        if (contactEmail && !contactName) errs.push("Contact email given without a contact name");
        if (errs.length) {
          result.errors.push({ row: rowNo, message: errs.join("; ") });
        } else if (parsed.success) {
          prepared.push({
            rowNo, input: parsed.data, status: status ?? "pending_approval", category: get("Category") || null,
            contact: contactName ? { name: contactName, email: contactEmail, phone: get("Contact phone"), jobTitle: get("Contact job title") } : null,
          });
        }
      });
      result.valid = prepared.length;
      if (opts.dryRun || result.errors.length) {
        for (const p of prepared) if (p.category && !cats.has(p.category.toLowerCase())) result.newCategories.push(p.category);
        result.newCategories = [...new Set(result.newCategories)];
        if (!opts.dryRun) throw new DomainError("validation", "Fix the rows with errors, then import again.", { errors: result.errors });
        return;
      }

      for (const p of prepared) {
        let categoryId: string | null = null;
        if (p.category) {
          categoryId = cats.get(p.category.toLowerCase()) ?? null;
          if (!categoryId) {
            categoryId = (await c.query<{ id: string }>(
              `insert into supplier_categories (organization_id, name) values ($1, $2) returning id`, [ctx.organizationId, p.category])).rows[0]!.id;
            cats.set(p.category.toLowerCase(), categoryId);
            result.newCategories.push(p.category);
          }
        }
        const created = await insertSupplier(c, ctx, { ...p.input, categoryId }, p.status);
        if (p.contact) {
          await c.query(
            `insert into supplier_contacts (organization_id, supplier_id, name, email, phone, job_title, is_primary)
             values ($1, $2, $3, $4, $5, $6, true)`,
            [ctx.organizationId, created.id, p.contact.name, p.contact.email || null, p.contact.phone || null, p.contact.jobTitle || null]);
        }
        result.created.push({ number: created.number, name: p.input.name });
      }
      await writeAudit(c, ctx, { action: "supplier.imported", entityType: "supplier_import", after: { count: result.created.length } });
    });
  } catch (err) {
    if (err instanceof DomainError) throw err;
    mapSupplierDbError(err);
  }
  return result;
}

export function supplierImportTemplate(): string {
  return toCsv([...SUPPLIER_CSV_COLUMNS].filter((c) => c !== "Supplier ID"), []);
}

/** Export the organization's suppliers (all matching, not just one page) as CSV. */
export async function exportSuppliersCsv(pool: pg.Pool, ctx: ActorContext, opts: { includeArchived?: boolean } = {}): Promise<string> {
  requirePermission(ctx, "supplier.read");
  return withTenant(pool, ctx, async (c) => {
    const { rows } = await c.query(
      `select s.number, s.name, s.country, s.address, s.phone, s.email, s.website, sc.name as category,
              s.products_services, s.approval_status, s.risk_class,
              to_char(s.initial_qualification_date, 'YYYY-MM-DD') as iq, to_char(s.last_evaluation_date, 'YYYY-MM-DD') as le,
              to_char(s.next_evaluation_date, 'YYYY-MM-DD') as ne,
              pc.name as c_name, pc.email as c_email, pc.phone as c_phone, pc.job_title as c_title
       from suppliers s
       left join supplier_categories sc on sc.id = s.category_id
       left join supplier_contacts pc on pc.supplier_id = s.id and pc.is_primary
       where s.organization_id = $1 ${opts.includeArchived ? "" : "and s.archived_at is null"}
       order by s.number`, [ctx.organizationId]);
    await writeAudit(c, ctx, { action: "supplier.exported", entityType: "supplier_export", after: { count: rows.length } });
    return toCsv([...SUPPLIER_CSV_COLUMNS], rows.map((r) => [
      r.number, r.name, r.country, r.address?.line1, r.address?.line2, r.address?.city, r.address?.region, r.address?.postalCode,
      r.phone, r.email, r.website, r.category, r.products_services, STATUS_LABEL[r.approval_status as SupplierStatus],
      r.risk_class ? RISK_LABEL[r.risk_class as RiskClass] : "", r.iq, r.le, r.ne, r.c_name, r.c_email, r.c_phone, r.c_title,
    ]));
  });
}
