import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { DomainError, resolveActorContext, type ActorContext } from "@qualiflow/domain";
import { auth } from "./auth";
import { getPool } from "./db";
import { env } from "./env";

export const ACTIVE_ORG_COOKIE = "qf_org";

export async function setActiveOrganization(organizationId: string) {
  (await cookies()).set(ACTIVE_ORG_COOKIE, organizationId, {
    httpOnly: true, sameSite: "lax", secure: env().APP_URL.startsWith("https://"), path: "/", maxAge: 60 * 60 * 24 * 365,
  });
}

/** The signed-in user, or null. Cached per request. */
export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

/** For pages that need a signed-in user but not an organization (onboarding, invitations). */
export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/signin");
  return session.user;
}

/**
 * For every page and action inside the app: signed-in, verified, member of an active organization.
 * Returns the server-side permission context used for every query.
 */
export const requireActor = cache(async (): Promise<ActorContext & { userName: string; userEmail: string }> => {
  const session = await getSession();
  if (!session) redirect("/signin");
  if (!session.user.emailVerified) redirect("/signin?unverified=1");
  const preferred = (await cookies()).get(ACTIVE_ORG_COOKIE)?.value;
  let ctx: ActorContext | null;
  try {
    ctx = await resolveActorContext(getPool(), session.user.id, preferred, crypto.randomUUID());
  } catch (err) {
    if (err instanceof DomainError && err.code === "forbidden") redirect("/suspended");
    throw err;
  }
  if (!ctx) redirect("/onboarding");
  return { ...ctx, userName: session.user.name, userEmail: session.user.email };
});
