import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { testSelcomConnection } from "@/lib/selcom";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json() as {
    apiKey?: string;
    apiSecret?: string;
    vendorId?: string;
    sandbox?: boolean;
  };

  const result = await testSelcomConnection({
    apiKey: body.apiKey,
    apiSecret: body.apiSecret,
    vendorId: body.vendorId,
    sandbox: body.sandbox,
  });

  return NextResponse.json(result);
}
