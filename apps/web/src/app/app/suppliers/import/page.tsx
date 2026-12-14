import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SUPPLIER_CSV_COLUMNS, supplierUsage } from "@qualiflow/domain";
import { getPool } from "@/lib/db";
import { requireActor } from "@/lib/session";
import { ImportClient } from "./ImportClient";

export const metadata: Metadata = { title: "Import suppliers" };

export default async function ImportPage() {
  const actor = await requireActor();
  if (!actor.permissions.has("supplier.write")) redirect("/app/suppliers");
  const usage = await supplierUsage(getPool(), actor);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/app/suppliers" className="text-sm text-gray-500 hover:text-gray-900">← Suppliers</Link>
        <h1 className="mt-1 text-[22px] font-semibold tracking-tight">Import suppliers</h1>
        <p className="text-sm text-gray-500">
          Upload a CSV file saved from Excel or Google Sheets. We check every row first and show you the result; nothing is saved until you confirm.
          {usage.limit !== null && <> Your {usage.plan} plan has room for {Math.max(0, usage.limit - usage.used)} more {usage.limit - usage.used === 1 ? "supplier" : "suppliers"}.</>}
        </p>
      </div>
      <ol className="space-y-1 rounded-card border border-gray-200 bg-white p-4 text-sm text-gray-700">
        <li>1. <a href="/app/suppliers/template" className="font-medium text-brand-600">Download the template</a> (or use your own file with a header row).</li>
        <li>2. Fill in one supplier per row. <b>Name</b> and <b>Country</b> (two-letter code such as DE, US, CN) are required.</li>
        <li>3. Upload the file and review the check. Fix any rows with errors, then import.</li>
      </ol>
      <ImportClient />
      <details className="text-sm text-gray-600">
        <summary className="cursor-pointer font-medium text-gray-700">Recognised columns</summary>
        <p className="mt-2">{SUPPLIER_CSV_COLUMNS.filter((c) => c !== "Supplier ID").join(", ")}.</p>
        <p className="mt-1">Dates may be written as 2026-12-31 or 31.12.2026. Status and risk accept the names shown in QualiFlow (for example “Approved”, “High”). Unknown categories are created for you.</p>
      </details>
    </div>
  );
}
