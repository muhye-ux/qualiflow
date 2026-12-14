"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  DomainError, changeSupplierStatus, createCategory, createSupplier, importSuppliersCsv, removeContact, saveContact,
  setSupplierArchived, updateSupplier, type ImportResult, type SupplierInput, type SupplierStatus,
} from "@qualiflow/domain";
import { getPool } from "@/lib/db";
import { requireActor } from "@/lib/session";

export type ActionResult = { ok?: string; error?: string; field?: string };
export type FormState = ActionResult & { values?: Record<string, string>; n?: number };

function fail(err: unknown): ActionResult {
  if (err instanceof DomainError) {
    return { error: err.message, field: typeof err.details?.field === "string" ? err.details.field : undefined };
  }
  console.error(err);
  return { error: "Something went wrong. Please try again." };
}

const FIELDS = [
  "name", "country", "addressLine1", "addressLine2", "city", "region", "postalCode", "phone", "email", "website",
  "categoryId", "newCategory", "productsServices", "riskClass", "approvalStatus",
  "initialQualificationDate", "lastEvaluationDate", "nextEvaluationDate",
] as const;

function formValues(form: FormData) {
  return Object.fromEntries(FIELDS.map((f) => [f, String(form.get(f) ?? "")])) as Record<(typeof FIELDS)[number], string>;
}

/** Create (id null) or update a supplier. On success, go to its profile. */
export async function saveSupplierAction(id: string | null, prev: FormState, form: FormData): Promise<FormState> {
  const actor = await requireActor();
  const values = formValues(form);
  const n = (prev.n ?? 0) + 1;
  let targetId = id;
  try {
    const input = { ...values } as SupplierInput; // validated by the domain layer
    if (values.newCategory.trim()) input.categoryId = await createCategory(getPool(), actor, values.newCategory);
    if (id) {
      await updateSupplier(getPool(), actor, id, input);
    } else {
      const created = await createSupplier(getPool(), actor, {
        ...input, approvalStatus: (values.approvalStatus || undefined) as SupplierStatus | undefined,
      });
      targetId = created!.id;
    }
  } catch (err) {
    return { ...fail(err), values, n };
  }
  revalidatePath("/app/suppliers");
  redirect(`/app/suppliers/${targetId}?saved=${id ? "updated" : "created"}`);
}

export async function changeStatusAction(id: string, _prev: ActionResult, form: FormData): Promise<ActionResult> {
  const actor = await requireActor();
  try {
    const r = await changeSupplierStatus(getPool(), actor, id, String(form.get("status") ?? "") as SupplierStatus, String(form.get("reason") ?? ""));
    revalidatePath(`/app/suppliers/${id}`);
    revalidatePath("/app/suppliers");
    return { ok: `Status changed.${r.to === "suspended" || r.to === "disqualified" ? " New incidents and SCARs will show a warning for this supplier." : ""}` };
  } catch (err) {
    return fail(err);
  }
}

export async function archiveAction(id: string, archived: boolean): Promise<ActionResult> {
  const actor = await requireActor();
  try {
    await setSupplierArchived(getPool(), actor, id, archived);
    revalidatePath(`/app/suppliers/${id}`);
    revalidatePath("/app/suppliers");
    return { ok: archived ? "Supplier archived." : "Supplier restored." };
  } catch (err) {
    return fail(err);
  }
}

export async function saveContactAction(supplierId: string, contactId: string | null, form: FormData): Promise<ActionResult> {
  const actor = await requireActor();
  try {
    await saveContact(getPool(), actor, supplierId, {
      name: String(form.get("name") ?? ""), email: String(form.get("email") ?? ""), phone: String(form.get("phone") ?? ""),
      jobTitle: String(form.get("jobTitle") ?? ""), isPrimary: form.get("isPrimary") === "on",
    }, contactId ?? undefined);
    revalidatePath(`/app/suppliers/${supplierId}`);
    return { ok: "Contact saved." };
  } catch (err) {
    return fail(err);
  }
}

export async function removeContactAction(supplierId: string, contactId: string): Promise<ActionResult> {
  const actor = await requireActor();
  try {
    await removeContact(getPool(), actor, supplierId, contactId);
    revalidatePath(`/app/suppliers/${supplierId}`);
    return { ok: "Contact removed." };
  } catch (err) {
    return fail(err);
  }
}

export type ImportState = { error?: string; result?: ImportResult; errors?: ImportResult["errors"] };

/** Check (dryRun) or import a CSV file's text. Import is all-or-nothing. */
export async function importAction(csvText: string, dryRun: boolean): Promise<ImportState> {
  const actor = await requireActor();
  try {
    const result = await importSuppliersCsv(getPool(), actor, csvText, { dryRun });
    if (!dryRun) revalidatePath("/app/suppliers");
    return { result };
  } catch (err) {
    if (err instanceof DomainError && Array.isArray(err.details?.errors)) {
      return { error: err.message, errors: err.details.errors as ImportResult["errors"] };
    }
    return fail(err);
  }
}
