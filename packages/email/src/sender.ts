import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import nodemailer from "nodemailer";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Stable key so a retried job never sends the same email twice (passed to Resend). */
  idempotencyKey?: string;
  tags?: Record<string, string>;
}

export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

export type EmailTransport = "resend" | "smtp" | "file" | "console";

export interface EmailConfig {
  transport: EmailTransport;
  from: string;
  resendApiKey?: string;
  smtpUrl?: string;
  fileDir?: string;
}

class ResendSender implements EmailSender {
  constructor(private apiKey: string, private from: string) {}
  async send(m: EmailMessage) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        ...(m.idempotencyKey ? { "Idempotency-Key": m.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: this.from, to: [m.to], subject: m.subject, html: m.html, text: m.text,
        tags: m.tags ? Object.entries(m.tags).map(([name, value]) => ({ name, value })) : undefined,
      }),
    });
    if (!res.ok) throw new Error(`Resend rejected email (${res.status}): ${(await res.text()).slice(0, 300)}`);
  }
}

class SmtpSender implements EmailSender {
  private transport: nodemailer.Transporter;
  constructor(url: string, private from: string) {
    this.transport = nodemailer.createTransport(url);
  }
  async send(m: EmailMessage) {
    await this.transport.sendMail({ from: this.from, to: m.to, subject: m.subject, html: m.html, text: m.text });
  }
}

/** Writes each email as JSON. Used by end-to-end tests to read links out of emails. */
class FileSender implements EmailSender {
  constructor(private dir: string, private from: string) {}
  async send(m: EmailMessage) {
    await mkdir(this.dir, { recursive: true });
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`;
    await writeFile(join(this.dir, name), JSON.stringify({ from: this.from, ...m }, null, 2));
  }
}

class ConsoleSender implements EmailSender {
  async send(m: EmailMessage) {
    console.info(`[email] to=${m.to} subject="${m.subject}"\n${m.text}\n`);
  }
}

export function createEmailSender(config: EmailConfig): EmailSender {
  switch (config.transport) {
    case "resend":
      if (!config.resendApiKey) throw new Error("RESEND_API_KEY is required for EMAIL_TRANSPORT=resend");
      return new ResendSender(config.resendApiKey, config.from);
    case "smtp":
      return new SmtpSender(config.smtpUrl ?? "smtp://localhost:1025", config.from);
    case "file":
      if (!config.fileDir) throw new Error("EMAIL_FILE_DIR is required for EMAIL_TRANSPORT=file");
      return new FileSender(config.fileDir, config.from);
    case "console":
      return new ConsoleSender();
  }
}
