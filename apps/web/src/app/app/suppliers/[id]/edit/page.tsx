import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSupplier, listCategories } from "@qualiflow/domain";
import { getPool } from "@/lib/db";
import { countryOptions } from "@/lib/countries";
import { requireActor } from "@/lib/session";
import { SupplierForm } from "../../SupplierForm";

export const metadata: Metadata = { title: "Edit supplier" };

export default async function EditSupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  if (!actor.permissions.has("supplier.write")) redirect(`/app/suppliers/${id}`);
  const [s, categories] = await Promise.all([getSupplier(getPool(), actor, id), listCategories(getPool(), actor)]);
  if (!s) notFound();
  const initial = {
    name: s.name, country: s.country, addressLine1: s.address.line1 ?? "", addressLine2: s.address.line2 ?? "",
    city: s.address.city ?? "", region: s.address.region ?? "", postalCode: s.address.postalCode ?? "",
    phone: s.phone ?? "", email: s.email ?? "", website: s.website ?? "", categoryId: s.categoryId ?? "",
    productsServices: s.productsServices ?? "", riskClass: s.riskClass ?? "",
    initialQualificationDate: s.initialQualificationDate ?? "", lastEvaluationDate: s.lastEvaluationDate ?? "",
    nextEvaluationDate: s.nextEvaluationDate ?? "",
  };
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href={`/app/suppliers/${id}`} className="text-sm text-gray-500 hover:text-gray-900">← {s.name}</Link>
        <h1 className="mt-1 text-[22px] font-semibold tracking-tight">Edit supplier</h1>
        <p className="text-sm text-gray-500">{s.number} · To change the approval status, use “Change status” on the supplier page.</p>
      </div>
      <SupplierForm supplierId={id} initial={initial} categories={categories} countries={countryOptions()} cancelHref={`/app/suppliers/${id}`} />
    </div>
  );
}
