"use client";
import Link from "next/link";
import { useActionState } from "react";
import { RISK_CLASSES, RISK_LABEL, STATUS_LABEL, SUPPLIER_STATUSES } from "@qualiflow/domain/labels";
import { Alert, Button, Card, CardBody, CardHeader, Field, Input, Select } from "@qualiflow/ui";
import { saveSupplierAction, type FormState } from "./actions";

export type SupplierFormValues = Record<string, string>;

export function SupplierForm({ supplierId, initial, categories, countries, cancelHref }: {
  supplierId: string | null;
  initial: SupplierFormValues;
  categories: { id: string; name: string }[];
  countries: { code: string; name: string }[];
  cancelHref: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSupplierAction.bind(null, supplierId), {});
  const v = state.values ?? initial;
  const err = (f: string) => (state.field === f ? state.error : undefined);
  const textField = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={label} htmlFor={name} required={props.required} error={err(name)}>
      <Input id={name} name={name} defaultValue={v[name] ?? ""} aria-invalid={Boolean(err(name)) || undefined} {...props} />
    </Field>
  );

  return (
    <form key={state.n ?? 0} action={action} className="space-y-5" noValidate>
      {state.error && !state.field && <Alert>{state.error}</Alert>}
      {state.error && state.field && <Alert>Please check the highlighted field: {state.error}</Alert>}

      <Card>
        <CardHeader title="Company" />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">{textField("name", "Supplier name", { required: true, maxLength: 200, autoFocus: !supplierId })}</div>
          <Field label="Country" htmlFor="country" required error={err("country")}>
            <Select id="country" name="country" defaultValue={v.country ?? ""} required aria-invalid={Boolean(err("country")) || undefined}>
              <option value="">Choose a country</option>
              {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Category" htmlFor="categoryId" error={err("categoryId")} hint="Or type a new category below.">
            <Select id="categoryId" name="categoryId" defaultValue={v.categoryId ?? ""}>
              <option value="">No category</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          {textField("newCategory", "New category (optional)", { maxLength: 100, placeholder: "e.g. Fragrance oils" })}
          <div className="sm:col-span-2">
            <Field label="Products or services supplied" htmlFor="productsServices" error={err("productsServices")}>
              <textarea id="productsServices" name="productsServices" defaultValue={v.productsServices ?? ""} rows={3} maxLength={2000}
                className="w-full rounded-lg border border-gray-200 px-2.5 py-2 text-sm focus:border-brand-500 focus:outline-2 focus:outline-[#bcd3fb]" />
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Address and contact details" />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          {textField("addressLine1", "Address line 1", { maxLength: 200, autoComplete: "off" })}
          {textField("addressLine2", "Address line 2", { maxLength: 200, autoComplete: "off" })}
          {textField("city", "City", { maxLength: 100 })}
          {textField("postalCode", "Postal code", { maxLength: 20 })}
          {textField("region", "State or region", { maxLength: 100 })}
          {textField("phone", "Phone", { type: "tel", maxLength: 50 })}
          {textField("email", "Company email", { type: "email", maxLength: 320 })}
          {textField("website", "Website", { maxLength: 300, placeholder: "example.com" })}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Qualification" />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          {!supplierId && (
            <Field label="Approval status" htmlFor="approvalStatus" hint="You can change the status later; every change is recorded with a reason.">
              <Select id="approvalStatus" name="approvalStatus" defaultValue={v.approvalStatus || "pending_approval"}>
                {SUPPLIER_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </Select>
            </Field>
          )}
          <Field label="Risk class" htmlFor="riskClass" error={err("riskClass")}>
            <Select id="riskClass" name="riskClass" defaultValue={v.riskClass ?? ""}>
              <option value="">Not classified</option>
              {RISK_CLASSES.map((r) => <option key={r} value={r}>{RISK_LABEL[r]}</option>)}
            </Select>
          </Field>
          {textField("initialQualificationDate", "Initial qualification date", { type: "date" })}
          {textField("lastEvaluationDate", "Last evaluation date", { type: "date" })}
          {textField("nextEvaluationDate", "Next evaluation date", { type: "date" })}
        </CardBody>
      </Card>

      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={pending}>{pending ? "Saving…" : supplierId ? "Save changes" : "Add supplier"}</Button>
        <Link href={cancelHref} className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium text-gray-700 hover:bg-gray-100">Cancel</Link>
      </div>
    </form>
  );
}
