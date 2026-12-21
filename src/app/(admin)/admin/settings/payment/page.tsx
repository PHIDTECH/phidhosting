import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import type { Metadata } from "next";
import { PaymentSettingsClient } from "./PaymentSettingsClient";

export const metadata: Metadata = { title: "Payment Gateway Settings" };

/** Keys we manage on this page — loaded from DB, written back via /api/admin/settings */
const PAYMENT_KEYS = [
  "selcom.api_key",
  "selcom.api_secret",
  "selcom.vendor_id",
  "selcom.sandbox",
  "selcom.webhook_secret",
  "exchange.USD_TZS",
  "exchange.EUR_TZS",
  "exchange.GBP_TZS",
  "exchange.KES_TZS",
  "exchange.ZAR_TZS",
  "exchange.auto_update",
];

export default async function PaymentSettingsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "SUPER_ADMIN") redirect("/admin/settings");

  // Ensure rows exist (upsert defaults if the seed hasn't run)
  const defaults: Record<string, string> = {
    "selcom.api_key": "",
    "selcom.api_secret": "",
    "selcom.vendor_id": "",
    "selcom.sandbox": "true",
    "selcom.webhook_secret": "",
    "exchange.USD_TZS": "2550",
    "exchange.EUR_TZS": "2750",
    "exchange.GBP_TZS": "3200",
    "exchange.KES_TZS": "19",
    "exchange.ZAR_TZS": "140",
    "exchange.auto_update": "false",
  };

  const rows = await prisma.systemSetting.findMany({
    where: { key: { in: PAYMENT_KEYS } },
  });

  const existing = new Set(rows.map((r) => r.key));
  const toCreate = PAYMENT_KEYS.filter((k) => !existing.has(k));
  if (toCreate.length > 0) {
    for (const k of toCreate) {
      await prisma.systemSetting.upsert({
        where: { key: k },
        update: {},
        create: {
          key: k,
          value: defaults[k] ?? "",
          group: k.startsWith("selcom.") ? "payment_gateway" : "exchange_rates",
          isPublic: !k.includes("secret") && !k.includes("api_key"),
          label: k,
        },
      });
    }
    rows.push(
      ...(await prisma.systemSetting.findMany({ where: { key: { in: toCreate } } }))
    );
  }

  const values = Object.fromEntries(rows.map((r) => [r.key, r.value]));

  return (
    <PaymentSettingsClient initialValues={values} />
  );
}
