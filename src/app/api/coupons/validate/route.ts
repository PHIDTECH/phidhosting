import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { validateCoupon } from "@/lib/coupons";
import { rateLimit } from "@/lib/rate-limit";

const schema = z.object({
  code: z.string().min(2).max(50),
  subtotal: z.number().nonnegative(),
  itemTypes: z.array(z.string()).optional().default([]),
});

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "anon";
    if (!rateLimit(`coupon:${ip}`, 20, 15 * 60 * 1000).allowed) {
      return NextResponse.json({ error: "Too many attempts. Try later." }, { status: 429 });
    }

    const { code, subtotal, itemTypes } = schema.parse(await req.json());
    const result = await validateCoupon(code, subtotal, itemTypes);

    if (!result.valid) {
      return NextResponse.json({ valid: false, error: result.error }, { status: 200 });
    }
    return NextResponse.json({
      valid: true,
      coupon: result.coupon,
      discount: result.discount,
    });
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
}
