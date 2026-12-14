import type { Metadata } from "next";
import Link from "next/link";
import {
  RISK_CLASSES, RISK_LABEL, STATUS_LABEL, SUPPLIER_STATUSES, listCategories, listSuppliers, supplierUsage,
  type SupplierQuery, type SupplierSort,
} from "@qualiflow/domain";
import { Badge, Card, Input, Select, SUPPLIER_STATUS_TONE } from "@qualiflow/ui";
import { getPool } from "@/lib/db";
import { countryName, formatDay } from "@/lib/format";
import { requireActor } from "@/lib/session";

export const metadata: Metadata = { title: "Suppliers" };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const RISK_TONE = { low: "green", medium: "amber", high: "red", critical: "red" } as const;

const COLUMNS: { key: SupplierSort | null; label: string; className?: string }[] = [
  { key: "number", label: "ID", className: "hidden md:table-cell" },
  { key: "name", label: "Supplier" },
  { key: "country", label: "Country", className: "hidden lg:table-cell" },
  { key: null, label: "Category", className: "hidden lg:table-cell" },
  { key: "status", label: "Status" },
  { key: null, label: "Risk", className: "hidden sm:table-cell" },
  { key: "next_evaluation", label: "Next evaluation", className: "hidden md:table-cell" },
];

export default async function SuppliersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await requireActor();
  const sp = await searchParams;
  const query: SupplierQuery = {
    q: one(sp.q), status: one(sp.status) as SupplierQuery["status"], risk: one(sp.risk) as SupplierQuery["risk"],
    categoryId: one(sp.category), country: one(sp.country), includeArchived: one(sp.archived) === "1",
    sort: (one(sp.sort) || "name") as SupplierSort, dir: one(sp.dir) === "desc" ? "desc" : "asc",
    page: Math.max(1, Number(one(sp.page)) || 1), pageSize: 25,
  };
  const pool = getPool();
  const [list, categories, usage] = await Promise.all([listSuppliers(pool, actor, query), listCategories(pool, actor), supplierUsage(pool, actor)]);
  const canWrite = actor.permissions.has("supplier.write");
  const filtered = Boolean(query.q || query.status || query.risk || query.categoryId || query.country || query.includeArchived);
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));
  const atLimit = usage.limit !== null && usage.used >= usage.limit;

  const href = (changes: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, one(v)])), ...changes })) {
      if (v) p.set(k, v);
    }
    const s = p.toString();
    return `/app/suppliers${s ? `?${s}` : ""}`;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Suppliers</h1>
          <p className="text-sm text-gray-500">
            {usage.used} active {usage.used === 1 ? "supplier" : "suppliers"}
            {usage.limit !== null && <> of {usage.limit} on the {usage.plan} plan</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/app/suppliers/export" className="inline-flex h-9 items-center rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium hover:bg-gray-50">Export CSV</a>
          {canWrite && (
            <>
              <Link href="/app/suppliers/import" className="inline-flex h-9 items-center rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium hover:bg-gray-50">Import CSV</Link>
              <Link href="/app/suppliers/new" className="inline-flex h-9 items-center rounded-lg border border-brand-600 bg-brand-600 px-3 text-sm font-medium text-white hover:bg-[#1a52b8]">Add supplier</Link>
            </>
          )}
        </div>
      </div>

      {canWrite && atLimit && (
        <div role="status" className="rounded-lg border border-amber-200 bg-warning-50 px-3 py-2 text-sm text-warning-600">
          You have reached the {usage.limit}-supplier limit of the {usage.plan} plan. Archive suppliers you no longer use, or upgrade to add more.
        </div>
      )}

      <form method="get" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(200px,1fr)_repeat(4,minmax(0,170px))_auto]" role="search">
        <label className="sr-only" htmlFor="q">Search suppliers</label>
        <Input id="q" name="q" type="search" defaultValue={query.q} placeholder="Search suppliers" />
        <Select name="status" defaultValue={query.status} aria-label="Status">
          <option value="">All statuses</option>
          {SUPPLIER_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </Select>
        <Select name="risk" defaultValue={query.risk} aria-label="Risk class">
          <option value="">All risk classes</option>
          {RISK_CLASSES.map((r) => <option key={r} value={r}>{RISK_LABEL[r]}</option>)}
        </Select>
        <Select name="category" defaultValue={query.categoryId} aria-label="Category">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Input name="country" defaultValue={query.country} placeholder="Country (e.g. DE)" maxLength={2} aria-label="Country code" className="uppercase placeholder:normal-case" />
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-sm text-gray-600 whitespace-nowrap">
            <input type="checkbox" name="archived" value="1" defaultChecked={query.includeArchived} /> Archived
          </label>
          <input type="hidden" name="sort" value={query.sort} />
          <input type="hidden" name="dir" value={query.dir} />
          <button type="submit" className="inline-flex h-9 items-center rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium hover:bg-gray-50">Filter</button>
          {filtered && <Link href="/app/suppliers" className="text-sm text-brand-600 whitespace-nowrap">Clear</Link>}
        </div>
      </form>

      <Card>
        {list.total === 0 ? (
          <div className="px-6 py-12 text-center">
            {filtered ? (
              <p className="text-sm text-gray-500">No suppliers match these filters.</p>
            ) : (
              <>
                <p className="font-medium">No suppliers yet</p>
                <p className="mt-1 text-sm text-gray-500">Add suppliers one by one, or import your existing list from a spreadsheet.</p>
                {canWrite && (
                  <div className="mt-4 flex justify-center gap-2">
                    <Link href="/app/suppliers/import" className="inline-flex h-9 items-center rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium hover:bg-gray-50">Import CSV</Link>
                    <Link href="/app/suppliers/new" className="inline-flex h-9 items-center rounded-lg border border-brand-600 bg-brand-600 px-3 text-sm font-medium text-white">Add supplier</Link>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-medium text-gray-500">
                  {COLUMNS.map((col) => {
                    const active = col.key === query.sort;
                    return (
                      <th key={col.label} className={`px-4 py-2.5 ${col.className ?? ""}`} aria-sort={active ? (query.dir === "desc" ? "descending" : "ascending") : undefined}>
                        {col.key ? (
                          <Link href={href({ sort: col.key, dir: active && query.dir === "asc" ? "desc" : "asc", page: undefined })} className="hover:text-gray-900">
                            {col.label}{active && <span aria-hidden>{query.dir === "desc" ? " ↓" : " ↑"}</span>}
                          </Link>
                        ) : col.label}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {list.items.map((s) => (
                  <tr key={s.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                    <td className="hidden px-4 py-3 font-mono text-xs whitespace-nowrap text-gray-500 md:table-cell">{s.number}</td>
                    <td className="px-4 py-3">
                      <Link href={`/app/suppliers/${s.id}`} className="font-medium text-gray-900 hover:text-brand-600">{s.name}</Link>
                      <div className="text-xs text-gray-500 md:hidden">{s.number} · {s.country}</div>
                      {s.archived && <span className="ml-2 text-xs text-gray-500">Archived</span>}
                    </td>
                    <td className="hidden px-4 py-3 text-gray-600 lg:table-cell">{countryName(s.country)}</td>
                    <td className="hidden px-4 py-3 text-gray-600 lg:table-cell">{s.category ?? "—"}</td>
                    <td className="px-4 py-3"><Badge tone={SUPPLIER_STATUS_TONE[s.approvalStatus]}>{STATUS_LABEL[s.approvalStatus]}</Badge></td>
                    <td className="hidden px-4 py-3 sm:table-cell">{s.riskClass ? <Badge tone={RISK_TONE[s.riskClass]}>{RISK_LABEL[s.riskClass]}</Badge> : <span className="text-gray-400">—</span>}</td>
                    <td className="hidden px-4 py-3 text-gray-600 md:table-cell">{formatDay(s.nextEvaluationDate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {list.total > 0 && (
        <nav className="flex items-center justify-between text-sm text-gray-500" aria-label="Pagination">
          <span>
            {(list.page - 1) * list.pageSize + 1}–{Math.min(list.page * list.pageSize, list.total)} of {list.total}
          </span>
          {pages > 1 && (
            <span className="flex gap-2">
              {list.page > 1 && <Link className="text-brand-600" href={href({ page: String(list.page - 1) })}>Previous</Link>}
              <span>Page {list.page} of {pages}</span>
              {list.page < pages && <Link className="text-brand-600" href={href({ page: String(list.page + 1) })}>Next</Link>}
            </span>
          )}
        </nav>
      )}
    </div>
  );
}
