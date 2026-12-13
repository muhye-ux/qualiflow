import type { Metadata } from "next";
import Link from "next/link";
import { previewInvitation } from "@qualiflow/domain";
import { Alert, Button } from "@qualiflow/ui";
import { AuthShell } from "@/components/AuthShell";
import { getPool } from "@/lib/db";
import { getSession } from "@/lib/session";
import { AcceptButton } from "./AcceptButton";

export const metadata: Metadata = { title: "Invitation" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const preview = await previewInvitation(getPool(), token);
  const here = `/invite/${encodeURIComponent(token)}`;

  if (preview.state !== "open") {
    const message = {
      not_found: "This invitation link isn't valid.",
      revoked: "This invitation was withdrawn.",
      expired: "This invitation has expired.",
      accepted: "This invitation has already been used.",
    }[preview.state];
    return (
      <AuthShell title="Invitation unavailable">
        <Alert tone="amber">{message}</Alert>
        <p className="mt-4 text-sm text-gray-600">Ask your administrator to send a new invitation.</p>
        {preview.state === "accepted" && <p className="mt-2 text-sm"><Link className="text-brand-600" href="/signin">Sign in</Link></p>}
      </AuthShell>
    );
  }

  const session = await getSession();
  const title = `Join ${preview.organizationName}`;
  if (!session) {
    return (
      <AuthShell title={title} subtitle={<>This invitation is for <b>{preview.email}</b>.</>}>
        <div className="flex flex-col gap-2">
          <Link href={`/signup?email=${encodeURIComponent(preview.email)}&next=${encodeURIComponent(here)}`}>
            <Button variant="primary" className="w-full justify-center">Create your account</Button>
          </Link>
          <Link href={`/signin?next=${encodeURIComponent(here)}`}>
            <Button className="w-full justify-center">I already have an account</Button>
          </Link>
        </div>
      </AuthShell>
    );
  }

  if (session.user.email.toLowerCase() !== preview.email.toLowerCase()) {
    return (
      <AuthShell title={title}>
        <Alert tone="amber">
          This invitation was sent to <b>{preview.email}</b>, but you're signed in as <b>{session.user.email}</b>.
          Sign out and sign in with the invited address.
        </Alert>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={title} subtitle={`You've been invited to join ${preview.organizationName} on QualiFlow.`}>
      <AcceptButton token={token} />
    </AuthShell>
  );
}
