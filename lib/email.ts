import nodemailer from "nodemailer";
import { SITE_ORIGIN } from "@/lib/site";

type MailTransporter = ReturnType<typeof nodemailer.createTransport>;
let transporter: MailTransporter | null = null;

function getMailConfig(): {
  transporter: MailTransporter;
  from: string;
  to: string;
  domain: string;
} | null {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS, NOTIFICATION_EMAIL } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !NOTIFICATION_EMAIL) return null;
  const portText = process.env.SMTP_PORT || "465";
  if (!/^\d{1,5}$/.test(portText)) return null;
  const port = Number(portText);
  if (port < 1 || port > 65535) return null;
  const secureSetting = process.env.SMTP_SECURE;
  if (secureSetting && secureSetting !== "true" && secureSetting !== "false") return null;
  const secure = secureSetting ? secureSetting === "true" : port === 465;
  if ((port === 465 && !secure) || (port === 587 && secure)) return null;

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port,
      secure,
      requireTLS: !secure || port === 587,
      tls: { rejectUnauthorized: true },
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
  }
  return {
    transporter,
    from: process.env.SMTP_FROM || SMTP_USER,
    to: NOTIFICATION_EMAIL,
    domain: new URL(SITE_ORIGIN).hostname,
  };
}

export async function notifyContactSubmission(details: {
  name: string;
  email: string;
  message: string;
  referrer: string | null;
  conversationId: string | null;
  submissionId: number | string;
}): Promise<NotificationResult> {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS || !process.env.NOTIFICATION_EMAIL) {
    return { status: "disabled" };
  }
  const mail = getMailConfig();
  if (!mail) return { status: "failed", errorCode: "configuration_invalid" };

  const time = new Date().toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });

  const rowStyle = 'style="padding:8px 12px;border-bottom:1px solid #f0f0f0"';
  const labelStyle =
    'style="padding:8px 12px;border-bottom:1px solid #f0f0f0;color:#888;white-space:nowrap;vertical-align:top"';

  try {
    await mail.transporter.sendMail({
      from: mail.from,
      to: mail.to,
      replyTo: details.email,
      messageId: `<contact-${String(details.submissionId)}@${mail.domain}>`,
      subject: `📩 New contact from ${details.name}`,
      html: `
        <div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;background:#fff">
          <div style="background:#fd4d5f;padding:16px 24px;border-radius:8px 8px 0 0">
            <h2 style="margin:0;color:#fff;font-size:18px">New Contact Submission</h2>
            <p style="margin:4px 0 0;color:rgba(255,255,255,0.85);font-size:13px">${escapeHtml(time)} IST</p>
          </div>
          <div style="padding:0;border:1px solid #eee;border-top:none;border-radius:0 0 8px 8px">
            <table style="width:100%;border-collapse:collapse;font-size:14px">
              <tr><td ${labelStyle}>Name</td><td ${rowStyle}><strong>${escapeHtml(details.name)}</strong></td></tr>
              <tr><td ${labelStyle}>Email</td><td ${rowStyle}><a href="mailto:${escapeHtml(details.email)}" style="color:#fd4d5f">${escapeHtml(details.email)}</a></td></tr>
              <tr><td ${labelStyle}>Message</td><td ${rowStyle} style="padding:8px 12px;border-bottom:1px solid #f0f0f0;white-space:pre-wrap">${escapeHtml(details.message)}</td></tr>
              ${details.referrer ? `<tr><td ${labelStyle}>Referrer</td><td ${rowStyle}>${escapeHtml(details.referrer)}</td></tr>` : ""}
              ${details.conversationId ? `<tr><td ${labelStyle}>Conversation</td><td ${rowStyle}><code style="background:#f5f5f5;padding:2px 6px;border-radius:3px;font-size:12px">${escapeHtml(details.conversationId)}</code></td></tr>` : ""}
            </table>
          </div>
          <p style="text-align:center;font-size:11px;color:#bbb;margin:12px 0 0">Submission #${escapeHtml(String(details.submissionId))} · <a href="${escapeHtml(SITE_ORIGIN)}">${escapeHtml(mail.domain)}</a></p>
        </div>
      `,
    });
    return { status: "accepted" };
  } catch (error) {
    return { status: "failed", errorCode: getMailErrorCode(error) };
  }
}

export type NotificationResult = {
  status: "accepted" | "disabled" | "failed";
  errorCode?: string;
};

function getMailErrorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,32}$/.test(code)
    ? code
    : "send_failed";
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
