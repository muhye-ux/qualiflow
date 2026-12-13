"use client";
import { useState, useTransition } from "react";
import { Alert, Button } from "@qualiflow/ui";
import { acceptInvitationAction } from "./actions";

export function AcceptButton({ token }: { token: string }) {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      {error && <Alert>{error}</Alert>}
      <Button variant="primary" className="w-full justify-center" disabled={pending}
        onClick={() => start(async () => { const r = await acceptInvitationAction(token); if (r?.error) setError(r.error); })}>
        {pending ? "Joining…" : "Accept invitation"}
      </Button>
    </div>
  );
}
