import { prisma } from "@/lib/prisma";

export interface CouponResult {
  valid: boolean;
  error?: string;
  coupon?: {
    code: string;
    name: string;
    type: string; // "PERCENT" | "FIXED"
    value: number;
  };
  discount?: number;
}

/**
 * Validates a coupon code against the DB and computes the discount
 * for a given subtotal. `itemTypes` is the set of order item types
 * (HOSTING / EMAIL / DOMAIN) used when applicableTo limits scope.
 */
export async function validateCoupon(
  code: string,
  subtotal: number,
  itemTypes: string[] = []
): Promise<CouponResult> {
  const coupon = await prisma.coupon.findUnique({
    where: { code: code.trim().toUpperCase() },
  });

  if (!coupon || !coupon.isActive) {
    return { valid: false, error: "Invalid coupon code." };
  }

  const now = new Date();
  if (coupon.validFrom && coupon.validFrom > now) {
    return { valid: false, error: "This coupon is not active yet." };
  }
  if (coupon.validTo && coupon.validTo < now) {
    return { valid: false, error: "This coupon has expired." };
  }
  if (coupon.maxUsage && coupon.usedCount >= coupon.maxUsage) {
    return { valid: false, error: "This coupon has reached its usage limit." };
  }
  if (coupon.minOrderAmount && subtotal < coupon.minOrderAmount) {
    return {
      valid: false,
      error: `This coupon requires a minimum order of ${coupon.minOrderAmount}.`,
    };
  }
  if (coupon.applicableTo) {
    const allowed = coupon.applicableTo.split(",").map((s) => s.trim().toUpperCase());
    if (itemTypes.length && !itemTypes.some((t) => allowed.includes(t.toUpperCase()))) {
      return { valid: false, error: "This coupon does not apply to these items." };
    }
  }

  const raw =
    coupon.type === "PERCENT"
      ? (subtotal * coupon.value) / 100
      : coupon.value;
  const discount = Math.min(Math.round(raw), subtotal);

  return {
    valid: true,
    coupon: {
      code: coupon.code,
      name: coupon.name,
      type: coupon.type,
      value: coupon.value,
    },
    discount,
  };
}
