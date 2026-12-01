"use client";

import { useState } from "react";
import {
  CreditCard,
  IndianRupee,
  Plus,
  Printer,
  Receipt,
  Search,
  Trash2,
} from "lucide-react";
import {
  createCustomBillAction,
  getBillsAction,
  recordPaymentAction,
  type BillDTO,
} from "@/actions/billing";
import type { PatientDirectoryDTO } from "@/actions/patient";
import type { DoctorDirectoryDTO } from "@/actions/doctor";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatINR } from "@/lib/utils";
import type { PaymentMethod, UserRole } from "@/types";

interface BillingClientProps {
  role: UserRole;
  initialBills: BillDTO[];
  patients: PatientDirectoryDTO[];
  doctors: DoctorDirectoryDTO[];
}

const PAYMENT_METHODS: PaymentMethod[] = [
  "UPI",
  "CARD",
  "CASH",
  "NET_BANKING",
  "INSURANCE",
];

export function BillingClient({
  role,
  initialBills,
  patients,
  doctors,
}: BillingClientProps) {
  const [bills, setBills] = useState(initialBills);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [invoiceBill, setInvoiceBill] = useState<BillDTO | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<BillDTO | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("UPI");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [billForm, setBillForm] = useState({
    patientId: patients[0]?.id ?? "",
    doctorId: doctors[0]?.id ?? "",
    consultationFee: 1000,
    discountPercent: 0,
    gstPercent: 5,
    notes: "",
  });
  const [customItems, setCustomItems] = useState<
    Array<{ description: string; quantity: number; unitPrice: number }>
  >([]);

  const canCreateBill = role === "ADMIN" || role === "RECEPTIONIST";
  const canPayBill =
    role === "ADMIN" || role === "RECEPTIONIST" || role === "PATIENT";

  async function refreshBills() {
    const res = await getBillsAction();
    if (res.success && res.data) {
      setBills(res.data);
    }
  }

  async function handleRecordPayment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!paymentTarget) return;
    setBusy(true);
    setFeedback(null);

    const res = await recordPaymentAction({
      billId: paymentTarget.id,
      amount: Number(payAmount),
      paymentMethod: payMethod,
      transactionReference: payRef,
      notes: payNotes,
    });
    setBusy(false);

    if (!res.success || !res.data) {
      setFeedback({ type: "error", text: res.error ?? "Payment failed" });
      return;
    }

    setFeedback({
      type: "success",
      text: `Payment ${res.data.receiptNumber} recorded. Invoice status: ${res.data.paymentStatus}.`,
    });
    setPaymentTarget(null);
    setPayRef("");
    setPayNotes("");
    await refreshBills();
  }

  async function handleCreateCustomBill(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);

    const res = await createCustomBillAction({
      patientId: billForm.patientId,
      doctorId: billForm.doctorId,
      consultationFee: Number(billForm.consultationFee),
      customItems,
      discountPercent: Number(billForm.discountPercent),
      gstPercent: Number(billForm.gstPercent),
      notes: billForm.notes,
    });
    setBusy(false);

    if (!res.success || !res.data) {
      setFeedback({ type: "error", text: res.error ?? "Failed to create bill" });
      return;
    }

    setFeedback({
      type: "success",
      text: `Generated invoice ${res.data.invoiceNumber}.`,
    });
    setCreateOpen(false);
    setCustomItems([]);
    await refreshBills();
  }

  const filtered = bills.filter((b) => {
    if (statusFilter !== "ALL" && b.paymentStatus !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    return (
      !q ||
      b.invoiceNumber.toLowerCase().includes(q) ||
      b.patientName.toLowerCase().includes(q) ||
      b.patientMrn.toLowerCase().includes(q)
    );
  });

  const totalBilled = bills.reduce((sum, b) => sum + b.totalAmount, 0);
  const totalPaid = bills.reduce((sum, b) => sum + b.paidAmount, 0);
  const totalBalance = bills.reduce((sum, b) => sum + b.balanceAmount, 0);

  return (
    <div className="space-y-6">
      <div className="no-print grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">
            Total Billed
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
            {formatINR(totalBilled)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">
            Collected Payments
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-700">
            {formatINR(totalPaid)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">
            Remaining Balance
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-amber-700">
            {formatINR(totalBalance)}
          </p>
        </div>
      </div>

      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice, patient, MRN..."
              className="rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-clinical-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-clinical-500"
          >
            <option value="ALL">All Payment Statuses</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIALLY_PAID">Partially Paid</option>
            <option value="PAID">Paid</option>
          </select>
        </div>

        {canCreateBill ? (
          <button
            type="button"
            disabled={patients.length === 0}
            onClick={() => {
              setBillForm((prev) => ({
                ...prev,
                patientId: prev.patientId || patients[0]?.id || "",
                doctorId: prev.doctorId || doctors[0]?.id || "",
              }));
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-clinical-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Generate Custom Invoice
          </button>
        ) : null}
      </div>

      {feedback ? (
        <div
          className={`no-print rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <div className="no-print overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          {filtered.length === 0 ? (
            <div className="py-12 text-center">
              <Receipt className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                No invoices found
              </p>
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Invoice</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Doctor</th>
                  <th className="px-4 py-3">Total (GST incl.)</th>
                  <th className="px-4 py-3">Paid / Balance</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-semibold text-clinical-700">
                        {b.invoiceNumber}
                      </p>
                      <p className="text-xs text-slate-500">
                        {new Date(b.issuedAt).toLocaleDateString("en-IN")}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {b.patientName}
                      </p>
                      <p className="font-mono text-xs text-slate-500">
                        {b.patientMrn}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {b.doctorName ? `Dr. ${b.doctorName}` : "General"}
                      {b.departmentName ? (
                        <p className="text-slate-400">{b.departmentName}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                      {formatINR(b.totalAmount)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      <p className="text-emerald-700">
                        Paid: {formatINR(b.paidAmount)}
                      </p>
                      <p className="text-amber-700">
                        Bal: {formatINR(b.balanceAmount)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        label={b.paymentStatus}
                        variant={
                          b.paymentStatus === "PAID"
                            ? "green"
                            : b.paymentStatus === "PARTIALLY_PAID"
                              ? "amber"
                              : "red"
                        }
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <button
                          type="button"
                          onClick={() => setInvoiceBill(b)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Invoice
                        </button>
                        {canPayBill && b.paymentStatus !== "PAID" ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentTarget(b);
                              setPayAmount(b.balanceAmount.toFixed(2));
                              setPayMethod("UPI");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-clinical-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-clinical-700"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            Pay
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {invoiceBill ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Printable Invoice ${invoiceBill.invoiceNumber}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:static print:bg-white print:p-0"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl print:max-h-none print:shadow-none">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-clinical-700">
                  Tax Invoice • INR (₹)
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">
                  MedCore Hospital Management System
                </h2>
                <p className="font-mono text-xs text-slate-500">
                  Invoice: {invoiceBill.invoiceNumber} • Issued:{" "}
                  {new Date(invoiceBill.issuedAt).toLocaleDateString("en-IN")}
                </p>
              </div>
              <div className="no-print flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-clinical-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-clinical-700"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Invoice
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceBill(null)}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4 text-xs">
              <div>
                <p className="font-semibold text-slate-500">Billed To</p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {invoiceBill.patientName}
                </p>
                <p className="font-mono text-slate-600">
                  MRN: {invoiceBill.patientMrn}
                </p>
                <p className="text-slate-600">
                  Phone: {invoiceBill.patientPhone || "—"}
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-500">Consultation</p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {invoiceBill.doctorName
                    ? `Dr. ${invoiceBill.doctorName}`
                    : "Hospital Services"}
                </p>
                <p className="text-slate-600">
                  Dept: {invoiceBill.departmentName || "General"}
                </p>
                <p className="font-mono text-slate-600">
                  Ref: {invoiceBill.appointmentNumber || "Direct Billing"}
                </p>
              </div>
            </div>

            <table className="mt-5 w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2">Description</th>
                  <th className="py-2 text-right">Qty</th>
                  <th className="py-2 text-right">Rate</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoiceBill.items.map((item, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 text-slate-800">
                      {item.description}
                    </td>
                    <td className="py-2.5 text-right font-mono">
                      {item.quantity}
                    </td>
                    <td className="py-2.5 text-right font-mono">
                      {formatINR(item.unitPrice)}
                    </td>
                    <td className="py-2.5 text-right font-mono font-medium">
                      {formatINR(item.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-4 space-y-1.5 border-t border-slate-200 pt-4 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono">
                  {formatINR(invoiceBill.subtotal)}
                </span>
              </div>
              {invoiceBill.discountAmount > 0 ? (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount ({invoiceBill.discountPercent}%)</span>
                  <span className="font-mono">
                    -{formatINR(invoiceBill.discountAmount)}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between text-slate-600">
                <span>GST ({invoiceBill.gstPercent}%)</span>
                <span className="font-mono">
                  {formatINR(invoiceBill.gstAmount)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                <span>Grand Total</span>
                <span className="font-mono">
                  {formatINR(invoiceBill.totalAmount)}
                </span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Amount Paid</span>
                <span className="font-mono">
                  {formatINR(invoiceBill.paidAmount)}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold text-amber-700">
                <span>Balance Due</span>
                <span className="font-mono">
                  {formatINR(invoiceBill.balanceAmount)}
                </span>
              </div>
            </div>

            {invoiceBill.payments.length > 0 ? (
              <div className="mt-5 border-t border-slate-200 pt-4">
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Payment Transactions
                </p>
                <div className="mt-2 space-y-1.5 text-xs">
                  {invoiceBill.payments.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
                    >
                      <span className="font-mono">
                        {p.receiptNumber} • {p.paymentMethod}
                        {p.transactionReference
                          ? ` (${p.transactionReference})`
                          : ""}
                      </span>
                      <span className="font-mono font-semibold text-emerald-700">
                        {formatINR(p.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      <Modal
        isOpen={Boolean(paymentTarget)}
        onClose={() => setPaymentTarget(null)}
        title={`Record Payment — ${paymentTarget?.invoiceNumber ?? ""}`}
        subtitle={`Remaining Balance: ${formatINR(paymentTarget?.balanceAmount ?? 0)}`}
        maxWidth="md"
      >
        <form
          onSubmit={(e) => void handleRecordPayment(e)}
          className="space-y-4"
        >
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Payment Amount (₹) *
            </label>
            <div className="relative mt-1">
              <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="number"
                required
                step="0.01"
                min="0.01"
                max={paymentTarget?.balanceAmount ?? undefined}
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 font-mono text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Payment Method *
            </label>
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Transaction Reference
            </label>
            <input
              type="text"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="UPI Ref / Card Auth / Claim ID"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPaymentTarget(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white hover:bg-clinical-700 disabled:opacity-50"
            >
              {busy ? "Processing..." : "Confirm Payment"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Generate Itemized Invoice"
        subtitle="Server-side Decimal-safe INR & GST computation"
        maxWidth="lg"
      >
        <form
          onSubmit={(e) => void handleCreateCustomBill(e)}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Patient *
              </label>
              <select
                required
                value={billForm.patientId}
                onChange={(e) =>
                  setBillForm({ ...billForm, patientId: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.mrn})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Attending Doctor
              </label>
              <select
                value={billForm.doctorId}
                onChange={(e) => {
                  const doc = doctors.find((d) => d.id === e.target.value);
                  setBillForm({
                    ...billForm,
                    doctorId: e.target.value,
                    consultationFee: doc ? doc.consultationFee : 0,
                  });
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">None</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    Dr. {d.name} ({formatINR(d.consultationFee)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Consultation Fee (₹)
              </label>
              <input
                type="number"
                min={0}
                value={billForm.consultationFee}
                onChange={(e) =>
                  setBillForm({
                    ...billForm,
                    consultationFee: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Discount %
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={billForm.discountPercent}
                  onChange={(e) =>
                    setBillForm({
                      ...billForm,
                      discountPercent: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  GST %
                </label>
                <input
                  type="number"
                  min={0}
                  max={28}
                  value={billForm.gstPercent}
                  onChange={(e) =>
                    setBillForm({
                      ...billForm,
                      gstPercent: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700">
                Custom Line Items
              </span>
              <button
                type="button"
                onClick={() =>
                  setCustomItems((prev) => [
                    ...prev,
                    { description: "", quantity: 1, unitPrice: 500 },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-clinical-200 px-2.5 py-1 text-xs font-medium text-clinical-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Item
              </button>
            </div>
            {customItems.map((item, idx) => (
              <div key={idx} className="grid grid-cols-5 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Charge description"
                  value={item.description}
                  onChange={(e) =>
                    setCustomItems((prev) =>
                      prev.map((c, i) =>
                        i === idx ? { ...c, description: e.target.value } : c
                      )
                    )
                  }
                  className="col-span-2 rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                />
                <input
                  type="number"
                  min={1}
                  required
                  value={item.quantity}
                  onChange={(e) =>
                    setCustomItems((prev) =>
                      prev.map((c, i) =>
                        i === idx
                          ? { ...c, quantity: Number(e.target.value) }
                          : c
                      )
                    )
                  }
                  className="rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-xs"
                />
                <input
                  type="number"
                  min={1}
                  required
                  value={item.unitPrice}
                  onChange={(e) =>
                    setCustomItems((prev) =>
                      prev.map((c, i) =>
                        i === idx
                          ? { ...c, unitPrice: Number(e.target.value) }
                          : c
                      )
                    )
                  }
                  className="rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    setCustomItems((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="flex items-center justify-center rounded-lg border border-rose-200 text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white hover:bg-clinical-700 disabled:opacity-50"
            >
              {busy ? "Generating..." : "Create Invoice"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
