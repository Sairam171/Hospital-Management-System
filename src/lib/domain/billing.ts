import { Prisma, type PaymentStatus } from "@prisma/client";
import { BILLING_DEFAULTS } from "@/lib/config/constants";
import type { BillingLineItem } from "@/types";

const Decimal = Prisma.Decimal;
const ZERO = new Decimal(0);
const HUNDRED = new Decimal(100);

export interface CustomBillLineInput {
  description: string;
  quantity: number;
  unitPrice: number | string;
}

export interface ComputedBillBreakdown {
  consultationFee: Prisma.Decimal;
  medicationCharges: Prisma.Decimal;
  labCharges: Prisma.Decimal;
  otherCharges: Prisma.Decimal;
  items: BillingLineItem[];
  subtotal: Prisma.Decimal;
  discountPercent: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  gstPercent: Prisma.Decimal;
  gstAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  balanceAmount: Prisma.Decimal;
}

function round2(value: Prisma.Decimal): Prisma.Decimal {
  return value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/**
 * Decimal-safe itemized bill breakdown:
 * - Doctor consultation fee
 * - Medication charges: ₹250 per medication
 * - Lab/scan report charges: ₹750 per report, maximum 2 matching reports
 * - Custom line items
 * - Discount percentage
 * - GST (default 5%)
 */
export function computeBillBreakdown(params: {
  consultationFee: Prisma.Decimal.Value;
  medicationCount?: number;
  medicationNames?: string[];
  reportCount?: number;
  reportTitles?: string[];
  customItems?: CustomBillLineInput[];
  discountPercent?: Prisma.Decimal.Value;
  gstPercent?: Prisma.Decimal.Value;
}): ComputedBillBreakdown {
  const consultationFee = round2(new Decimal(params.consultationFee));
  const medCount = Math.max(0, params.medicationCount ?? 0);
  const billableReports = Math.min(
    Math.max(0, params.reportCount ?? 0),
    BILLING_DEFAULTS.MAX_LINKED_LAB_REPORTS
  );

  const medUnit = new Decimal(BILLING_DEFAULTS.MEDICATION_CHARGE_PER_ITEM);
  const labUnit = new Decimal(BILLING_DEFAULTS.LAB_REPORT_CHARGE);

  const medicationCharges = round2(medUnit.mul(medCount));
  const labCharges = round2(labUnit.mul(billableReports));

  const items: BillingLineItem[] = [];

  if (consultationFee.gt(ZERO)) {
    items.push({
      description: "Doctor Consultation Fee",
      category: "CONSULTATION",
      quantity: 1,
      unitPrice: consultationFee.toNumber(),
      total: consultationFee.toNumber(),
    });
  }

  if (medCount > 0) {
    const names = params.medicationNames?.length
      ? ` (${params.medicationNames.join(", ")})`
      : "";
    items.push({
      description: `Prescribed Medications x${medCount}${names}`,
      category: "MEDICATION",
      quantity: medCount,
      unitPrice: medUnit.toNumber(),
      total: medicationCharges.toNumber(),
    });
  }

  if (billableReports > 0) {
    const titles = params.reportTitles?.length
      ? ` (${params.reportTitles.slice(0, billableReports).join(", ")})`
      : "";
    items.push({
      description: `Diagnostic / Lab Reports x${billableReports}${titles}`,
      category: "LAB_REPORT",
      quantity: billableReports,
      unitPrice: labUnit.toNumber(),
      total: labCharges.toNumber(),
    });
  }

  let otherCharges = ZERO;
  for (const custom of params.customItems ?? []) {
    const qty = new Decimal(custom.quantity);
    const unit = round2(new Decimal(custom.unitPrice));
    const lineTotal = round2(qty.mul(unit));
    otherCharges = round2(otherCharges.add(lineTotal));
    items.push({
      description: custom.description,
      category: "OTHER",
      quantity: custom.quantity,
      unitPrice: unit.toNumber(),
      total: lineTotal.toNumber(),
    });
  }

  const subtotal = round2(
    consultationFee.add(medicationCharges).add(labCharges).add(otherCharges)
  );

  const discountPercent = round2(new Decimal(params.discountPercent ?? 0));
  if (discountPercent.lt(ZERO) || discountPercent.gt(HUNDRED)) {
    throw new Error("Discount percentage must be between 0 and 100");
  }

  const discountAmount = round2(subtotal.mul(discountPercent).div(HUNDRED));
  const taxableAmount = round2(subtotal.sub(discountAmount));

  const gstPercent = round2(
    new Decimal(params.gstPercent ?? BILLING_DEFAULTS.DEFAULT_GST_PERCENT)
  );
  if (gstPercent.lt(ZERO) || gstPercent.gt(HUNDRED)) {
    throw new Error("GST percentage must be between 0 and 100");
  }

  const gstAmount = round2(taxableAmount.mul(gstPercent).div(HUNDRED));
  const totalAmount = round2(taxableAmount.add(gstAmount));

  return {
    consultationFee,
    medicationCharges,
    labCharges,
    otherCharges,
    items,
    subtotal,
    discountPercent,
    discountAmount,
    gstPercent,
    gstAmount,
    totalAmount,
    paidAmount: ZERO,
    balanceAmount: totalAmount,
  };
}

/**
 * Decimal-safe payment computation with overpayment rejection.
 */
export function computePaymentUpdate(params: {
  totalAmount: Prisma.Decimal.Value;
  currentPaidAmount: Prisma.Decimal.Value;
  paymentAmount: Prisma.Decimal.Value;
}): {
  newPaidAmount: Prisma.Decimal;
  newBalanceAmount: Prisma.Decimal;
  paymentStatus: PaymentStatus;
} {
  const total = round2(new Decimal(params.totalAmount));
  const currentPaid = round2(new Decimal(params.currentPaidAmount));
  const payment = round2(new Decimal(params.paymentAmount));

  if (payment.lte(ZERO)) {
    throw new Error("Payment amount must be greater than ₹0.00");
  }

  const currentBalance = round2(total.sub(currentPaid));
  if (currentBalance.lte(ZERO)) {
    throw new Error("This invoice is already fully paid");
  }

  if (payment.gt(currentBalance)) {
    throw new Error(
      `Overpayment rejected: payment ₹${payment.toFixed(2)} exceeds remaining balance ₹${currentBalance.toFixed(2)}`
    );
  }

  const newPaidAmount = round2(currentPaid.add(payment));
  const newBalanceAmount = round2(total.sub(newPaidAmount));

  const paymentStatus: PaymentStatus = newBalanceAmount.eq(ZERO)
    ? "PAID"
    : newPaidAmount.gt(ZERO)
      ? "PARTIALLY_PAID"
      : "UNPAID";

  return {
    newPaidAmount,
    newBalanceAmount,
    paymentStatus,
  };
}
