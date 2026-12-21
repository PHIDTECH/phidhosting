/**
 * Admin API — Server actions
 *
 * POST /api/admin/servers/[serverId]
 *   body: { action: "testConnection" }
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { testWhmConnection } from "@/lib/whm";

const ALLOWED = ["SUPER_ADMIN", "ADMIN", "HOSTING_MANAGER"];

type Ctx = { params: Promise<{ serverId: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (!ALLOWED.includes(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { serverId } = await ctx.params;
  const { action } = (await req.json()) as { action?: string };

  if (action === "testConnection") {
    const result = await testWhmConnection(serverId);
    return result.success
      ? NextResponse.json({ success: true, message: `Connected — ${result.accountCount ?? 0} accounts visible` })
      : NextResponse.json({ success: false, error: result.error ?? "Connection failed" }, { status: 502 });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
