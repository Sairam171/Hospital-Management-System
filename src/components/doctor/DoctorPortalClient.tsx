"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  CalendarClock,
  FilePlus2,
  History,
  Pill,
  Play,
  Plus,
  Search,
  Stethoscope,
  Trash2,
  UserX,
  Users,
} from "lucide-react";
import {
  getAppointmentsAction,
  markNoShowAction,
  startConsultationAction,
  type AppointmentDTO,
} from "@/actions/appointment";
import {
  createMedicalReportAction,
  createPrescriptionAction,
  getPatientMedicalHistoryAction,
} from "@/actions/medical-record";
import type { DoctorDirectoryDTO } from "@/actions/doctor";
import type { PatientDirectoryDTO } from "@/actions/patient";
import type { DepartmentDTO } from "@/actions/department";
import type { MedicalHistoryEntry } from "@/lib/domain/medical-history";
import { MEDICAL_REPORT_CATEGORIES } from "@/lib/config/constants";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { MedicalHistoryTimeline } from "@/components/ehr/MedicalHistoryTimeline";
import { formatINR } from "@/lib/utils";
import type { MedicationItem } from "@/types";

interface DoctorPortalClientProps {
  doctor: DoctorDirectoryDTO;
  initialAppointments: AppointmentDTO[];
  patients: PatientDirectoryDTO[];
  departments: DepartmentDTO[];
}

export function DoctorPortalClient({
  doctor,
  initialAppointments,
  patients,
  departments,
}: DoctorPortalClientProps) {
  const router = useRouter();
  const [appointments, setAppointments] = useState(initialAppointments);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [rxTarget, setRxTarget] = useState<AppointmentDTO | null>(null);
  const [rxForm, setRxForm] = useState({
    diagnosis: "",
    symptoms: "",
    clinicalNotes: "",
    followUpDate: "",
  });
  const [medications, setMedications] = useState<MedicationItem[]>([
    { name: "", dosage: "", frequency: "1-0-1", duration: "5 days", instructions: "After meals" },
  ]);

  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportForm, setReportForm] = useState({
    patientId: patients[0]?.id ?? "",
    appointmentId: "",
    title: "",
    category: MEDICAL_REPORT_CATEGORIES[0] as (typeof MEDICAL_REPORT_CATEGORIES)[number],
    summary: "",
    findings: "",
    fileUrl: "",
    reportDate: new Date().toISOString().slice(0, 10),
  });

  const [historyPatient, setHistoryPatient] = useState<{
    name: string;
    mrn: string;
    entries: MedicalHistoryEntry[];
  } | null>(null);

  async function refreshAppointments() {
    const res = await getAppointmentsAction();
    if (res.success && res.data) setAppointments(res.data);
  }

  async function handleStartConsultation(apt: AppointmentDTO) {
    setBusy(true);
    setFeedback(null);
    const res = await startConsultationAction(apt.id);
    setBusy(false);
    setFeedback(
      res.success
        ? { type: "success", text: `Started consultation for ${apt.appointmentNumber}.` }
        : { type: "error", text: res.error ?? "Failed to start consultation" }
    );
    if (res.success) await refreshAppointments();
  }

  async function handleNoShow(apt: AppointmentDTO) {
    setBusy(true);
    const res = await markNoShowAction(apt.id);
    setBusy(false);
    setFeedback(
      res.success
        ? { type: "success", text: `Marked ${apt.appointmentNumber} as NO_SHOW.` }
        : { type: "error", text: res.error ?? "Failed to mark no-show" }
    );
    if (res.success) await refreshAppointments();
  }

  async function handleSubmitPrescription(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!rxTarget) return;
    setBusy(true);
    setFeedback(null);

    const res = await createPrescriptionAction({
      appointmentId: rxTarget.id,
      diagnosis: rxForm.diagnosis,
      symptoms: rxForm.symptoms,
      clinicalNotes: rxForm.clinicalNotes,
      followUpDate: rxForm.followUpDate,
      medications,
    });
    setBusy(false);

    if (!res.success || !res.data) {
      setFeedback({ type: "error", text: res.error ?? "Failed to issue prescription" });
      return;
    }

    setFeedback({
      type: "success",
      text: `Issued digital prescription ${res.data.prescriptionNumber} and completed consultation.`,
    });
    setRxTarget(null);
    await refreshAppointments();
    router.refresh();
  }

  async function handleSubmitReport(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);

    const res = await createMedicalReportAction(reportForm);
    setBusy(false);

    if (!res.success || !res.data) {
      setFeedback({ type: "error", text: res.error ?? "Failed to add report" });
      return;
    }

    setFeedback({
      type: "success",
      text: `Added medical report ${res.data.reportNumber} (${res.data.category}).`,
    });
    setReportModalOpen(false);
    router.refresh();
  }

  async function openHistory(patientId: string, name: string, mrn: string) {
    setBusy(true);
    const res = await getPatientMedicalHistoryAction(patientId, "desc");
    setBusy(false);
    if (!res.success || !res.data) {
      setFeedback({ type: "error", text: res.error ?? "Failed to load history" });
      return;
    }
    setHistoryPatient({ name, mrn, entries: res.data });
  }

  const filteredPatients = patients.filter((p) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.mrn.toLowerCase().includes(q) ||
      (p.bloodGroup ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-clinical-100 bg-white p-6 shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-clinical-50 text-clinical-700">
                <Stethoscope className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900">
                    Dr. {doctor.name}
                  </h2>
                  <StatusBadge
                    label={doctor.isAvailable ? "Available" : "Unavailable"}
                    variant={doctor.isAvailable ? "green" : "amber"}
                  />
                </div>
                <p className="font-mono text-xs text-slate-500">
                  {doctor.employeeCode} • {doctor.departmentName} (
                  {doctor.departmentCode})
                </p>
              </div>
            </div>
            <div className="flex flex-col items-end gap-2">
              <p className="font-mono text-lg font-bold text-clinical-700">
                {formatINR(doctor.consultationFee)}
              </p>
              <Link
                href="/doctor/schedule"
                className="inline-flex items-center gap-1.5 rounded-xl border border-clinical-200 bg-clinical-50 px-3 py-1.5 text-xs font-semibold text-clinical-800 hover:bg-clinical-100"
              >
                <CalendarClock className="h-3.5 w-3.5" />
                Manage Schedule &amp; Leave
              </Link>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs text-slate-500">Specialization</p>
              <p className="font-medium text-slate-900">
                {doctor.specialization}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Qualification</p>
              <p className="font-medium text-slate-900">
                {doctor.qualification}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Experience / License</p>
              <p className="font-medium text-slate-900">
                {doctor.experienceYears} yrs • {doctor.licenseNumber || "Verified"}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-slate-900">
            <Building2 className="h-5 w-5 text-clinical-600" />
            <h3 className="font-semibold">Hospital Departments</h3>
          </div>
          <div className="mt-4 space-y-2">
            {departments.map((dept) => (
              <div
                key={dept.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-xs"
              >
                <span className="font-medium text-slate-800">{dept.name}</span>
                <span className="font-mono text-slate-500">
                  {dept.activeDoctorCount} doctors
                </span>
              </div>
            ))}
          </div>
        </div>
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

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Assigned Appointments &amp; Consultations
            </h2>
            <p className="text-xs text-slate-500">
              Start consultations, issue digital prescriptions, and record medical report metadata
            </p>
          </div>
          <button
            type="button"
            disabled={patients.length === 0}
            onClick={() => {
              setReportForm((prev) => ({
                ...prev,
                patientId: prev.patientId || patients[0]?.id || "",
                appointmentId: "",
                title: "",
                summary: "",
                findings: "",
                fileUrl: "",
              }));
              setReportModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-clinical-200 bg-clinical-50 px-3 py-2 text-xs font-semibold text-clinical-800 hover:bg-clinical-100 disabled:opacity-50"
          >
            <FilePlus2 className="h-4 w-4" />
            Add Medical Report Metadata
          </button>
        </div>

        <div className="overflow-x-auto p-5">
          {appointments.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No appointments assigned yet.
            </p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="pb-3 pr-4">Appointment</th>
                  <th className="pb-3 pr-4">Patient</th>
                  <th className="pb-3 pr-4">Date &amp; Slot</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3 text-right">Clinical Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {appointments.map((apt) => (
                  <tr key={apt.id}>
                    <td className="py-3 pr-4">
                      <p className="font-mono text-xs font-semibold text-clinical-700">
                        {apt.appointmentNumber}
                      </p>
                      <p className="text-xs text-slate-500">
                        {apt.reason || apt.type}
                      </p>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-900">
                        {apt.patientName}
                      </p>
                      <p className="font-mono text-xs text-slate-500">
                        {apt.patientMrn}
                      </p>
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-700">
                      {apt.appointmentDate} • {apt.timeSlot}
                    </td>
                    <td className="py-3 pr-4">
                      <StatusBadge
                        label={apt.status}
                        variant={
                          apt.status === "COMPLETED"
                            ? "green"
                            : apt.status === "IN_PROGRESS"
                              ? "indigo"
                              : apt.status === "CANCELLED" || apt.status === "NO_SHOW"
                                ? "red"
                                : "blue"
                        }
                      />
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void openHistory(
                              apt.patientId,
                              apt.patientName,
                              apt.patientMrn
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <History className="h-3.5 w-3.5" />
                          History
                        </button>

                        {["CONFIRMED", "CHECKED_IN", "SCHEDULED"].includes(
                          apt.status
                        ) ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleStartConsultation(apt)}
                            className="inline-flex items-center gap-1 rounded-lg bg-clinical-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-clinical-700"
                          >
                            <Play className="h-3.5 w-3.5" />
                            Start Consult
                          </button>
                        ) : null}

                        {["IN_PROGRESS", "CHECKED_IN", "CONFIRMED"].includes(
                          apt.status
                        ) && !apt.hasPrescription ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setRxTarget(apt);
                              setRxForm({
                                diagnosis: "",
                                symptoms: apt.reason ?? "",
                                clinicalNotes: "",
                                followUpDate: "",
                              });
                              setMedications([
                                {
                                  name: "",
                                  dosage: "",
                                  frequency: "1-0-1",
                                  duration: "5 days",
                                  instructions: "After meals",
                                },
                              ]);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                          >
                            <Pill className="h-3.5 w-3.5" />
                            Prescribe &amp; Complete
                          </button>
                        ) : null}

                        {["SCHEDULED", "CONFIRMED", "CHECKED_IN"].includes(
                          apt.status
                        ) ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleNoShow(apt)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50"
                          >
                            <UserX className="h-3.5 w-3.5" />
                            No-Show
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
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-clinical-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Assigned Patients Directory
              </h2>
              <p className="text-xs text-slate-500">
                Scoped on the server to patients assigned to Dr. {doctor.name}
              </p>
            </div>
          </div>

          <div className="relative max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search MRN or patient name..."
              className="w-full rounded-xl border border-slate-200 py-1.5 pl-9 pr-3 text-sm outline-none focus:border-clinical-500"
            />
          </div>
        </div>

        <div className="p-5">
          {filteredPatients.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              No assigned patients found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="pb-3 pr-4">Patient</th>
                    <th className="pb-3 pr-4">MRN</th>
                    <th className="pb-3 pr-4">Blood Group</th>
                    <th className="pb-3 pr-4">Allergies</th>
                    <th className="pb-3 text-right">EHR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPatients.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 pr-4 font-medium text-slate-900">
                        {p.name}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-clinical-700">
                        {p.mrn}
                      </td>
                      <td className="py-3 pr-4">{p.bloodGroup || "—"}</td>
                      <td className="py-3 pr-4 text-xs text-slate-600">
                        {p.allergies || "None documented"}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void openHistory(p.id, p.name, p.mrn)}
                          className="inline-flex items-center gap-1 rounded-lg border border-clinical-200 px-2.5 py-1 text-xs font-medium text-clinical-700 hover:bg-clinical-50"
                        >
                          <History className="h-3.5 w-3.5" />
                          Timeline
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <Modal
        isOpen={Boolean(rxTarget)}
        onClose={() => setRxTarget(null)}
        title={`Digital Prescription (${rxTarget?.appointmentNumber ?? ""})`}
        subtitle={`Patient: ${rxTarget?.patientName ?? ""} (${rxTarget?.patientMrn ?? ""})`}
        maxWidth="2xl"
      >
        <form
          onSubmit={(e) => void handleSubmitPrescription(e)}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Diagnosis *
              </label>
              <input
                type="text"
                required
                value={rxForm.diagnosis}
                onChange={(e) =>
                  setRxForm({ ...rxForm, diagnosis: e.target.value })
                }
                placeholder="e.g. Essential Hypertension"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Follow-Up Date
              </label>
              <input
                type="date"
                value={rxForm.followUpDate}
                onChange={(e) =>
                  setRxForm({ ...rxForm, followUpDate: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Symptoms
              </label>
              <input
                type="text"
                value={rxForm.symptoms}
                onChange={(e) =>
                  setRxForm({ ...rxForm, symptoms: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Clinical Notes
              </label>
              <textarea
                rows={2}
                value={rxForm.clinicalNotes}
                onChange={(e) =>
                  setRxForm({ ...rxForm, clinicalNotes: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900">
                Medications *
              </h4>
              <button
                type="button"
                onClick={() =>
                  setMedications((prev) => [
                    ...prev,
                    {
                      name: "",
                      dosage: "",
                      frequency: "1-0-1",
                      duration: "5 days",
                      instructions: "",
                    },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-clinical-200 px-2.5 py-1 text-xs font-medium text-clinical-700 hover:bg-clinical-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Medication
              </button>
            </div>

            {medications.map((med, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-5"
              >
                <input
                  type="text"
                  required
                  placeholder="Medicine name"
                  value={med.name}
                  onChange={(e) =>
                    setMedications((prev) =>
                      prev.map((m, i) =>
                        i === idx ? { ...m, name: e.target.value } : m
                      )
                    )
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                />
                <input
                  type="text"
                  required
                  placeholder="Dosage (500mg)"
                  value={med.dosage}
                  onChange={(e) =>
                    setMedications((prev) =>
                      prev.map((m, i) =>
                        i === idx ? { ...m, dosage: e.target.value } : m
                      )
                    )
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  required
                  placeholder="Freq (1-0-1)"
                  value={med.frequency}
                  onChange={(e) =>
                    setMedications((prev) =>
                      prev.map((m, i) =>
                        i === idx ? { ...m, frequency: e.target.value } : m
                      )
                    )
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    required
                    placeholder="Duration"
                    value={med.duration}
                    onChange={(e) =>
                      setMedications((prev) =>
                        prev.map((m, i) =>
                          i === idx ? { ...m, duration: e.target.value } : m
                        )
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                  {medications.length > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setMedications((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      className="rounded p-1 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setRxTarget(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy ? "Saving..." : "Save Prescription & Complete"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        title="Record Medical Report Metadata"
        subtitle="URL-based diagnostic report metadata attached to patient EHR"
        maxWidth="lg"
      >
        <form onSubmit={(e) => void handleSubmitReport(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Patient *
              </label>
              <select
                required
                value={reportForm.patientId}
                onChange={(e) =>
                  setReportForm({
                    ...reportForm,
                    patientId: e.target.value,
                    appointmentId: "",
                  })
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
                Linked Appointment (Optional)
              </label>
              <select
                value={reportForm.appointmentId}
                onChange={(e) =>
                  setReportForm({
                    ...reportForm,
                    appointmentId: e.target.value,
                  })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Standalone Report</option>
                {appointments
                  .filter((a) => a.patientId === reportForm.patientId)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.appointmentNumber} ({a.appointmentDate} {a.timeSlot})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Category *
              </label>
              <select
                required
                value={reportForm.category}
                onChange={(e) =>
                  setReportForm({
                    ...reportForm,
                    category: e.target
                      .value as (typeof MEDICAL_REPORT_CATEGORIES)[number],
                  })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {MEDICAL_REPORT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Report Title *
              </label>
              <input
                type="text"
                required
                value={reportForm.title}
                onChange={(e) =>
                  setReportForm({ ...reportForm, title: e.target.value })
                }
                placeholder="e.g. Complete Blood Count (CBC)"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Report Date
              </label>
              <input
                type="date"
                value={reportForm.reportDate}
                onChange={(e) =>
                  setReportForm({ ...reportForm, reportDate: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Report Metadata URL
              </label>
              <input
                type="text"
                value={reportForm.fileUrl}
                onChange={(e) =>
                  setReportForm({ ...reportForm, fileUrl: e.target.value })
                }
                placeholder="https://reports.hospital.local/cbc-1001.pdf"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Findings / Summary
              </label>
              <textarea
                rows={3}
                value={reportForm.findings}
                onChange={(e) =>
                  setReportForm({ ...reportForm, findings: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setReportModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white hover:bg-clinical-700 disabled:opacity-50"
            >
              {busy ? "Saving..." : "Save Report Metadata"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(historyPatient)}
        onClose={() => setHistoryPatient(null)}
        title={`Medical History Timeline — ${historyPatient?.name ?? ""}`}
        subtitle={`MRN: ${historyPatient?.mrn ?? ""}`}
        maxWidth="2xl"
      >
        <MedicalHistoryTimeline entries={historyPatient?.entries ?? []} />
      </Modal>
    </div>
  );
}
