/**
 * Transactional email templates. Plain, table-free HTML that renders in every client,
 * with a text alternative. All dynamic values are escaped.
 */
export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function layout(opts: { heading: string; paragraphs: string[]; button?: { label: string; url: string }; footer: string }) {
  const p = opts.paragraphs.map((t) => `<p style="margin:0 0 14px">${t}</p>`).join("");
  const button = opts.button
    ? `<p style="margin:22px 0"><a href="${escapeHtml(opts.button.url)}" style="background:#1f5fd1;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;display:inline-block">${escapeHtml(opts.button.label)}</a></p>
       <p style="margin:0 0 14px;font-size:12px;color:#6b7280">Or paste this link into your browser:<br><span style="word-break:break-all">${escapeHtml(opts.button.url)}</span></p>`
    : "";
  return `<!DOCTYPE html><html><body style="margin:0;background:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#111827;font-size:15px;line-height:1.5">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
<div style="font-weight:700;font-size:17px;color:#0b1b33;margin-bottom:20px">QualiFlow</div>
<div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;padding:28px">
<h1 style="font-size:20px;margin:0 0 16px;color:#0b1b33">${opts.heading}</h1>${p}${button}
</div>
<p style="font-size:12px;color:#6b7280;margin:16px 4px">${opts.footer}</p>
</div></body></html>`;
}

export function verifyEmail(p: { name: string; url: string }): RenderedEmail {
  const name = escapeHtml(p.name || "there");
  return {
    subject: "Confirm your email address for QualiFlow",
    html: layout({
      heading: "Confirm your email address",
      paragraphs: [`Hi ${name},`, "Please confirm your email address to finish setting up your QualiFlow account."],
      button: { label: "Confirm email address", url: p.url },
      footer: "If you didn't create a QualiFlow account, you can ignore this email.",
    }),
    text: `Hi ${p.name || "there"},\n\nConfirm your email address to finish setting up your QualiFlow account:\n${p.url}\n\nIf you didn't create a QualiFlow account, you can ignore this email.`,
  };
}

export function resetPassword(p: { name: string; url: string }): RenderedEmail {
  const name = escapeHtml(p.name || "there");
  return {
    subject: "Reset your QualiFlow password",
    html: layout({
      heading: "Reset your password",
      paragraphs: [`Hi ${name},`, "We received a request to reset your password. This link works once and expires in 1 hour."],
      button: { label: "Choose a new password", url: p.url },
      footer: "If you didn't ask to reset your password, you can ignore this email. Your password won't change.",
    }),
    text: `Hi ${p.name || "there"},\n\nReset your password (link expires in 1 hour):\n${p.url}\n\nIf you didn't ask for this, ignore this email.`,
  };
}

export function invitation(p: { inviterName: string; organizationName: string; roleNames: string[]; url: string; expiresInDays: number }): RenderedEmail {
  const inviter = escapeHtml(p.inviterName || "A colleague");
  const org = escapeHtml(p.organizationName);
  const roles = escapeHtml(p.roleNames.join(", "));
  return {
    subject: `${p.inviterName || "A colleague"} invited you to ${p.organizationName} on QualiFlow`,
    html: layout({
      heading: `Join ${org} on QualiFlow`,
      paragraphs: [
        `${inviter} invited you to join <b>${org}</b> as <b>${roles}</b>.`,
        "QualiFlow is where your team manages suppliers, quality incidents and corrective actions.",
      ],
      button: { label: "Accept invitation", url: p.url },
      footer: `This invitation expires in ${p.expiresInDays} days. If you weren't expecting it, you can ignore this email.`,
    }),
    text: `${p.inviterName || "A colleague"} invited you to join ${p.organizationName} on QualiFlow as ${p.roleNames.join(", ")}.\n\nAccept the invitation:\n${p.url}\n\nThis invitation expires in ${p.expiresInDays} days.`,
  };
}
