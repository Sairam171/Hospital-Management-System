"use client";

import { useState } from "react";
import { Plus, Save, Settings } from "lucide-react";
import {
  upsertSystemSettingAction,
  type SystemSettingDTO,
} from "@/actions/admin";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface SettingsClientProps {
  initialSettings: SystemSettingDTO[];
}

export function SettingsClient({ initialSettings }: SettingsClientProps) {
  const [settings, setSettings] = useState(initialSettings);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [newForm, setNewForm] = useState({
    key: "",
    value: "",
    description: "",
    category: "BILLING",
  });

  async function handleSaveSetting(setting: SystemSettingDTO) {
    setBusyKey(setting.key);
    setFeedback(null);
    const res = await upsertSystemSettingAction({
      key: setting.key,
      value: setting.value,
      description: setting.description ?? "",
      category: setting.category,
    });
    setBusyKey(null);

    if (!res.success || !res.data) {
      setFeedback({ type: "error", text: res.error ?? "Failed to update setting" });
      return;
    }

    setSettings((prev) =>
      prev.map((s) => (s.key === setting.key ? res.data! : s))
    );
    setFeedback({
      type: "success",
      text: `Saved setting "${setting.key}".`,
    });
  }

  async function handleAddSetting(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusyKey("__new__");
    setFeedback(null);
    const res = await upsertSystemSettingAction(newForm);
    setBusyKey(null);

    if (!res.success || !res.data) {
      setFeedback({ type: "error", text: res.error ?? "Failed to save setting" });
      return;
    }

    setSettings((prev) => {
      const exists = prev.some((s) => s.key === res.data!.key);
      return exists
        ? prev.map((s) => (s.key === res.data!.key ? res.data! : s))
        : [...prev, res.data!];
    });
    setNewForm({ key: "", value: "", description: "", category: "BILLING" });
    setFeedback({
      type: "success",
      text: `Saved system setting "${res.data.key}".`,
    });
  }

  return (
    <div className="space-y-6">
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

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
          <Settings className="h-5 w-5 text-clinical-600" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Configured System Parameters
            </h2>
            <p className="text-xs text-slate-500">
              Changes persist in PostgreSQL and apply to billing and scheduling workflows
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {settings.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No system settings configured yet. Add one below.
            </p>
          ) : (
            settings.map((s) => (
              <div
                key={s.key}
                className="grid grid-cols-1 items-center gap-3 rounded-xl border border-slate-200 p-4 md:grid-cols-6"
              >
                <div className="md:col-span-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900">
                      {s.key}
                    </span>
                    <StatusBadge label={s.category} variant="blue" />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {s.description || "System configuration value"}
                  </p>
                </div>

                <div className="md:col-span-3">
                  <input
                    type="text"
                    value={s.value}
                    onChange={(e) =>
                      setSettings((prev) =>
                        prev.map((row) =>
                          row.key === s.key
                            ? { ...row, value: e.target.value }
                            : row
                        )
                      )
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-sm outline-none focus:border-clinical-500"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busyKey === s.key}
                    onClick={() => void handleSaveSetting(s)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-clinical-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-clinical-700 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {busyKey === s.key ? "Saving..." : "Save"}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="border-b border-slate-100 pb-3 text-base font-semibold text-slate-900">
          Add or Override Setting
        </h2>
        <form
          onSubmit={(e) => void handleAddSetting(e)}
          className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Key (snake_case) *
            </label>
            <input
              type="text"
              required
              value={newForm.key}
              onChange={(e) =>
                setNewForm({ ...newForm, key: e.target.value.toLowerCase() })
              }
              placeholder="gst_percent"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Value *
            </label>
            <input
              type="text"
              required
              value={newForm.value}
              onChange={(e) =>
                setNewForm({ ...newForm, value: e.target.value })
              }
              placeholder="5"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Category
            </label>
            <select
              value={newForm.category}
              onChange={(e) =>
                setNewForm({ ...newForm, category: e.target.value })
              }
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="GENERAL">GENERAL</option>
              <option value="BILLING">BILLING</option>
              <option value="SCHEDULING">SCHEDULING</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Description
            </label>
            <input
              type="text"
              value={newForm.description}
              onChange={(e) =>
                setNewForm({ ...newForm, description: e.target.value })
              }
              placeholder="Default GST percentage"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-4 flex justify-end">
            <button
              type="submit"
              disabled={busyKey === "__new__"}
              className="inline-flex items-center gap-1.5 rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white hover:bg-clinical-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {busyKey === "__new__" ? "Saving..." : "Save Setting"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
