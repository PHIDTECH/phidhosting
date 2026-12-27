/**
 * Mailcow email server integration
 * Docs: https://demo.mailcow.email/api/
 *
 * Required .env variables:
 *   MAILCOW_HOST      — e.g. https://mail.phidhosting.com
 *   MAILCOW_API_KEY   — Mailcow admin API key (Configuration » Access » API)
 *   MAILCOW_SANDBOX   — "true" to simulate provisioning locally, "false" for production
 *
 * Credentials resolution order (when serverId is passed):
 *   1. MailServer DB record — apiUrl/hostname + API key encrypted in notes ("enc:…")
 *   2. .env fallback
 */

import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";

export interface MailcowResult {
  success: boolean;
  sandbox?: boolean;
  error?: string;
  raw?: unknown;
}

export interface CreateMailboxParams {
  localPart: string;
  domain: string;
  displayName: string;
  password: string;
  quotaMB?: number;
}

export interface MailcowMailbox {
  username: string;    // full email
  local_part: string;
  domain: string;
  name: string;
  quota: number;       // bytes
  quota_used: number;  // bytes
  active: number;      // 1 | 0
  messages: number;
}

export interface MailcowAlias {
  id: number;
  address: string;
  goto: string;
  active: number;
}

export interface MailcowDomain {
  domain_name: string;
  active: number;
  mboxes_total?: number;
  mboxes_in_domain?: number;
  mboxes_left?: number;
  aliases_in_domain?: number;
  quota_used_in_domain?: number;
  bytes_total?: number;
}

async function getConfig(serverId?: string) {
  if (serverId) {
    try {
      const srv = await prisma.mailServer.findUnique({ where: { id: serverId } });
      if (srv) {
        const host = (srv.apiUrl || `https://${srv.hostname}`).replace(/\/$/, "");
        let apiKey = "";
        if (srv.notes?.startsWith("enc:")) {
          try { apiKey = decryptSecret(srv.notes.slice(4)); } catch { /* bad key */ }
        }
        if (host && apiKey) return { host, apiKey, sandbox: srv.isSandbox };
      }
    } catch (err) {
      console.error("[Mailcow] failed to load server config:", err);
    }
  }
  const host = process.env.MAILCOW_HOST?.replace(/\/$/, "");
  const apiKey = process.env.MAILCOW_API_KEY;
  const sandbox = process.env.MAILCOW_SANDBOX !== "false" || !host || !apiKey;
  return { host, apiKey, sandbox };
}

interface MailcowLogEntry {
  type?: string;
  msg?: string | string[];
}

async function mailcowCall<T = unknown>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
  serverId?: string
): Promise<{ ok: boolean; data?: T; error?: string; raw?: unknown }> {
  const { host, apiKey } = await getConfig(serverId);

  try {
    const res = await fetch(`${host}/api/v1/${path}`, {
      signal: AbortSignal.timeout(15000),
      method,
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": apiKey!,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    const data = (await res.json().catch(() => null)) as T | MailcowLogEntry[] | null;

    // Mailcow mutating endpoints return an array of log entries
    if (Array.isArray(data)) {
      const failed = (data as MailcowLogEntry[]).find(
        (e) => e.type === "danger" || e.type === "error"
      );
      if (failed) {
        const msg = Array.isArray(failed.msg) ? failed.msg.join(", ") : failed.msg;
        return { ok: false, error: msg || "Mailcow API error", raw: data };
      }
      return res.ok
        ? { ok: true, data: data as T, raw: data }
        : { ok: false, error: `Mailcow HTTP ${res.status}`, raw: data };
    }

    return res.ok
      ? { ok: true, data: data as T, raw: data }
      : { ok: false, error: `Mailcow HTTP ${res.status}`, raw: data };
  } catch (err) {
    console.error(`[Mailcow] ${path} network error:`, err);
    const cause = err instanceof Error && err.cause instanceof Error ? `: ${err.cause.message}` : "";
    return { ok: false, error: `Mailcow network error: ${err instanceof Error ? err.message : "unknown"}${cause}` };
  }
}

// ─── Domains ──────────────────────────────────────────────────────────────────

export async function addMailcowDomain(domain: string, description = ""): Promise<MailcowResult> {
  const { sandbox } = await getConfig();
  if (sandbox) {
    console.info(`[Mailcow DEV] add domain=${domain}`);
    return { success: true, sandbox: true };
  }
  const result = await mailcowCall("POST", "add/domain", {
    domain, description, active: "1", restart_sogo: "1",
  });
  if (!result.ok) {
    console.error("[Mailcow] add/domain failed:", result.error);
    return { success: false, error: result.error, raw: result.raw };
  }
  return { success: true, raw: result.raw };
}

export async function deleteMailcowDomain(domain: string): Promise<MailcowResult> {
  const { sandbox } = await getConfig();
  if (sandbox) { console.info(`[Mailcow DEV] delete domain=${domain}`); return { success: true, sandbox: true }; }
  const result = await mailcowCall("POST", "delete/domain", [domain]);
  return result.ok ? { success: true, raw: result.raw } : { success: false, error: result.error, raw: result.raw };
}

export async function listMailcowDomains(serverId?: string): Promise<MailcowResult & { domains?: MailcowDomain[] }> {
  const { sandbox } = await getConfig(serverId);
  if (sandbox) return { success: true, sandbox: true, domains: [] };
  const result = await mailcowCall<MailcowDomain[]>("GET", "get/domain/all", undefined, serverId);
  return result.ok ? { success: true, domains: result.data ?? [] } : { success: false, error: result.error };
}

// ─── Mailboxes ────────────────────────────────────────────────────────────────

export async function createMailbox(params: CreateMailboxParams): Promise<MailcowResult> {
  const { sandbox } = await getConfig();
  if (sandbox) {
    console.info(`[Mailcow DEV] add mailbox=${params.localPart}@${params.domain}`);
    return { success: true, sandbox: true };
  }
  const result = await mailcowCall("POST", "add/mailbox", {
    local_part: params.localPart,
    domain: params.domain,
    name: params.displayName,
    quota: params.quotaMB ?? 1024,
    password: params.password,
    password2: params.password,
    active: "1",
    force_pw_update: "0",
    tls_enforce_in: "0",
    tls_enforce_out: "0",
  });
  if (!result.ok) {
    console.error("[Mailcow] add/mailbox failed:", result.error);
    return { success: false, error: result.error, raw: result.raw };
  }
  return { success: true, raw: result.raw };
}

export async function listMailboxes(domain: string, serverId?: string): Promise<MailcowResult & { mailboxes?: MailcowMailbox[] }> {
  const { sandbox } = await getConfig(serverId);
  if (sandbox) return { success: true, sandbox: true, mailboxes: [] };
  const result = await mailcowCall<MailcowMailbox[]>("GET", `get/mailbox/all/${encodeURIComponent(domain)}`, undefined, serverId);
  return result.ok ? { success: true, mailboxes: result.data ?? [] } : { success: false, error: result.error };
}

export async function changeMailboxPassword(email: string, newPassword: string): Promise<MailcowResult> {
  const { sandbox } = await getConfig();
  if (sandbox) { console.info(`[Mailcow DEV] change password for ${email}`); return { success: true, sandbox: true }; }
  const result = await mailcowCall("POST", "edit/mailbox", {
    items: [email],
    attr: { password: newPassword, password2: newPassword },
  });
  return result.ok ? { success: true, raw: result.raw } : { success: false, error: result.error, raw: result.raw };
}

export async function setMailboxQuota(email: string, quotaMB: number): Promise<MailcowResult> {
  const { sandbox } = await getConfig();
  if (sandbox) { console.info(`[Mailcow DEV] set quota ${email} = ${quotaMB}MB`); return { success: true, sandbox: true }; }
  const result = await mailcowCall("POST", "edit/mailbox", {
    items: [email],
    attr: { quota: quotaMB },
  });
  return result.ok ? { success: true, raw: result.raw } : { success: false, error: result.error, raw: result.raw };
}

export async function setMailboxActive(email: string, active: boolean): Promise<MailcowResult> {
  const { sandbox } = await getConfig();
  if (sandbox) { console.info(`[Mailcow DEV] mailbox=${email} active=${active}`); return { success: true, sandbox: true }; }
  const result = await mailcowCall("POST", "edit/mailbox", {
    items: [email],
    attr: { active: active ? "1" : "0" },
  });
  return result.ok ? { success: true, raw: result.raw } : { success: false, error: result.error, raw: result.raw };
}

export async function deleteMailbox(email: string): Promise<MailcowResult> {
  const { sandbox } = await getConfig();
  if (sandbox) { console.info(`[Mailcow DEV] delete mailbox=${email}`); return { success: true, sandbox: true }; }
  const result = await mailcowCall("POST", "delete/mailbox", [email]);
  return result.ok ? { success: true, raw: result.raw } : { success: false, error: result.error, raw: result.raw };
}

// ─── Aliases ──────────────────────────────────────────────────────────────────

/**
 * Create a Mailcow alias: address → goto (target mailbox or external address).
 */
export async function createAlias(address: string, goto: string): Promise<MailcowResult & { aliasId?: number }> {
  const { sandbox } = await getConfig();
  if (sandbox) { console.info(`[Mailcow DEV] alias ${address} → ${goto}`); return { success: true, sandbox: true }; }
  const result = await mailcowCall<{ id?: number }>("POST", "add/alias", {
    address, goto, active: "1",
  });
  return result.ok
    ? { success: true, aliasId: result.data?.id, raw: result.raw }
    : { success: false, error: result.error, raw: result.raw };
}

export async function listAliases(domain: string): Promise<MailcowResult & { aliases?: MailcowAlias[] }> {
  const { sandbox } = await getConfig();
  if (sandbox) return { success: true, sandbox: true, aliases: [] };
  const result = await mailcowCall<MailcowAlias[]>("GET", `get/alias/all/${encodeURIComponent(domain)}`);
  return result.ok ? { success: true, aliases: result.data ?? [] } : { success: false, error: result.error };
}

export async function deleteAlias(aliasId: number): Promise<MailcowResult> {
  const { sandbox } = await getConfig();
  if (sandbox) { console.info(`[Mailcow DEV] delete alias id=${aliasId}`); return { success: true, sandbox: true }; }
  const result = await mailcowCall("POST", "delete/alias", [aliasId]);
  return result.ok ? { success: true, raw: result.raw } : { success: false, error: result.error, raw: result.raw };
}

// ─── Domain Admins & SSO ──────────────────────────────────────────────────────

/**
 * Create a domain-admin account in Mailcow.
 * Used to give each customer's email domain its own login that supports SSO.
 * Idempotent — if the account already exists (object_exists error) we treat
 * it as success.
 */
export async function addMailcowDomainAdmin(
  username: string,
  password: string,
  domain: string
): Promise<MailcowResult> {
  const { sandbox } = await getConfig();
  if (sandbox) {
    console.info(`[Mailcow DEV] add domain-admin username=${username} domain=${domain}`);
    return { success: true, sandbox: true };
  }
  const result = await mailcowCall("POST", "add/domain-admin", {
    username,
    password,
    password2: password,
    domains: [domain],
    active: 1,
  });
  if (!result.ok) {
    // Treat "already exists" as success — the account was created by a prior call
    if (typeof result.error === "string" && result.error.includes("object_exists")) {
      return { success: true };
    }
    console.error("[Mailcow] add/domain-admin failed:", result.error);
    return { success: false, error: result.error, raw: result.raw };
  }
  return { success: true, raw: result.raw };
}

/**
 * Issue a 30-second SSO token for a domain-admin login.
 * Returns a URL the customer should be redirected to — the token is consumed
 * server-side and never sent back to the browser directly.
 *
 * Usage:
 *   const url = await issueSsoUrl("da_abc123")
 *   // redirect customer's browser to url
 *
 * Ref: POST /api/v1/add/sso/domain-admin  (merged 2023-02-02)
 */
export async function issueSsoUrl(
  domainAdminUsername: string
): Promise<MailcowResult & { ssoUrl?: string }> {
  const { host, sandbox } = await getConfig();
  if (sandbox) {
    console.info(`[Mailcow DEV] issue SSO token for ${domainAdminUsername}`);
    return { success: true, sandbox: true, ssoUrl: `${host || "https://mail.phidhosting.com"}/` };
  }
  const result = await mailcowCall<{ token?: string }>(
    "POST", "add/sso/domain-admin", { username: domainAdminUsername }
  );
  if (!result.ok || !result.data?.token) {
    console.error("[Mailcow] issue SSO token failed:", result.error);
    return { success: false, error: result.error ?? "No token returned" };
  }
  // The customer browses to: https://mail.phidhosting.com/?sso_token=TOKEN
  const ssoUrl = `${host}/?sso_token=${encodeURIComponent(result.data.token)}`;
  return { success: true, ssoUrl };
}

// ─── DKIM ─────────────────────────────────────────────────────────────────────

export interface MailcowDkimResult extends MailcowResult {
  dkimPublicKey?: string;
  dkimTxtValue?: string;
}

export async function getDkimKey(domain: string): Promise<MailcowDkimResult> {
  const { sandbox } = await getConfig();
  if (sandbox) return { success: true, sandbox: true, dkimPublicKey: "sandbox-dkim-key" };
  const result = await mailcowCall<{ dkim_txt?: string; dkim_private_key?: string }>(
    "GET", `get/dkim/${encodeURIComponent(domain)}`
  );
  if (!result.ok) return { success: false, error: result.error };
  return { success: true, dkimTxtValue: result.data?.dkim_txt };
}

export async function generateDkimKey(domain: string, selector = "dkim"): Promise<MailcowDkimResult> {
  const { sandbox } = await getConfig();
  if (sandbox) return { success: true, sandbox: true };
  const result = await mailcowCall("POST", "add/dkim", {
    domains: domain, dkim_selector: selector, key_size: 2048,
  });
  return result.ok ? { success: true, raw: result.raw } : { success: false, error: result.error };
}

// ─── Connection test & sync ───────────────────────────────────────────────────

/**
 * Test connectivity to a Mailcow server — lists domains as the probe.
 */
export async function testMailcowConnection(serverId?: string): Promise<MailcowResult & { domainCount?: number; mailboxCount?: number }> {
  const { sandbox } = await getConfig(serverId);
  if (sandbox) return { success: false, error: "No credentials configured for this mail server" };

  const result = await listMailcowDomains(serverId);
  if (!result.success) return { success: false, error: result.error, raw: result.raw };

  const domains = result.domains ?? [];
  return {
    success: true,
    domainCount: domains.length,
    mailboxCount: domains.reduce((n, d) => n + (d.mboxes_in_domain ?? d.mboxes_total ?? 0), 0),
  };
}

export interface MailcowSyncResult {
  success: boolean;
  error?: string;
  domains: number;
  matchedServices: number;
  servicesCreated: number;
  unmatchedDomains: string[];
  mailboxesSynced: number;
}

/**
 * Sync Mailcow mailboxes into local Mailbox records.
 * Matches each Mailcow domain to an EmailService by domain name
 * (preferring one on this server); mailboxes are upserted by full email.
 */
export async function syncMailcowServer(serverId: string): Promise<MailcowSyncResult> {
  const out: MailcowSyncResult = { success: false, domains: 0, matchedServices: 0, servicesCreated: 0, unmatchedDomains: [], mailboxesSynced: 0 };

  const list = await listMailcowDomains(serverId);
  if (!list.success) { out.error = list.error ?? "Failed to list Mailcow domains"; return out; }

  const domains = list.domains ?? [];
  out.domains = domains.length;

  const fallbackPackage = await prisma.emailPackage.findFirst({ where: { isActive: true }, select: { id: true } });

  for (const d of domains) {
    const domainName = d.domain_name;
    if (!domainName) continue;

    let service = await prisma.emailService.findFirst({
      where: { domain: domainName },
      select: { id: true, mailServerId: true },
    });

    if (!service) {
      // Resolve owner via matching hosting account or domain record
      const owner =
        (await prisma.hostingAccount.findFirst({ where: { domain: domainName }, select: { userId: true } })) ??
        (await prisma.domain.findFirst({ where: { domainName }, select: { userId: true } }));

      if (owner && fallbackPackage) {
        service = await prisma.emailService.create({
          data: {
            userId: owner.userId,
            packageId: fallbackPackage.id,
            mailServerId: serverId,
            domain: domainName,
            status: "ACTIVE",
            billingPeriod: "MONTHLY",
          },
          select: { id: true, mailServerId: true },
        });
        out.servicesCreated++;
      } else {
        out.unmatchedDomains.push(domainName);
        continue;
      }
    } else {
      out.matchedServices++;
    }

    // Point the service at this server if it was unassigned
    if (!service.mailServerId) {
      await prisma.emailService.update({ where: { id: service.id }, data: { mailServerId: serverId } });
    }

    const mbx = await listMailboxes(domainName, serverId);
    if (!mbx.success) continue;

    for (const m of mbx.mailboxes ?? []) {
      const fullEmail = m.username;
      if (!fullEmail) continue;
      const localPart = m.local_part ?? fullEmail.split("@")[0];
      const quotaGB = Math.max(0.1, Math.round((m.quota ?? 0) / 1024 / 1024 / 1024 * 100) / 100);
      const usedMB = Math.round((m.quota_used ?? 0) / 1024 / 1024);
      const status = String(m.active) === "1" ? "active" : "disabled";

      const existing = await prisma.mailbox.findFirst({
        where: { emailServiceId: service.id, fullEmail },
        select: { id: true },
      });
      if (existing) {
        await prisma.mailbox.update({ where: { id: existing.id }, data: { quotaGB, usedMB, status } });
      } else {
        await prisma.mailbox.create({
          data: { emailServiceId: service.id, localPart, domain: domainName, fullEmail, quotaGB, usedMB, status },
        });
      }
      out.mailboxesSynced++;
    }
  }

  out.success = true;
  return out;
}
