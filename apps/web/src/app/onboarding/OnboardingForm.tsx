"use client";
import { useActionState, useEffect, useState } from "react";
import { Alert, Button, Field, Input, Select } from "@qualiflow/ui";
import { createOrganizationAction, type OnboardingState } from "./actions";

export function OnboardingForm({ countries }: { countries: { code: string; name: string }[] }) {
  const [state, action, pending] = useActionState<OnboardingState, FormData>(createOrganizationAction, {});
  const [tz, setTz] = useState("UTC");
  const [locale, setLocale] = useState("en-US");
  useEffect(() => {
    setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    const l = navigator.language;
    setLocale(/^[a-z]{2}-[A-Z]{2}$/.test(l) ? l : "en-US");
  }, []);

  return (
    <form action={action} className="space-y-4">
      {state.error && <Alert>{state.error}</Alert>}
      <Field label="Company name" htmlFor="name" required>
        <Input id="name" name="name" required minLength={2} maxLength={200} autoComplete="organization" />
      </Field>
      <Field label="Country" htmlFor="country" required hint="Your data is stored in the EU, or in the US for North American companies.">
        <Select id="country" name="country" required defaultValue="">
          <option value="" disabled>Choose a country</option>
          {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </Select>
      </Field>
      <Field label="Time zone" htmlFor="timezone" hint="Used for deadlines and reminders. You can change it later.">
        <Input id="timezone" name="timezone" value={tz} onChange={(e) => setTz(e.target.value)} />
      </Field>
      <input type="hidden" name="locale" value={locale} />
      <Button type="submit" variant="primary" className="w-full justify-center" disabled={pending}>
        {pending ? "Setting up…" : "Start free trial"}
      </Button>
    </form>
  );
}
