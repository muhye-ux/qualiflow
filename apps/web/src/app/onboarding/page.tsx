import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { listMyOrganizations } from "@qualiflow/domain";
import { AuthShell } from "@/components/AuthShell";
import { countryOptions } from "@/lib/countries";
import { getPool } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { OnboardingForm } from "./OnboardingForm";

export const metadata: Metadata = { title: "Set up your company" };

export default async function OnboardingPage() {
  const user = await requireUser();
  if (!user.emailVerified) redirect("/signin?unverified=1");
  const orgs = await listMyOrganizations(getPool(), user.id);
  if (orgs.length) redirect("/app");
  return (
    <AuthShell title="Set up your company" subtitle={`Welcome, ${user.name}. Tell us about your company to start your trial.`}>
      <OnboardingForm countries={countryOptions()} />
    </AuthShell>
  );
}
