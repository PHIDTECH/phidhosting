/**
 * Mailcow email server integration
 * Docs: https://demo.mailcow.email/api/
 *
 * Required .env variables:
 *   MAILCOW_HOST      — e.g. https://mail.phidhosting.com
 *   MAILCOW_API_KEY   — Mailcow admin API key (Configuration » Access » API)
 *   MAILCOW_SANDBOX   — "true" to simulate provisioning locally, "false" for production
 */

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
  mboxes_total: number;
  mboxes_left: number;
  bytes_total: number;
}

function getConfig() {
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
  body?: unknown
): Promise<{ ok: boolean; data?: T; error?: string; raw?: unknown }> {
  const { host, apiKey } = getConfig();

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
    return { ok: false, error: "Mailcow network error" };
  }
}

// ─── Domains ──────────────────────────────────────────────────────────────────

export async function addMailcowDomain(domain: string, description = ""): Promise<MailcowResult> {
  const { sandbox } = getConfig();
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
  const { sandbox } = getConfig();
  if (sandbox) { console.info(`[Mailcow DEV] delete domain=${domain}`); return { success: true, sandbox: true }; }
  const result = await mailcowCall("POST", "delete/domain", [domain]);
  return result.ok ? { success: true, raw: result.raw } : { success: false, error: result.error, raw: result.raw };
}

export async function listMailcowDomains(): Promise<MailcowResult & { domains?: MailcowDomain[] }> {
  const { sandbox } = getConfig();
  if (sandbox) return { success: true, sandbox: true, domains: [] };
  const result = await mailcowCall<MailcowDomain[]>("GET", "get/domain/all");
  return result.ok ? { success: true, domains: result.data ?? [] } : { success: false, error: result.error };
}

// ─── Mailboxes ────────────────────────────────────────────────────────────────

export async function createMailbox(params: CreateMailboxParams): Promise<MailcowResult> {
  const { sandbox } = getConfig();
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

export async function listMailboxes(domain: string): Promise<MailcowResult & { mailboxes?: MailcowMailbox[] }> {
  const { sandbox } = getConfig();
  if (sandbox) return { success: true, sandbox: true, mailboxes: [] };
  const result = await mailcowCall<MailcowMailbox[]>("GET", `get/mailbox/all/${encodeURIComponent(domain)}`);
  return result.ok ? { success: true, mailboxes: result.data ?? [] } : { success: false, error: result.error };
}

export async function changeMailboxPassword(email: string, newPassword: string): Promise<MailcowResult> {
  const { sandbox } = getConfig();
  if (sandbox) { console.info(`[Mailcow DEV] change password for ${email}`); return { success: true, sandbox: true }; }
  const result = await mailcowCall("POST", "edit/mailbox", {
    items: [email],
    attr: { password: newPassword, password2: newPassword },
  });
  return result.ok ? { success: true, raw: result.raw } : { success: false, error: result.error, raw: result.raw };
}

export async function setMailboxQuota(email: string, quotaMB: number): Promise<MailcowResult> {
  const { sandbox } = getConfig();
  if (sandbox) { console.info(`[Mailcow DEV] set quota ${email} = ${quotaMB}MB`); return { success: true, sandbox: true }; }
  const result = await mailcowCall("POST", "edit/mailbox", {
    items: [email],
    attr: { quota: quotaMB },
  });
  return result.ok ? { success: true, raw: result.raw } : { success: false, error: result.error, raw: result.raw };
}

export async function setMailboxActive(email: string, active: boolean): Promise<MailcowResult> {
  const { sandbox } = getConfig();
  if (sandbox) { console.info(`[Mailcow DEV] mailbox=${email} active=${active}`); return { success: true, sandbox: true }; }
  const result = await mailcowCall("POST", "edit/mailbox", {
    items: [email],
    attr: { active: active ? "1" : "0" },
  });
  return result.ok ? { success: true, raw: result.raw } : { success: false, error: result.error, raw: result.raw };
}

export async function deleteMailbox(email: string): Promise<MailcowResult> {
  const { sandbox } = getConfig();
  if (sandbox) { console.info(`[Mailcow DEV] delete mailbox=${email}`); return { success: true, sandbox: true }; }
  const result = await mailcowCall("POST", "delete/mailbox", [email]);
  return result.ok ? { success: true, raw: result.raw } : { success: false, error: result.error, raw: result.raw };
}

// ─── Aliases ──────────────────────────────────────────────────────────────────

/**
 * Create a Mailcow alias: address → goto (target mailbox or external address).
 */
export async function createAlias(address: string, goto: string): Promise<MailcowResult & { aliasId?: number }> {
  const { sandbox } = getConfig();
  if (sandbox) { console.info(`[Mailcow DEV] alias ${address} → ${goto}`); return { success: true, sandbox: true }; }
  const result = await mailcowCall<{ id?: number }>("POST", "add/alias", {
    address, goto, active: "1",
  });
  return result.ok
    ? { success: true, aliasId: result.data?.id, raw: result.raw }
    : { success: false, error: result.error, raw: result.raw };
}

export async function listAliases(domain: string): Promise<MailcowResult & { aliases?: MailcowAlias[] }> {
  const { sandbox } = getConfig();
  if (sandbox) return { success: true, sandbox: true, aliases: [] };
  const result = await mailcowCall<MailcowAlias[]>("GET", `get/alias/all/${encodeURIComponent(domain)}`);
  return result.ok ? { success: true, aliases: result.data ?? [] } : { success: false, error: result.error };
}

export async function deleteAlias(aliasId: number): Promise<MailcowResult> {
  const { sandbox } = getConfig();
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
  const { sandbox } = getConfig();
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
  const { host, sandbox } = getConfig();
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
  const { sandbox } = getConfig();
  if (sandbox) return { success: true, sandbox: true, dkimPublicKey: "sandbox-dkim-key" };
  const result = await mailcowCall<{ dkim_txt?: string; dkim_private_key?: string }>(
    "GET", `get/dkim/${encodeURIComponent(domain)}`
  );
  if (!result.ok) return { success: false, error: result.error };
  return { success: true, dkimTxtValue: result.data?.dkim_txt };
}

export async function generateDkimKey(domain: string, selector = "dkim"): Promise<MailcowDkimResult> {
  const { sandbox } = getConfig();
  if (sandbox) return { success: true, sandbox: true };
  const result = await mailcowCall("POST", "add/dkim", {
    domains: domain, dkim_selector: selector, key_size: 2048,
  });
  return result.ok ? { success: true, raw: result.raw } : { success: false, error: result.error };
}
