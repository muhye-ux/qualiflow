import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { listCategories, supplierUsage } from "@qualiflow/domain";
import { getPool } from "@/lib/db";
import { countryOptions } from "@/lib/countries";
import { requireActor } from "@/lib/session";
import { SupplierForm } from "../SupplierForm";

export const metadata: Metadata = { title: "Add supplier" };

export default async function NewSupplierPage() {
  const actor = await requireActor();
  if (!actor.permissions.has("supplier.write")) redirect("/app/suppliers");
  const [categories, usage] = await Promise.all([listCategories(getPool(), actor), supplierUsage(getPool(), actor)]);
  const atLimit = usage.limit !== null && usage.used >= usage.limit;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/app/suppliers" className="text-sm text-gray-500 hover:text-gray-900">← Suppliers</Link>
        <h1 className="mt-1 text-[22px] font-semibold tracking-tight">Add supplier</h1>
        <p className="text-sm text-gray-500">The supplier ID (SUP-…) is assigned automatically.</p>
      </div>
      {atLimit && (
        <div role="status" className="rounded-lg border border-amber-200 bg-warning-50 px-3 py-2 text-sm text-warning-600">
          You have reached the {usage.limit}-supplier limit of the {usage.plan} plan. Archive a supplier or upgrade to add more.
        </div>
      )}
      <SupplierForm supplierId={null} initial={{}} categories={categories}
        countries={countryOptions()} cancelHref="/app/suppliers" />
    </div>
  );
}
