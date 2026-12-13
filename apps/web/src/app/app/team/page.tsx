import type { Metadata } from "next";
import { listMembers, listPendingInvitations } from "@qualiflow/domain";
import { Card, CardHeader } from "@qualiflow/ui";
import { getPool } from "@/lib/db";
import { requireActor } from "@/lib/session";
import { InviteForm, MemberRow, PendingRow } from "./TeamClient";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const actor = await requireActor();
  const canManage = actor.permissions.has("org.users.manage");
  const [members, pending] = await Promise.all([
    listMembers(getPool(), actor),
    canManage ? listPendingInvitations(getPool(), actor) : Promise.resolve([]),
  ]);
  const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">Team</h1>
        <p className="text-sm text-gray-500">{members.length} {members.length === 1 ? "member" : "members"}</p>
      </div>
      {canManage && <InviteForm />}
      <Card>
        <CardHeader title="Members" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-medium text-gray-500">
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Roles</th>
                <th className="hidden px-4 py-2.5 sm:table-cell">Joined</th>
                {canManage && <th className="px-4 py-2.5"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <MemberRow key={m.membershipId} member={{ ...m, joined: m.joinedAt ? dateFmt.format(m.joinedAt) : "—" }}
                  canManage={canManage} isSelf={m.userId === actor.userId} />
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {canManage && pending.length > 0 && (
        <Card>
          <CardHeader title="Pending invitations" />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody>
                {pending.map((p) => (
                  <PendingRow key={p.id} invitation={{ id: p.id, email: p.email, roles: p.roles, expires: dateFmt.format(p.expiresAt) }} />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
