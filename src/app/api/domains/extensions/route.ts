import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const extensions = await prisma.domainExtension.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { tld: "asc" }],
    select: {
      tld: true,
      registrationPrice: true,
      renewalPrice: true,
      transferPrice: true,
      currency: true,
      isFeatured: true,
      eligibilityReq: true,
      minYears: true,
      maxYears: true,
    },
  });
  return NextResponse.json({ extensions });
}
