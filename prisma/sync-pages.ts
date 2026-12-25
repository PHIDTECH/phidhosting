/**
 * Force-publishes the Refund & Cancellation Policy content page.
 * Run:  npx tsx prisma/sync-pages.ts
 */
import { PrismaClient } from "@prisma/client";
import { REFUND_POLICY_HTML } from "./refund-policy";

const prisma = new PrismaClient();


async function main() {
  const page = await prisma.contentPage.upsert({
    where: { slug: "refund-policy" },
    update: {
      title: "Refund & Cancellation Policy",
      content: REFUND_POLICY_HTML,
      status: "PUBLISHED",
      publishedAt: new Date(),
    },
    create: {
      slug: "refund-policy",
      title: "Refund & Cancellation Policy",
      content: REFUND_POLICY_HTML,
      status: "PUBLISHED",
    },
  });
  console.log(`✓ refund-policy published (status=${page.status})`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
