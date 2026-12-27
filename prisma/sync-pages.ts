/**
 * Publishes all legal content pages (Terms, Privacy, AUP, Domain Policy,
 * Refund Policy, SLA) as PUBLISHED ContentPage rows.
 * Run:  npx tsx prisma/sync-pages.ts
 */
import { PrismaClient } from "@prisma/client";
import { REFUND_POLICY_HTML } from "./refund-policy";
import {
  TERMS_OF_SERVICE_HTML,
  PRIVACY_POLICY_HTML,
  ACCEPTABLE_USE_HTML,
  DOMAIN_POLICY_HTML,
  SLA_HTML,
} from "./legal-pages";

const prisma = new PrismaClient();

const PAGES: { slug: string; title: string; content: string }[] = [
  { slug: "terms", title: "Terms of Service", content: TERMS_OF_SERVICE_HTML },
  { slug: "privacy", title: "Privacy Policy", content: PRIVACY_POLICY_HTML },
  { slug: "acceptable-use", title: "Acceptable Use Policy", content: ACCEPTABLE_USE_HTML },
  { slug: "domain-policy", title: "Domain Registration Policy", content: DOMAIN_POLICY_HTML },
  { slug: "refund-policy", title: "Refund & Cancellation Policy", content: REFUND_POLICY_HTML },
  { slug: "sla", title: "Service Level Agreement", content: SLA_HTML },
];

async function main() {
  for (const p of PAGES) {
    const page = await prisma.contentPage.upsert({
      where: { slug: p.slug },
      update: { title: p.title, content: p.content, status: "PUBLISHED", publishedAt: new Date() },
      create: { slug: p.slug, title: p.title, content: p.content, status: "PUBLISHED", publishedAt: new Date() },
    });
    console.log(`✓ ${p.slug} published (status=${page.status})`);
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
