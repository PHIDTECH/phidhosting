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

import https from "node:https";
import http from "node:http";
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
  verifySsl: boolean;
}

async function getCreds(serverId?: string): Promise<WhmCreds> {
  // Try DB-stored credentials first
  if (serverId) {
    try {
      const cfg = await prisma.whmServerConfig.findUnique({ where: { serverId } });
      if (cfg?.encryptedApiToken && cfg.whmApiUrl && cfg.whmUsername) {
        const token = decryptSecret(cfg.encryptedApiToken);
        let host = cfg.whmApiUrl.replace(/\/$/, "");
        // Guard against placeholder/invalid stored URLs — derive from server hostname
        try {
          const u = new URL(host);
          if (!u.hostname || u.hostname.toLowerCase() === "hostname") throw new Error("placeholder host");
        } catch {
          const srv = await prisma.hostingServer.findUnique({ where: { id: serverId }, select: { hostname: true } });
          host = `https://${srv?.hostname ?? "localhost"}:${cfg.whmPort || 2087}`;
          console.warn(`[WHM] invalid whmApiUrl for server ${serverId} — derived ${host} from hostname`);
        }
        return { host, username: cfg.whmUsername, token, sandbox: false, verifySsl: cfg.verifySsl };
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
  const verifySsl = process.env.WHM_VERIFY_SSL !== "false";
  return { host, username, token, sandbox, verifySsl };
}

function whmRequest(host: string, path: string, authHeader: string, verifySsl: boolean): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const transport = host.startsWith("http://") ? http : https;
    const req = transport.request(`${host}${path}`, {
      method: "GET",
      headers: { Authorization: authHeader },
      ...(transport === https ? { rejectUnauthorized: verifySsl } : {}),
      timeout: 15000,
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("WHM request timeout")));
    req.on("error", reject);
    req.end();
  });
}

async function whmCall<T = Record<string, unknown>>(
  func: string,
  params: Record<string, string | number> = {},
  serverId?: string,
): Promise<{ ok: boolean; data?: T; reason?: string; raw?: unknown }> {
  const { host, username, token, verifySsl } = await getCreds(serverId);

  const query = new URLSearchParams({ "api.version": "1" });
  for (const [k, v] of Object.entries(params)) query.set(k, String(v));

  try {
    let res = await whmRequest(host, `/json-api/${func}?${query}`, `whm ${username}:${token}`, verifySsl);

    // WHM API also accepts HTTP Basic auth (username:password). If the token
    // header is rejected, retry as Basic so the stored secret can be either
    // an API token or the reseller's WHM password.
    if (res.status === 401 || res.status === 403) {
      const basic = Buffer.from(`${username}:${token}`).toString("base64");
      res = await whmRequest(host, `/json-api/${func}?${query}`, `Basic ${basic}`, verifySsl);
    }

    const data = JSON.parse(res.body) as {
      metadata?: { result?: number; reason?: string };
      data?: T;
    };

    const ok = res.status >= 200 && res.status < 300 && data.metadata?.result === 1;
    if (!ok) {
      return { ok: false, reason: data.metadata?.reason || `WHM HTTP ${res.status}`, raw: data };
    }
    return { ok: true, data: data.data, raw: data };
  } catch (err) {
    console.error(`[WHM] ${func} network error:`, err);
    return { ok: false, reason: `WHM network error: ${err instanceof Error ? err.message : "unknown"}` };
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
 * Test connectivity to a WHM server and persist the result to WhmServerConfig.
 */
export async function testWhmConnection(serverId: string): Promise<WhmResult & { accountCount?: number }> {
  const creds = await getCreds(serverId);
  if (creds.sandbox) return { success: false, error: "No credentials configured for this server" };

  const start = Date.now();
  // No owner filter — count every cPanel account the reseller can see
  const result = await whmCall<{ acct?: unknown[] }>("listaccts", { want: "user" }, serverId);
  const durationMs = Date.now() - start;
  const accountCount = (result.data?.acct ?? []).length;

  // Persist test result
  try {
    const cfg = await prisma.whmServerConfig.findUnique({ where: { serverId } });
    if (cfg) {
      await prisma.whmServerConfig.update({
        where: { serverId },
        data: {
          connectionStatus: result.ok ? "CONNECTED" : "ERROR",
          lastTestedAt: new Date(),
          lastSuccessAt: result.ok ? new Date() : cfg.lastSuccessAt,
          lastError: result.ok ? null : (result.reason ?? "Connection failed"),
        },
      });
    }
    // Write a monitor record
    await prisma.serverMonitorRecord.create({
      data: {
        serverId,
        status: result.ok ? "ONLINE" : "ERROR",
        activeAccounts: result.ok ? accountCount : undefined,
        rawData: JSON.stringify({ durationMs, ...result }),
      },
    });
    // WHM API log
    await prisma.whmApiLog.create({
      data: {
        serverId,
        operation: "listaccts",
        requestStatus: result.ok ? "SUCCESS" : "FAILED",
        responseStatus: result.ok ? "OK" : "ERROR",
        durationMs,
        errorMessage: result.ok ? null : result.reason,
      },
    });
  } catch (logErr) {
    console.error("[WHM] failed to persist test result:", logErr);
  }

  if (!result.ok) return { success: false, error: result.reason, raw: result.raw };
  return { success: true, accountCount };
}

export interface WhmAccountListItem {
  user: string;
  domain: string;
  plan: string;
  email: string;
  owner?: string;
  suspended: string | number;
  suspendreason?: string;
  diskused?: string;
  disklimit?: string;
  unix_startdate?: number | string;
  startdate?: string;
  ip?: string;
}

/**
 * Fetch the full list of cPanel accounts visible to the reseller.
 */
export async function listWhmAccounts(serverId?: string): Promise<WhmResult & { accounts?: WhmAccountListItem[] }> {
  const { sandbox } = await getCreds(serverId);
  if (sandbox) return { success: true, sandbox: true, accounts: [] };
  const result = await whmCall<{ acct?: WhmAccountListItem[] }>("listaccts", {}, serverId);
  if (!result.ok) return { success: false, error: result.reason, raw: result.raw };
  return { success: true, accounts: result.data?.acct ?? [], raw: result.raw };
}

export interface WhmSyncResult {
  success: boolean;
  error?: string;
  total: number;
  imported: number;
  updated: number;
  customersCreated: number;
  unmatched: string[];
  noPackage: string[];
}

function parseMb(v?: string): number | null {
  if (!v) return null;
  const m = /^([\d.]+)\s*(G|M|K)?B?/i.exec(v.trim());
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return null;
  const unit = (m[2] ?? "M").toUpperCase();
  return Math.round(unit === "G" ? n * 1024 : unit === "K" ? n / 1024 : n);
}

/**
 * Import cPanel accounts from WHM into HostingAccount records.
 * Matches local users by the account's contact email; skips accounts
 * already in the DB (refreshes their usage/status instead).
 */
export async function syncWhmAccounts(serverId: string, opts: { createCustomers?: boolean } = {}): Promise<WhmSyncResult> {
  const start = Date.now();
  const list = await listWhmAccounts(serverId);
  const out: WhmSyncResult = { success: false, total: 0, imported: 0, updated: 0, customersCreated: 0, unmatched: [], noPackage: [] };

  if (!list.success) {
    out.error = list.error ?? "listaccts failed";
    await logWhmCall({ serverId, operation: "syncaccts", success: false, durationMs: Date.now() - start, error: out.error });
    return out;
  }

  const accounts = list.accounts ?? [];
  out.total = accounts.length;

  // Package resolution: WHM plan name → local HostingPackage
  const [mappings, packages] = await Promise.all([
    prisma.whmPackageMapping.findMany({ where: { serverId }, select: { whmPackageName: true, hostingPackageId: true } }),
    prisma.hostingPackage.findMany({ where: { isActive: true }, select: { id: true, cPanelPackageName: true } }),
  ]);
  const planMap = new Map(mappings.map((m) => [m.whmPackageName.toLowerCase(), m.hostingPackageId]));
  for (const p of packages) {
    if (p.cPanelPackageName && !planMap.has(p.cPanelPackageName.toLowerCase())) {
      planMap.set(p.cPanelPackageName.toLowerCase(), p.id);
    }
  }
  const fallbackPackageId = packages[0]?.id ?? null;

  const existing = await prisma.hostingAccount.findMany({
    where: { serverId },
    select: { id: true, username: true, domain: true },
  });
  const byUsername = new Map(existing.filter((e) => e.username).map((e) => [e.username!.toLowerCase(), e.id]));
  const byDomain = new Map(existing.map((e) => [e.domain.toLowerCase(), e.id]));

  for (const a of accounts) {
    const username = a.user?.trim();
    if (!username) continue;

    const status = String(a.suspended) === "1" ? "SUSPENDED" : "ACTIVE";
    const usage = {
      status,
      storageUsedMB: parseMb(a.diskused),
      bandwidthUsedMB: null as number | null,
      ...(status === "SUSPENDED" ? { suspendedAt: new Date(), suspendReason: a.suspendreason || "Suspended in WHM" } : {}),
    };

    const existingId = byUsername.get(username.toLowerCase()) ?? byDomain.get((a.domain ?? "").toLowerCase());
    if (existingId) {
      await prisma.hostingAccount.update({ where: { id: existingId }, data: usage });
      out.updated++;
      continue;
    }

    const email = (a.email ?? "").trim().toLowerCase();
    let user = email ? await prisma.user.findUnique({ where: { email }, select: { id: true } }) : null;
    if (!user && email && opts.createCustomers) {
      user = await prisma.user.create({
        data: { email, name: (a.domain ?? username).trim(), role: "CUSTOMER", status: "ACTIVE" },
        select: { id: true },
      });
      out.customersCreated++;
    }
    if (!user) {
      out.unmatched.push(`${username} (${a.domain}${email ? `, ${email}` : ", no contact email"})`);
      continue;
    }

    const packageId = planMap.get((a.plan ?? "").toLowerCase()) ?? fallbackPackageId;
    if (!packageId) {
      out.noPackage.push(`${username} (plan "${a.plan}")`);
      continue;
    }

    await prisma.hostingAccount.create({
      data: {
        userId: user.id,
        packageId,
        serverId,
        domain: a.domain ?? username,
        username,
        billingPeriod: "MONTHLY",
        startDate: a.unix_startdate ? new Date(Number(a.unix_startdate) * 1000) : new Date(),
        ...usage,
      },
    });
    out.imported++;
  }

  out.success = true;
  await logWhmCall({
    serverId, operation: "syncaccts", success: true, durationMs: Date.now() - start,
    error: out.unmatched.length || out.noPackage.length
      ? `${out.unmatched.length} unmatched user(s), ${out.noPackage.length} without package`
      : undefined,
  });
  return out;
}

export interface WhmAccountSummary {
  username: string;
  domain: string;
  plan: string;
  diskused: string;
  disklimit: string;
  bwused: string;
  bwlimit: string;
  suspended: boolean;
  email: string;
}

/**
 * Retrieve full account details from WHM.
 */
export async function getWhmAccountSummary(username: string, serverId?: string): Promise<WhmResult & { account?: WhmAccountSummary }> {
  const { sandbox } = await getCreds(serverId);
  if (sandbox) {
    return { success: true, sandbox: true, username, account: { username, domain: "", plan: "", diskused: "0", disklimit: "0", bwused: "0", bwlimit: "0", suspended: false, email: "" } };
  }
  const result = await whmCall<{ acct?: WhmAccountSummary[] }>("accountsummary", { user: username }, serverId);
  if (!result.ok) return { success: false, error: result.reason, raw: result.raw };
  const account = result.data?.acct?.[0];
  if (!account) return { success: false, error: "Account not found in WHM response" };
  return { success: true, username, account };
}

/**
 * Change a cPanel account's hosting package.
 */
export async function changeWhmPackage(username: string, packageName: string, serverId?: string): Promise<WhmResult> {
  const { sandbox } = await getCreds(serverId);
  if (sandbox) {
    console.info(`[WHM DEV] changepackage user=${username} pkg=${packageName}`);
    return { success: true, sandbox: true, username };
  }
  const result = await whmCall("changepackage", { user: username, pkg: packageName }, serverId);
  return result.ok
    ? { success: true, username, raw: result.raw }
    : { success: false, error: result.reason, raw: result.raw };
}

/**
 * Select the best available server for a new account provisioning.
 * Prefers the package's assigned server; falls back to any ACTIVE server.
 */
export async function selectProvisioningServer(packageId?: string): Promise<string | null> {
  if (packageId) {
    const pkg = await prisma.hostingPackage.findUnique({ where: { id: packageId }, select: { serverId: true } });
    if (pkg?.serverId) {
      const server = await prisma.hostingServer.findUnique({ where: { id: pkg.serverId }, select: { status: true } });
      if (server?.status === "ACTIVE") return pkg.serverId;
    }
  }
  // Fall back to first active server with WHM config
  const servers = await prisma.hostingServer.findMany({
    where: { status: "ACTIVE" },
    include: { whmConfig: { select: { encryptedApiToken: true } } },
    orderBy: { createdAt: "asc" },
  });
  for (const s of servers) {
    if (s.whmConfig?.encryptedApiToken) return s.id;
  }
  return null;
}

/**
 * Log a WHM API call to WhmApiLog for auditing.
 */
export async function logWhmCall(opts: {
  serverId: string;
  operation: string;
  success: boolean;
  durationMs?: number;
  error?: string;
  orderId?: string;
  userId?: string;
  performedBy?: string;
}) {
  try {
    await prisma.whmApiLog.create({
      data: {
        serverId: opts.serverId,
        operation: opts.operation,
        requestStatus: opts.success ? "SUCCESS" : "FAILED",
        responseStatus: opts.success ? "OK" : "ERROR",
        durationMs: opts.durationMs ?? null,
        errorMessage: opts.error ?? null,
        relatedOrderId: opts.orderId ?? null,
        relatedUserId: opts.userId ?? null,
        performedBy: opts.performedBy ?? null,
      },
    });
  } catch { /* non-fatal */ }
}
