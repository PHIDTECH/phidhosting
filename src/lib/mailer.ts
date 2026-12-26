/**
 * PHIDHOSTING Mailer
 *
 * Sends transactional email via SMTP2GO REST API (preferred) or fallback SMTP.
 *
 * Environment variables:
 *   SMTP2GO_API_KEY    — SMTP2GO API key (preferred)
 *   SMTP_HOST          — Fallback SMTP host
 *   SMTP_PORT          — Fallback SMTP port (default 587)
 *   SMTP_SECURE        — "true" for port 465
 *   SMTP_USER          — SMTP auth username
 *   SMTP_PASSWORD      — SMTP auth password
 *   SMTP_FROM          — Sender (default: PHIDHOSTING <noreply@phidhosting.com>)
 */
import nodemailer from "nodemailer";
import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";

const SMTP2GO_URL = "https://api.smtp2go.com/v3/email/send";

interface MailConfig {
  smtp2goKey: string;
  sender: string;
  replyTo?: string;
  notifyEmail?: string;
}

async function getMailConfig(): Promise<MailConfig> {
  let smtp2goKey = process.env.SMTP2GO_API_KEY ?? "";
  let sender = process.env.SMTP_FROM || "PHIDHOSTING <noreply@phidhosting.com>";
  let replyTo: string | undefined;
  let notifyEmail: string | undefined;

  try {
    const rows = await prisma.systemSetting.findMany({
      where: { key: { in: ["smtp2go_api_key", "smtp_from", "smtp_reply_to", "notify_email"] } },
      select: { key: true, value: true },
    });
    for (const r of rows) {
      if (r.key === "smtp2go_api_key" && r.value) smtp2goKey = decryptSecret(r.value);
      if (r.key === "smtp_from" && r.value) sender = r.value;
      if (r.key === "smtp_reply_to" && r.value) replyTo = r.value;
      if (r.key === "notify_email" && r.value) notifyEmail = r.value;
    }
  } catch { /* fall back to env */ }

  return { smtp2goKey, sender, replyTo, notifyEmail };
}

export { getMailConfig };

export interface MailOptions {
  to: string;
  subject: string;
  html?: string;
  text?: string;
  replyTo?: string;
}

/**
 * Send email — tries SMTP2GO first, then nodemailer fallback.
 * Returns true on success, false if no transport configured.
 */
export async function sendMail(opts: MailOptions): Promise<boolean> {
  const cfg = await getMailConfig();
  if (cfg.smtp2goKey) {
    try {
      const res = await fetch(SMTP2GO_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: cfg.smtp2goKey,
          to: [opts.to],
          sender: cfg.sender,
          subject: opts.subject,
          html_body: opts.html,
          text_body: opts.text || stripHtml(opts.html ?? ""),
        }),
        signal: AbortSignal.timeout(10000),
      });
      const data = await res.json() as { data?: { succeeded?: number } };
      if (data?.data?.succeeded === 1) return true;
      console.error("[Mailer] SMTP2GO send failed:", data);
    } catch (err) {
      console.error("[Mailer] SMTP2GO error:", err);
    }
  }

  // Nodemailer fallback
  const host = process.env.SMTP_HOST;
  if (!host) return false;

  try {
    const transporter = nodemailer.createTransport({
      host,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === "true",
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
      connectionTimeout: 8000,
    });
    await transporter.sendMail({
      from: cfg.sender,
      to: opts.to,
      replyTo: opts.replyTo ?? cfg.replyTo,
      subject: opts.subject,
      html: opts.html,
      text: opts.text || stripHtml(opts.html ?? ""),
    });
    return true;
  } catch (err) {
    console.error("[Mailer] SMTP error:", err);
    return false;
  }
}

function stripHtml(html: string) {
  return html.replace(/<[^>]+>/g, " ").replace(/\s{2,}/g, " ").trim();
}

// ── Email Templates ──────────────────────────────────────────────────────────

function wrapTemplate(title: string, body: string) {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
  body{font-family:Arial,sans-serif;background:#f4f6f8;margin:0;padding:0}
  .wrap{max-width:600px;margin:40px auto;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)}
  .header{background:#1e3a5f;padding:28px 32px;text-align:center}
  .header h1{color:#f5a623;margin:0;font-size:22px;letter-spacing:.5px}
  .body{padding:32px}
  .body p{color:#374151;line-height:1.65;margin:0 0 16px}
  .btn{display:inline-block;background:#f5a623;color:#1e3a5f!important;padding:12px 28px;border-radius:6px;text-decoration:none;font-weight:700;margin:8px 0}
  .info-box{background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:16px;margin:16px 0}
  .info-box p{margin:4px 0;font-size:14px}
  .footer{background:#f4f6f8;padding:16px 32px;text-align:center;font-size:12px;color:#9ca3af}
</style>
</head>
<body>
<div class="wrap">
  <div class="header"><h1>PHIDHOSTING</h1></div>
  <div class="body">${body}</div>
  <div class="footer">
    <p>PHIDHOSTING.COM &mdash; Professional Web Hosting</p>
    <p>support@phidhosting.com &nbsp;|&nbsp; +255 744 741 874</p>
  </div>
</div>
</body>
</html>`;
}

export async function sendHostingActivationEmail(opts: {
  to: string;
  name: string;
  domain: string;
  cpanelUsername: string;
  serverHostname: string;
  packageName: string;
  expiryDate: string;
  isSandbox?: boolean;
}) {
  const body = `
<p>Hi ${opts.name || "there"},</p>
<p>Great news — your hosting account has been <strong>successfully activated</strong>!</p>
<div class="info-box">
  <p><strong>Domain:</strong> ${opts.domain}</p>
  <p><strong>Package:</strong> ${opts.packageName}</p>
  <p><strong>cPanel Username:</strong> ${opts.cpanelUsername}</p>
  ${opts.isSandbox ? "<p><em>Note: This is a sandbox/test environment.</em></p>" : `<p><strong>Server:</strong> ${opts.serverHostname}</p>`}
  <p><strong>Valid Until:</strong> ${opts.expiryDate}</p>
</div>
<p>You can access your hosting control panel (cPanel) from your PHIDHOSTING dashboard.</p>
<a href="https://phidhosting.com/dashboard/hosting" class="btn">Go to My Hosting</a>
<p>If you need assistance, our support team is available at <a href="mailto:support@phidhosting.com">support@phidhosting.com</a>.</p>
<p>Welcome aboard,<br>The PHIDHOSTING Team</p>
`;
  return sendMail({
    to: opts.to,
    subject: `Your hosting for ${opts.domain} is now active — PHIDHOSTING`,
    html: wrapTemplate("Hosting Activated", body),
  });
}

export async function sendRenewalReminderEmail(opts: {
  to: string;
  name: string;
  domain: string;
  daysLeft: number;
  expiryDate: string;
  renewalAmount: string;
  invoiceLink?: string;
}) {
  const body = `
<p>Hi ${opts.name || "there"},</p>
<p>Your hosting service for <strong>${opts.domain}</strong> is due for renewal in <strong>${opts.daysLeft} day${opts.daysLeft === 1 ? "" : "s"}</strong>.</p>
<div class="info-box">
  <p><strong>Domain:</strong> ${opts.domain}</p>
  <p><strong>Expiry Date:</strong> ${opts.expiryDate}</p>
  <p><strong>Renewal Amount:</strong> ${opts.renewalAmount}</p>
</div>
<p>To avoid any interruption to your website, please renew before the expiry date.</p>
${opts.invoiceLink ? `<a href="${opts.invoiceLink}" class="btn">View & Pay Invoice</a>` : `<a href="https://phidhosting.com/dashboard/invoices" class="btn">View Invoices</a>`}
<p>Need help? Contact us at <a href="mailto:support@phidhosting.com">support@phidhosting.com</a>.</p>
<p>Thank you,<br>The PHIDHOSTING Team</p>
`;
  return sendMail({
    to: opts.to,
    subject: `Renewal reminder: ${opts.domain} expires in ${opts.daysLeft} day${opts.daysLeft === 1 ? "" : "s"}`,
    html: wrapTemplate("Renewal Reminder", body),
  });
}

export async function sendSuspensionEmail(opts: {
  to: string;
  name: string;
  domain: string;
  reason: string;
  invoiceLink?: string;
}) {
  const body = `
<p>Hi ${opts.name || "there"},</p>
<p>Your hosting account for <strong>${opts.domain}</strong> has been <strong>suspended</strong>.</p>
<div class="info-box">
  <p><strong>Domain:</strong> ${opts.domain}</p>
  <p><strong>Reason:</strong> ${opts.reason}</p>
</div>
<p>To reactivate your hosting, please settle any outstanding invoices.</p>
<a href="${opts.invoiceLink ?? "https://phidhosting.com/dashboard/invoices"}" class="btn">Pay Invoice</a>
<p>If you believe this is an error, please contact our support team.</p>
<p>PHIDHOSTING Support<br><a href="mailto:support@phidhosting.com">support@phidhosting.com</a></p>
`;
  return sendMail({
    to: opts.to,
    subject: `Your hosting for ${opts.domain} has been suspended`,
    html: wrapTemplate("Account Suspended", body),
  });
}

export async function sendReactivationEmail(opts: {
  to: string;
  name: string;
  domain: string;
}) {
  const body = `
<p>Hi ${opts.name || "there"},</p>
<p>Your hosting account for <strong>${opts.domain}</strong> has been <strong>reactivated</strong>. Your website is live again!</p>
<a href="https://phidhosting.com/dashboard/hosting" class="btn">Open My Hosting</a>
<p>Thank you for staying with PHIDHOSTING.</p>
<p>The PHIDHOSTING Team</p>
`;
  return sendMail({
    to: opts.to,
    subject: `Hosting reactivated: ${opts.domain}`,
    html: wrapTemplate("Hosting Reactivated", body),
  });
}

export async function sendPaymentConfirmationEmail(opts: {
  to: string;
  name: string;
  invoiceNumber: string;
  amount: string;
  currency: string;
}) {
  const body = `
<p>Hi ${opts.name || "there"},</p>
<p>We have received your payment. Thank you!</p>
<div class="info-box">
  <p><strong>Invoice:</strong> ${opts.invoiceNumber}</p>
  <p><strong>Amount Paid:</strong> ${opts.currency} ${opts.amount}</p>
</div>
<a href="https://phidhosting.com/dashboard/invoices" class="btn">View Invoice</a>
<p>Thank you for choosing PHIDHOSTING.</p>
<p>The PHIDHOSTING Team</p>
`;
  return sendMail({
    to: opts.to,
    subject: `Payment confirmed: Invoice ${opts.invoiceNumber}`,
    html: wrapTemplate("Payment Confirmed", body),
  });
}

export async function sendProvisioningFailureEmail(opts: {
  to: string;        // admin email
  domain: string;
  error: string;
  jobId: string;
}) {
  const body = `
<p><strong>ALERT: Provisioning Failure</strong></p>
<div class="info-box">
  <p><strong>Domain:</strong> ${opts.domain}</p>
  <p><strong>Job ID:</strong> ${opts.jobId}</p>
  <p><strong>Error:</strong> ${opts.error}</p>
</div>
<p>Please log in to the admin panel to retry or investigate.</p>
<a href="https://phidhosting.com/admin/provisioning" class="btn">View Provisioning Jobs</a>
`;
  return sendMail({
    to: opts.to,
    subject: `[PHIDHOSTING] Provisioning failed for ${opts.domain}`,
    html: wrapTemplate("Provisioning Failure", body),
  });
}

/** @deprecated Use sendMail() directly */
export function getTransporter() { return null; }
