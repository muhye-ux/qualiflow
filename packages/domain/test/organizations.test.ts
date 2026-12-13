import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  DomainError, acceptInvitation, inviteMember, listMembers, listMyOrganizations, listPendingInvitations,
  previewInvitation, registerOrganization, removeMember, resolveActorContext, revokeInvitation, setMemberRoles,
  slugify, type ActorContext,
} from "../src";
import { createUser, pools } from "./helpers";

const { admin, app } = pools();
afterAll(async () => { await admin.end(); await app.end(); });

const company = { name: "Acme Cosmetics GmbH", country: "de", timezone: "Europe/Berlin", locale: "de-DE" };

describe("slugify", () => {
  it("makes URL-safe slugs", () => {
    expect(slugify("Müller & Söhne GmbH")).toBe("muller-sohne-gmbh");
    expect(slugify("  ---  ")).toBe("org");
  });
});

describe("organization registration (AC 1)", () => {
  it("creates the organization with the user as admin, a trial and an audit entry", async () => {
    const { userId } = await createUser(admin);
    const result = await registerOrganization(app, userId, company);
    expect(result.region).toBe("eu");
    expect(result.currency).toBe("EUR");

    const ctx = await resolveActorContext(app, userId);
    expect(ctx?.organizationId).toBe(result.organizationId);
    expect(ctx?.permissions.has("org.users.manage")).toBe(true);

    const { rows } = await admin.query(
      `select o.country, o.default_timezone, s.status, p.key as plan,
              (select count(*)::int from audit_logs a where a.organization_id = o.id and a.action = 'organization.registered') as audits
       from organizations o join subscriptions s on s.organization_id = o.id join subscription_plans p on p.id = s.plan_id
       where o.id = $1`, [result.organizationId]);
    expect(rows[0]).toEqual({ country: "DE", default_timezone: "Europe/Berlin", status: "trialing", plan: "growth", audits: 1 });
  });

  it("uses the US region and USD for US companies", async () => {
    const { userId } = await createUser(admin);
    const r = await registerOrganization(app, userId, { ...company, name: "Midwest Foods", country: "US", timezone: "America/Chicago" });
    expect(r).toMatchObject({ region: "us", currency: "USD" });
  });

  it("gives two companies with the same name different addresses", async () => {
    const a = await registerOrganization(app, (await createUser(admin)).userId, { ...company, name: "Same Name Ltd" });
    const b = await registerOrganization(app, (await createUser(admin)).userId, { ...company, name: "Same Name Ltd" });
    expect(a.slug).not.toBe(b.slug);
  });

  it("refuses users who have not verified their email", async () => {
    const { userId } = await createUser(admin, { verified: false });
    await expect(registerOrganization(app, userId, company)).rejects.toMatchObject({ code: "unauthenticated" });
  });

  it("validates input", async () => {
    const { userId } = await createUser(admin);
    await expect(registerOrganization(app, userId, { ...company, name: "x" })).rejects.toBeInstanceOf(DomainError);
    await expect(registerOrganization(app, userId, { ...company, timezone: "Mars/Olympus" })).rejects.toMatchObject({ code: "validation" });
  });
});

describe("team management (AC 2)", () => {
  let owner: ActorContext;
  let otherOrgOwner: ActorContext;

  beforeAll(async () => {
    const u = await createUser(admin, { name: "Lena Owner" });
    await registerOrganization(app, u.userId, { ...company, name: "Team Org" });
    owner = (await resolveActorContext(app, u.userId))!;
    const v = await createUser(admin);
    await registerOrganization(app, v.userId, { ...company, name: "Other Org" });
    otherOrgOwner = (await resolveActorContext(app, v.userId))!;
  });

  it("invites an employee who then joins with the invited role", async () => {
    const invitee = await createUser(admin, { verified: false, name: "Murat Officer" });
    const inv = await inviteMember(app, owner, { email: invitee.email.toUpperCase(), roles: ["quality_officer"] });
    expect(inv.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(inv.organizationName).toBe("Team Org");

    const preview = await previewInvitation(app, inv.token);
    expect(preview).toMatchObject({ state: "open", email: invitee.email, organizationName: "Team Org" });

    const orgId = await acceptInvitation(app, invitee.userId, inv.token);
    expect(orgId).toBe(owner.organizationId);
    const ctx = (await resolveActorContext(app, invitee.userId))!;
    expect(ctx.permissions.has("incident.create")).toBe(true);
    expect(ctx.permissions.has("org.users.manage")).toBe(false);
    expect(ctx.permissions.has("scar.review")).toBe(false);

    const verified = await admin.query(`select email_verified from users where id = $1`, [invitee.userId]);
    expect(verified.rows[0].email_verified).toBe(true);
    expect(await previewInvitation(app, inv.token)).toMatchObject({ state: "accepted" });
    await expect(acceptInvitation(app, invitee.userId, inv.token)).rejects.toMatchObject({ code: "conflict" });

    const members = await listMembers(app, owner);
    expect(members.find((m) => m.email === invitee.email)?.roles).toEqual(["quality_officer"]);
  });

  it("does not let someone else use an invitation sent to another address", async () => {
    const inv = await inviteMember(app, owner, { email: "intended@example.test", roles: ["procurement_manager"] });
    const stranger = await createUser(admin);
    await expect(acceptInvitation(app, stranger.userId, inv.token)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("rejects unknown, revoked and expired tokens", async () => {
    expect(await previewInvitation(app, "nonsense-token")).toEqual({ state: "not_found" });
    const invitee = await createUser(admin);
    const inv = await inviteMember(app, owner, { email: invitee.email, roles: ["quality_manager"] });
    const pending = await listPendingInvitations(app, owner);
    await revokeInvitation(app, owner, pending.find((p) => p.email === invitee.email)!.id);
    await expect(acceptInvitation(app, invitee.userId, inv.token)).rejects.toMatchObject({ code: "not_found" });

    const inv2 = await inviteMember(app, owner, { email: invitee.email, roles: ["quality_manager"] });
    await admin.query(`update invitations set expires_at = now() - interval '1 minute' where token_hash = digest($1, 'sha256')`, [inv2.token]);
    await expect(acceptInvitation(app, invitee.userId, inv2.token)).rejects.toMatchObject({ code: "conflict" });
  });

  it("only users with org.users.manage can invite, change roles or remove", async () => {
    const officer = await createUser(admin);
    const inv = await inviteMember(app, owner, { email: officer.email, roles: ["quality_officer"] });
    await acceptInvitation(app, officer.userId, inv.token);
    const officerCtx = (await resolveActorContext(app, officer.userId))!;
    await expect(inviteMember(app, officerCtx, { email: "x@example.test", roles: ["org_admin"] }))
      .rejects.toMatchObject({ code: "forbidden" });
    const members = await listMembers(app, officerCtx);
    const ownerMembership = members.find((m) => m.userId === owner.userId)!.membershipId;
    await expect(removeMember(app, officerCtx, ownerMembership)).rejects.toMatchObject({ code: "forbidden" });
    await expect(setMemberRoles(app, officerCtx, ownerMembership, ["quality_officer"])).rejects.toMatchObject({ code: "forbidden" });
  });

  it("always keeps at least one administrator", async () => {
    const members = await listMembers(app, owner);
    const self = members.find((m) => m.userId === owner.userId)!.membershipId;
    await expect(setMemberRoles(app, owner, self, ["quality_manager"])).rejects.toMatchObject({ code: "conflict" });
    await expect(removeMember(app, owner, self)).rejects.toMatchObject({ code: "conflict" });
  });

  it("changes roles and removes members, with audit entries", async () => {
    const qm = await createUser(admin);
    await acceptInvitation(app, qm.userId, (await inviteMember(app, owner, { email: qm.email, roles: ["quality_officer"] })).token);
    const membership = (await listMembers(app, owner)).find((m) => m.userId === qm.userId)!.membershipId;
    await setMemberRoles(app, owner, membership, ["quality_manager", "procurement_manager"]);
    expect((await resolveActorContext(app, qm.userId))!.permissions.has("scar.review")).toBe(true);
    await removeMember(app, owner, membership);
    expect(await resolveActorContext(app, qm.userId)).toBeNull();
    const { rows } = await admin.query(
      `select action from audit_logs where entity_id = $1 order by id`, [membership]);
    expect(rows.map((r) => r.action)).toEqual(["invitation.accepted", "member.roles_changed", "member.removed"]);
  });

  it("cannot see or change another organization's team (AC 13)", async () => {
    const otherMembers = await listMembers(app, otherOrgOwner);
    const foreign = otherMembers[0]!.membershipId;
    await expect(removeMember(app, owner, foreign)).rejects.toMatchObject({ code: "not_found" });
    await expect(setMemberRoles(app, owner, foreign, ["quality_officer"])).rejects.toMatchObject({ code: "not_found" });
    const pendingOther = await inviteMember(app, otherOrgOwner, { email: "other-invite@example.test", roles: ["quality_officer"] });
    await expect(revokeInvitation(app, owner, pendingOther.invitationId)).rejects.toMatchObject({ code: "not_found" });
    expect((await listMembers(app, owner)).some((m) => m.membershipId === foreign)).toBe(false);
  });

  it("enforces the plan's user limit when there is one (AC 14)", async () => {
    const u = await createUser(admin);
    const reg = await registerOrganization(app, u.userId, { ...company, name: "Starter Co" });
    await admin.query(`update subscriptions set plan_id = (select id from subscription_plans where key = 'starter') where organization_id = $1`, [reg.organizationId]);
    await admin.query(`update subscription_plans set limits = limits || '{"max_internal_users": 2}' where key = 'starter'`);
    try {
      const ctx = (await resolveActorContext(app, u.userId))!;
      await inviteMember(app, ctx, { email: "second@example.test", roles: ["quality_officer"] });
      await expect(inviteMember(app, ctx, { email: "third@example.test", roles: ["quality_officer"] }))
        .rejects.toMatchObject({ code: "limit_reached" });
    } finally {
      await admin.query(`update subscription_plans set limits = limits || '{"max_internal_users": null}' where key = 'starter'`);
    }
  });

  it("lists every organization a user belongs to", async () => {
    const u = await createUser(admin);
    await registerOrganization(app, u.userId, { ...company, name: "First Plant" });
    const inv = await inviteMember(app, owner, { email: u.email, roles: ["quality_manager"] });
    await acceptInvitation(app, u.userId, inv.token);
    const orgs = await listMyOrganizations(app, u.userId);
    expect(orgs.map((o) => o.name).sort()).toEqual(["First Plant", "Team Org"]);
    const ctx = await resolveActorContext(app, u.userId, owner.organizationId);
    expect(ctx?.organizationId).toBe(owner.organizationId);
  });

  it("blocks suspended organizations", async () => {
    const u = await createUser(admin);
    const reg = await registerOrganization(app, u.userId, { ...company, name: "Suspended Co" });
    await admin.query(`update organizations set status = 'suspended' where id = $1`, [reg.organizationId]);
    await expect(resolveActorContext(app, u.userId)).rejects.toMatchObject({ code: "forbidden" });
  });
});
