"use client";
import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { STATUS_LABEL, SUPPLIER_STATUSES, type SupplierStatus } from "@qualiflow/domain/labels";
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Input, Select } from "@qualiflow/ui";
import { archiveAction, changeStatusAction, removeContactAction, saveContactAction, type ActionResult } from "../actions";

export function StatusChanger({ supplierId, current }: { supplierId: string; current: SupplierStatus }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(changeStatusAction.bind(null, supplierId), {});
  return (
    <Card>
      <CardHeader title="Change status" />
      <CardBody>
        <form action={action} className="space-y-3" key={state.ok ?? "form"}>
          {state.error && <Alert>{state.error}</Alert>}
          {state.ok && <Alert tone="green">{state.ok}</Alert>}
          <Field label="New status" htmlFor="status">
            <Select id="status" name="status" defaultValue="" required>
              <option value="" disabled>Choose…</option>
              {SUPPLIER_STATUSES.filter((s) => s !== current).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </Select>
          </Field>
          <Field label="Reason" htmlFor="reason" required hint="Kept in the status history.">
            <textarea id="reason" name="reason" required minLength={3} maxLength={1000} rows={3}
              className="w-full rounded-lg border border-gray-200 px-2.5 py-2 text-sm focus:border-brand-500 focus:outline-2 focus:outline-[#bcd3fb]" />
          </Field>
          <Button type="submit" variant="primary" disabled={pending}>{pending ? "Saving…" : "Change status"}</Button>
        </form>
      </CardBody>
    </Card>
  );
}

export function ArchiveButton({ supplierId, archived }: { supplierId: string; archived: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const router = useRouter();
  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant={archived ? "secondary" : "danger"} disabled={pending}
        onClick={() => {
          if (!archived && !confirm("Archive this supplier? It will be hidden from lists and won't count toward your plan. Its history is kept and you can restore it.")) return;
          start(async () => { const r = await archiveAction(supplierId, !archived); setError(r.error); router.refresh(); });
        }}>
        {archived ? "Restore" : "Archive"}
      </Button>
      {error && <span role="alert" className="max-w-xs text-right text-xs text-danger-600">{error}</span>}
    </div>
  );
}

type Contact = { id: string; name: string; email: string | null; phone: string | null; jobTitle: string | null; isPrimary: boolean };

function ContactForm({ supplierId, contact, onDone }: { supplierId: string; contact?: Contact; onDone: () => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const p = contact?.id ?? "new";
  return (
    <form className="grid gap-3 sm:grid-cols-2" action={(fd) => start(async () => {
      const r = await saveContactAction(supplierId, contact?.id ?? null, fd);
      if (r.error) setError(r.error); else onDone();
    })}>
      {error && <div className="sm:col-span-2"><Alert>{error}</Alert></div>}
      <Field label="Name" htmlFor={`${p}-name`} required><Input id={`${p}-name`} name="name" defaultValue={contact?.name} required maxLength={200} /></Field>
      <Field label="Job title" htmlFor={`${p}-title`}><Input id={`${p}-title`} name="jobTitle" defaultValue={contact?.jobTitle ?? ""} maxLength={120} /></Field>
      <Field label="Email" htmlFor={`${p}-email`}><Input id={`${p}-email`} name="email" type="email" defaultValue={contact?.email ?? ""} maxLength={320} /></Field>
      <Field label="Phone" htmlFor={`${p}-phone`}><Input id={`${p}-phone`} name="phone" type="tel" defaultValue={contact?.phone ?? ""} maxLength={50} /></Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="isPrimary" defaultChecked={contact?.isPrimary ?? false} /> Primary contact
      </label>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" variant="primary" disabled={pending}>{pending ? "Saving…" : "Save contact"}</Button>
        <Button variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

export function ContactsCard({ supplierId, contacts, canWrite }: { supplierId: string; contacts: Contact[]; canWrite: boolean }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const done = () => { setEditing(null); router.refresh(); };
  return (
    <Card>
      <CardHeader title="Contacts" actions={canWrite && editing !== "new" ? <Button variant="ghost" onClick={() => setEditing("new")}>Add contact</Button> : undefined} />
      {contacts.length === 0 && editing !== "new" && <CardBody><p className="text-sm text-gray-500">No contacts recorded.</p></CardBody>}
      <ul className="divide-y divide-gray-100">
        {contacts.map((c) => (
          <li key={c.id} className="px-4 py-3 text-sm">
            {editing === c.id ? <ContactForm supplierId={supplierId} contact={c} onDone={done} /> : (
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium">{c.name} {c.isPrimary && <Badge tone="blue">Primary</Badge>}</div>
                  {c.jobTitle && <div className="text-gray-500">{c.jobTitle}</div>}
                  <div className="text-gray-600">
                    {c.email && <a className="text-brand-600" href={`mailto:${c.email}`}>{c.email}</a>}
                    {c.email && c.phone && " · "}{c.phone}
                  </div>
                </div>
                {canWrite && (
                  <div className="flex gap-1">
                    <Button variant="ghost" onClick={() => setEditing(c.id)}>Edit</Button>
                    <Button variant="ghost" disabled={pending} aria-label={`Remove ${c.name}`} onClick={() => {
                      if (confirm(`Remove ${c.name} from this supplier's contacts?`)) start(async () => { await removeContactAction(supplierId, c.id); router.refresh(); });
                    }}>Remove</Button>
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
        {editing === "new" && <li className="px-4 py-3"><ContactForm supplierId={supplierId} onDone={done} /></li>}
      </ul>
    </Card>
  );
}
