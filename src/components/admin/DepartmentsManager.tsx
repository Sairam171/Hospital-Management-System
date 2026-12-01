"use client";

import { useState } from "react";
import { Building2, Edit3, Plus, Search, Trash2 } from "lucide-react";
import {
  createDepartmentAction,
  deleteDepartmentAction,
  updateDepartmentAction,
  type DepartmentDTO,
} from "@/actions/department";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface DepartmentsManagerProps {
  initialDepartments: DepartmentDTO[];
}

export function DepartmentsManager({
  initialDepartments,
}: DepartmentsManagerProps) {
  const [departments, setDepartments] = useState(initialDepartments);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DepartmentDTO | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DepartmentDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [form, setForm] = useState({
    name: "",
    code: "",
    description: "",
    floor: "",
    phoneExtension: "",
    isActive: true,
  });

  function openCreate() {
    setEditing(null);
    setForm({
      name: "",
      code: "",
      description: "",
      floor: "",
      phoneExtension: "",
      isActive: true,
    });
    setFeedback(null);
    setModalOpen(true);
  }

  function openEdit(dept: DepartmentDTO) {
    setEditing(dept);
    setForm({
      name: dept.name,
      code: dept.code,
      description: dept.description ?? "",
      floor: dept.floor ?? "",
      phoneExtension: dept.phoneExtension ?? "",
      isActive: dept.isActive,
    });
    setFeedback(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);

    if (editing) {
      const res = await updateDepartmentAction(editing.id, form);
      setBusy(false);
      if (!res.success || !res.data) {
        setFeedback({ type: "error", text: res.error ?? "Update failed" });
        return;
      }
      setDepartments((prev) =>
        prev.map((d) => (d.id === editing.id ? res.data! : d))
      );
      setFeedback({
        type: "success",
        text: `Department ${res.data.name} updated successfully.`,
      });
      setModalOpen(false);
    } else {
      const res = await createDepartmentAction(form);
      setBusy(false);
      if (!res.success || !res.data) {
        setFeedback({ type: "error", text: res.error ?? "Creation failed" });
        return;
      }
      setDepartments((prev) =>
        [...prev, res.data!].sort((a, b) => a.name.localeCompare(b.name))
      );
      setFeedback({
        type: "success",
        text: `Department ${res.data.name} created successfully.`,
      });
      setModalOpen(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    setFeedback(null);
    const res = await deleteDepartmentAction(deleteTarget.id);
    setBusy(false);

    if (!res.success) {
      setFeedback({
        type: "error",
        text: res.error ?? "Unable to delete department",
      });
      setDeleteTarget(null);
      return;
    }

    setDepartments((prev) => prev.filter((d) => d.id !== deleteTarget.id));
    setFeedback({
      type: "success",
      text: `Department ${deleteTarget.name} deleted.`,
    });
    setDeleteTarget(null);
  }

  const filtered = departments.filter((d) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      d.name.toLowerCase().includes(q) ||
      d.code.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search department name or code..."
            className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-clinical-500"
          />
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-clinical-700"
        >
          <Plus className="h-4 w-4" />
          Add Department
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
          <Building2 className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-700">
            No departments found
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Create hospital departments before onboarding specialist doctors.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((dept) => (
            <div
              key={dept.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-semibold text-clinical-700">
                      {dept.code}
                    </span>
                    <h3 className="mt-0.5 text-lg font-semibold text-slate-900">
                      {dept.name}
                    </h3>
                  </div>
                  <StatusBadge
                    label={dept.isActive ? "Active" : "Inactive"}
                    variant={dept.isActive ? "green" : "slate"}
                  />
                </div>
                <p className="mt-2 text-sm text-slate-600">
                  {dept.description || "Clinical specialty department"}
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                  <div>
                    <p className="text-slate-400">Active Doctors</p>
                    <p className="font-semibold text-slate-900">
                      {dept.activeDoctorCount} / {dept.doctorCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Location / Ext</p>
                    <p className="font-semibold text-slate-900">
                      {dept.floor || "Main"} • {dept.phoneExtension || "—"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => openEdit(dept)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(dept)}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Department" : "Create Department"}
        subtitle="Configure hospital department metadata and status"
        maxWidth="md"
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Department Name *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Cardiology"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Code *
              </label>
              <input
                type="text"
                required
                value={form.code}
                onChange={(e) =>
                  setForm({ ...form, code: e.target.value.toUpperCase() })
                }
                placeholder="CARD"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm uppercase outline-none focus:border-clinical-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Description
            </label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Floor / Wing
              </label>
              <input
                type="text"
                value={form.floor}
                onChange={(e) => setForm({ ...form, floor: e.target.value })}
                placeholder="2nd Floor, Wing B"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Phone Extension
              </label>
              <input
                type="text"
                value={form.phoneExtension}
                onChange={(e) =>
                  setForm({ ...form, phoneExtension: e.target.value })
                }
                placeholder="2101"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-clinical-500"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-clinical-600"
            />
            Department is active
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
                  : "Create Department"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
        loading={busy}
        title="Delete Department"
        description={`Attempt to delete "${deleteTarget?.name}" (${deleteTarget?.code}). Note: Deletion is blocked automatically if active or assigned doctors exist.`}
        confirmLabel="Delete Department"
      />
    </div>
  );
}
