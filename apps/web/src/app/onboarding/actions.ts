"use server";
import { redirect } from "next/navigation";
import { DomainError, registerOrganization } from "@qualiflow/domain";
import { getPool } from "@/lib/db";
import { requireUser, setActiveOrganization } from "@/lib/session";

export type OnboardingState = { error?: string };

export async function createOrganizationAction(_prev: OnboardingState, form: FormData): Promise<OnboardingState> {
  const user = await requireUser();
  let organizationId: string;
  try {
    const result = await registerOrganization(getPool(), user.id, {
      name: String(form.get("name") ?? ""),
      country: String(form.get("country") ?? ""),
      timezone: String(form.get("timezone") || "UTC"),
      locale: String(form.get("locale") || "en-US"),
    });
    organizationId = result.organizationId;
  } catch (err) {
    if (err instanceof DomainError) return { error: err.message };
    throw err;
  }
  await setActiveOrganization(organizationId);
  redirect("/app");
}
