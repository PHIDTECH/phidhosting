/**
 * Force-sync the product catalog (prisma/catalog.ts) into the database.
 *
 * Unlike `seed.ts` (create-only), this UPDATES existing rows:
 *  - Domain extensions: upserted by TLD (prices, currency, flags)
 *  - Hosting/email packages: matched to catalog entries by sortOrder
 *    position (existing slugs get renamed to catalog slugs), prices
 *    overwritten, extra active packages deactivated
 *
 * Usage:  npx tsx prisma/sync-products.ts
 */
import { PrismaClient } from "@prisma/client";
import { domainExtensions, hostingPackages, emailPackages } from "./catalog";

const prisma = new PrismaClient();

async function syncHosting() {
  const existing = await prisma.hostingPackage.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

  for (let i = 0; i < hostingPackages.length; i++) {
    const cat = hostingPackages[i];
    const { pricing, features, ...rest } = cat;
    const data = { ...rest, features: JSON.stringify(features), isActive: true };

    const pkg = existing[i]
      ? await prisma.hostingPackage.update({ where: { id: existing[i].id }, data })
      : await prisma.hostingPackage.create({ data });

    for (const price of pricing) {
      await prisma.hostingPackagePrice.upsert({
        where: {
          packageId_billingPeriod: {
            packageId: pkg.id,
            billingPeriod: price.billingPeriod,
          },
        },
        update: {
          price: price.price,
          compareAtPrice: price.compareAtPrice ?? null,
          currency: "TZS",
          isActive: true,
        },
        create: {
          packageId: pkg.id,
          billingPeriod: price.billingPeriod,
          price: price.price,
          compareAtPrice: price.compareAtPrice ?? null,
          currency: "TZS",
          isActive: true,
        },
      });
    }
    console.log(`  hosting: ${cat.name} (${cat.slug})`);
  }

  // Deactivate leftover packages not in the catalog (e.g. old PREMIUM)
  for (const extra of existing.slice(hostingPackages.length)) {
    await prisma.hostingPackage.update({
      where: { id: extra.id },
      data: { isActive: false },
    });
    console.log(`  hosting: deactivated ${extra.name} (${extra.slug})`);
  }
}

async function syncEmail() {
  const existing = await prisma.emailPackage.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

  for (let i = 0; i < emailPackages.length; i++) {
    const cat = emailPackages[i];
    const { pricing, features, ...rest } = cat;
    const data = { ...rest, features: JSON.stringify(features), isActive: true };

    const pkg = existing[i]
      ? await prisma.emailPackage.update({ where: { id: existing[i].id }, data })
      : await prisma.emailPackage.create({ data });

    for (const price of pricing) {
      await prisma.emailPackagePrice.upsert({
        where: {
          packageId_billingPeriod: {
            packageId: pkg.id,
            billingPeriod: price.billingPeriod,
          },
        },
        update: {
          price: price.price,
          compareAtPrice: price.compareAtPrice ?? null,
          currency: "TZS",
          isActive: true,
        },
        create: {
          packageId: pkg.id,
          billingPeriod: price.billingPeriod,
          price: price.price,
          compareAtPrice: price.compareAtPrice ?? null,
          currency: "TZS",
          isActive: true,
        },
      });
    }
    console.log(`  email: ${cat.name} (${cat.slug})`);
  }

  for (const extra of existing.slice(emailPackages.length)) {
    await prisma.emailPackage.update({
      where: { id: extra.id },
      data: { isActive: false },
    });
    console.log(`  email: deactivated ${extra.name} (${extra.slug})`);
  }
}

async function syncExtensions() {
  for (const ext of domainExtensions) {
    await prisma.domainExtension.upsert({
      where: { tld: ext.tld },
      update: {
        registrationPrice: ext.registrationPrice,
        renewalPrice: ext.renewalPrice,
        transferPrice: ext.transferPrice,
        isFeatured: ext.isFeatured ?? false,
        sortOrder: ext.sortOrder,
        eligibilityReq: ext.eligibilityReq ?? null,
        currency: "TZS",
        isActive: true,
      },
      create: { ...ext, currency: "TZS", isActive: true },
    });
    console.log(`  tld: ${ext.tld} → TZS ${ext.registrationPrice}`);
  }
}

async function main() {
  console.log("Syncing product catalog → database...\n");
  console.log("Domain extensions:");
  await syncExtensions();
  console.log("\nHosting packages:");
  await syncHosting();
  console.log("\nEmail packages:");
  await syncEmail();
  console.log("\n✅ Catalog synced.");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
