/**
 * Upserts the Christmas & New Year 20% promo coupon.
 * Run:  npx tsx prisma/sync-promo.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const coupon = await prisma.coupon.upsert({
    where: { code: "KRISMASI20" },
    update: {
      name: "Christmas & New Year — 20% OFF",
      type: "PERCENT",
      value: 20,
      validFrom: new Date("2026-12-24T00:00:00+03:00"),
      validTo: new Date("2027-01-31T23:59:59+03:00"),
      isActive: true,
      applicableTo: null,
    },
    create: {
      code: "KRISMASI20",
      name: "Christmas & New Year — 20% OFF",
      type: "PERCENT",
      value: 20,
      validFrom: new Date("2026-12-24T00:00:00+03:00"),
      validTo: new Date("2027-01-31T23:59:59+03:00"),
      isActive: true,
      applicableTo: null,
    },
  });
  console.log(`✓ Coupon ${coupon.code} active — 20% off all services until 31 Jan 2027`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
