import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { z } from "zod";

const ADMIN_ROLES = ["SUPER_ADMIN", "ADMIN", "FINANCE"];

const money = z.number().min(0).max(1_000_000_000);

const intOrNull = z.number().int().min(-1).max(1_000_000).nullable();

const schema = z.object({
  extensions: z.array(
    z.object({
      id: z.string(),
      registrationPrice: money,
      renewalPrice: money,
      transferPrice: money.nullable(),
      currency: z.string().length(3).toUpperCase(),
      isActive: z.boolean(),
      isFeatured: z.boolean(),
    })
  ),
  hostingPackages: z.array(
    z.object({
      id: z.string(),
      name: z.string().min(1).max(100),
      shortDescription: z.string().max(500).nullable(),
      storageGB: z.number().int().min(0).max(1_000_000),
      bandwidthGB: intOrNull,
      maxWebsites: z.number().int().min(0).max(1_000_000),
      maxEmailAccounts: intOrNull,
      maxDatabases: intOrNull,
      maxSubdomains: intOrNull,
      features: z.array(z.string().max(300)).max(50),
      isFeatured: z.boolean(),
      isActive: z.boolean(),
    })
  ),
  emailPackages: z.array(
    z.object({
      id: z.string(),
      name: z.string().min(1).max(100),
      shortDescription: z.string().max(500).nullable(),
      maxMailboxes: z.number().int().min(0).max(1_000_000),
      mailboxQuotaGB: z.number().int().min(0).max(1_000_000),
      features: z.array(z.string().max(300)).max(50),
      isFeatured: z.boolean(),
      isActive: z.boolean(),
    })
  ),
  hostingPrices: z.array(
    z.object({
      id: z.string(),
      price: money,
      compareAtPrice: money.nullable(),
      currency: z.string().length(3).toUpperCase(),
      isActive: z.boolean(),
    })
  ),
  emailPrices: z.array(
    z.object({
      id: z.string(),
      price: money,
      compareAtPrice: money.nullable(),
      currency: z.string().length(3).toUpperCase(),
      isActive: z.boolean(),
    })
  ),
});

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user || !ADMIN_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const { extensions, hostingPackages, emailPackages, hostingPrices, emailPrices } = parsed.data;

  await prisma.$transaction([
    ...hostingPackages.map((p) =>
      prisma.hostingPackage.update({
        where: { id: p.id },
        data: {
          name: p.name,
          shortDescription: p.shortDescription,
          storageGB: p.storageGB,
          bandwidthGB: p.bandwidthGB,
          maxWebsites: p.maxWebsites,
          maxEmailAccounts: p.maxEmailAccounts,
          maxDatabases: p.maxDatabases,
          maxSubdomains: p.maxSubdomains,
          features: JSON.stringify(p.features),
          isFeatured: p.isFeatured,
          isActive: p.isActive,
        },
      })
    ),
    ...emailPackages.map((p) =>
      prisma.emailPackage.update({
        where: { id: p.id },
        data: {
          name: p.name,
          shortDescription: p.shortDescription,
          maxMailboxes: p.maxMailboxes,
          mailboxQuotaGB: p.mailboxQuotaGB,
          features: JSON.stringify(p.features),
          isFeatured: p.isFeatured,
          isActive: p.isActive,
        },
      })
    ),
    ...extensions.map((e) =>
      prisma.domainExtension.update({
        where: { id: e.id },
        data: {
          registrationPrice: e.registrationPrice,
          renewalPrice: e.renewalPrice,
          transferPrice: e.transferPrice,
          currency: e.currency,
          isActive: e.isActive,
          isFeatured: e.isFeatured,
        },
      })
    ),
    ...hostingPrices.map((p) =>
      prisma.hostingPackagePrice.update({
        where: { id: p.id },
        data: {
          price: p.price,
          compareAtPrice: p.compareAtPrice,
          currency: p.currency,
          isActive: p.isActive,
        },
      })
    ),
    ...emailPrices.map((p) =>
      prisma.emailPackagePrice.update({
        where: { id: p.id },
        data: {
          price: p.price,
          compareAtPrice: p.compareAtPrice,
          currency: p.currency,
          isActive: p.isActive,
        },
      })
    ),
    prisma.auditLog.create({
      data: {
        userId: session.user.id,
        action: "pricing.update",
        resource: "Pricing",
        details: `Updated ${extensions.length} extension(s), ${hostingPackages.length} hosting package(s), ${emailPackages.length} email package(s), ${hostingPrices.length} hosting price(s), ${emailPrices.length} email price(s)`,
      },
    }),
  ]);

  return NextResponse.json({ success: true });
}
