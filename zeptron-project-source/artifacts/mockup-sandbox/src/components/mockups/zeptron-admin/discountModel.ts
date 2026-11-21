export type DiscountType = "percentage" | "amount";
export type DiscountCalculation = {
  discountAmount: number;
  finalTotal: number;
};

export const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function formatInr(value: number): string {
  return `₹${roundMoney(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function parseLegacyDiscount(value: unknown): { type: DiscountType; value: number } | null {
  const text = String(value ?? "").trim();
  const percentage = text.match(/^(\d+(?:\.\d+)?)\s*%/);
  if (percentage) {
    const amount = Number(percentage[1]);
    return Number.isFinite(amount) ? { type: "percentage", value: amount } : null;
  }
  const fixed = text.match(/₹\s*([\d,]+(?:\.\d+)?)/);
  if (fixed) {
    const amount = Number(fixed[1].replaceAll(",", ""));
    return Number.isFinite(amount) ? { type: "amount", value: amount } : null;
  }
  return null;
}

export function calculateDiscount(
  type: DiscountType,
  rawValue: unknown,
  rawTotal: unknown,
): DiscountCalculation | null {
  const valueText = String(rawValue ?? "").trim();
  const totalText = String(rawTotal ?? "").trim();
  if (!valueText || !totalText) return null;
  const value = Number(valueText);
  const total = Number(totalText);
  if (!Number.isFinite(value) || !Number.isFinite(total) || total < 0 || value <= 0) return null;
  if (type === "percentage" && value > 100) return null;
  if (type === "amount" && value > total) return null;
  if (type === "amount" && roundMoney(value) <= 0) return null;
  const discountAmount = roundMoney(type === "percentage" ? total * value / 100 : value);
  return { discountAmount, finalTotal: roundMoney(Math.max(0, total - discountAmount)) };
}

export function formatDiscount(type: DiscountType, value: number): string {
  return type === "percentage"
    ? `${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}% off`
    : `${formatInr(value)} off`;
}
