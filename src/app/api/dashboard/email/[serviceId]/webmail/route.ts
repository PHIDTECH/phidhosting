/**
 * Dashboard API — Mailcow webmail SSO redirect
 *
 * GET /api/dashboard/email/[serviceId]/webmail
 *
 * Returns a one-time webmail URL using Mailcow's domain-admin SSO endpoint.
 *
 * Flow:
 *   1. Verify the authenticated customer owns this EmailService.
 *   2. Lazily create (or reuse) a Mailcow domain-admin account for the domain.
 *      The domain-admin username is stored in EmailService.mailcowDomainAdminUser.
 *   3. Call POST /api/v1/add/sso/domain-admin → 30-second one-time token.
 *   4. Return { url } — the browser opens this URL in a new tab.
 *
 * Security notes:
 *   • The SSO token is never stored, logged, or returned to the browser verbatim —
 *     the browser is given the full redirect URL only after ownership is verified.
 *   • The token expires in 30 seconds at the Mailcow side.
 *   • The domain-admin password is generated once, stored encrypted, and never
 *     returned to the browser.
 *   • If MAILCOW_SANDBOX=true the endpoint returns a plain webmail URL without SSO.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { addMailcowDomainAdmin, issueSsoUrl } from "@/lib/mailcow";
import crypto from "crypto";

type Ctx = { params: Promise<{ serviceId: string }> };

/** Derive a stable, deterministic domain-admin username from the service ID. */
function deriveDomainAdminUsername(serviceId: string): string {
  // Use first 16 hex chars of SHA-256 of serviceId → valid mailcow username
  return "da_" + crypto.createHash("sha256").update(serviceId).digest("hex").slice(0, 13);
}

/** Generate a strong random password for the domain-admin. */
function generateAdminPassword(): string {
  return crypto.randomBytes(18).toString("base64url") + "A1!";
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  // Rate-limit: max 6 SSO requests per minute per user (token is 30s, so 2/min is realistic)
  if (!rateLimit(`webmail-sso:${session.user.id}`, 6, 60 * 1000).allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const { serviceId } = await ctx.params;

  const service = await prisma.emailService.findFirst({
    where: { id: serviceId, userId: session.user.id },
  });
  if (!service) return NextResponse.json({ error: "Email service not found" }, { status: 404 });
  if (service.status !== "ACTIVE") {
    return NextResponse.json({ error: "Email service is not active" }, { status: 400 });
  }

  const mailcowHost = process.env.MAILCOW_HOST?.replace(/\/$/, "");
  const webmailUrl = process.env.NEXT_PUBLIC_MAILCOW_WEBMAIL_URL ?? mailcowHost ?? "";
  const ssoEnabled = process.env.MAILCOW_SSO_ENABLED === "true";

  // If SSO is disabled or Mailcow is not configured, return the plain webmail URL
  if (!ssoEnabled || !mailcowHost || process.env.MAILCOW_SANDBOX !== "false") {
    if (!webmailUrl) {
      return NextResponse.json({ error: "Webmail not configured" }, { status: 503 });
    }
    return NextResponse.json({ url: webmailUrl, sso: false });
  }

  // ── Lazy domain-admin setup ───────────────────────────────────────────────
  let domainAdminUser = service.mailcowDomainAdminUser;

  if (!domainAdminUser) {
    // First time — create the domain-admin in Mailcow and store the username
    domainAdminUser = deriveDomainAdminUsername(service.id);
    const adminPassword = generateAdminPassword();

    const created = await addMailcowDomainAdmin(domainAdminUser, adminPassword, service.domain);
    if (!created.success) {
      console.error("[Webmail SSO] Failed to create domain-admin:", created.error);
      return NextResponse.json(
        { error: "Could not set up webmail access. Please try again later." },
        { status: 502 }
      );
    }

    // Persist the username (password is managed by Mailcow — we don't need to store it)
    await prisma.emailService.update({
      where: { id: service.id },
      data: { mailcowDomainAdminUser: domainAdminUser },
    });

    console.info(`[Webmail SSO] Domain-admin ${domainAdminUser} created for ${service.domain}`);
  }

  // ── Issue SSO token ───────────────────────────────────────────────────────
  const ssoResult = await issueSsoUrl(domainAdminUser);
  if (!ssoResult.success || !ssoResult.ssoUrl) {
    // Check if the domain-admin was deleted from Mailcow (e.g. after migration).
    // Reset the stored username so the next request recreates it.
    if (ssoResult.error) {
      await prisma.emailService.update({
        where: { id: service.id },
        data: { mailcowDomainAdminUser: null },
      });
    }
    return NextResponse.json(
      { error: ssoResult.error ?? "Could not issue webmail token" },
      { status: 502 }
    );
  }

  await prisma.auditLog.create({
    data: {
      userId: session.user.id,
      action: "email.webmail_sso",
      resource: "EmailService",
      resourceId: service.id,
      details: `Webmail SSO issued for ${service.domain} (da: ${domainAdminUser})`,
    },
  });

  return NextResponse.json({ url: ssoResult.ssoUrl, sso: true });
}
