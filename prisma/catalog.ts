/**
 * Product catalog — single source of truth for domain TLDs, hosting
 * packages and email packages.
 *
 * Used by:
 *  - prisma/seed.ts          → creates missing rows only (never overwrites)
 *  - prisma/sync-products.ts → force-updates existing rows to match
 *
 * All prices are in TZS. Monthly price = annual ÷ 12.
 */

export type CatalogPrice = {
  billingPeriod: string;
  price: number;
  compareAtPrice?: number;
};

export type CatalogExtension = {
  tld: string;
  registrationPrice: number;
  renewalPrice: number;
  transferPrice: number | null;
  isFeatured?: boolean;
  sortOrder: number;
  eligibilityReq?: string;
};

export type CatalogHostingPackage = {
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  storageGB: number;
  bandwidthGB: number | null;
  maxWebsites: number;
  maxEmailAccounts: number;
  maxDatabases: number | null;
  maxSubdomains: number | null;
  sslIncluded: boolean;
  dailyBackups: boolean;
  features: string[];
  isFeatured: boolean;
  sortOrder: number;
  pricing: CatalogPrice[];
};

export type CatalogEmailPackage = {
  name: string;
  slug: string;
  shortDescription: string;
  maxMailboxes: number;
  mailboxQuotaGB: number;
  hasWebmail: boolean;
  hasImap: boolean;
  hasSmtp: boolean;
  spamProtection: boolean;
  features: string[];
  isFeatured: boolean;
  sortOrder: number;
  pricing: CatalogPrice[];
};

// ── Domain extensions (TZS) ─────────────────────────────────────────
export const domainExtensions: CatalogExtension[] = [
  { tld: ".co.tz",    registrationPrice: 25000,   renewalPrice: 25000,   transferPrice: 25000,   isFeatured: true,  sortOrder: 1 },
  { tld: ".com",      registrationPrice: 40000,   renewalPrice: 40000,   transferPrice: 40000,   isFeatured: true,  sortOrder: 2 },
  { tld: ".tz",       registrationPrice: 99000,   renewalPrice: 99000,   transferPrice: null,    isFeatured: true,  sortOrder: 3 },
  { tld: ".or.tz",    registrationPrice: 25000,   renewalPrice: 25000,   transferPrice: null,    isFeatured: true,  sortOrder: 4, eligibilityReq: "For registered organisations in Tanzania" },
  { tld: ".ac.tz",    registrationPrice: 25000,   renewalPrice: 25000,   transferPrice: null,    isFeatured: true,  sortOrder: 5, eligibilityReq: "For academic institutions in Tanzania" },
  { tld: ".go.tz",    registrationPrice: 25000,   renewalPrice: 25000,   transferPrice: null,    sortOrder: 6, eligibilityReq: "For government entities in Tanzania" },
  { tld: ".sc.tz",    registrationPrice: 25000,   renewalPrice: 25000,   transferPrice: null,    sortOrder: 7 },
  { tld: ".hotel.tz", registrationPrice: 25000,   renewalPrice: 25000,   transferPrice: null,    sortOrder: 8 },
  { tld: ".net",      registrationPrice: 40000,   renewalPrice: 40000,   transferPrice: 40000,   isFeatured: true,  sortOrder: 9 },
  { tld: ".org",      registrationPrice: 50000,   renewalPrice: 50000,   transferPrice: 50000,   isFeatured: true,  sortOrder: 10 },
  { tld: ".co",       registrationPrice: 40000,   renewalPrice: 40000,   transferPrice: 40000,   sortOrder: 11 },
  { tld: ".africa",   registrationPrice: 65000,   renewalPrice: 65000,   transferPrice: 65000,   isFeatured: true,  sortOrder: 12 },
  { tld: ".co.ke",    registrationPrice: 30000,   renewalPrice: 30000,   transferPrice: 30000,   sortOrder: 13 },
  { tld: ".ke",       registrationPrice: 90000,   renewalPrice: 90000,   transferPrice: 90000,   sortOrder: 14 },
  { tld: ".online",   registrationPrice: 15000,   renewalPrice: 15000,   transferPrice: 15000,   sortOrder: 15 },
  { tld: ".site",     registrationPrice: 12000,   renewalPrice: 12000,   transferPrice: 12000,   sortOrder: 16 },
  { tld: ".shop",     registrationPrice: 15000,   renewalPrice: 15000,   transferPrice: 15000,   sortOrder: 17 },
  { tld: ".store",    registrationPrice: 30000,   renewalPrice: 30000,   transferPrice: 30000,   sortOrder: 18 },
  { tld: ".tech",     registrationPrice: 20000,   renewalPrice: 20000,   transferPrice: 20000,   sortOrder: 19 },
  { tld: ".digital",  registrationPrice: 15000,   renewalPrice: 15000,   transferPrice: 15000,   sortOrder: 20 },
  { tld: ".studio",   registrationPrice: 40000,   renewalPrice: 40000,   transferPrice: 40000,   sortOrder: 21 },
  { tld: ".tours",    registrationPrice: 40000,   renewalPrice: 40000,   transferPrice: 40000,   sortOrder: 22 },
  { tld: ".uk",       registrationPrice: 35000,   renewalPrice: 35000,   transferPrice: 35000,   sortOrder: 23 },
  { tld: ".ae",       registrationPrice: 1500000, renewalPrice: 1500000, transferPrice: 1500000, sortOrder: 24 },
  { tld: ".co.ae",    registrationPrice: 195000,  renewalPrice: 195000,  transferPrice: 195000,  sortOrder: 25 },
  { tld: ".biz",      registrationPrice: 30000,   renewalPrice: 30000,   transferPrice: 30000,   sortOrder: 26 },
  { tld: ".info",     registrationPrice: 25000,   renewalPrice: 25000,   transferPrice: 25000,   sortOrder: 27 },
];

// ── Hosting packages (TZS; monthly = annual ÷ 12) ───────────────────
export const hostingPackages: CatalogHostingPackage[] = [
  {
    name: "STARTER CLOUD",
    slug: "starter-cloud",
    shortDescription: "Host up to 10 websites",
    description: "Premium hosting crafted for performance and reliability — perfect for personal sites and small projects.",
    storageGB: 30,
    bandwidthGB: null, // unlimited
    maxWebsites: 10,
    maxEmailAccounts: 20,
    maxDatabases: 10,
    maxSubdomains: 50,
    sslIncluded: true,
    dailyBackups: false, // weekly
    features: [
      "Host up to 10 websites",
      "~25,000 visits monthly",
      "30 GB SSD storage",
      "400,000 files & directories (inodes)",
      "Supports Node Js, React, Python, Laravel, Wordpress, Js, PHP",
      "Free automatic website migration",
      "Unlimited free SSL",
      "20 business email accounts",
      "Weekly backups",
      "WordPress vulnerabilities scanner",
      "WordPress auto updates",
      "Standard WordPress acceleration",
      "Unlimited bandwidth",
      "Domain name TSh 25,000/=",
      "Free WordPress course",
    ],
    isFeatured: false,
    sortOrder: 1,
    pricing: [
      { billingPeriod: "MONTHLY",  price: 8250 },
      { billingPeriod: "ANNUALLY", price: 99000, compareAtPrice: 120000 },
    ],
  },
  {
    name: "BUSINESS",
    slug: "business-plan",
    shortDescription: "30 websites",
    description: "Our most popular plan — more resources for businesses that need room to grow.",
    storageGB: 50,
    bandwidthGB: null, // unlimited
    maxWebsites: 30,
    maxEmailAccounts: 30,
    maxDatabases: 30,
    maxSubdomains: 100,
    sslIncluded: true,
    dailyBackups: false, // weekly
    features: [
      "30 websites",
      "~50,000 visits monthly",
      "50 GB SSD storage",
      "600,000 files and directories (inodes)",
      "Supports Node Js, React, Python, Laravel, Wordpress, Js, PHP",
      "Free automatic website migration",
      "Free Domain",
      "Unlimited free SSL",
      "30 Business emails",
      "Weekly backups",
      "WordPress vulnerabilities scanner",
      "WordPress auto updates",
      "Standard WordPress acceleration",
      "Unlimited bandwidth",
      "Free WordPress Course",
    ],
    isFeatured: true,
    sortOrder: 2,
    pricing: [
      { billingPeriod: "MONTHLY",  price: 12417 },
      { billingPeriod: "ANNUALLY", price: 149000, compareAtPrice: 180000 },
    ],
  },
  {
    name: "ECONOMIC",
    slug: "economic-plan",
    shortDescription: "50 websites",
    description: "Maximum resources for high-traffic websites and demanding applications.",
    storageGB: 100,
    bandwidthGB: null, // unlimited
    maxWebsites: 50,
    maxEmailAccounts: 50,
    maxDatabases: 50,
    maxSubdomains: 200,
    sslIncluded: true,
    dailyBackups: false, // weekly
    features: [
      "50 websites",
      "~100,000 visits monthly",
      "100 GB SSD storage",
      "900,000 files and directories (inodes)",
      "Supports Node Js, React, Python, Laravel, Wordpress, Js, PHP",
      "Free automatic website migration",
      "Free Domain",
      "Free WordPress Course",
      "Unlimited free SSL",
      "50 Business emails",
      "Weekly backups",
      "WordPress vulnerabilities scanner",
      "WordPress auto updates",
      "Standard WordPress acceleration",
      "Unlimited bandwidth",
    ],
    isFeatured: false,
    sortOrder: 3,
    pricing: [
      { billingPeriod: "MONTHLY",  price: 15750 },
      { billingPeriod: "ANNUALLY", price: 189000, compareAtPrice: 240000 },
    ],
  },
];

// ── Email packages (TZS; monthly = annual ÷ 12) ─────────────────────
export const emailPackages: CatalogEmailPackage[] = [
  {
    name: "STARTER EMAILS",
    slug: "starter-emails",
    shortDescription: "10 Business Emails, 20 GB NVMe storage",
    maxMailboxes: 10,
    mailboxQuotaGB: 20,
    hasWebmail: true, hasImap: true, hasSmtp: true,
    spamProtection: true,
    features: [
      "10 Business Emails",
      "20 GB NVMe storage",
      "Free Domain",
      "Free pre-built templates",
      "Free Outlook Configuration",
      "Unlimited free SSL",
    ],
    isFeatured: false,
    sortOrder: 1,
    pricing: [
      { billingPeriod: "MONTHLY",  price: 8333 },
      { billingPeriod: "ANNUALLY", price: 100000 },
    ],
  },
  {
    name: "BUSINESS EMAIL",
    slug: "business-email-plan",
    shortDescription: "20 Business Emails, 20GB NVMe storage",
    maxMailboxes: 20,
    mailboxQuotaGB: 20,
    hasWebmail: true, hasImap: true, hasSmtp: true,
    spamProtection: true,
    features: [
      "20 Business Emails",
      "20GB NVMe storage",
      "Free Domain",
      "Free pre-built templates",
      "Free Outlook Configuration",
      "Unlimited free SSL",
    ],
    isFeatured: true,
    sortOrder: 2,
    pricing: [
      { billingPeriod: "MONTHLY",  price: 12500 },
      { billingPeriod: "ANNUALLY", price: 150000 },
    ],
  },
  {
    name: "BUSINESS EMAIL PRO",
    slug: "business-email-pro",
    shortDescription: "Custom Email Address (e.g., you@yourdomain.com)",
    maxMailboxes: 50,
    mailboxQuotaGB: 30,
    hasWebmail: true, hasImap: true, hasSmtp: true,
    spamProtection: true,
    features: [
      "Custom Email Address (e.g., you@yourdomain.com)",
      "Free Domain",
      "30 GB SSD Storage – lightning-fast & secure",
      "Webmail & Mobile Access – stay connected anywhere",
      "IMAP/SMTP Support – compatible with Outlook, Gmail App, Apple Mail, etc.",
      "Spam & Virus Protection – clean inbox, always",
      "99.9% Uptime Guarantee",
      "TLS Encryption – secure email transmission",
      "Auto-Responder & Forwarding Tools",
      "Priority Support",
    ],
    isFeatured: false,
    sortOrder: 3,
    pricing: [
      { billingPeriod: "MONTHLY",  price: 18333 },
      { billingPeriod: "ANNUALLY", price: 220000 },
    ],
  },
];
