"use client";
import { useActionState, useState, useTransition } from "react";
import type { RoleKey } from "@qualiflow/domain";
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Input } from "@qualiflow/ui";
import { ROLE_OPTIONS, roleLabel } from "@/lib/roles";
import { inviteAction, removeAction, revokeAction, setRolesAction, type ActionResult } from "./actions";

function RoleCheckboxes({ name, defaultValue }: { name: string; defaultValue: RoleKey[] }) {
  return (
    <fieldset className="grid gap-2 sm:grid-cols-2">
      <legend className="sr-only">Roles</legend>
      {ROLE_OPTIONS.map((r) => (
        <label key={r.key} className="flex cursor-pointer items-start gap-2 rounded-lg border border-gray-200 p-2.5 text-sm has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50">
          <input type="checkbox" name={name} value={r.key} defaultChecked={defaultValue.includes(r.key)} className="mt-0.5" />
          <span><span className="font-medium">{r.label}</span><span className="block text-xs text-gray-500">{r.description}</span></span>
        </label>
      ))}
    </fieldset>
  );
}

export function InviteForm() {
  const [state, action, pending] = useActionState<ActionResult, FormData>(inviteAction, {});
  const [formKey, setFormKey] = useState(0);
  return (
    <Card>
      <CardHeader title="Invite a colleague" />
      <CardBody>
        <form key={formKey} action={async (fd) => { await action(fd); setFormKey((k) => k + 1); }} className="space-y-4">
          {state.error && <Alert>{state.error}</Alert>}
          {state.ok && <Alert tone="green">{state.ok}</Alert>}
          <Field label="Work email" htmlFor="invite-email" required>
            <Input id="invite-email" name="email" type="email" required className="sm:max-w-sm" />
          </Field>
          <div>
            <div className="mb-1.5 text-[13px] font-medium text-gray-700">Role <span className="text-danger-600">*</span></div>
            <RoleCheckboxes name="roles" defaultValue={["quality_officer"]} />
          </div>
          <Button type="submit" variant="primary" disabled={pending}>{pending ? "Sending…" : "Send invitation"}</Button>
        </form>
      </CardBody>
    </Card>
  );
}

type MemberView = { membershipId: string; name: string; email: string; roles: RoleKey[]; joined: string };

export function MemberRow({ member, canManage, isSelf }: { member: MemberView; canManage: boolean; isSelf: boolean }) {
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState<ActionResult>({});
  const [pending, start] = useTransition();

  return (
    <>
      <tr className="border-b border-gray-100 align-middle last:border-0">
        <td className="px-4 py-3">
          <div className="font-medium">{member.name || member.email}{isSelf && <span className="ml-1.5 text-xs text-gray-500">(you)</span>}</div>
          <div className="text-xs text-gray-500">{member.email}</div>
        </td>
        <td className="px-4 py-3"><div className="flex flex-wrap gap-1">{member.roles.map((r) => <Badge key={r} tone={r === "org_admin" ? "violet" : "blue"}>{roleLabel(r)}</Badge>)}</div></td>
        <td className="hidden px-4 py-3 text-gray-500 sm:table-cell">{member.joined}</td>
        {canManage && (
          <td className="px-4 py-3 text-right whitespace-nowrap">
            <Button variant="ghost" onClick={() => setEditing((v) => !v)}>{editing ? "Close" : "Edit"}</Button>
          </td>
        )}
      </tr>
      {editing && (
        <tr className="border-b border-gray-100 bg-gray-50">
          <td colSpan={4} className="px-4 py-4">
            <form
              className="space-y-3"
              action={(fd) => start(async () => {
                const r = await setRolesAction(member.membershipId, fd.getAll("roles").map(String) as RoleKey[]);
                setMsg(r);
                if (r.ok) setEditing(false);
              })}
            >
              {msg.error && <Alert>{msg.error}</Alert>}
              <RoleCheckboxes name="roles" defaultValue={member.roles} />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="primary" disabled={pending}>Save roles</Button>
                {!isSelf && (
                  <Button variant="danger" disabled={pending} onClick={() => {
                    if (!confirm(`Remove ${member.name || member.email} from the organization?`)) return;
                    start(async () => setMsg(await removeAction(member.membershipId)));
                  }}>Remove from organization</Button>
                )}
              </div>
            </form>
          </td>
        </tr>
      )}
    </>
  );
}

export function PendingRow({ invitation }: { invitation: { id: string; email: string; roles: RoleKey[]; expires: string } }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <tr className="border-b border-gray-100 last:border-0">
      <td className="px-4 py-3">
        <div className="font-medium">{invitation.email}</div>
        <div className="text-xs text-gray-500">{invitation.roles.map(roleLabel).join(", ")} · expires {invitation.expires}</div>
        {error && <div className="text-xs text-danger-600">{error}</div>}
      </td>
      <td className="px-4 py-3 text-right">
        <Button variant="ghost" disabled={pending} onClick={() => start(async () => { const r = await revokeAction(invitation.id); if (r.error) setError(r.error); })}>
          Withdraw
        </Button>
      </td>
    </tr>
  );
}
