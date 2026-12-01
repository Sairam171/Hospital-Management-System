"use client";

import { useState } from "react";
import { Edit3, Plus, Search, Stethoscope, UserCheck, UserX } from "lucide-react";
import {
  createDoctorAction,
  toggleDoctorActiveAction,
  updateDoctorAction,
  type DoctorDirectoryDTO,
} from "@/actions/doctor";
import type { DepartmentDTO } from "@/actions/department";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatINR } from "@/lib/utils";

interface DoctorsManagerProps {
  initialDoctors: DoctorDirectoryDTO[];
  departments: DepartmentDTO[];
}

export function DoctorsManager({
  initialDoctors,
  departments,
}: DoctorsManagerProps) {
  const [doctors, setDoctors] = useState(initialDoctors);
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("ALL");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DoctorDirectoryDTO | null>(null);
  const [toggleTarget, setToggleTarget] = useState<DoctorDirectoryDTO | null>(
    null
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    departmentId: departments[0]?.id ?? "",
    specialization: "",
    qualification: "",
    experienceYears: 5,
    consultationFee: 1000,
    licenseNumber: "",
    bio: "",
    isAvailable: true,
  });

  function openCreate() {
    setEditing(null);
    setForm({
      name: "",
      email: "",
      phone: "",
      password: "",
      departmentId: departments[0]?.id ?? "",
      specialization: "",
      qualification: "",
      experienceYears: 5,
      consultationFee: 1000,
      licenseNumber: "",
      bio: "",
      isAvailable: true,
    });
    setFeedback(null);
    setModalOpen(true);
  }

  function openEdit(doc: DoctorDirectoryDTO) {
    setEditing(doc);
    setForm({
      name: doc.name,
      email: doc.email,
      phone: doc.phone ?? "",
      password: "",
      departmentId: doc.departmentId,
      specialization: doc.specialization,
      qualification: doc.qualification,
      experienceYears: doc.experienceYears,
      consultationFee: doc.consultationFee,
      licenseNumber: doc.licenseNumber ?? "",
      bio: doc.bio ?? "",
      isAvailable: doc.isAvailable,
    });
    setFeedback(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);

    if (editing) {
      const res = await updateDoctorAction({
        doctorId: editing.id,
        name: form.name,
        phone: form.phone,
        departmentId: form.departmentId,
        specialization: form.specialization,
        qualification: form.qualification,
        experienceYears: Number(form.experienceYears),
        consultationFee: Number(form.consultationFee),
        licenseNumber: form.licenseNumber,
        bio: form.bio,
        isAvailable: form.isAvailable,
      });
      setBusy(false);

      if (!res.success || !res.data) {
        setFeedback({ type: "error", text: res.error ?? "Failed to update doctor" });
        return;
      }

      setDoctors((prev) =>
        prev.map((d) => (d.id === editing.id ? res.data! : d))
      );
      setFeedback({
        type: "success",
        text: `Updated Dr. ${res.data.name}.`,
      });
      setModalOpen(false);
    } else {
      const res = await createDoctorAction({
        name: form.name,
        email: form.email,
        phone: form.phone,
        password: form.password,
        departmentId: form.departmentId,
        specialization: form.specialization,
        qualification: form.qualification,
        experienceYears: Number(form.experienceYears),
        consultationFee: Number(form.consultationFee),
        licenseNumber: form.licenseNumber,
        bio: form.bio,
        isAvailable: form.isAvailable,
      });
      setBusy(false);

      if (!res.success || !res.data) {
        setFeedback({ type: "error", text: res.error ?? "Failed to onboard doctor" });
        return;
      }

      setDoctors((prev) => [res.data!, ...prev]);
      setFeedback({
        type: "success",
        text: `Onboarded Dr. ${res.data.name} (${res.data.employeeCode}).`,
      });
      setModalOpen(false);
    }
  }

  async function handleConfirmToggle() {
    if (!toggleTarget) return;
    setBusy(true);
    const nextActive = !toggleTarget.isActive;
    const res = await toggleDoctorActiveAction(toggleTarget.id, nextActive);
    setBusy(false);

    if (!res.success) {
      setFeedback({
        type: "error",
        text: res.error ?? "Failed to update doctor status",
      });
      setToggleTarget(null);
      return;
    }

    setDoctors((prev) =>
      prev.map((d) =>
        d.id === toggleTarget.id
          ? { ...d, isActive: nextActive, isAvailable: nextActive }
          : d
      )
    );
    setFeedback({
      type: "success",
      text: `Dr. ${toggleTarget.name} is now ${nextActive ? "Active" : "Deactivated"}.`,
    });
    setToggleTarget(null);
  }

  const filtered = doctors.filter((doc) => {
    const matchesDept =
      departmentFilter === "ALL" || doc.departmentId === departmentFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      doc.name.toLowerCase().includes(q) ||
      doc.email.toLowerCase().includes(q) ||
      doc.employeeCode.toLowerCase().includes(q) ||
      doc.specialization.toLowerCase().includes(q);
    return matchesDept && matchesSearch;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, code, specialization..."
              className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-clinical-500"
            />
          </div>

          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-clinical-500"
          >
            <option value="ALL">All Departments</option>
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={openCreate}
          disabled={departments.length === 0}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-clinical-700 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Onboard Doctor
        </button>
      </div>

      {departments.length === 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Create at least one hospital department before onboarding doctors.
        </div>
      ) : null}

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

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Stethoscope className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-700">
            No doctors found
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Onboard doctors or adjust your department/search filters.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3.5">Doctor</th>
                  <th className="px-5 py-3.5">Department</th>
                  <th className="px-5 py-3.5">Specialization &amp; Qual</th>
                  <th className="px-5 py-3.5">Fee (INR)</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">
                        Dr. {doc.name}
                      </p>
                      <p className="font-mono text-xs text-slate-500">
                        {doc.employeeCode} • {doc.email}
                      </p>
                      <p className="text-xs text-slate-500">
                        {doc.phone || "—"}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge label={doc.departmentName} variant="blue" />
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-800">
                        {doc.specialization}
                      </p>
                      <p className="text-xs text-slate-500">
                        {doc.qualification} ({doc.experienceYears} yrs)
                      </p>
                    </td>
                    <td className="px-5 py-3.5 font-mono font-semibold text-slate-900">
                      {formatINR(doc.consultationFee)}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge
                        label={
                          doc.isActive && doc.isAvailable
                            ? "Active"
                            : "Inactive"
                        }
                        variant={
                          doc.isActive && doc.isAvailable ? "green" : "red"
                        }
                      />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(doc)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setToggleTarget(doc)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                            doc.isActive
                              ? "border-rose-200 text-rose-700 hover:bg-rose-50"
                              : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                          }`}
                        >
                          {doc.isActive ? (
                            <>
                              <UserX className="h-3.5 w-3.5" />
                              Deactivate
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5" />
                              Activate
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Dr. ${editing.name}` : "Onboard New Doctor"}
        subtitle="Creates/updates both User authentication and Doctor clinical profile"
        maxWidth="xl"
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Arjun Mehta"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Email Address *
              </label>
              <input
                type="email"
                required
                disabled={Boolean(editing)}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="arjun.mehta@hms.local"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500 disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Phone Number *
              </label>
              <input
                type="tel"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 98220 11223"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>

            {!editing ? (
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Initial Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) =>
                    setForm({ ...form, password: e.target.value })
                  }
                  placeholder="Min 8 characters"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
                />
              </div>
            ) : null}

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Department *
              </label>
              <select
                required
                value={form.departmentId}
                onChange={(e) =>
                  setForm({ ...form, departmentId: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-clinical-500"
              >
                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name} ({dept.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Specialization *
              </label>
              <input
                type="text"
                required
                value={form.specialization}
                onChange={(e) =>
                  setForm({ ...form, specialization: e.target.value })
                }
                placeholder="Interventional Cardiology"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Qualification *
              </label>
              <input
                type="text"
                required
                value={form.qualification}
                onChange={(e) =>
                  setForm({ ...form, qualification: e.target.value })
                }
                placeholder="MD, DM (Cardiology)"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Consultation Fee (₹) *
              </label>
              <input
                type="number"
                required
                min={100}
                step={50}
                value={form.consultationFee}
                onChange={(e) =>
                  setForm({
                    ...form,
                    consultationFee: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Experience (Years)
              </label>
              <input
                type="number"
                min={0}
                max={70}
                value={form.experienceYears}
                onChange={(e) =>
                  setForm({
                    ...form,
                    experienceYears: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Medical License Number
              </label>
              <input
                type="text"
                value={form.licenseNumber}
                onChange={(e) =>
                  setForm({ ...form, licenseNumber: e.target.value })
                }
                placeholder="MMC-2016-44120"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Clinical Bio
              </label>
              <textarea
                rows={2}
                value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.isAvailable}
              onChange={(e) =>
                setForm({ ...form, isAvailable: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-300 text-clinical-600"
            />
            Doctor account active &amp; available for appointments
          </label>

          <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white hover:bg-clinical-700 disabled:opacity-50"
            >
              {busy
                ? "Saving..."
                : editing
                  ? "Save Changes"
                  : "Onboard Doctor"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={() => void handleConfirmToggle()}
        loading={busy}
        variant={toggleTarget?.isActive ? "danger" : "primary"}
        title={
          toggleTarget?.isActive ? "Deactivate Doctor" : "Activate Doctor"
        }
        description={
          toggleTarget?.isActive
            ? `Deactivate Dr. ${toggleTarget.name}? They will be unable to sign in or receive new bookings.`
            : `Re-activate Dr. ${toggleTarget?.name}?`
        }
        confirmLabel={toggleTarget?.isActive ? "Deactivate" : "Activate"}
      />
    </div>
  );
}
