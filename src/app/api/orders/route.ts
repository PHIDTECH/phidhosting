import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { validateCoupon } from "@/lib/coupons";
import { sendInvoiceEmail } from "@/lib/mailer";

const itemSchema = z.object({
  type: z.enum(["HOSTING", "EMAIL", "DOMAIN"]),
  packageId: z.string().optional(),
  domain: z.string().min(4).max(253).toLowerCase(),
  billingPeriod: z.enum(["MONTHLY", "ANNUALLY", "BIENNIALLY"]).default("ANNUALLY"),
});

const schema = z.object({
  items: z.array(itemSchema).min(1).max(20),
  couponCode: z.string().min(2).max(50).optional(),
});

const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z]{2,})+$/;

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
    if (!rateLimit(`orders:${session.user.id}`, 20, 60 * 60 * 1000).allowed) {
      return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 });
    }

    const { items, couponCode } = schema.parse(await req.json());

    interface Resolved {
      type: string;
      productName: string;
      domain: string;
      billingPeriod: string;
      unitPrice: number;
      currency: string;
      hostingPackageId?: string;
      emailPackageId?: string;
      domainExtensionId?: string;
    }

    const resolved: Resolved[] = [];

    for (const item of items) {
      if (!DOMAIN_RE.test(item.domain)) {
        return NextResponse.json({ error: `Invalid domain: ${item.domain}` }, { status: 400 });
      }

      if (item.type === "HOSTING") {
        if (!item.packageId) {
          return NextResponse.json({ error: "Hosting package required." }, { status: 400 });
        }
        const price = await prisma.hostingPackagePrice.findUnique({
          where: {
            packageId_billingPeriod: {
              packageId: item.packageId,
              billingPeriod: item.billingPeriod,
            },
            isActive: true,
          },
          include: { package: true },
        });
        if (!price || !price.package.isActive) {
          return NextResponse.json({ error: "Package not available for that billing period." }, { status: 400 });
        }
        resolved.push({
          type: "HOSTING",
          productName: price.package.name,
          domain: item.domain,
          billingPeriod: item.billingPeriod,
          unitPrice: price.price,
          currency: price.currency,
          hostingPackageId: item.packageId,
        });
      } else if (item.type === "EMAIL") {
        if (!item.packageId) {
          return NextResponse.json({ error: "Email package required." }, { status: 400 });
        }
        const price = await prisma.emailPackagePrice.findUnique({
          where: {
            packageId_billingPeriod: {
              packageId: item.packageId,
              billingPeriod: item.billingPeriod,
            },
            isActive: true,
          },
          include: { package: true },
        });
        if (!price || !price.package.isActive) {
          return NextResponse.json({ error: "Email package not available for that billing period." }, { status: 400 });
        }
        resolved.push({
          type: "EMAIL",
          productName: price.package.name,
          domain: item.domain,
          billingPeriod: item.billingPeriod,
          unitPrice: price.price,
          currency: price.currency,
          emailPackageId: item.packageId,
        });
      } else {
        const tld = "." + item.domain.split(".").slice(1).join(".");
        const extension = await prisma.domainExtension.findUnique({ where: { tld, isActive: true } });
        if (!extension) {
          return NextResponse.json({ error: `${tld} is not a supported extension.` }, { status: 400 });
        }
        const existing = await prisma.domain.findUnique({ where: { domainName: item.domain } });
        if (existing) {
          return NextResponse.json({ error: `${item.domain} is already registered.` }, { status: 409 });
        }
        resolved.push({
          type: "DOMAIN",
          productName: `${item.domain} registration`,
          domain: item.domain,
          billingPeriod: "ANNUALLY",
          unitPrice: extension.registrationPrice,
          currency: extension.currency,
          domainExtensionId: extension.id,
        });
      }
    }

    const subtotal = resolved.reduce((s, i) => s + i.unitPrice, 0);
    const currency = resolved[0]?.currency ?? "TZS";
    const suffix = Date.now().toString(36).toUpperCase();

    // Coupon — validated server-side, never trust the client's amount
    let discount = 0;
    let couponId: string | null = null;
    if (couponCode) {
      const itemTypes = [...new Set(resolved.map((i) => i.type))];
      const result = await validateCoupon(couponCode, subtotal, itemTypes);
      if (!result.valid) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      discount = result.discount ?? 0;
      const coupon = await prisma.coupon.findUnique({ where: { code: result.coupon!.code } });
      couponId = coupon?.id ?? null;
      if (coupon) {
        await prisma.coupon.update({
          where: { id: coupon.id },
          data: { usedCount: { increment: 1 } },
        });
      }
    }

    // Spread the discount proportionally across items so item totals sum to the order total
    let allocated = 0;
    const discounted = resolved.map((i, idx) => {
      const share =
        idx === resolved.length - 1
          ? discount - allocated // last item takes the rounding remainder
          : Math.round(discount * (i.unitPrice / subtotal));
      allocated += share;
      return { ...i, discount: share, total: i.unitPrice - share };
    });
    const total = subtotal - discount;

    const order = await prisma.order.create({
      data: {
        orderNumber: `PHD-${suffix}`,
        userId: session.user.id,
        status: "PENDING",
        currency,
        subtotal,
        discount,
        total,
        couponCode: couponId ? couponCode!.trim().toUpperCase() : null,
        couponId,
        items: {
          create: discounted.map((i) => ({
            type: i.type,
            productName: i.productName,
            domain: i.domain,
            billingPeriod: i.billingPeriod,
            quantity: 1,
            unitPrice: i.unitPrice,
            discount: i.discount,
            total: i.total,
            hostingPackageId: i.hostingPackageId,
            emailPackageId: i.emailPackageId,
            domainExtensionId: i.domainExtensionId,
          })),
        },
        invoice: {
          create: {
            invoiceNumber: `INV-${suffix}`,
            userId: session.user.id,
            status: "UNPAID",
            currency,
            subtotal,
            discount,
            total,
            dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            items: {
              create: discounted.map((i) => ({
                description: `${i.productName} — ${i.domain} (${i.billingPeriod.toLowerCase()})`,
                quantity: 1,
                unitPrice: i.unitPrice,
                discount: i.discount,
                total: i.total,
              })),
            },
          },
        },
      },
      select: { id: true, orderNumber: true, invoice: { select: { id: true, invoiceNumber: true } } },
    });

    // Email the itemised invoice to the customer (fire-and-forget — never block checkout)
    sendInvoiceEmail(order.invoice!.id).catch((e) =>
      console.error("[Orders] invoice email failed:", e)
    );

    return NextResponse.json({
      success: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      invoiceId: order.invoice!.id,
      invoiceNumber: order.invoice!.invoiceNumber,
    }, { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid order" }, { status: 400 });
    }
    console.error("[Orders]", err);
    return NextResponse.json({ error: "Could not create order." }, { status: 500 });
  }
}
