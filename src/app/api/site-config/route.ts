import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const logo = await prisma.systemSetting
    .findUnique({ where: { key: "site.logo" } })
    .catch(() => null);

  return NextResponse.json(
    { logoUrl: logo?.value || null },
    { headers: { "Cache-Control": "no-store" } }
  );
}
