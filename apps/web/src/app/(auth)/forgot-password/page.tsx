"use client";
import Link from "next/link";
import { useState } from "react";
import { Alert, Button, Field, Input } from "@qualiflow/ui";
import { AuthShell } from "@/components/AuthShell";
import { authClient } from "@/lib/auth-client";

export default function ForgotPasswordPage() {
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
    setPending(false);
    // Same message whether or not the account exists, so emails can't be probed.
    setDone(true);
  }

  return (
    <AuthShell title="Reset your password" footer={<Link href="/signin" className="text-brand-600">Back to sign in</Link>}>
      {done ? (
        <Alert tone="green">If an account exists for that address, we've emailed a link to reset the password.</Alert>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Email" htmlFor="email">
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </Field>
          <Button type="submit" variant="primary" className="w-full justify-center" disabled={pending}>Send reset link</Button>
        </form>
      )}
    </AuthShell>
  );
}
