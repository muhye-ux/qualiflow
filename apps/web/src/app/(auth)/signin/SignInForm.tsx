"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Field, Input } from "@qualiflow/ui";
import { authClient } from "@/lib/auth-client";

export function SignInForm({ next, notice }: { next: string; notice?: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setUnverified(false);
    const form = new FormData(e.currentTarget);
    setPending(true);
    const { error } = await authClient.signIn.email({
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
      callbackURL: next,
    });
    setPending(false);
    if (error) {
      if (error.code === "EMAIL_NOT_VERIFIED") {
        setUnverified(true);
        return;
      }
      setError(error.status === 429 ? "Too many attempts. Wait a minute and try again." : "Incorrect email or password.");
      return;
    }
    router.push(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {notice && <Alert tone="blue">{notice}</Alert>}
      {error && <Alert>{error}</Alert>}
      {unverified && <Alert tone="amber">Your email isn't confirmed yet. We've sent you a new confirmation link.</Alert>}
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <div className="flex items-center justify-between">
        <Link href="/forgot-password" className="text-sm text-brand-600">Forgot password?</Link>
        <Button type="submit" variant="primary" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
      </div>
    </form>
  );
}
