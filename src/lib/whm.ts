/**
 * WHM/cPanel provisioning integration
 * Compatible with Brixly reseller hosting and standard cPanel/WHM servers.
 * Docs: https://api.docs.cpanel.net/whm/introduction/
 *
 * Authentication: Authorization: whm <username>:<API_token>
 * Port: 2087 (secure) — set in WHM API URL
 *
 * Credentials resolution order (per server):
 *   1. WhmServerConfig DB record (encryptedApiToken) — preferred
 *   2. .env — WHM_HOST / WHM_USERNAME / WHM_API_TOKEN
 *
 * WHM_SANDBOX=true (or missing credentials) → simulate all provisioning
 */

import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";

export interface WhmResult {
  success: boolean;
  sandbox?: boolean;
  username?: string;
  loginUrl?: string;
  error?: string;
  raw?: unknown;
}

export interface WhmCreateAccountParams {
  domain: string;
  username: string;
  password: string;
  contactEmail: string;
  packageName?: string;
  quotaMB?: number;
  bandwidthMB?: number;
  serverId?: string;   // optional — use a specific HostingServer's stored credentials
}

interface WhmCreds {
  host: string;
  username: string;
  token: string;
  sandbox: boolean;
}

async function getCreds(serverId?: string): Promise<WhmCreds> {
  // Try DB-stored credentials first
  if (serverId) {
    try {
      const cfg = await prisma.whmServerConfig.findUnique({ where: { serverId } });
      if (cfg?.encryptedApiToken && cfg.whmApiUrl && cfg.whmUsername) {
        const token = decryptSecret(cfg.encryptedApiToken);
        return { host: cfg.whmApiUrl.replace(/\/$/, ""), username: cfg.whmUsername, token, sandbox: false };
      }
    } catch (err) {
      console.error("[WHM] failed to load/decrypt server config:", err);
    }
  }

  // Fall back to .env
  const host = process.env.WHM_HOST?.replace(/\/$/, "") ?? "";
  const username = process.env.WHM_USERNAME ?? "";
  const token = process.env.WHM_API_TOKEN ?? "";
  const sandbox = process.env.WHM_SANDBOX !== "false" || !host || !username || !token;
  return { host, username, token, sandbox };
}

async function whmCall<T = Record<string, unknown>>(
  func: string,
  params: Record<string, string | number> = {},
  serverId?: string,
): Promise<{ ok: boolean; data?: T; reason?: string; raw?: unknown }> {
  const { host, username, token } = await getCreds(serverId);

  const query = new URLSearchParams({ "api.version": "1" });
  for (const [k, v] of Object.entries(params)) query.set(k, String(v));

  try {
    const res = await fetch(`${host}/json-api/${func}?${query}`, {
      signal: AbortSignal.timeout(15000),
      headers: { Authorization: `whm ${username}:${token}` },
    });

    const data = (await res.json()) as {
      metadata?: { result?: number; reason?: string };
      data?: T;
    };

    const ok = res.ok && data.metadata?.result === 1;
    if (!ok) {
      return { ok: false, reason: data.metadata?.reason || `WHM HTTP ${res.status}`, raw: data };
    }
    return { ok: true, data: data.data, raw: data };
  } catch (err) {
    console.error(`[WHM] ${func} network error:`, err);
    return { ok: false, reason: "WHM network error" };
  }
}

export async function createWhmAccount(params: WhmCreateAccountParams): Promise<WhmResult> {
  const { sandbox } = await getCreds(params.serverId);

  if (sandbox) {
    console.info(`[WHM DEV] createacct user=${params.username} domain=${params.domain}`);
    return { success: true, sandbox: true, username: params.username };
  }

  const result = await whmCall("createacct", {
    username: params.username,
    domain: params.domain,
    password: params.password,
    contactemail: params.contactEmail,
    ...(params.packageName ? { plan: params.packageName } : {}),
    ...(params.quotaMB ? { quota: params.quotaMB } : {}),
    ...(params.bandwidthMB ? { bwlimit: params.bandwidthMB } : {}),
  }, params.serverId);

  if (!result.ok) {
    console.error("[WHM] createacct failed:", result.reason);
    return { success: false, error: result.reason, raw: result.raw };
  }
  return { success: true, username: params.username, raw: result.raw };
}

export async function suspendWhmAccount(username: string, reason = "", serverId?: string): Promise<WhmResult> {
  const { sandbox } = await getCreds(serverId);
  if (sandbox) {
    console.info(`[WHM DEV] suspendacct user=${username}`);
    return { success: true, sandbox: true, username };
  }
  const result = await whmCall("suspendacct", { user: username, reason }, serverId);
  return result.ok
    ? { success: true, username, raw: result.raw }
    : { success: false, error: result.reason, raw: result.raw };
}

export async function unsuspendWhmAccount(username: string, serverId?: string): Promise<WhmResult> {
  const { sandbox } = await getCreds(serverId);
  if (sandbox) {
    console.info(`[WHM DEV] unsuspendacct user=${username}`);
    return { success: true, sandbox: true, username };
  }
  const result = await whmCall("unsuspendacct", { user: username }, serverId);
  return result.ok
    ? { success: true, username, raw: result.raw }
    : { success: false, error: result.reason, raw: result.raw };
}

export async function terminateWhmAccount(username: string, serverId?: string): Promise<WhmResult> {
  const { sandbox } = await getCreds(serverId);
  if (sandbox) {
    console.info(`[WHM DEV] removeacct user=${username}`);
    return { success: true, sandbox: true, username };
  }
  const result = await whmCall("removeacct", { user: username }, serverId);
  return result.ok
    ? { success: true, username, raw: result.raw }
    : { success: false, error: result.reason, raw: result.raw };
}

export async function changeWhmPassword(username: string, password: string, serverId?: string): Promise<WhmResult> {
  const { sandbox } = await getCreds(serverId);
  if (sandbox) {
    console.info(`[WHM DEV] passwd user=${username}`);
    return { success: true, sandbox: true, username };
  }
  const result = await whmCall("passwd", { user: username, password }, serverId);
  return result.ok
    ? { success: true, username, raw: result.raw }
    : { success: false, error: result.reason, raw: result.raw };
}

/**
 * Create a one-time cPanel SSO login URL (no password needed).
 */
export async function createWhmSession(username: string, serverId?: string): Promise<WhmResult> {
  const { sandbox, host } = await getCreds(serverId);
  if (sandbox) {
    console.info(`[WHM DEV] create_user_session user=${username}`);
    return { success: true, sandbox: true, username, loginUrl: `${host || ""}/cpsess_sandbox` };
  }
  const result = await whmCall<{ url?: string }>("create_user_session", {
    user: username,
    service: "cpaneld",
  }, serverId);
  if (!result.ok) {
    return { success: false, error: result.reason, raw: result.raw };
  }
  return { success: true, username, loginUrl: result.data?.url, raw: result.raw };
}

/**
 * Test connectivity to a WHM server — returns account summary for validation.
 */
export async function testWhmConnection(serverId: string): Promise<WhmResult & { accountCount?: number }> {
  const creds = await getCreds(serverId);
  if (creds.sandbox) return { success: false, error: "No credentials configured for this server" };

  const result = await whmCall<{ acctinfo?: unknown[] }>("listaccts", { searchtype: "owner", search: creds.username, want: "user" }, serverId);
  if (!result.ok) return { success: false, error: result.reason, raw: result.raw };
  return { success: true, accountCount: (result.data?.acctinfo ?? []).length };
}
