/**
 * RodLine Hosting Reseller API — .tz domain registrar
 * Docs: https://rodlinehost.com/domain-reseller/api-docs
 *
 * Base URL : https://rodlinehost.com/api/reseller/v1
 * Auth     : Authorization: Bearer <RODLINE_API_KEY>
 *            (single bearer token — no secret)
 *
 * Credentials resolution order:
 *   1. .env  RODLINE_API_KEY (+ optional RODLINE_API_URL)
 *   2. Registrar DB record with slug "rodline" — apiKey field
 *
 * .tz TLDs covered: co.tz, or.tz, ac.tz, go.tz, ne.tz, sc.tz, tz, …
 */

import { prisma } from "@/lib/prisma";

const DEFAULT_BASE = "https://rodlinehost.com/api/reseller/v1";

/** All .tz second-level zones routed through RodLine */
export const RODLINE_TLDS = new Set([
  ".tz", ".co.tz", ".or.tz", ".ac.tz", ".go.tz",
  ".ne.tz", ".sc.tz", ".me.tz", ".tv.tz", ".mil.tz",
]);

export function isTzDomain(domain: string): boolean {
  const lower = domain.toLowerCase();
  for (const tld of RODLINE_TLDS) {
    if (lower.endsWith(tld)) return true;
  }
  return false;
}

export interface RodlineResult {
  success: boolean;
  error?: string;
  raw?: unknown;
}

export interface RodlineAvailabilityResult extends RodlineResult {
  available?: boolean;
  registrable?: boolean;
  transferable?: boolean;
  price?: number;
  renewPrice?: number;
  transferPrice?: number;
  currency?: string;
}

export interface RodlineContactInput {
  firstname: string;
  lastname: string;
  companyname?: string;
  email: string;
  address1: string;
  address2?: string;
  city: string;
  state?: string;
  postcode?: string;
  country: string;       // "TZ"
  phonenumber: string;   // "+255.712345678"
}

export interface RodlineOrderResult extends RodlineResult {
  orderId?: number;
  domainId?: number;
  status?: string;
  registrationStatus?: string;
  amount?: number;
  currency?: string;
}

// ─── internals ───────────────────────────────────────────────────────────────

interface Creds { baseUrl: string; apiKey: string; sandbox: boolean }

async function getCreds(): Promise<Creds> {
  let baseUrl = (process.env.RODLINE_API_URL ?? "").replace(/\/+$/, "") || DEFAULT_BASE;
  let apiKey = process.env.RODLINE_API_KEY ?? "";

  if (!apiKey) {
    const reg = await prisma.registrar.findUnique({ where: { slug: "rodline" } });
    if (reg?.apiKey) apiKey = reg.apiKey;
    if (reg?.apiEndpoint) baseUrl = reg.apiEndpoint.replace(/\/+$/, "");
  }

  const sandbox = !apiKey;
  return { baseUrl, apiKey, sandbox };
}

async function api<T = Record<string, unknown>>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
  idempotencyKey?: string,
): Promise<{ ok: boolean; status: number; data?: T; reason?: string; raw?: unknown }> {
  const { baseUrl, apiKey } = await getCreds();

  const headers: Record<string, string> = {
    "Authorization": `Bearer ${apiKey}`,
    "Accept": "application/json",
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      signal: AbortSignal.timeout(25000),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    const text = await res.text();
    let data: T | undefined;
    try { data = text ? (JSON.parse(text) as T) : undefined; } catch { /* non-JSON */ }

    if (!res.ok) {
      const err = (data as { error?: string; message?: string })?.error
        || (data as { message?: string })?.message
        || `RodLine HTTP ${res.status}`;
      return { ok: false, status: res.status, reason: err, raw: data };
    }
    return { ok: true, status: res.status, data, raw: data };
  } catch (err) {
    console.error(`[RodLine] ${method} ${path} network error:`, err);
    const cause = err instanceof Error && err.cause instanceof Error ? `: ${err.cause.message}` : "";
    return { ok: false, status: 0, reason: `RodLine network error: ${err instanceof Error ? err.message : "unknown"}${cause}` };
  }
}

// ─── public functions ─────────────────────────────────────────────────────────

/** GET /domains/check?domain=x.co.tz&years=1 */
export async function checkTzDomain(domain: string, years = 1): Promise<RodlineAvailabilityResult> {
  const { sandbox } = await getCreds();
  if (sandbox) {
    // sandbox: simulate unavailable for well-known names
    const sld = domain.split(".")[0];
    const taken = ["google", "facebook", "microsoft", "apple", "amazon", "rodline"].includes(sld);
    return { success: true, available: !taken, registrable: true, transferable: false, sandbox: true } as RodlineAvailabilityResult & { sandbox: boolean };
  }

  const r = await api<{
    domain?: string;
    available?: boolean;
    registrable?: boolean;
    transferable?: boolean;
    price?: number;
    renew_price?: number;
    transfer_price?: number;
    currency?: string;
  }>("GET", `/domains/check?domain=${encodeURIComponent(domain)}&years=${years}`);

  if (!r.ok) return { success: false, error: r.reason, raw: r.raw };
  return {
    success: true,
    available: r.data?.available ?? false,
    registrable: r.data?.registrable ?? false,
    transferable: r.data?.transferable ?? false,
    price: r.data?.price,
    renewPrice: r.data?.renew_price,
    transferPrice: r.data?.transfer_price,
    currency: r.data?.currency,
    raw: r.raw,
  };
}

/**
 * POST /domains — register a .tz domain.
 * Returns immediately with status "completed" (synchronous unlike Spaceship).
 */
export async function registerTzDomain(
  domain: string,
  params: {
    years: number;
    contact?: RodlineContactInput;
    nameservers?: string[];
    idempotencyKey?: string;
  }
): Promise<RodlineOrderResult> {
  const { sandbox } = await getCreds();
  if (sandbox) {
    console.info(`[RodLine DEV] register ${domain} (${params.years}y)`);
    return { success: true, sandbox: true, orderId: 0, status: "completed", registrationStatus: "registered" } as RodlineOrderResult & { sandbox: boolean };
  }

  const body: Record<string, unknown> = { domain, years: params.years };
  if (params.nameservers?.length) body.nameservers = params.nameservers;
  if (params.contact) body.contact = params.contact;

  const r = await api<{
    order?: {
      id?: number;
      domain_id?: number;
      status?: string;
      registration_status?: string;
      failure_reason?: string | null;
      amount?: number;
      currency?: string;
    };
  }>("POST", "/domains", body, params.idempotencyKey);

  if (!r.ok) return { success: false, error: r.reason, raw: r.raw };
  const order = r.data?.order;
  if (!order) return { success: false, error: "No order returned", raw: r.raw };

  if (order.registration_status === "failed") {
    return { success: false, error: order.failure_reason ?? "Registration failed", raw: r.raw };
  }

  return {
    success: true,
    orderId: order.id,
    domainId: order.domain_id,
    status: order.status,
    registrationStatus: order.registration_status,
    amount: order.amount,
    currency: order.currency,
    raw: r.raw,
  };
}

/** POST /domains/{domain}/renew */
export async function renewTzDomain(
  domain: string,
  years: number,
  idempotencyKey?: string
): Promise<RodlineOrderResult> {
  const { sandbox } = await getCreds();
  if (sandbox) return { success: true, sandbox: true, status: "completed" } as RodlineOrderResult & { sandbox: boolean };

  const r = await api<{ order?: { id?: number; status?: string; failure_reason?: string | null; amount?: number; currency?: string } }>(
    "POST", `/domains/${encodeURIComponent(domain)}/renew`, { years }, idempotencyKey
  );
  if (!r.ok) return { success: false, error: r.reason, raw: r.raw };
  const order = r.data?.order;
  return order
    ? { success: true, orderId: order.id, status: order.status, amount: order.amount, currency: order.currency }
    : { success: false, error: "No order returned", raw: r.raw };
}

/** GET /account — balance and status check */
export async function getRodlineAccount(): Promise<RodlineResult & { balance?: number; currency?: string; status?: string }> {
  const { sandbox } = await getCreds();
  if (sandbox) return { success: true, sandbox: true, balance: 0, currency: "TZS", status: "sandbox" } as RodlineResult & { sandbox: boolean; balance: number; currency: string; status: string };

  const r = await api<{ balance?: number; currency?: string; status?: string; business_name?: string }>("GET", "/account");
  if (!r.ok) return { success: false, error: r.reason };
  return { success: true, balance: r.data?.balance, currency: r.data?.currency, status: r.data?.status };
}

// ─── Domain list & connection test ────────────────────────────────────────────

export interface RodlineDomainItem {
  domain?: string;
  name?: string;
  status?: string;
  expiry_date?: string;
  expires_at?: string;
  expiry?: string;
  registration_date?: string;
}

/** GET /domains → reseller's domain list */
export async function listRodlineDomains(): Promise<RodlineResult & { domains?: RodlineDomainItem[] }> {
  const { sandbox } = await getCreds();
  if (sandbox) return { success: true, sandbox: true, domains: [] } as RodlineResult & { sandbox: boolean; domains: RodlineDomainItem[] };

  const r = await api<{ domains?: RodlineDomainItem[] } | RodlineDomainItem[]>("GET", "/domains");
  if (!r.ok) return { success: false, error: r.reason, raw: r.raw };

  const list = Array.isArray(r.data) ? r.data : (r.data as { domains?: RodlineDomainItem[] })?.domains ?? [];
  return { success: true, domains: list, raw: r.raw };
}

// ─── Extended endpoints (per Rodline WHMCS module spec) ───────────────────────

/** GET /domains/{domain} → domain detail incl. status, expiry_date, transfer state */
export async function getRodlineDomain(domain: string): Promise<RodlineResult & { domain?: Record<string, unknown> }> {
  const { sandbox } = await getCreds();
  if (sandbox) return { success: false, error: "No API key configured" };
  const r = await api<{ domain?: Record<string, unknown> }>("GET", `/domains/${encodeURIComponent(domain)}`);
  if (!r.ok) return { success: false, error: r.reason, raw: r.raw };
  return { success: true, domain: r.data?.domain, raw: r.raw };
}

/** POST /transfers — inbound transfer with EPP code (idempotent) */
export async function transferRodlineDomain(
  domain: string,
  eppCode: string,
  contact?: RodlineContactInput,
  idempotencyKey?: string
): Promise<RodlineResult> {
  const { sandbox } = await getCreds();
  if (sandbox) { console.info(`[RodLine DEV] transfer ${domain}`); return { success: true }; }
  const r = await api("POST", "/transfers", { domain, epp_code: eppCode, ...(contact ? { contact } : {}) }, idempotencyKey);
  return r.ok ? { success: true, raw: r.raw } : { success: false, error: r.reason, raw: r.raw };
}

/** GET /domains/{domain}/nameservers */
export async function getRodlineNameservers(domain: string): Promise<RodlineResult & { nameservers?: string[] }> {
  const { sandbox } = await getCreds();
  if (sandbox) return { success: true, nameservers: ["ns1.phidhosting.com", "ns2.phidhosting.com"] };
  const r = await api<{ nameservers?: string[] }>("GET", `/domains/${encodeURIComponent(domain)}/nameservers`);
  return r.ok ? { success: true, nameservers: r.data?.nameservers ?? [] } : { success: false, error: r.reason };
}

/** PUT /domains/{domain}/nameservers — requires ≥2 */
export async function saveRodlineNameservers(domain: string, nameservers: string[]): Promise<RodlineResult> {
  const { sandbox } = await getCreds();
  if (sandbox) { console.info(`[RodLine DEV] set ns ${domain} → ${nameservers.join(",")}`); return { success: true }; }
  if (nameservers.length < 2) return { success: false, error: "At least two nameservers are required." };
  const r = await api("PUT", `/domains/${encodeURIComponent(domain)}/nameservers`, { nameservers });
  return r.ok ? { success: true, raw: r.raw } : { success: false, error: r.reason, raw: r.raw };
}

/** GET /domains/{domain}/epp — returns code only if delivery is "displayed" */
export async function getRodlineEpp(domain: string): Promise<RodlineResult & { eppCode?: string; delivery?: string }> {
  const { sandbox } = await getCreds();
  if (sandbox) return { success: true, eppCode: "sandbox-epp", delivery: "displayed" };
  const r = await api<{ epp_code?: string; delivery?: string }>("GET", `/domains/${encodeURIComponent(domain)}/epp`);
  return r.ok ? { success: true, eppCode: r.data?.epp_code, delivery: r.data?.delivery } : { success: false, error: r.reason };
}

/** GET /prices — all TLD wholesale prices for the pricing sync tool */
export async function getRodlinePrices(): Promise<RodlineResult & {
  prices?: { tld: string; register: number; renew: number; transfer?: number }[];
  currency?: string;
}> {
  const { sandbox } = await getCreds();
  if (sandbox) return { success: true, prices: [], currency: "USD" };
  const r = await api<{ prices?: { tld: string; register: number; renew: number; transfer?: number }[]; currency?: string }>("GET", "/prices");
  return r.ok ? { success: true, prices: r.data?.prices ?? [], currency: r.data?.currency } : { success: false, error: r.reason };
}

/** GET /domains/check?domains[]=… — batch availability (up to 30 per call) */
export async function checkRodlineDomains(domains: string[]): Promise<RodlineResult & {
  results?: { domain: string; available?: boolean; registrable?: boolean }[];
}> {
  const { sandbox } = await getCreds();
  if (sandbox) return { success: true, results: domains.map((d) => ({ domain: d, available: true, registrable: true })) };
  const query = new URLSearchParams();
  for (const d of domains) query.append("domains[]", d);
  const r = await api<{ results?: { domain: string; available?: boolean; registrable?: boolean }[] }>("GET", `/domains/check?${query}`);
  return r.ok ? { success: true, results: r.data?.results ?? [] } : { success: false, error: r.reason };
}
