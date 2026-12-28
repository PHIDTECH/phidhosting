import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createSelcomOrder } from "@/lib/selcom";
import { rateLimit } from "@/lib/rate-limit";
import { z } from "zod";
import crypto from "crypto";

const schema = z.object({
  invoiceId: z.string().min(1),
  /**
   * Optional: customer's country code (ISO 3166 alpha-2).
   * When provided we decide whether to convert TZS → USD for
   * the Selcom submission and whether to include billing address
   * for international card support.
   */
  countryCode: z.string().length(2).optional(),
  /**
   * Optional: buyer phone supplied at checkout time (e.g. 0712345678 or 255712345678).
   * Falls back to the phone on the user's profile.
   */
  buyerPhone: z.string().max(20).optional(),
});

/** Load Selcom credentials + exchange rates from SystemSettings, with .env fallback */
async function loadPaymentConfig() {
  const keys = [
    "selcom.api_key",
    "selcom.api_secret",
    "selcom.vendor_id",
    "selcom.sandbox",
    "selcom.webhook_secret",
    "exchange.USD_TZS",
  ];
  const rows = await prisma.systemSetting.findMany({ where: { key: { in: keys } } });
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));

  return {
    apiKey:    s["selcom.api_key"]    || process.env.SELCOM_API_KEY    || "",
    apiSecret: s["selcom.api_secret"] || process.env.SELCOM_API_SECRET || "",
    vendorId:  s["selcom.vendor_id"]  || process.env.SELCOM_VENDOR_ID  || "",
    sandbox:   (s["selcom.sandbox"] ?? process.env.SELCOM_SANDBOX ?? "true") !== "false",
    webhookSecret: s["selcom.webhook_secret"] || process.env.SELCOM_WEBHOOK_SECRET || "",
    usdTzsRate: parseFloat(s["exchange.USD_TZS"] ?? "2550"),
  };
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
    if (!rateLimit(`checkout:${session.user.id}`, 15, 60 * 60 * 1000).allowed) {
      return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 });
    }

    const body = await req.json();
    const { invoiceId, countryCode, buyerPhone: bodyPhone } = schema.parse(body);

    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId, userId: session.user.id },
      select: {
        id: true,
        invoiceNumber: true,
        total: true,
        amountPaid: true,
        currency: true,
        status: true,
        user: {
          select: {
            name: true,
            email: true,
            phone: true,
            profile: {
              select: {
                city: true,
                country: true,
                address1: true,
                postalCode: true,
              },
            },
          },
        },
      },
    });

    if (!invoice) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });

    // Selcom requires a valid phone number — reject early with a clear message
    // so the user knows exactly what to fix before we try to create the order.
    const rawPhone = bodyPhone ?? invoice.user.phone ?? "";
    const phoneDigits = String(rawPhone).replace(/\D/g, "");
    if (phoneDigits.length < 9) {
      return NextResponse.json(
        { error: "A valid phone number is required for payment. Please add your phone number in Account → Profile, then try again." },
        { status: 422 }
      );
    }
    if (!["UNPAID", "OVERDUE", "PARTIALLY_PAID"].includes(invoice.status)) {
      return NextResponse.json({ error: "Invoice is not payable." }, { status: 400 });
    }

    const remaining = invoice.total - invoice.amountPaid;
    if (remaining <= 0) return NextResponse.json({ error: "Invoice is already paid." }, { status: 400 });

    // ── Load credentials from DB ──────────────────────────────────────
    const cfg = await loadPaymentConfig();
    if (!cfg.apiKey || !cfg.apiSecret || !cfg.vendorId) {
      return NextResponse.json(
        { error: "Payment gateway is not configured. Please contact support." },
        { status: 503 }
      );
    }

    // ── Currency decision ─────────────────────────────────────────────
    // All invoices are stored in TZS.  Selcom Checkout accepts TZS and USD.
    // - Default: submit in TZS (Tanzania customers, or unknown location)
    // - Only convert to USD when the customer has explicitly provided a
    //   non-TZ country code, either in the request or on their profile.
    // This avoids accidentally converting TZ customers due to a null profile.
    const profileCountry = invoice.user.profile?.country;
    // Treat null/empty/"TZ" all as Tanzania
    const resolvedCountry = (countryCode ?? profileCountry ?? "TZ").toUpperCase().trim();
    const isInternational = resolvedCountry !== "TZ" && resolvedCountry !== "";

    let submitAmount: number;
    let submitCurrency: "TZS" | "USD";

    if (isInternational) {
      // Selcom requires whole units — round UP to whole dollars so the
      // customer is never undercharged (they can then be refunded/adjusted).
      submitAmount = Math.ceil(remaining / cfg.usdTzsRate);
      submitCurrency = "USD";
    } else {
      submitAmount = Math.round(remaining);
      submitCurrency = "TZS";
    }

    const baseUrl = process.env.AUTH_URL || process.env.NEXTAUTH_URL || "http://localhost:3000";
    const merchantTxId = `PH-${invoice.invoiceNumber}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

    // ── Build billing address for card-capable order ──────────────────
    const profile = invoice.user.profile;
    const [firstName, ...rest] = (invoice.user.name ?? invoice.user.email).trim().split(/\s+/);
    const lastName = rest.join(" ") || firstName;
    const billing = {
      firstName,
      lastName,
      address1: profile?.address1 ?? "N/A",
      city: profile?.city ?? (isInternational ? "N/A" : "Dar es Salaam"),
      region: profile?.city ?? (isInternational ? "N/A" : "Dar es Salaam"),
      postcode: profile?.postalCode ?? "00000",
      country: resolvedCountry || "TZ",
      phone: rawPhone || "255000000000",
    };

    // Record a pending payment at the original TZS amount (always keep TZS in DB)
    const payment = await prisma.payment.create({
      data: {
        userId: session.user.id,
        invoiceId: invoice.id,
        amount: remaining,          // always TZS in DB
        currency: "TZS",
        status: "PENDING",
        reference: merchantTxId,
        method: "SELCOM",
      },
    });

    // Webhook URL — include webhook secret if configured
    const webhookUrl = cfg.webhookSecret
      ? `${baseUrl}/api/payments/selcom/callback?secret=${cfg.webhookSecret}`
      : `${baseUrl}/api/payments/selcom/callback`;

    const result = await createSelcomOrder(
      {
        amount: submitAmount,
        currency: submitCurrency,
        merchantTransactionId: merchantTxId,
        buyerPhone: rawPhone,
        buyerName: invoice.user.name ?? invoice.user.email,
        buyerEmail: invoice.user.email,
        invoiceId: invoice.id,
        cancelUrl: `${baseUrl}/dashboard/invoices?payment=cancelled`,
        redirectUrl: `${baseUrl}/dashboard/invoices?payment=success&ref=${merchantTxId}`,
        webhookUrl,
        noOfItems: 1,
        billing,
      },
      {
        apiKey: cfg.apiKey,
        apiSecret: cfg.apiSecret,
        vendorId: cfg.vendorId,
        sandbox: cfg.sandbox,
      }
    );

    if (!result.success) {
      await prisma.payment.update({ where: { id: payment.id }, data: { status: "FAILED" } });
      return NextResponse.json({ error: result.error }, { status: 502 });
    }

    await prisma.payment.update({
      where: { id: payment.id },
      data: { gatewayRef: result.reference },
    });

    return NextResponse.json({
      success: true,
      paymentUrl: result.paymentGatewayUrl,
      reference: merchantTxId,
      currency: submitCurrency,
      amount: submitAmount,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0].message }, { status: 400 });
    }
    console.error("[Selcom checkout]", err);
    return NextResponse.json({ error: "Payment initiation failed." }, { status: 500 });
  }
}
