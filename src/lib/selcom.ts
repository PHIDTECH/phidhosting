/**
 * Selcom Payment Gateway integration
 * Docs: https://developers.selcommobile.com/
 *
 * Required .env variables (or override via DB SystemSettings):
 *   SELCOM_API_KEY       — your Selcom API key
 *   SELCOM_API_SECRET    — your Selcom API secret
 *   SELCOM_VENDOR_ID     — your Selcom vendor/merchant ID
 *   SELCOM_SANDBOX       — "true" for sandbox, "false" for production
 *
 * Selcom Checkout API supports:
 *   • TZS and USD as currencies
 *   • Mobile wallet push payments (M-Pesa, Airtel Money, Tigo Pesa, etc.)
 *   • International card payments (Visa, Mastercard) — requires billing address
 *
 * For international (non-TZ) customers, prices are stored in TZS and converted
 * to USD at the admin-configured exchange rate before submission.
 */
import crypto from "crypto";

// ── Selcom API base URLs
// Production: https://apigw.selcommobile.com
// Sandbox:    https://apigwtest.selcommobile.com
// NOTE: "apigw.selcom.net" is WRONG — it now resolves to Squarespace (ERR_TLS_CERT_ALTNAME_INVALID)
const SELCOM_PRODUCTION_URL = "https://apigw.selcommobile.com";
const SELCOM_SANDBOX_URL    = "https://apigwtest.selcommobile.com";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SelcomOrderParams {
  amount: number;              // in the currency specified
  currency: "TZS" | "USD";
  merchantTransactionId: string;
  buyerPhone: string;          // international format, e.g. 255712345678
  buyerName: string;
  buyerEmail: string;
  invoiceId: string;
  cancelUrl: string;
  redirectUrl: string;
  webhookUrl: string;
  noOfItems?: number;
  // Billing address — required for card payments; optional for mobile-only
  billing?: {
    firstName: string;
    lastName: string;
    address1: string;
    city: string;
    region: string;
    postcode: string;
    country: string;   // ISO 3166 alpha-2, e.g. "TZ", "US", "GB"
    phone: string;
  };
}

export interface SelcomOrderResult {
  success: boolean;
  reference?: string;
  paymentGatewayUrl?: string;  // base64-decoded URL to redirect the customer to
  gatewayBuyerUuid?: string;   // saved per-user for card token reuse
  error?: string;
  raw?: unknown;
}

export interface SelcomStatusResult {
  success: boolean;
  status?: "PENDING" | "COMPLETED" | "CANCELLED" | "USERCANCELLED" | "REJECTED" | "INPROGRESS";
  error?: string;
}

export interface SelcomConfig {
  apiKey: string;
  apiSecret: string;
  vendorId: string;
  sandbox: boolean;
}

// ── Signing (HS256) ───────────────────────────────────────────────────────────
//
// Official algorithm from docs:
//   Step 1: timestamp=<ts>&field1=val1&field2=val2 (timestamp always first,
//           then fields in the exact order listed in Signed-Fields)
//   Step 2: Base64(HMAC_SHA256(signingString, apiSecret))
//   Authorization: SELCOM <Base64(apiKey)>

function makeTimestamp(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00");
}

/** Resolve "billing.firstname" style dotted paths against the request body. */
function resolveField(body: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => {
    if (acc !== null && typeof acc === "object") return (acc as Record<string, unknown>)[key];
    return undefined;
  }, body);
}

function buildSigningString(timestamp: string, fields: string[], body: Record<string, unknown>): string {
  const parts = [`timestamp=${timestamp}`];
  for (const f of fields) {
    const val = resolveField(body, f);
    if (val !== undefined) parts.push(`${f}=${val}`);
  }
  return parts.join("&");
}

function makeHeaders(
  config: SelcomConfig,
  signedFields: string[],
  body: Record<string, unknown>
): Record<string, string> {
  const timestamp = makeTimestamp();
  const signingString = buildSigningString(timestamp, signedFields, body);
  const digest = crypto
    .createHmac("sha256", config.apiSecret)
    .update(signingString)
    .digest("base64");

  return {
    "Content-Type": "application/json;charset=UTF-8",
    "Authorization": `SELCOM ${Buffer.from(config.apiKey).toString("base64")}`,
    "Digest-Method": "HS256",
    "Digest": digest,
    "Timestamp": timestamp,
    "Signed-Fields": signedFields.join(","),
    "Cache-Control": "no-cache",
  };
}

// ── Config loader (env fallback; DB override applied in checkout route) ───────

export function getSelcomConfig(override?: Partial<SelcomConfig>): SelcomConfig | null {
  const apiKey    = override?.apiKey    ?? process.env.SELCOM_API_KEY    ?? "";
  const apiSecret = override?.apiSecret ?? process.env.SELCOM_API_SECRET ?? "";
  const vendorId  = override?.vendorId  ?? process.env.SELCOM_VENDOR_ID  ?? "";
  const sandbox   = override?.sandbox   ?? process.env.SELCOM_SANDBOX !== "false";

  if (!apiKey || !apiSecret || !vendorId) return null;
  return { apiKey, apiSecret, vendorId, sandbox };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Normalise a phone number to Tanzanian/international format (no leading +). */
export function normalisePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("0")) return "255" + digits.slice(1);
  if (digits.startsWith("255")) return digits;
  return digits; // already international, leave as-is
}

/** Decode a base64-encoded URL returned by Selcom. */
function decodeSelcomUrl(encoded: string | undefined): string | undefined {
  if (!encoded) return undefined;
  try { return Buffer.from(encoded, "base64").toString("utf8"); }
  catch { return encoded; }
}

// ── Create Order (full — supports cards + mobile wallets) ─────────────────────
//
// Use this when you have the customer's billing address (supports card payments
// worldwide).  Selcom will display both mobile wallet and card options.

export async function createSelcomOrder(
  params: SelcomOrderParams,
  override?: Partial<SelcomConfig>
): Promise<SelcomOrderResult> {
  const config = getSelcomConfig(override);
  if (!config) {
    return { success: false, error: "Payment gateway not configured. Please contact support." };
  }

  const phone = normalisePhone(params.buyerPhone);
  const [firstName, ...rest] = params.buyerName.trim().split(/\s+/);
  const lastName = rest.join(" ") || firstName;

  // Build the request body. Per official docs, billing is a NESTED object;
  // redirect_url / cancel_url / webhook are base64-encoded.
  const body: Record<string, unknown> = {
    vendor: config.vendorId,
    order_id: params.merchantTransactionId,
    buyer_email: params.buyerEmail,
    buyer_name: params.buyerName,
    buyer_phone: phone,
    amount: Math.round(params.amount),
    currency: params.currency,
    payment_methods: "ALL",          // cards + mobile wallets + QR
    redirect_url: Buffer.from(params.redirectUrl).toString("base64"),
    cancel_url: Buffer.from(params.cancelUrl).toString("base64"),
    webhook: Buffer.from(params.webhookUrl).toString("base64"),
    buyer_remarks: "Service payment",
    merchant_remarks: `Invoice ${params.invoiceId}`,
    no_of_items: params.noOfItems ?? 1,
    header_colour: "#0F4C8A",
    link_colour: "#0F4C8A",
    button_colour: "#0F4C8A",
    expiry: 60,
  };

  // Billing object — nested; REQUIRED for card payments (create-order)
  const b = params.billing;
  if (b) {
    body.billing = {
      firstname: b.firstName,
      lastname: b.lastName,
      address_1: b.address1,
      address_2: "",
      city: b.city,
      state_or_region: b.region,
      postcode_or_pobox: b.postcode,
      country: b.country,
      phone: normalisePhone(b.phone),
    };
  }

  // Signed-Fields must list EVERY field we send. Nested billing fields use
  // dotted leaf names (billing.firstname, ...) exactly as the docs example.
  const signedFields = [
    "vendor", "order_id", "buyer_email", "buyer_name", "buyer_phone",
    "amount", "currency", "payment_methods",
    "redirect_url", "cancel_url", "webhook",
    "buyer_remarks", "merchant_remarks", "no_of_items",
    "header_colour", "link_colour", "button_colour", "expiry",
  ];
  if (b) {
    signedFields.push(
      "billing.firstname", "billing.lastname", "billing.address_1",
      "billing.address_2", "billing.city", "billing.state_or_region",
      "billing.postcode_or_pobox", "billing.country", "billing.phone",
    );
  }

  try {
    const headers = makeHeaders(config, signedFields, body);
    const endpoint = b
      ? "/c2b/v1/checkout/create-order"
      : "/c2b/v1/checkout/create-order-minimal";

    const baseUrl = config.sandbox ? SELCOM_SANDBOX_URL : SELCOM_PRODUCTION_URL;
    const url = `${baseUrl}${endpoint}`;
    console.log(`[Selcom] POST ${url} vendor=${config.vendorId} sandbox=${config.sandbox} currency=${params.currency} amount=${Math.round(params.amount)}`);

    const res = await fetch(url, {
      signal: AbortSignal.timeout(25000),
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });

    // Capture raw text first so we can log it if JSON parse fails
    const rawText = await res.text();
    console.log(`[Selcom] HTTP ${res.status} response: ${rawText.slice(0, 500)}`);

    let data: {
      resultcode?: string;
      result?: string;
      message?: string;
      data?: Array<{
        payment_gateway_url?: string;
        gateway_buyer_uuid?: string;
        reference?: string;
      }>;
    };
    try {
      data = JSON.parse(rawText);
    } catch {
      return {
        success: false,
        error: `Selcom returned non-JSON response (HTTP ${res.status}). Check server logs.`,
      };
    }

    if (data.resultcode === "000" || data.result === "SUCCESS") {
      const row = data.data?.[0];
      return {
        success: true,
        reference: row?.reference ?? params.merchantTransactionId,
        paymentGatewayUrl: decodeSelcomUrl(row?.payment_gateway_url),
        gatewayBuyerUuid: row?.gateway_buyer_uuid,
      };
    }

    console.error("[Selcom] Order creation failed:", data);
    return { success: false, error: data.message || "Payment order creation failed.", raw: data };
  } catch (err) {
    console.error("[Selcom] Network/timeout error:", err);
    return { success: false, error: "Could not reach payment gateway. Please try again." };
  }
}

// ── Query Order Status ────────────────────────────────────────────────────────

export async function querySelcomOrder(
  orderId: string,
  override?: Partial<SelcomConfig>
): Promise<SelcomStatusResult> {
  const config = getSelcomConfig(override);
  if (!config) return { success: false, error: "Payment gateway not configured." };

  const body = { order_id: orderId };
  const signedFields = ["order_id"];

  try {
    const headers = makeHeaders(config, signedFields, body);
    const baseUrl = config.sandbox ? SELCOM_SANDBOX_URL : SELCOM_PRODUCTION_URL;
    const res = await fetch(
      `${baseUrl}/c2b/v1/checkout/order-status?order_id=${encodeURIComponent(orderId)}`,
      {
        signal: AbortSignal.timeout(15000),
        method: "GET",
        headers,
      }
    );
    const data = await res.json() as {
      resultcode?: string;
      data?: Array<{ payment_status?: string }>;
    };
    if (data.resultcode === "000") {
      const status = data.data?.[0]?.payment_status as SelcomStatusResult["status"];
      return { success: true, status };
    }
    return { success: false, error: "Order status query failed." };
  } catch {
    return { success: false, error: "Network error." };
  }
}

// ── Test connection (for admin) ───────────────────────────────────────────────

export async function testSelcomConnection(
  override?: Partial<SelcomConfig>
): Promise<{ success: boolean; message: string }> {
  const config = getSelcomConfig(override);
  if (!config) return { success: false, message: "API key, secret and vendor ID are required." };

  // List orders for today — a cheap read-only call to verify credentials
  const today = new Date().toISOString().slice(0, 10);
  const body = { fromdate: today, todate: today };
  const signedFields = ["fromdate", "todate"];

  try {
    const headers = makeHeaders(config, signedFields, body);
    const baseUrl = config.sandbox ? SELCOM_SANDBOX_URL : SELCOM_PRODUCTION_URL;
    const res = await fetch(
      `${baseUrl}/c2b/v1/checkout/list-orders?fromdate=${today}&todate=${today}`,
      { signal: AbortSignal.timeout(10000), method: "GET", headers }
    );
    const data = await res.json() as { resultcode?: string; result?: string; message?: string };
    if (data.resultcode === "000" || data.result === "SUCCESS") {
      return { success: true, message: "Connection successful — Selcom API credentials are valid." };
    }
    return {
      success: false,
      message: `Selcom responded: ${data.message ?? data.result ?? "Unknown error"} (code ${data.resultcode})`,
    };
  } catch (err) {
    return {
      success: false,
      message: `Network error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
