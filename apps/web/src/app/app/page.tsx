import type { Metadata } from "next";
import Link from "next/link";
import { withTenant } from "@qualiflow/db";
import { supplierUsage } from "@qualiflow/domain";
import { Badge, Card, CardBody, CardHeader } from "@qualiflow/ui";
import { getPool } from "@/lib/db";
import { requireActor } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const actor = await requireActor();
  const data = await withTenant(getPool(), actor, async (c) => {
    const { rows } = await c.query(
      `select o.name, o.default_timezone, s.status, s.trial_ends_at, p.name as plan,
              (select count(*)::int from organization_users where organization_id = o.id and status = 'active') as members,
              (select count(*)::int from invitations where organization_id = o.id and accepted_at is null
                 and revoked_at is null and expires_at > now()) as pending
       from organizations o
       left join subscriptions s on s.organization_id = o.id
       left join subscription_plans p on p.id = s.plan_id
       where o.id = $1`, [actor.organizationId]);
    return rows[0];
  });
  const suppliers = await supplierUsage(getPool(), actor);
  const trialDays = data.trial_ends_at
    ? Math.max(0, Math.ceil((new Date(data.trial_ends_at).getTime() - Date.now()) / 86_400_000))
    : null;
  const canManageTeam = actor.permissions.has("org.users.manage");
  const canWriteSuppliers = actor.permissions.has("supplier.write");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Welcome, {actor.userName.split(" ")[0] || "there"}</h1>
          <p className="text-sm text-gray-500">{data.name} · {data.default_timezone}</p>
        </div>
        {data.status === "trialing" && trialDays !== null && (
          <Badge tone="blue">{data.plan} trial · {trialDays} {trialDays === 1 ? "day" : "days"} left</Badge>
        )}
      </div>

      <Card>
        <CardHeader title="Get started" />
        <CardBody>
          <ol className="space-y-3 text-sm">
            <li className="flex items-center gap-3">
              <span className="grid size-6 place-items-center rounded-full bg-success-50 text-xs font-bold text-success-600">✓</span>
              Create your company account
            </li>
            <li className="flex items-center gap-3">
              <span className={`grid size-6 place-items-center rounded-full text-xs font-bold ${data.members > 1 ? "bg-success-50 text-success-600" : "bg-gray-100 text-gray-500"}`}>
                {data.members > 1 ? "✓" : "2"}
              </span>
              <span className="flex-1">
                Invite your team
                <span className="ml-2 text-gray-500">
                  {data.members} {data.members === 1 ? "member" : "members"}{data.pending ? `, ${data.pending} invited` : ""}
                </span>
              </span>
              {canManageTeam && <Link href="/app/team" className="text-brand-600">Invite</Link>}
            </li>
            <li className="flex items-center gap-3">
              <span className={`grid size-6 place-items-center rounded-full text-xs font-bold ${suppliers.used > 0 ? "bg-success-50 text-success-600" : "bg-gray-100 text-gray-500"}`}>
                {suppliers.used > 0 ? "✓" : "3"}
              </span>
              <span className="flex-1">
                Add your suppliers
                <span className="ml-2 text-gray-500">
                  {suppliers.used} {suppliers.used === 1 ? "supplier" : "suppliers"}{suppliers.limit !== null ? ` of ${suppliers.limit}` : ""}
                </span>
              </span>
              <Link href={suppliers.used > 0 ? "/app/suppliers" : canWriteSuppliers ? "/app/suppliers/import" : "/app/suppliers"} className="text-brand-600">
                {suppliers.used > 0 || !canWriteSuppliers ? "View" : "Add or import"}
              </Link>
            </li>
            <li className="flex items-center gap-3 text-gray-500">
              <span className="grid size-6 place-items-center rounded-full bg-gray-100 text-xs font-bold">4</span>
              Register a quality incident and issue a SCAR <Badge>Coming soon</Badge>
            </li>
          </ol>
        </CardBody>
      </Card>
      <p className="text-sm text-gray-500">Quality indicators will appear here once incidents and SCARs are recorded.</p>
    </div>
  );
}
