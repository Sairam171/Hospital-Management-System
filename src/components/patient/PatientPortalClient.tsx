"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  History,
  Pill,
  RefreshCw,
  Save,
  Search,
  Stethoscope,
  UserCircle2,
  XCircle,
} from "lucide-react";
import {
  updatePatientProfileAction,
  type PatientDirectoryDTO,
} from "@/actions/patient";
import type { DoctorDirectoryDTO } from "@/actions/doctor";
import type { DepartmentDTO } from "@/actions/department";
import {
  bookAppointmentAction,
  cancelAppointmentAction,
  getAppointmentsAction,
  getAvailableSlotsAction,
  rescheduleAppointmentAction,
  type AppointmentDTO,
} from "@/actions/appointment";
import type {
  MedicalReportDTO,
  PrescriptionDTO,
} from "@/actions/medical-record";
import type { MedicalHistoryEntry } from "@/lib/domain/medical-history";
import type { SlotAvailability } from "@/lib/domain/scheduling";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { MedicalHistoryTimeline } from "@/components/ehr/MedicalHistoryTimeline";
import { formatINR } from "@/lib/utils";

interface PatientPortalClientProps {
  initialProfile: PatientDirectoryDTO;
  doctors: DoctorDirectoryDTO[];
  departments: DepartmentDTO[];
  initialAppointments: AppointmentDTO[];
  prescriptions: PrescriptionDTO[];
  reports: MedicalReportDTO[];
  medicalHistory: MedicalHistoryEntry[];
}

export function PatientPortalClient({
  initialProfile,
  doctors,
  departments,
  initialAppointments,
  prescriptions,
  reports,
  medicalHistory,
}: PatientPortalClientProps) {
  const router = useRouter();
  const [profile, setProfile] = useState(initialProfile);
  const [appointments, setAppointments] = useState(initialAppointments);
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [bookDoctor, setBookDoctor] = useState<DoctorDirectoryDTO | null>(null);
  const [bookDate, setBookDate] = useState(
    new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  );
  const [bookSlot, setBookSlot] = useState("");
  const [bookReason, setBookReason] = useState("");
  const [slots, setSlots] = useState<SlotAvailability[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);

  const [rescheduleTarget, setRescheduleTarget] =
    useState<AppointmentDTO | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleSlot, setRescheduleSlot] = useState("");
  const [rescheduleSlots, setRescheduleSlots] = useState<SlotAvailability[]>(
    []
  );

  const [form, setForm] = useState({
    name: initialProfile.name,
    phone: initialProfile.phone ?? "",
    dateOfBirth: initialProfile.dateOfBirth ?? "",
    gender: (initialProfile.gender as "" | "MALE" | "FEMALE" | "OTHER") ?? "",
    bloodGroup:
      (initialProfile.bloodGroup as
        | ""
        | "A+"
        | "A-"
        | "B+"
        | "B-"
        | "AB+"
        | "AB-"
        | "O+"
        | "O-") ?? "",
    address: initialProfile.address ?? "",
    city: initialProfile.city ?? "",
    state: initialProfile.state ?? "",
    pincode: initialProfile.pincode ?? "",
    emergencyContactName: initialProfile.emergencyContactName ?? "",
    emergencyContactPhone: initialProfile.emergencyContactPhone ?? "",
    allergies: initialProfile.allergies ?? "",
    chronicConditions: initialProfile.chronicConditions ?? "",
  });

  useEffect(() => {
    if (!bookDoctor || !bookDate) return;
    let active = true;
    setSlotsLoading(true);
    void getAvailableSlotsAction(bookDoctor.id, bookDate).then((res) => {
      if (!active) return;
      setSlotsLoading(false);
      if (res.success && res.data) {
        setSlots(res.data);
        setBookSlot(res.data.find((s) => s.available)?.timeSlot ?? "");
      } else {
        setSlots([]);
      }
    });
    return () => {
      active = false;
    };
  }, [bookDoctor, bookDate]);

  useEffect(() => {
    if (!rescheduleTarget || !rescheduleDate) return;
    let active = true;
    void getAvailableSlotsAction(
      rescheduleTarget.doctorId,
      rescheduleDate
    ).then((res) => {
      if (!active) return;
      if (res.success && res.data) {
        setRescheduleSlots(res.data);
        setRescheduleSlot(res.data.find((s) => s.available)?.timeSlot ?? "");
      } else {
        setRescheduleSlots([]);
      }
    });
    return () => {
      active = false;
    };
  }, [rescheduleTarget, rescheduleDate]);

  async function refreshAppointments() {
    const res = await getAppointmentsAction();
    if (res.success && res.data) setAppointments(res.data);
    router.refresh();
  }

  async function handleSaveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    const res = await updatePatientProfileAction(form);
    setSaving(false);

    if (!res.success || !res.data) {
      setFeedback({ type: "error", text: res.error ?? "Update failed" });
      return;
    }

    setProfile(res.data);
    setFeedback({
      type: "success",
      text: "Your patient profile has been updated.",
    });
  }

  async function handleBookSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!bookDoctor) return;
    setBusy(true);
    setFeedback(null);

    const res = await bookAppointmentAction({
      doctorId: bookDoctor.id,
      appointmentDate: bookDate,
      timeSlot: bookSlot,
      type: "IN_PERSON",
      reason: bookReason,
    });
    setBusy(false);

    if (!res.success || !res.data) {
      setFeedback({ type: "error", text: res.error ?? "Booking failed" });
      return;
    }

    setFeedback({
      type: "success",
      text: `Appointment ${res.data.appointmentNumber} confirmed with Dr. ${bookDoctor.name}.`,
    });
    setBookDoctor(null);
    setBookReason("");
    await refreshAppointments();
  }

  async function handleCancelAppointment(apt: AppointmentDTO) {
    setBusy(true);
    const res = await cancelAppointmentAction({
      appointmentId: apt.id,
      cancellationReason: "Cancelled by patient",
    });
    setBusy(false);
    setFeedback(
      res.success
        ? { type: "success", text: `Cancelled ${apt.appointmentNumber}.` }
        : { type: "error", text: res.error ?? "Cancellation failed" }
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

  const filteredDoctors = doctors.filter((doc) => {
    const matchesDept =
      deptFilter === "ALL" || doc.departmentId === deptFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      doc.name.toLowerCase().includes(q) ||
      doc.specialization.toLowerCase().includes(q) ||
      doc.departmentName.toLowerCase().includes(q);
    return matchesDept && matchesSearch;
  });

  return (
    <div className="space-y-8">
      {feedback ? (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : null}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <Stethoscope className="h-5 w-5 text-clinical-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Book an Appointment
              </h2>
              <p className="text-xs text-slate-500">
                Select a specialist and view live 30-minute availability
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or specialty..."
                className="rounded-xl border border-slate-200 py-1.5 pl-9 pr-3 text-sm outline-none focus:border-clinical-500"
              />
            </div>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-clinical-500"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredDoctors.length === 0 ? (
            <p className="col-span-full py-8 text-center text-sm text-slate-500">
              No doctors match your search criteria.
            </p>
          ) : (
            filteredDoctors.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 p-4 transition hover:border-clinical-200 hover:shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900">
                        Dr. {doc.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {doc.specialization}
                      </p>
                    </div>
                    <StatusBadge label={doc.departmentName} variant="blue" />
                  </div>
                  <p className="mt-2 text-xs text-slate-600">
                    {doc.qualification} • {doc.experienceYears} yrs experience
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="font-mono text-sm font-bold text-clinical-700">
                    {formatINR(doc.consultationFee)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setBookDoctor(doc)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-clinical-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-clinical-700"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" />
                    Book Slot
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="border-b border-slate-100 pb-3 text-base font-semibold text-slate-900">
          My Appointments ({appointments.length})
        </h2>
        <div className="mt-4 overflow-x-auto">
          {appointments.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              You have no appointments yet.
            </p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="pb-3 pr-4">Number</th>
                  <th className="pb-3 pr-4">Doctor</th>
                  <th className="pb-3 pr-4">Date &amp; Slot</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {appointments.map((apt) => (
                  <tr key={apt.id}>
                    <td className="py-3 pr-4 font-mono text-xs font-semibold text-clinical-700">
                      {apt.appointmentNumber}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-900">
                        Dr. {apt.doctorName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {apt.departmentName}
                      </p>
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-700">
                      {apt.appointmentDate} • {apt.timeSlot}–{apt.endTime}
                    </td>
                    <td className="py-3 pr-4">
                      <StatusBadge
                        label={apt.status}
                        variant={
                          apt.status === "COMPLETED"
                            ? "green"
                            : apt.status === "CANCELLED" || apt.status === "NO_SHOW"
                              ? "red"
                              : "blue"
                        }
                      />
                    </td>
                    <td className="py-3 text-right">
                      {["SCHEDULED", "CONFIRMED"].includes(apt.status) ? (
                        <div className="inline-flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setRescheduleTarget(apt);
                              setRescheduleDate(apt.appointmentDate);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Reschedule
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleCancelAppointment(apt)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Pill className="h-5 w-5 text-clinical-600" />
            <h2 className="text-base font-semibold text-slate-900">
              My Digital Prescriptions ({prescriptions.length})
            </h2>
          </div>
          <div className="mt-4 space-y-3">
            {prescriptions.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">
                No prescriptions issued yet.
              </p>
            ) : (
              prescriptions.map((rx) => (
                <div
                  key={rx.id}
                  className="rounded-xl border border-slate-200 p-4 text-sm"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-clinical-700">
                      {rx.prescriptionNumber}
                    </span>
                    <span className="text-xs text-slate-500">
                      Dr. {rx.doctorName}
                    </span>
                  </div>
                  <p className="mt-1 font-semibold text-slate-900">
                    {rx.diagnosis}
                  </p>
                  {rx.medications.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-xs text-slate-600">
                      {rx.medications.map((m, idx) => (
                        <li key={idx}>
                          • <strong>{m.name}</strong> ({m.dosage}) —{" "}
                          {m.frequency}, {m.duration}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <FileText className="h-5 w-5 text-clinical-600" />
            <h2 className="text-base font-semibold text-slate-900">
              My Medical Reports ({reports.length})
            </h2>
          </div>
          <div className="mt-4 space-y-3">
            {reports.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">
                No diagnostic reports recorded yet.
              </p>
            ) : (
              reports.map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-xl border border-slate-200 p-4 text-sm"
                >
                  <div className="flex items-center justify-between">
                    <StatusBadge label={rep.category} variant="teal" />
                    <span className="font-mono text-xs text-slate-400">
                      {rep.reportDate}
                    </span>
                  </div>
                  <p className="mt-1.5 font-semibold text-slate-900">
                    {rep.title}
                  </p>
                  {rep.findings ? (
                    <p className="mt-1 text-xs text-slate-600">
                      {rep.findings}
                    </p>
                  ) : null}
                  {rep.fileUrl ? (
                    <a
                      href={rep.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-clinical-700 hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open Report URL
                    </a>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <History className="h-5 w-5 text-clinical-600" />
          <h2 className="text-base font-semibold text-slate-900">
            My Chronological Medical History
          </h2>
        </div>
        <div className="mt-4">
          <MedicalHistoryTimeline entries={medicalHistory} />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <UserCircle2 className="h-6 w-6 text-clinical-600" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  My Patient Profile
                </h2>
                <p className="font-mono text-xs text-clinical-700">
                  MRN: {profile.mrn} • {profile.email}
                </p>
              </div>
            </div>
            <StatusBadge label="Verified Patient" variant="green" />
          </div>

          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">
                Phone Number *
              </label>
              <input
                type="tel"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">
                City
              </label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">
                Allergies
              </label>
              <input
                type="text"
                value={form.allergies}
                onChange={(e) =>
                  setForm({ ...form, allergies: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <div className="sm:col-span-2 flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-clinical-700 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? "Saving..." : "Save Profile Changes"}
              </button>
            </div>
          </form>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-slate-900">
            <Building2 className="h-5 w-5 text-clinical-600" />
            <h2 className="text-base font-semibold">Departments</h2>
          </div>
          <div className="mt-4 space-y-2">
            {departments.map((dept) => (
              <div
                key={dept.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-xs"
              >
                <span>{dept.name}</span>
                <span className="font-mono text-slate-500">
                  {dept.activeDoctorCount} doctors
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <Modal
        isOpen={Boolean(bookDoctor)}
        onClose={() => setBookDoctor(null)}
        title={`Book with Dr. ${bookDoctor?.name ?? ""}`}
        subtitle={`${bookDoctor?.departmentName ?? ""} • Consultation Fee: ${formatINR(bookDoctor?.consultationFee ?? 0)}`}
        maxWidth="md"
      >
        <form onSubmit={(e) => void handleBookSubmit(e)} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Select Date *
            </label>
            <input
              type="date"
              required
              value={bookDate}
              onChange={(e) => setBookDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
              <Clock className="h-4 w-4 text-clinical-600" />
              Available 30-Minute Slots *
            </label>
            {slotsLoading ? (
              <p className="mt-2 text-xs text-slate-500">Loading slots...</p>
            ) : slots.length === 0 ? (
              <p className="mt-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                No active working schedule for this weekday.
              </p>
            ) : (
              <div className="mt-2 grid grid-cols-3 gap-2">
                {slots.map((s) => (
                  <button
                    key={s.timeSlot}
                    type="button"
                    disabled={!s.available}
                    title={s.reason ?? "Available"}
                    onClick={() => setBookSlot(s.timeSlot)}
                    className={`rounded-lg border px-2 py-1.5 font-mono text-xs ${
                      !s.available
                        ? "bg-slate-100 text-slate-400 line-through"
                        : bookSlot === s.timeSlot
                          ? "border-clinical-600 bg-clinical-600 font-semibold text-white"
                          : "border-slate-200 text-slate-700"
                    }`}
                  >
                    {s.timeSlot}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Reason for Visit
            </label>
            <input
              type="text"
              value={bookReason}
              onChange={(e) => setBookReason(e.target.value)}
              placeholder="Briefly describe your symptoms"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setBookDoctor(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !bookSlot}
              className="rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Booking..." : "Confirm Appointment"}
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
          <div className="grid grid-cols-3 gap-2">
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
    </div>
  );
}
