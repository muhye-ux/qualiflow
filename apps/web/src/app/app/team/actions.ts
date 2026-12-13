"use server";
import { revalidatePath } from "next/cache";
import {
  DomainError, INVITATION_TTL_DAYS, inviteMember, removeMember, revokeInvitation, setMemberRoles, type RoleKey,
} from "@qualiflow/domain";
import { invitation } from "@qualiflow/email";
import { getPool } from "@/lib/db";
import { emailSender } from "@/lib/email";
import { env } from "@/lib/env";
import { roleLabel } from "@/lib/roles";
import { requireActor } from "@/lib/session";

export type ActionResult = { ok?: string; error?: string };

function fail(err: unknown): ActionResult {
  if (err instanceof DomainError) return { error: err.message };
  console.error(err);
  return { error: "Something went wrong. Please try again." };
}

export async function inviteAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const actor = await requireActor();
  const roles = form.getAll("roles").map(String) as RoleKey[];
  try {
    const inv = await inviteMember(getPool(), actor, { email: String(form.get("email") ?? ""), roles });
    const url = `${env().APP_URL}/invite/${inv.token}`;
    const message = invitation({
      inviterName: inv.inviterName, organizationName: inv.organizationName,
      roleNames: roles.map(roleLabel), url, expiresInDays: INVITATION_TTL_DAYS,
    });
    await emailSender().send({ to: inv.email, ...message, idempotencyKey: `invitation-${inv.invitationId}`, tags: { type: "invitation" } });
    revalidatePath("/app/team");
    return { ok: `Invitation sent to ${inv.email}.` };
  } catch (err) {
    return fail(err);
  }
}

export async function revokeAction(invitationId: string): Promise<ActionResult> {
  const actor = await requireActor();
  try {
    await revokeInvitation(getPool(), actor, invitationId);
    revalidatePath("/app/team");
    return { ok: "Invitation withdrawn." };
  } catch (err) {
    return fail(err);
  }
}

export async function setRolesAction(membershipId: string, roles: RoleKey[]): Promise<ActionResult> {
  const actor = await requireActor();
  try {
    await setMemberRoles(getPool(), actor, membershipId, roles);
    revalidatePath("/app/team");
    return { ok: "Roles updated." };
  } catch (err) {
    return fail(err);
  }
}

export async function removeAction(membershipId: string): Promise<ActionResult> {
  const actor = await requireActor();
  try {
    await removeMember(getPool(), actor, membershipId);
    revalidatePath("/app/team");
    return { ok: "Member removed." };
  } catch (err) {
    return fail(err);
  }
}
