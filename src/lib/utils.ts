/**
 * Format a numeric or string amount into Indian Rupee (INR) currency format, e.g. ₹1,50,000.00
 */
export function formatINR(amount: number | string | { toNumber(): number }): string {
  const numeric =
    typeof amount === "number"
      ? amount
      : typeof amount === "string"
        ? Number(amount)
        : amount.toNumber();

  const safeValue = Number.isFinite(numeric) ? numeric : 0;

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeValue);
}

/**
 * Round currency value accurately to 2 decimal places.
 */
export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Merge conditional CSS class names cleanly.
 */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

/**
 * Generate a formatted sequence identifier with prefix + date + random/counter suffix.
 */
export function generateDocumentNumber(prefix: string): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${y}${m}${d}-${rand}`;
}
