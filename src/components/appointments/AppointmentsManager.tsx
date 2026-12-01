"use client";

import { useEffect, useState } from "react";
import {
  CalendarPlus,
  Clock,
  RefreshCw,
  UserCheck,
  UserCog,
  UserX,
  XCircle,
} from "lucide-react";
import {
  bookAppointmentAction,
  cancelAppointmentAction,
  checkInAppointmentAction,
  getAppointmentsAction,
  getAvailableSlotsAction,
  markNoShowAction,
  reassignAppointmentDoctorAction,
  rescheduleAppointmentAction,
  type AppointmentDTO,
} from "@/actions/appointment";
import type { DoctorDirectoryDTO } from "@/actions/doctor";
import type { PatientDirectoryDTO } from "@/actions/patient";
import type { SlotAvailability } from "@/lib/domain/scheduling";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface AppointmentsManagerProps {
  initialAppointments: AppointmentDTO[];
  doctors: DoctorDirectoryDTO[];
  patients: PatientDirectoryDTO[];
}

function getStatusVariant(status: string) {
  switch (status) {
    case "CONFIRMED":
    case "SCHEDULED":
      return "blue" as const;
    case "CHECKED_IN":
      return "teal" as const;
    case "IN_PROGRESS":
      return "indigo" as const;
    case "COMPLETED":
      return "green" as const;
    case "CANCELLED":
    case "NO_SHOW":
      return "red" as const;
    default:
      return "slate" as const;
  }
}

export function AppointmentsManager({
  initialAppointments,
  doctors,
  patients,
}: AppointmentsManagerProps) {
  const [appointments, setAppointments] = useState(initialAppointments);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [doctorFilter, setDoctorFilter] = useState("ALL");
  const [dateFilter, setDateFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [bookForm, setBookForm] = useState({
    patientId: patients[0]?.id ?? "",
    doctorId: doctors[0]?.id ?? "",
    appointmentDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    timeSlot: "",
    type: "IN_PERSON" as "IN_PERSON" | "FOLLOW_UP" | "EMERGENCY",
    reason: "",
  });
  const [slots, setSlots] = useState<SlotAvailability[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);

  const [rescheduleTarget, setRescheduleTarget] =
    useState<AppointmentDTO | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleSlot, setRescheduleSlot] = useState("");
  const [rescheduleSlots, setRescheduleSlots] = useState<SlotAvailability[]>(
    []
  );

  const [reassignTarget, setReassignTarget] = useState<AppointmentDTO | null>(
    null
  );
  const [reassignDoctorId, setReassignDoctorId] = useState("");

  async function refreshAppointments() {
    const res = await getAppointmentsAction();
    if (res.success && res.data) {
      setAppointments(res.data);
    }
  }

  useEffect(() => {
    if (!bookModalOpen || !bookForm.doctorId || !bookForm.appointmentDate) {
      return;
    }
    let active = true;
    setSlotsLoading(true);
    void getAvailableSlotsAction(
      bookForm.doctorId,
      bookForm.appointmentDate,
      bookForm.patientId || undefined
    ).then((res) => {
      if (!active) return;
      setSlotsLoading(false);
      if (res.success && res.data) {
        setSlots(res.data);
        const firstAvailable = res.data.find((s) => s.available);
        setBookForm((prev) => ({
          ...prev,
          timeSlot: firstAvailable?.timeSlot ?? "",
        }));
      } else {
        setSlots([]);
      }
    });
    return () => {
      active = false;
    };
  }, [bookModalOpen, bookForm.doctorId, bookForm.appointmentDate, bookForm.patientId]);

  useEffect(() => {
    if (!rescheduleTarget || !rescheduleDate) return;
    let active = true;
    void getAvailableSlotsAction(
      rescheduleTarget.doctorId,
      rescheduleDate,
      rescheduleTarget.patientId
    ).then((res) => {
      if (!active) return;
      if (res.success && res.data) {
        setRescheduleSlots(res.data);
        const first = res.data.find((s) => s.available);
        setRescheduleSlot(first?.timeSlot ?? "");
      } else {
        setRescheduleSlots([]);
      }
    });
    return () => {
      active = false;
    };
  }, [rescheduleTarget, rescheduleDate]);

  async function handleBook(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await bookAppointmentAction(bookForm);
    setBusy(false);

    if (!res.success || !res.data) {
      setFeedback({ type: "error", text: res.error ?? "Booking failed" });
      return;
    }

    setFeedback({
      type: "success",
      text: `Appointment ${res.data.appointmentNumber} booked successfully.`,
    });
    setBookModalOpen(false);
    await refreshAppointments();
  }

  async function handleCheckIn(apt: AppointmentDTO) {
    setBusy(true);
    const res = await checkInAppointmentAction(apt.id);
    setBusy(false);
    setFeedback(
      res.success
        ? { type: "success", text: `${apt.appointmentNumber} checked in.` }
        : { type: "error", text: res.error ?? "Check-in failed" }
    );
    if (res.success) await refreshAppointments();
  }

  async function handleCancel(apt: AppointmentDTO) {
    setBusy(true);
    const res = await cancelAppointmentAction({
      appointmentId: apt.id,
      cancellationReason: "Cancelled via clinical desk",
    });
    setBusy(false);
    setFeedback(
      res.success
        ? { type: "success", text: `${apt.appointmentNumber} cancelled.` }
        : { type: "error", text: res.error ?? "Cancellation failed" }
    );
    if (res.success) await refreshAppointments();
  }

  async function handleNoShow(apt: AppointmentDTO) {
    setBusy(true);
    const res = await markNoShowAction(apt.id);
    setBusy(false);
    setFeedback(
      res.success
        ? { type: "success", text: `${apt.appointmentNumber} marked No-Show.` }
        : { type: "error", text: res.error ?? "Failed to update status" }
    );
    if (res.success) await refreshAppointments();
  }

  async function handleRescheduleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!rescheduleTarget) return;
    setBusy(true);
    const res = await rescheduleAppointmentAction({
      appointmentId: rescheduleTarget.id,
      appointmentDate: rescheduleDate,
      timeSlot: rescheduleSlot,
    });
    setBusy(false);
    if (!res.success) {
      setFeedback({ type: "error", text: res.error ?? "Reschedule failed" });
      return;
    }
    setFeedback({
      type: "success",
      text: `Rescheduled ${rescheduleTarget.appointmentNumber}.`,
    });
    setRescheduleTarget(null);
    await refreshAppointments();
  }

  async function handleReassignSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!reassignTarget) return;
    setBusy(true);
    const res = await reassignAppointmentDoctorAction({
      appointmentId: reassignTarget.id,
      newDoctorId: reassignDoctorId,
    });
    setBusy(false);
    if (!res.success) {
      setFeedback({ type: "error", text: res.error ?? "Reassignment failed" });
      return;
    }
    setFeedback({
      type: "success",
      text: `Reassigned doctor for ${reassignTarget.appointmentNumber}.`,
    });
    setReassignTarget(null);
    await refreshAppointments();
  }

  const filtered = appointments.filter((a) => {
    if (statusFilter !== "ALL" && a.status !== statusFilter) return false;
    if (doctorFilter !== "ALL" && a.doctorId !== doctorFilter) return false;
    if (dateFilter && a.appointmentDate !== dateFilter) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-clinical-500"
          >
            <option value="ALL">All Statuses</option>
            {[
              "SCHEDULED",
              "CONFIRMED",
              "CHECKED_IN",
              "IN_PROGRESS",
              "COMPLETED",
              "CANCELLED",
              "NO_SHOW",
            ].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={doctorFilter}
            onChange={(e) => setDoctorFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-clinical-500"
          >
            <option value="ALL">All Doctors</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                Dr. {d.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
          />
          {dateFilter ? (
            <button
              type="button"
              onClick={() => setDateFilter("")}
              className="text-xs font-medium text-clinical-700 hover:underline"
            >
              Clear date
            </button>
          ) : null}
        </div>

        <button
          type="button"
          disabled={doctors.length === 0 || patients.length === 0}
          onClick={() => {
            setBookForm((prev) => ({
              ...prev,
              patientId: prev.patientId || patients[0]?.id || "",
              doctorId: prev.doctorId || doctors[0]?.id || "",
            }));
            setBookModalOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-clinical-700 disabled:opacity-50"
        >
          <CalendarPlus className="h-4 w-4" />
          Book Appointment
        </button>
      </div>

      {feedback ? (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No appointments found for the selected filters.
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Appointment</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Doctor / Dept</th>
                  <th className="px-4 py-3">Date &amp; Slot</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((apt) => (
                  <tr key={apt.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-semibold text-clinical-700">
                        {apt.appointmentNumber}
                      </p>
                      <p className="text-xs text-slate-500">{apt.type}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {apt.patientName}
                      </p>
                      <p className="font-mono text-xs text-slate-500">
                        {apt.patientMrn}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        Dr. {apt.doctorName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {apt.departmentName}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      <p>{apt.appointmentDate}</p>
                      <p className="text-slate-500">
                        {apt.timeSlot} – {apt.endTime}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        label={apt.status}
                        variant={getStatusVariant(apt.status)}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {["SCHEDULED", "CONFIRMED"].includes(apt.status) ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleCheckIn(apt)}
                            className="inline-flex items-center gap-1 rounded-lg border border-teal-200 px-2 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Check In
                          </button>
                        ) : null}

                        {["SCHEDULED", "CONFIRMED"].includes(apt.status) ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setRescheduleTarget(apt);
                              setRescheduleDate(apt.appointmentDate);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Reschedule
                          </button>
                        ) : null}

                        {["SCHEDULED", "CONFIRMED", "CHECKED_IN"].includes(
                          apt.status
                        ) ? (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setReassignTarget(apt);
                                setReassignDoctorId(apt.doctorId);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-clinical-200 px-2 py-1 text-xs font-medium text-clinical-700 hover:bg-clinical-50"
                            >
                              <UserCog className="h-3.5 w-3.5" />
                              Reassign
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleNoShow(apt)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50"
                            >
                              <UserX className="h-3.5 w-3.5" />
                              No-Show
                            </button>
                          </>
                        ) : null}

                        {!["COMPLETED", "CANCELLED"].includes(apt.status) ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleCancel(apt)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Cancel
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

      <Modal
        isOpen={bookModalOpen}
        onClose={() => setBookModalOpen(false)}
        title="Book Conflict-Free Appointment"
        subtitle="Protected by AppointmentRequestQueue, Prisma transaction, and PostgreSQL unique_active_appointment_slot"
        maxWidth="lg"
      >
        <form onSubmit={(e) => void handleBook(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Patient *
              </label>
              <select
                required
                value={bookForm.patientId}
                onChange={(e) =>
                  setBookForm({ ...bookForm, patientId: e.target.value })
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
                Doctor *
              </label>
              <select
                required
                value={bookForm.doctorId}
                onChange={(e) =>
                  setBookForm({ ...bookForm, doctorId: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    Dr. {d.name} ({d.departmentName})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Date *
              </label>
              <input
                type="date"
                required
                value={bookForm.appointmentDate}
                onChange={(e) =>
                  setBookForm({ ...bookForm, appointmentDate: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Visit Type
              </label>
              <select
                value={bookForm.type}
                onChange={(e) =>
                  setBookForm({
                    ...bookForm,
                    type: e.target.value as typeof bookForm.type,
                  })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="IN_PERSON">In-Person</option>
                <option value="FOLLOW_UP">Follow-Up</option>
                <option value="EMERGENCY">Emergency</option>
              </select>
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
              <Clock className="h-4 w-4 text-clinical-600" />
              Available 30-Minute Slots *
            </label>
            {slotsLoading ? (
              <p className="mt-2 text-xs text-slate-500">
                Checking doctor schedule, breaks, leaves, and conflicts...
              </p>
            ) : slots.length === 0 ? (
              <p className="mt-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                No schedule configured for this doctor on the selected weekday.
              </p>
            ) : (
              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {slots.map((slot) => (
                  <button
                    key={slot.timeSlot}
                    type="button"
                    disabled={!slot.available}
                    title={slot.reason ?? "Available"}
                    onClick={() =>
                      setBookForm({ ...bookForm, timeSlot: slot.timeSlot })
                    }
                    className={`rounded-lg border px-2 py-1.5 font-mono text-xs transition ${
                      !slot.available
                        ? "cursor-not-allowed border-slate-100 bg-slate-100 text-slate-400 line-through"
                        : bookForm.timeSlot === slot.timeSlot
                          ? "border-clinical-600 bg-clinical-600 font-semibold text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:border-clinical-300"
                    }`}
                  >
                    {slot.timeSlot}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Reason / Chief Complaint
            </label>
            <input
              type="text"
              value={bookForm.reason}
              onChange={(e) =>
                setBookForm({ ...bookForm, reason: e.target.value })
              }
              placeholder="e.g. Routine checkup, chest pain evaluation"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setBookModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !bookForm.timeSlot}
              className="rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white hover:bg-clinical-700 disabled:opacity-50"
            >
              {busy ? "Booking..." : "Confirm Booking"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title={`Reschedule ${rescheduleTarget?.appointmentNumber ?? ""}`}
        maxWidth="md"
      >
        <form
          onSubmit={(e) => void handleRescheduleSubmit(e)}
          className="space-y-4"
        >
          <div>
            <label className="block text-sm font-medium text-slate-700">
              New Date
            </label>
            <input
              type="date"
              required
              value={rescheduleDate}
              onChange={(e) => setRescheduleDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Available Slots
            </label>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {rescheduleSlots.map((s) => (
                <button
                  key={s.timeSlot}
                  type="button"
                  disabled={!s.available}
                  onClick={() => setRescheduleSlot(s.timeSlot)}
                  className={`rounded-lg border px-2 py-1.5 font-mono text-xs ${
                    !s.available
                      ? "bg-slate-100 text-slate-400 line-through"
                      : rescheduleSlot === s.timeSlot
                        ? "border-clinical-600 bg-clinical-600 text-white"
                        : "border-slate-200 text-slate-700"
                  }`}
                >
                  {s.timeSlot}
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRescheduleTarget(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !rescheduleSlot}
              className="rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Saving..." : "Confirm Reschedule"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(reassignTarget)}
        onClose={() => setReassignTarget(null)}
        title={`Reassign Doctor (${reassignTarget?.appointmentNumber ?? ""})`}
        maxWidth="sm"
      >
        <form
          onSubmit={(e) => void handleReassignSubmit(e)}
          className="space-y-4"
        >
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Target Doctor
            </label>
            <select
              required
              value={reassignDoctorId}
              onChange={(e) => setReassignDoctorId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  Dr. {d.name} ({d.departmentName})
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReassignTarget(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Reassigning..." : "Confirm Reassign"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
