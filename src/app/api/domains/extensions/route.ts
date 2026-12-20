import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const extensions = await prisma.domainExtension.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { tld: "asc" }],
    select: { tld: true, registrationPrice: true, renewalPrice: true, currency: true },
  });
  return NextResponse.json({ extensions });
}
