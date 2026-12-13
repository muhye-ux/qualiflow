import type { ReactNode } from "react";
import { withTenant } from "@qualiflow/db";
import { AppShell } from "@/components/AppShell";
import { getPool } from "@/lib/db";
import { requireActor } from "@/lib/session";

const ROLE_LABEL: Record<string, string> = {
  org_admin: "Administrator", quality_manager: "Quality Manager",
  quality_officer: "Quality Officer", procurement_manager: "Procurement Manager",
};

export default async function AppLayout({ children }: { children: ReactNode }) {
  const actor = await requireActor();
  const { orgName, roles } = await withTenant(getPool(), actor, async (c) => {
    const org = await c.query<{ name: string }>(`select name from organizations where id = $1`, [actor.organizationId]);
    const r = await c.query<{ key: string }>(
      `select r.key from organization_users ou join user_roles ur on ur.organization_user_id = ou.id
       join roles r on r.id = ur.role_id where ou.organization_id = $1 and ou.user_id = $2 order by r.key`,
      [actor.organizationId, actor.userId]);
    return { orgName: org.rows[0]?.name ?? "", roles: r.rows.map((x) => x.key) };
  });
  return (
    <AppShell orgName={orgName} userName={actor.userName || actor.userEmail}
      userRole={roles.map((r) => ROLE_LABEL[r] ?? r).join(", ")}>
      {children}
    </AppShell>
  );
}
