import { createEmailSender, type EmailSender } from "@qualiflow/email";
import { env } from "./env";

let sender: EmailSender | undefined;
export function emailSender(): EmailSender {
  const e = env();
  sender ??= createEmailSender({
    transport: e.EMAIL_TRANSPORT,
    from: e.EMAIL_FROM,
    resendApiKey: e.RESEND_API_KEY,
    smtpUrl: e.SMTP_DEV_URL,
    fileDir: e.EMAIL_FILE_DIR,
  });
  return sender;
}
