import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/AuthShell";
import { SignUpForm } from "./SignUpForm";

export const metadata: Metadata = { title: "Start your free trial" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ email?: string; next?: string }> }) {
  const { email, next } = await searchParams;
  const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : "/onboarding";
  return (
    <AuthShell
      title="Start your free trial"
      subtitle="14 days free. No credit card needed."
      footer={<>Already have an account? <Link href={`/signin${next ? `?next=${encodeURIComponent(safeNext)}` : ""}`} className="text-brand-600">Sign in</Link></>}
    >
      <SignUpForm lockedEmail={email} next={safeNext} />
    </AuthShell>
  );
}
