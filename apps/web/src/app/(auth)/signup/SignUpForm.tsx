"use client";
import { useState } from "react";
import { Alert, Button, Field, Input } from "@qualiflow/ui";
import { authClient } from "@/lib/auth-client";

export function SignUpForm({ lockedEmail, next }: { lockedEmail?: string; next: string }) {
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    const email = String(lockedEmail ?? form.get("email")).trim();
    const password = String(form.get("password"));
    if (password.length < 10) return setError("Use at least 10 characters for your password.");
    setPending(true);
    const { error } = await authClient.signUp.email({
      name: String(form.get("name")).trim(),
      email,
      password,
      callbackURL: next,
    });
    setPending(false);
    if (error) {
      setError(error.code === "USER_ALREADY_EXISTS" || error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
        ? "An account with this email already exists. Sign in instead."
        : error.message ?? "Something went wrong. Please try again.");
      return;
    }
    setSentTo(email);
  }

  if (sentTo) {
    return (
      <div className="space-y-3 text-sm">
        <Alert tone="green">Check your inbox</Alert>
        <p>We sent a confirmation link to <b>{sentTo}</b>. Open it to finish setting up your account.</p>
        <p className="text-gray-500">The link expires in 24 hours. If it doesn't arrive, check your spam folder.</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {error && <Alert>{error}</Alert>}
      <Field label="Full name" htmlFor="name" required>
        <Input id="name" name="name" autoComplete="name" required maxLength={120} />
      </Field>
      <Field label="Work email" htmlFor="email" required>
        <Input id="email" name="email" type="email" autoComplete="email" required
          defaultValue={lockedEmail} disabled={!!lockedEmail} />
      </Field>
      <Field label="Password" htmlFor="password" hint="At least 10 characters." required>
        <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} />
      </Field>
      <Button type="submit" variant="primary" className="w-full justify-center" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </Button>
      <p className="text-xs text-gray-500">By creating an account you agree to the Terms of Service and Privacy Policy.</p>
    </form>
  );
}
