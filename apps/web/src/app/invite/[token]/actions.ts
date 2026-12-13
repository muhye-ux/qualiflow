"use server";
import { redirect } from "next/navigation";
import { DomainError, acceptInvitation } from "@qualiflow/domain";
import { getPool } from "@/lib/db";
import { requireUser, setActiveOrganization } from "@/lib/session";

export async function acceptInvitationAction(token: string): Promise<{ error?: string }> {
  const user = await requireUser();
  let orgId: string;
  try {
    orgId = await acceptInvitation(getPool(), user.id, token);
  } catch (err) {
    if (err instanceof DomainError) return { error: err.message };
    throw err;
  }
  await setActiveOrganization(orgId);
  redirect("/app");
}
