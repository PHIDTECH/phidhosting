import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { domainExtensions, hostingPackages, emailPackages } from "./catalog";
import { REFUND_POLICY_HTML } from "./refund-policy";

const prisma = new PrismaClient();


async function main() {
  console.log("Seeding PHIDHOSTING database...");

  // ── Admin user ───────────────────────────────────────────────
  const adminHash = await bcrypt.hash("Admin@123!", 12);
  const admin = await prisma.user.upsert({
    where: { email: "admin@phidhosting.com" },
    update: {},
    create: {
      email: "admin@phidhosting.com",
      name: "PHIDHOSTING Admin",
      passwordHash: adminHash,
      role: "SUPER_ADMIN",
      status: "ACTIVE",
      emailVerified: new Date(),
    },
  });
  console.log("✓ Admin user:", admin.email);

  // ── Demo customer ─────────────────────────────────────────────
  const customerHash = await bcrypt.hash("Customer@123!", 12);
  const customer = await prisma.user.upsert({
    where: { email: "demo@example.com" },
    update: {},
    create: {
      email: "demo@example.com",
      name: "Demo Customer",
      passwordHash: customerHash,
      role: "CUSTOMER",
      status: "ACTIVE",
      emailVerified: new Date(),
      profile: {
        create: {
          companyName: "Demo Company Ltd",
          city: "Dar es Salaam",
          country: "TZ",
        },
      },
    },
  });
  console.log("✓ Demo customer:", customer.email);

  // ── Domain extensions (catalog: prisma/catalog.ts) ────────────
  for (const ext of domainExtensions) {
    await prisma.domainExtension.upsert({
      where: { tld: ext.tld },
      // Never overwrite — prices are managed via Admin → Pricing
      update: {},
      create: { ...ext, isActive: true, currency: "TZS" },
    });
  }
  console.log("✓ Domain extensions seeded:", domainExtensions.length);

  // ── Hosting packages (catalog: prisma/catalog.ts) ─────────────
  for (const pkg of hostingPackages) {
    const { pricing, features, ...rest } = pkg;
    const pkgData = { ...rest, features: JSON.stringify(features) };
    const created = await prisma.hostingPackage.upsert({
      where: { slug: pkgData.slug },
      update: pkgData,
      create: { ...pkgData, isActive: true },
    });
    for (const price of pricing) {
      await prisma.hostingPackagePrice.upsert({
        where: { packageId_billingPeriod: { packageId: created.id, billingPeriod: price.billingPeriod } },
        // Never overwrite — prices are managed via Admin → Pricing
        update: {},
        create: { packageId: created.id, billingPeriod: price.billingPeriod, price: price.price, compareAtPrice: price.compareAtPrice ?? null, currency: "TZS", isActive: true },
      });
    }
  }
  console.log("✓ Hosting packages seeded:", hostingPackages.length);

  // ── Email packages (catalog: prisma/catalog.ts) ───────────────
  for (const pkg of emailPackages) {
    const { pricing, features, ...rest } = pkg;
    const pkgData = { ...rest, features: JSON.stringify(features) };
    const created = await prisma.emailPackage.upsert({
      where: { slug: pkgData.slug },
      update: pkgData,
      create: { ...pkgData, isActive: true },
    });
    for (const price of pricing) {
      await prisma.emailPackagePrice.upsert({
        where: { packageId_billingPeriod: { packageId: created.id, billingPeriod: price.billingPeriod } },
        // Never overwrite — prices are managed via Admin → Pricing
        update: {},
        create: { packageId: created.id, billingPeriod: price.billingPeriod, price: price.price, compareAtPrice: price.compareAtPrice ?? null, currency: "TZS", isActive: true },
      });
    }
  }
  console.log("✓ Email packages seeded:", emailPackages.length);

  // ── System settings ───────────────────────────────────────────
  const settings = [
    // General
    { key: "company.name", value: "PHIDHOSTING", group: "general", isPublic: true, label: "Company Name", description: "Displayed in emails and invoices" },
    { key: "company.email", value: "info@phidhosting.com", group: "general", isPublic: true, label: "Company Email" },
    { key: "company.phone", value: "+255 744 741 874", group: "general", isPublic: true, label: "Company Phone" },
    { key: "company.address", value: "Dar es Salaam, Tanzania", group: "general", isPublic: true, label: "Company Address" },
    // Billing
    { key: "currency.default", value: "TZS", group: "billing", isPublic: true, label: "Default Currency", description: "ISO 4217 code — TZS for Tanzania Shillings" },
    { key: "invoice.due_days", value: "7", group: "billing", isPublic: false, label: "Invoice Due Days" },
    { key: "grace.period_days", value: "7", group: "billing", isPublic: false, label: "Grace Period Days" },
    // Domains
    { key: "domain.renewal_reminder_days", value: "30,14,7,3", group: "domains", isPublic: false, label: "Renewal Reminder Days" },
    // Integrations
    { key: "sandbox.mode", value: "true", group: "integrations", isPublic: false, label: "Sandbox Mode" },
    // ── Selcom payment gateway ────────────────────────────────
    { key: "selcom.api_key", value: "", group: "payment_gateway", isPublic: false, label: "Selcom API Key", description: "From your Selcom merchant portal" },
    { key: "selcom.api_secret", value: "", group: "payment_gateway", isPublic: false, label: "Selcom API Secret", description: "Keep this secret — never share it" },
    { key: "selcom.vendor_id", value: "", group: "payment_gateway", isPublic: false, label: "Selcom Vendor ID", description: "Your merchant/vendor ID allocated by Selcom" },
    { key: "selcom.sandbox", value: "true", group: "payment_gateway", isPublic: false, label: "Selcom Sandbox Mode", description: "Set to false in production" },
    { key: "selcom.webhook_secret", value: "", group: "payment_gateway", isPublic: false, label: "Webhook Secret", description: "Appended to the callback URL for extra security (optional)" },
    // ── Exchange rates (TZS is base; others converted to TZS) ─
    { key: "exchange.USD_TZS", value: "2550", group: "exchange_rates", isPublic: true, label: "USD → TZS Rate", description: "1 USD = ? TZS (admin-managed, updated manually)" },
    { key: "exchange.EUR_TZS", value: "2750", group: "exchange_rates", isPublic: true, label: "EUR → TZS Rate", description: "1 EUR = ? TZS" },
    { key: "exchange.GBP_TZS", value: "3200", group: "exchange_rates", isPublic: true, label: "GBP → TZS Rate", description: "1 GBP = ? TZS" },
    { key: "exchange.KES_TZS", value: "19", group: "exchange_rates", isPublic: true, label: "KES → TZS Rate", description: "1 KES = ? TZS" },
    { key: "exchange.ZAR_TZS", value: "140", group: "exchange_rates", isPublic: true, label: "ZAR → TZS Rate", description: "1 ZAR = ? TZS" },
    { key: "exchange.auto_update", value: "false", group: "exchange_rates", isPublic: false, label: "Auto-Update Rates", description: "Placeholder — set to true once a live feed is wired" },
  ];

  for (const setting of settings) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: { value: setting.value },
      create: setting,
    });
  }
  console.log("✓ System settings seeded");

  // ── Content pages (legal) ─────────────────────────────────────
  const pages = [
    { slug: "terms", title: "Terms of Service", content: "<p>Terms of Service — draft content. Please review before publishing.</p>", status: "DRAFT" },
    { slug: "privacy", title: "Privacy Policy", content: "<p>Privacy Policy — draft content. Please review before publishing.</p>", status: "DRAFT" },
    { slug: "acceptable-use", title: "Acceptable Use Policy", content: "<p>Acceptable Use Policy — draft content. Please review before publishing.</p>", status: "DRAFT" },
    { slug: "domain-policy", title: "Domain Registration Policy", content: "<p>Domain Registration Policy — draft content. Please review before publishing.</p>", status: "DRAFT" },
    { slug: "refund-policy", title: "Refund & Cancellation Policy", content: REFUND_POLICY_HTML, status: "PUBLISHED" },
  ];

  for (const page of pages) {
    await prisma.contentPage.upsert({
      where: { slug: page.slug },
      update: {},
      create: page,
    });
  }
  console.log("✓ Content pages seeded");

  // ── Christmas promo coupon ────────────────────────────────────
  await prisma.coupon.upsert({
    where: { code: "KRISMASI20" },
    update: {},
    create: {
      code: "KRISMASI20",
      name: "Christmas & New Year — 20% OFF",
      type: "PERCENT",
      value: 20,
      validFrom: new Date("2026-12-24T00:00:00+03:00"),
      validTo: new Date("2027-01-31T23:59:59+03:00"),
      isActive: true,
      applicableTo: null, // all services
    },
  });
  console.log("✓ Christmas promo coupon seeded (KRISMASI20)");

  console.log("\n✅ Seed complete!");
  console.log("\nAdmin login:    admin@phidhosting.com / Admin@123!");
  console.log("Customer login: demo@example.com / Customer@123!");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
