import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import type { Metadata } from "next";
import { PricingClient } from "./PricingClient";

export const metadata: Metadata = { title: "Pricing" };

const ADMIN_ROLES = ["SUPER_ADMIN", "ADMIN", "FINANCE"];

function parseFeatures(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((f) => typeof f === "string") : [];
  } catch {
    return [];
  }
}

export default async function PricingPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!ADMIN_ROLES.includes(session.user.role)) redirect("/admin");

  const [extensions, hostingPackages, emailPackages] = await Promise.all([
    prisma.domainExtension.findMany({
      orderBy: [{ sortOrder: "asc" }, { tld: "asc" }],
    }),
    prisma.hostingPackage.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { pricing: { orderBy: { billingPeriod: "asc" } } },
    }),
    prisma.emailPackage.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { pricing: { orderBy: { billingPeriod: "asc" } } },
    }),
  ]);

  return (
    <PricingClient
      extensions={extensions.map((e) => ({
        id: e.id,
        tld: e.tld,
        registrationPrice: e.registrationPrice,
        renewalPrice: e.renewalPrice,
        transferPrice: e.transferPrice,
        currency: e.currency,
        isActive: e.isActive,
        isFeatured: e.isFeatured,
      }))}
      hostingPackages={hostingPackages.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        shortDescription: p.shortDescription,
        storageGB: p.storageGB,
        bandwidthGB: p.bandwidthGB,
        maxWebsites: p.maxWebsites,
        maxEmailAccounts: p.maxEmailAccounts,
        maxDatabases: p.maxDatabases,
        maxSubdomains: p.maxSubdomains,
        features: parseFeatures(p.features),
        isFeatured: p.isFeatured,
        isActive: p.isActive,
        prices: p.pricing.map((pr) => ({
          id: pr.id,
          billingPeriod: pr.billingPeriod,
          price: pr.price,
          compareAtPrice: pr.compareAtPrice,
          currency: pr.currency,
          isActive: pr.isActive,
        })),
      }))}
      emailPackages={emailPackages.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        shortDescription: p.shortDescription,
        maxMailboxes: p.maxMailboxes,
        mailboxQuotaGB: p.mailboxQuotaGB,
        features: parseFeatures(p.features),
        isFeatured: p.isFeatured,
        isActive: p.isActive,
        prices: p.pricing.map((pr) => ({
          id: pr.id,
          billingPeriod: pr.billingPeriod,
          price: pr.price,
          compareAtPrice: pr.compareAtPrice,
          currency: pr.currency,
          isActive: pr.isActive,
        })),
      }))}
    />
  );
}
