import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/AuthShell";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string; unverified?: string }> }) {
  const { next, reset, unverified } = await searchParams;
  const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : "/app";
  return (
    <AuthShell
      title="Sign in to QualiFlow"
      footer={<>New to QualiFlow? <Link href="/signup" className="text-brand-600">Start a free trial</Link></>}
    >
      <SignInForm next={safeNext} notice={reset ? "Your password was changed. Sign in with your new password." : unverified ? "Please confirm your email address first." : undefined} />
    </AuthShell>
  );
}
