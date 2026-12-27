import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notifyPaymentReceived } from "@/lib/notifications";
import { sendPaymentReceiptEmail } from "@/lib/mailer";
import { sendSms } from "@/lib/sms";
import { provisionOrder } from "@/lib/provisioning";
import { querySelcomOrder } from "@/lib/selcom";

/**
 * Selcom payment webhook.
 *
 * Security: the callback body is NEVER trusted on its own. A payment is only
 * credited when BOTH hold:
 *   1. If SELCOM_WEBHOOK_SECRET is configured, the caller must present it as
 *      ?secret=… (the URL registered with Selcom includes it).
 *   2. The order's payment_status is verified server-side against Selcom's
 *      order-status API (checkout/order-status) — a spoofed body alone can
 *      never mark a payment COMPLETED.
 *
 * Dev escape hatch: when Selcom credentials are not configured at all, the
 * callback only runs when SELCOM_ALLOW_UNVERIFIED_CALLBACK=true is set.
 */
export async function POST(req: NextRequest) {
  try {
    // Webhook secret: DB setting takes precedence over .env
    const dbSecret = await prisma.systemSetting
      .findUnique({ where: { key: "selcom.webhook_secret" } })
      .then((r) => r?.value || "")
      .catch(() => "");
    const webhookSecret = dbSecret || process.env.SELCOM_WEBHOOK_SECRET || "";
    if (webhookSecret) {
      const presented = new URL(req.url).searchParams.get("secret");
      if (presented !== webhookSecret) {
        return NextResponse.json({ result: "FAIL", message: "Unauthorized" }, { status: 401 });
      }
    }

    const body = await req.json() as {
      order_id?: string;
      reference?: string;
      resultcode?: string;
      result?: string;
      payment_status?: string;
      amount?: number;
      msisdn?: string;
    };

    const orderId = body.order_id ?? body.reference;

    if (!orderId) {
      return NextResponse.json({ result: "FAIL", message: "Missing order_id" }, { status: 400 });
    }

    const payment = await prisma.payment.findUnique({
      where: { reference: orderId },
      include: {
        invoice: { select: { id: true, invoiceNumber: true, total: true, amountPaid: true, userId: true, orderId: true } },
        user: { select: { name: true, phone: true, email: true } },
      },
    });

    if (!payment) {
      return NextResponse.json({ result: "FAIL", message: "Payment not found" }, { status: 404 });
    }

    // Idempotent: already credited — acknowledge and stop.
    if (payment.status === "COMPLETED") {
      return NextResponse.json({ result: "SUCCESS" });
    }

    // Load Selcom credentials from DB (fall back to .env)
    const cfgRows = await prisma.systemSetting.findMany({
      where: { key: { in: ["selcom.api_key", "selcom.api_secret", "selcom.vendor_id", "selcom.sandbox"] } },
    }).catch(() => [] as { key: string; value: string }[]);
    const cfgMap = Object.fromEntries(cfgRows.map((r) => [r.key, r.value]));
    const selcomOverride = {
      apiKey:    cfgMap["selcom.api_key"]    || process.env.SELCOM_API_KEY    || "",
      apiSecret: cfgMap["selcom.api_secret"] || process.env.SELCOM_API_SECRET || "",
      vendorId:  cfgMap["selcom.vendor_id"]  || process.env.SELCOM_VENDOR_ID  || "",
      sandbox:   (cfgMap["selcom.sandbox"] ?? process.env.SELCOM_SANDBOX ?? "true") !== "false",
    };

    const selcomConfigured = !!(selcomOverride.apiKey && selcomOverride.apiSecret);
    const allowUnverified = !selcomConfigured && process.env.SELCOM_ALLOW_UNVERIFIED_CALLBACK === "true";

    let verified: boolean;
    if (allowUnverified) {
      verified =
        body.resultcode === "000" ||
        body.result === "SUCCESS" ||
        body.payment_status === "COMPLETED";
    } else {
      // Authoritative server-side verification — never trust the posted flags.
      const status = await querySelcomOrder(orderId, selcomOverride);
      if (!status.success) {
        console.error(`[Selcom callback] order-status check failed for ${orderId}: ${status.error}`);
        return NextResponse.json({ result: "FAIL", message: "Verification failed" }, { status: 502 });
      }
      verified = status.status === "COMPLETED";
    }

    if (verified) {
      // Credit the recorded invoice amount — never an amount from the request body.
      const paidAmount = payment.amount;
      const newAmountPaid = payment.invoice.amountPaid + paidAmount;
      const fullyPaid = newAmountPaid >= payment.invoice.total;

      await prisma.$transaction([
        prisma.payment.update({
          where: { id: payment.id },
          data: { status: "COMPLETED", paidAt: new Date() },
        }),
        prisma.invoice.update({
          where: { id: payment.invoice.id },
          data: {
            amountPaid: newAmountPaid,
            status: fullyPaid ? "PAID" : "PARTIALLY_PAID",
          },
        }),
      ]);

      // Log transaction
      await prisma.paymentTransaction.create({
        data: {
          paymentId: payment.id,
          type: "PAYMENT",
          status: "COMPLETED",
          amount: paidAmount,
          currency: payment.currency,
          reference: orderId,
          rawResponse: JSON.stringify(body),
        },
      });

      // Audit trail
      await prisma.auditLog.create({
        data: {
          action: "payment.verified",
          resource: "Payment",
          resourceId: payment.id,
          details: `Selcom payment ${orderId} verified and credited (${payment.currency} ${paidAmount})`,
        },
      });

      // In-system notification + SMS receipt
      notifyPaymentReceived(
        payment.invoice.userId,
        payment.invoice.invoiceNumber,
        paidAmount,
        payment.currency
      ).catch(() => {});

      // Email payment receipt to the customer
      sendPaymentReceiptEmail(payment.invoice.id).catch((e) =>
        console.error("[Selcom] receipt email failed:", e)
      );

      if (payment.user.phone) {
        const msg = `PHIDHOSTING: Payment of ${payment.currency} ${paidAmount.toFixed(2)} received for invoice ${payment.invoice.invoiceNumber}. Thank you!`;
        sendSms(payment.user.phone, msg).catch(() => {});
      }

      // Provision services once the invoice is fully paid
      if (fullyPaid && payment.invoice.orderId) {
        provisionOrder(payment.invoice.orderId).catch((e) =>
          console.error("[Provisioning] provisionOrder failed:", e)
        );
      }
    } else {
      await prisma.payment.update({
        where: { id: payment.id },
        data: { status: "FAILED" },
      });
    }

    return NextResponse.json({ result: "SUCCESS" });
  } catch (err) {
    console.error("[Selcom callback]", err);
    return NextResponse.json({ result: "FAIL", message: "Internal error" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const orderId = searchParams.get("order_id") ?? searchParams.get("reference");
  if (!orderId) return NextResponse.redirect(new URL("/dashboard/invoices", req.url));
  return NextResponse.redirect(new URL(`/dashboard/invoices?ref=${orderId}`, req.url));
}
