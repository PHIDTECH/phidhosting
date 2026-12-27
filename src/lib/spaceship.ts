/**
 * Spaceship registrar API integration
 * Docs: https://docs.spaceship.dev/
 *
 * Credentials resolution order:
 *   1. .env — SPACESHIP_API_KEY / SPACESHIP_API_SECRET (+ optional SPACESHIP_API_URL)
 *   2. Registrar DB record (slug "spaceship") — apiKey + encrypted apiSecretEnc
 *
 *   SPACESHIP_SANDBOX — "true" (or missing credentials) simulates everything
 */

import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";

export interface SpaceshipResult {
  success: boolean;
  sandbox?: boolean;
  error?: string;
  raw?: unknown;
}

export interface AvailabilityResult extends SpaceshipResult {
  available?: boolean;
  premium?: boolean;
  premiumPrice?: number;
  premiumCurrency?: string;
}

export interface ContactInput {
  firstName: string;
  lastName: string;
  organization?: string;
  email: string;
  address1: string;
  city: string;
  country: string; // ISO-3166 alpha-2, e.g. "TZ"
  stateProvince?: string;
  postalCode: string;
  phone: string; // "+255.7XXXXXXXX" format
}

interface SpaceshipCreds {
  baseUrl: string;
  apiKey: string;
  apiSecret: string;
  sandbox: boolean;
}

async function getCreds(): Promise<SpaceshipCreds> {
  let baseUrl = (process.env.SPACESHIP_API_URL ?? "").replace(/\/+$/, "");
  let apiKey = process.env.SPACESHIP_API_KEY;
  let apiSecret = process.env.SPACESHIP_API_SECRET;

  const registrar =
    !apiKey || !apiSecret || !baseUrl
      ? await prisma.registrar.findUnique({ where: { slug: "spaceship" } })
      : null;

  if (!baseUrl) {
    baseUrl = (registrar?.apiEndpoint || "https://spaceship.dev/api/v1").replace(/\/+$/, "");
  }
  if ((!apiKey || !apiSecret) && registrar?.apiKey && registrar.apiSecretEnc) {
    try {
      apiKey = apiKey || registrar.apiKey;
      apiSecret = apiSecret || decryptSecret(registrar.apiSecretEnc);
    } catch {
      console.error("[Spaceship] failed to decrypt stored API secret");
    }
  }

  const sandbox = process.env.SPACESHIP_SANDBOX === "true" || !apiKey || !apiSecret;
  return { baseUrl, apiKey: apiKey ?? "", apiSecret: apiSecret ?? "", sandbox };
}

async function api<T = Record<string, unknown>>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown
): Promise<{ ok: boolean; status: number; data?: T; headers: Headers; reason?: string; raw?: unknown }> {
  const { baseUrl, apiKey, apiSecret } = await getCreds();

  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      signal: AbortSignal.timeout(20000),
      headers: {
        "X-Api-Key": apiKey,
        "X-Api-Secret": apiSecret,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    const text = await res.text();
    let data: T | undefined;
    try {
      data = text ? (JSON.parse(text) as T) : undefined;
    } catch {
      /* non-JSON body */
    }

    if (!res.ok && res.status !== 202) {
      const detail =
        (data as { detail?: string; title?: string })?.detail ||
        (data as { title?: string })?.title ||
        `Spaceship HTTP ${res.status}`;
      return { ok: false, status: res.status, headers: res.headers, reason: detail, raw: data };
    }
    return { ok: true, status: res.status, data, headers: res.headers, raw: data };
  } catch (err) {
    console.error(`[Spaceship] ${method} ${path} network error:`, err);
    const cause = err instanceof Error && err.cause instanceof Error ? `: ${err.cause.message}` : "";
    return { ok: false, status: 0, headers: new Headers(), reason: `Spaceship network error: ${err instanceof Error ? err.message : "unknown"}${cause}` };
  }
}

/**
 * Real availability check via GET /v1/domains/{domain}/available.
 * result values: "available", "unavailable", "premium" variants per docs.
 */
export async function checkDomainAvailability(domain: string): Promise<AvailabilityResult> {
  const { sandbox } = await getCreds();
  if (sandbox) {
    return { success: true, sandbox: true, available: true };
  }

  const r = await api<{ domain?: string; result?: string; premiumPricing?: { operation?: string; price?: number; currency?: string }[] }>(
    "GET",
    `/domains/${encodeURIComponent(domain)}/available`
  );
  if (!r.ok) return { success: false, error: r.reason, raw: r.raw };

  const result = (r.data?.result ?? "").toLowerCase();
  const premium = r.data?.premiumPricing?.find((p) => p.operation === "register");
  return {
    success: true,
    available: result === "available",
    premium: Boolean(premium),
    premiumPrice: premium?.price,
    premiumCurrency: premium?.currency,
    raw: r.raw,
  };
}

/** PUT /v1/contacts → returns a Spaceship contactId for use in registrations. */
export async function saveContact(contact: ContactInput): Promise<SpaceshipResult & { contactId?: string }> {
  const { sandbox } = await getCreds();
  if (sandbox) return { success: true, sandbox: true, contactId: "sandbox-contact" };

  const r = await api<{ contactId?: string }>("PUT", "/contacts", contact);
  if (!r.ok || !r.data?.contactId) {
    return { success: false, error: r.reason ?? "No contactId returned", raw: r.raw };
  }
  return { success: true, contactId: r.data.contactId, raw: r.raw };
}

/**
 * POST /v1/domains/{domain} — async operation (202). Returns the
 * spaceship-async-operationid so callers can poll getAsyncOperation().
 */
export async function registerDomain(
  domain: string,
  params: { years: number; contactId: string; autoRenew?: boolean }
): Promise<SpaceshipResult & { operationId?: string }> {
  const { sandbox } = await getCreds();
  if (sandbox) {
    console.info(`[Spaceship DEV] register ${domain} (${params.years}y)`);
    return { success: true, sandbox: true, operationId: "sandbox-op" };
  }

  const r = await api("POST", `/domains/${encodeURIComponent(domain)}`, {
    autoRenew: params.autoRenew ?? false,
    years: params.years,
    privacyProtection: { level: "high", userConsent: true },
    contacts: {
      registrant: params.contactId,
      admin: params.contactId,
      tech: params.contactId,
      billing: params.contactId,
    },
  });
  if (!r.ok) return { success: false, error: r.reason, raw: r.raw };

  const operationId = r.headers.get("spaceship-async-operationid") ?? undefined;
  return { success: true, operationId, raw: r.raw };
}

/** GET /v1/async-operations/{id} → status: pending | success | failed */
export async function getAsyncOperation(
  operationId: string
): Promise<SpaceshipResult & { status?: string; details?: unknown }> {
  const { sandbox } = await getCreds();
  if (sandbox) return { success: true, sandbox: true, status: "success" };

  const r = await api<{ status?: string; details?: unknown }>(
    "GET",
    `/async-operations/${encodeURIComponent(operationId)}`
  );
  if (!r.ok) return { success: false, error: r.reason, raw: r.raw };
  return { success: true, status: r.data?.status, details: r.data?.details, raw: r.raw };
}

// ─── Connection test & domain sync ────────────────────────────────────────────

export interface SpaceshipDomainItem {
  name?: string;
  unicodeName?: string;
  isPremium?: boolean;
  autoRenew?: boolean;
  registrationDate?: string;
  expirationDate?: string;
  lifecycleStatus?: string;
  status?: string;
}

/** GET /v1/domains?take&skip → paginated domain list */
export async function listSpaceshipDomains(
  take = 100,
  skip = 0
): Promise<SpaceshipResult & { domains?: SpaceshipDomainItem[]; total?: number }> {
  const { sandbox } = await getCreds();
  if (sandbox) return { success: true, sandbox: true, domains: [], total: 0 };

  const r = await api<{ items?: SpaceshipDomainItem[]; total?: number }>(
    "GET", `/domains?take=${take}&skip=${skip}`
  );
  if (!r.ok) return { success: false, error: r.reason, raw: r.raw };
  return { success: true, domains: r.data?.items ?? [], total: r.data?.total ?? r.data?.items?.length ?? 0, raw: r.raw };
}

/** Connectivity probe — a single-domain page is enough to validate credentials. */
export async function testSpaceshipConnection(): Promise<SpaceshipResult & { domainCount?: number }> {
  const { sandbox } = await getCreds();
  if (sandbox) return { success: false, error: "No credentials configured (set API key + secret)" };
  const r = await listSpaceshipDomains(1, 0);
  if (!r.success) return { success: false, error: r.error, raw: r.raw };
  return { success: true, domainCount: r.total ?? r.domains?.length ?? 0 };
}

/** GET /v1/domains/{domain}/transfer → transfer details (status, direction, dates) */
export async function getSpaceshipTransferInfo(
  domain: string
): Promise<SpaceshipResult & { transfer?: Record<string, unknown> }> {
  const { sandbox } = await getCreds();
  if (sandbox) return { success: false, error: "No credentials configured (set API key + secret)" };

  const r = await api<Record<string, unknown>>(
    "GET", `/domains/${encodeURIComponent(domain)}/transfer`
  );
  if (!r.ok) return { success: false, error: r.reason, raw: r.raw };
  return { success: true, transfer: r.data, raw: r.raw };
}
