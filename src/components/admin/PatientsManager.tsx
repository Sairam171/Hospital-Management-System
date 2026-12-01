"use client";

import { useState } from "react";
import { Edit3, Plus, Search, UserCheck, UserX, Users } from "lucide-react";
import {
  createPatientAction,
  togglePatientActiveAction,
  updatePatientProfileAction,
  type PatientDirectoryDTO,
} from "@/actions/patient";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface PatientsManagerProps {
  initialPatients: PatientDirectoryDTO[];
  allowToggleActive?: boolean;
}

export function PatientsManager({
  initialPatients,
  allowToggleActive = true,
}: PatientsManagerProps) {
  const [patients, setPatients] = useState(initialPatients);
  const [search, setSearch] = useState("");
  const [bloodGroupFilter, setBloodGroupFilter] = useState("ALL");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PatientDirectoryDTO | null>(null);
  const [toggleTarget, setToggleTarget] =
    useState<PatientDirectoryDTO | null>(null);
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
    dateOfBirth: "",
    gender: "" as "" | "MALE" | "FEMALE" | "OTHER",
    bloodGroup: "" as "" | "A+" | "A-" | "B+" | "B-" | "AB+" | "AB-" | "O+" | "O-",
    address: "",
    city: "",
    state: "",
    pincode: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
    allergies: "",
    chronicConditions: "",
  });

  function openCreate() {
    setEditing(null);
    setForm({
      name: "",
      email: "",
      phone: "",
      password: "",
      dateOfBirth: "",
      gender: "",
      bloodGroup: "",
      address: "",
      city: "",
      state: "",
      pincode: "",
      emergencyContactName: "",
      emergencyContactPhone: "",
      allergies: "",
      chronicConditions: "",
    });
    setFeedback(null);
    setModalOpen(true);
  }

  function openEdit(patient: PatientDirectoryDTO) {
    setEditing(patient);
    setForm({
      name: patient.name,
      email: patient.email,
      phone: patient.phone ?? "",
      password: "",
      dateOfBirth: patient.dateOfBirth ?? "",
      gender: (patient.gender as typeof form.gender) ?? "",
      bloodGroup: (patient.bloodGroup as typeof form.bloodGroup) ?? "",
      address: patient.address ?? "",
      city: patient.city ?? "",
      state: patient.state ?? "",
      pincode: patient.pincode ?? "",
      emergencyContactName: patient.emergencyContactName ?? "",
      emergencyContactPhone: patient.emergencyContactPhone ?? "",
      allergies: patient.allergies ?? "",
      chronicConditions: patient.chronicConditions ?? "",
    });
    setFeedback(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);

    if (editing) {
      const res = await updatePatientProfileAction({
        patientId: editing.id,
        name: form.name,
        phone: form.phone,
        dateOfBirth: form.dateOfBirth,
        gender: form.gender,
        bloodGroup: form.bloodGroup,
        address: form.address,
        city: form.city,
        state: form.state,
        pincode: form.pincode,
        emergencyContactName: form.emergencyContactName,
        emergencyContactPhone: form.emergencyContactPhone,
        allergies: form.allergies,
        chronicConditions: form.chronicConditions,
      });
      setBusy(false);

      if (!res.success || !res.data) {
        setFeedback({ type: "error", text: res.error ?? "Update failed" });
        return;
      }

      setPatients((prev) =>
        prev.map((p) => (p.id === editing.id ? res.data! : p))
      );
      setFeedback({
        type: "success",
        text: `Updated patient profile ${res.data.mrn}.`,
      });
      setModalOpen(false);
    } else {
      const res = await createPatientAction(form);
      setBusy(false);

      if (!res.success || !res.data) {
        setFeedback({ type: "error", text: res.error ?? "Registration failed" });
        return;
      }

      setPatients((prev) => [res.data!, ...prev]);
      setFeedback({
        type: "success",
        text: `Registered patient ${res.data.name} (${res.data.mrn}).`,
      });
      setModalOpen(false);
    }
  }

  async function handleConfirmToggle() {
    if (!toggleTarget) return;
    setBusy(true);
    const nextActive = !toggleTarget.isActive;
    const res = await togglePatientActiveAction(toggleTarget.id, nextActive);
    setBusy(false);

    if (!res.success) {
      setFeedback({
        type: "error",
        text: res.error ?? "Failed to update status",
      });
      setToggleTarget(null);
      return;
    }

    setPatients((prev) =>
      prev.map((p) =>
        p.id === toggleTarget.id ? { ...p, isActive: nextActive } : p
      )
    );
    setFeedback({
      type: "success",
      text: `${toggleTarget.name} (${toggleTarget.mrn}) is now ${nextActive ? "Active" : "Deactivated"}.`,
    });
    setToggleTarget(null);
  }

  const filtered = patients.filter((p) => {
    const matchesBg =
      bloodGroupFilter === "ALL" || p.bloodGroup === bloodGroupFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.mrn.toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q) ||
      (p.phone ?? "").toLowerCase().includes(q);
    return matchesBg && matchesSearch;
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
              placeholder="Search MRN, name, email, phone..."
              className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-clinical-500"
            />
          </div>

          <select
            value={bloodGroupFilter}
            onChange={(e) => setBloodGroupFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-clinical-500"
          >
            <option value="ALL">All Blood Groups</option>
            {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((bg) => (
              <option key={bg} value={bg}>
                {bg}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-clinical-700"
        >
          <Plus className="h-4 w-4" />
          Register Patient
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

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Users className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-700">
            No patients found
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Register a new patient or clear your search filters.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3.5">Patient / MRN</th>
                  <th className="px-5 py-3.5">Contact</th>
                  <th className="px-5 py-3.5">Demographics</th>
                  <th className="px-5 py-3.5">Allergies / Notes</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{p.name}</p>
                      <p className="font-mono text-xs text-clinical-700">
                        {p.mrn}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="text-xs text-slate-700">{p.email}</p>
                      <p className="text-xs text-slate-500">{p.phone || "—"}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      <span className="font-medium text-slate-800">
                        {p.gender || "—"}
                      </span>
                      {" • "}
                      <span>Blood: {p.bloodGroup || "—"}</span>
                      <p className="text-slate-500">
                        {p.city ? `${p.city}, ${p.state ?? ""}` : "Location N/A"}
                      </p>
                    </td>
                    <td className="max-w-xs px-5 py-3.5 text-xs text-slate-600">
                      <p className="truncate">
                        {p.allergies || "No known allergies"}
                      </p>
                      {p.chronicConditions ? (
                        <p className="truncate text-slate-500">
                          {p.chronicConditions}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge
                        label={p.isActive ? "Active" : "Inactive"}
                        variant={p.isActive ? "green" : "red"}
                      />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        {allowToggleActive ? (
                          <button
                            type="button"
                            onClick={() => setToggleTarget(p)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                              p.isActive
                                ? "border-rose-200 text-rose-700 hover:bg-rose-50"
                                : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                            }`}
                          >
                            {p.isActive ? (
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
                        ) : null}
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
        title={editing ? `Edit Patient (${editing.mrn})` : "Register New Patient"}
        subtitle="Atomically creates/updates User and Patient records in PostgreSQL"
        maxWidth="2xl"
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
            ) : (
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={form.dateOfBirth}
                  onChange={(e) =>
                    setForm({ ...form, dateOfBirth: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
                />
              </div>
            )}

            {!editing ? (
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={form.dateOfBirth}
                  onChange={(e) =>
                    setForm({ ...form, dateOfBirth: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
                />
              </div>
            ) : null}

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Gender
              </label>
              <select
                value={form.gender}
                onChange={(e) =>
                  setForm({
                    ...form,
                    gender: e.target.value as typeof form.gender,
                  })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-clinical-500"
              >
                <option value="">Select</option>
                <option value="FEMALE">Female</option>
                <option value="MALE">Male</option>
                <option value="OTHER">Other</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Blood Group
              </label>
              <select
                value={form.bloodGroup}
                onChange={(e) =>
                  setForm({
                    ...form,
                    bloodGroup: e.target.value as typeof form.bloodGroup,
                  })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-clinical-500"
              >
                <option value="">Select</option>
                {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map(
                  (bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  )
                )}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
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
              <label className="block text-sm font-medium text-slate-700">
                State
              </label>
              <input
                type="text"
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Pincode
              </label>
              <input
                type="text"
                maxLength={6}
                value={form.pincode}
                onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Address
              </label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Emergency Contact Name
              </label>
              <input
                type="text"
                value={form.emergencyContactName}
                onChange={(e) =>
                  setForm({ ...form, emergencyContactName: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Emergency Contact Phone
              </label>
              <input
                type="tel"
                value={form.emergencyContactPhone}
                onChange={(e) =>
                  setForm({ ...form, emergencyContactPhone: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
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

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Chronic Conditions
              </label>
              <input
                type="text"
                value={form.chronicConditions}
                onChange={(e) =>
                  setForm({ ...form, chronicConditions: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>
          </div>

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
                  ? "Save Profile"
                  : "Register Patient"}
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
          toggleTarget?.isActive ? "Deactivate Patient" : "Activate Patient"
        }
        description={
          toggleTarget?.isActive
            ? `Deactivate ${toggleTarget.name} (${toggleTarget.mrn})? They will no longer be able to log in.`
            : `Re-activate ${toggleTarget?.name} (${toggleTarget?.mrn})?`
        }
        confirmLabel={toggleTarget?.isActive ? "Deactivate" : "Activate"}
      />
    </div>
  );
}
