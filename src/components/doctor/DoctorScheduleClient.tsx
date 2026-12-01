"use client";

import { useState } from "react";
import { CalendarOff, CalendarRange, Save, XCircle } from "lucide-react";
import {
  cancelDoctorLeaveAction,
  createDoctorLeaveAction,
  upsertDoctorScheduleAction,
  type DoctorLeaveDTO,
  type DoctorScheduleDTO,
} from "@/actions/appointment";
import { StatusBadge } from "@/components/ui/StatusBadge";

const WEEKDAYS = [
  { day: 1, label: "Monday" },
  { day: 2, label: "Tuesday" },
  { day: 3, label: "Wednesday" },
  { day: 4, label: "Thursday" },
  { day: 5, label: "Friday" },
  { day: 6, label: "Saturday" },
  { day: 0, label: "Sunday" },
];

interface DayRowState {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  breakStartTime: string;
  breakEndTime: string;
  slotDurationMinutes: number;
  isActive: boolean;
}

interface DoctorScheduleClientProps {
  doctorId: string;
  initialSchedules: DoctorScheduleDTO[];
  initialLeaves: DoctorLeaveDTO[];
}

export function DoctorScheduleClient({
  doctorId,
  initialSchedules,
  initialLeaves,
}: DoctorScheduleClientProps) {
  const [rows, setRows] = useState<DayRowState[]>(() =>
    WEEKDAYS.map(({ day }) => {
      const existing = initialSchedules.find((s) => s.dayOfWeek === day);
      return {
        dayOfWeek: day,
        startTime: existing?.startTime ?? "09:00",
        endTime: existing?.endTime ?? "17:00",
        breakStartTime: existing?.breakStartTime ?? "13:00",
        breakEndTime: existing?.breakEndTime ?? "14:00",
        slotDurationMinutes: existing?.slotDurationMinutes ?? 30,
        isActive: existing ? existing.isActive : day !== 0,
      };
    })
  );

  const [leaves, setLeaves] = useState(initialLeaves);
  const [leaveForm, setLeaveForm] = useState({
    startDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    reason: "",
  });
  const [savingDay, setSavingDay] = useState<number | null>(null);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleSaveDay(row: DayRowState) {
    setSavingDay(row.dayOfWeek);
    setFeedback(null);
    const res = await upsertDoctorScheduleAction({
      doctorId,
      dayOfWeek: row.dayOfWeek,
      startTime: row.startTime,
      endTime: row.endTime,
      breakStartTime: row.breakStartTime || null,
      breakEndTime: row.breakEndTime || null,
      slotDurationMinutes: Number(row.slotDurationMinutes),
      isActive: row.isActive,
    });
    setSavingDay(null);

    const dayLabel =
      WEEKDAYS.find((w) => w.day === row.dayOfWeek)?.label ?? "Day";

    setFeedback(
      res.success
        ? { type: "success", text: `Saved ${dayLabel} schedule.` }
        : { type: "error", text: res.error ?? "Failed to save schedule" }
    );
  }

  async function handleCreateLeave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLeaveBusy(true);
    setFeedback(null);

    const res = await createDoctorLeaveAction({
      doctorId,
      startDate: leaveForm.startDate,
      endDate: leaveForm.endDate,
      reason: leaveForm.reason,
    });
    setLeaveBusy(false);

    if (!res.success || !res.data) {
      setFeedback({ type: "error", text: res.error ?? "Leave creation failed" });
      return;
    }

    setLeaves((prev) => [res.data!.leave, ...prev]);
    setLeaveForm((prev) => ({ ...prev, reason: "" }));
    setFeedback({
      type: "success",
      text: `Leave registered (${res.data.affectedAppointmentsCount} affected patient(s) notified automatically).`,
    });
  }

  async function handleCancelLeave(id: string) {
    setLeaveBusy(true);
    const res = await cancelDoctorLeaveAction(id);
    setLeaveBusy(false);
    if (!res.success) {
      setFeedback({ type: "error", text: res.error ?? "Failed to cancel leave" });
      return;
    }
    setLeaves((prev) =>
      prev.map((l) => (l.id === id ? { ...l, status: "CANCELLED" } : l))
    );
    setFeedback({ type: "success", text: "Leave cancelled." });
  }

  return (
    <div className="space-y-8">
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
          <CalendarRange className="h-5 w-5 text-clinical-600" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Weekly Consultation Schedule
            </h2>
            <p className="text-xs text-slate-500">
              Configure working hours, break windows, and 30-minute slot generation
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {rows.map((row) => {
            const label =
              WEEKDAYS.find((w) => w.day === row.dayOfWeek)?.label ?? "";
            return (
              <div
                key={row.dayOfWeek}
                className="grid grid-cols-1 items-center gap-3 rounded-xl border border-slate-200 p-3.5 md:grid-cols-7"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={row.isActive}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.dayOfWeek === row.dayOfWeek
                            ? { ...r, isActive: e.target.checked }
                            : r
                        )
                      )
                    }
                    className="h-4 w-4 rounded border-slate-300 text-clinical-600"
                  />
                  <span className="text-sm font-semibold text-slate-900">
                    {label}
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-500">
                    Start
                  </label>
                  <input
                    type="time"
                    value={row.startTime}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.dayOfWeek === row.dayOfWeek
                            ? { ...r, startTime: e.target.value }
                            : r
                        )
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 px-2 py-1 font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-500">
                    End
                  </label>
                  <input
                    type="time"
                    value={row.endTime}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.dayOfWeek === row.dayOfWeek
                            ? { ...r, endTime: e.target.value }
                            : r
                        )
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 px-2 py-1 font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-500">
                    Break Start
                  </label>
                  <input
                    type="time"
                    value={row.breakStartTime}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.dayOfWeek === row.dayOfWeek
                            ? { ...r, breakStartTime: e.target.value }
                            : r
                        )
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 px-2 py-1 font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-500">
                    Break End
                  </label>
                  <input
                    type="time"
                    value={row.breakEndTime}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.dayOfWeek === row.dayOfWeek
                            ? { ...r, breakEndTime: e.target.value }
                            : r
                        )
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 px-2 py-1 font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-500">
                    Slot (mins)
                  </label>
                  <select
                    value={row.slotDurationMinutes}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.dayOfWeek === row.dayOfWeek
                            ? {
                                ...r,
                                slotDurationMinutes: Number(e.target.value),
                              }
                            : r
                        )
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs"
                  >
                    <option value={15}>15 min</option>
                    <option value={30}>30 min</option>
                    <option value={45}>45 min</option>
                    <option value={60}>60 min</option>
                  </select>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingDay === row.dayOfWeek}
                    onClick={() => void handleSaveDay(row)}
                    className="inline-flex items-center gap-1 rounded-lg bg-clinical-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-clinical-700 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingDay === row.dayOfWeek ? "Saving..." : "Save"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
            <CalendarOff className="h-5 w-5 text-clinical-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Apply for Leave
              </h2>
              <p className="text-xs text-slate-500">
                Automatically detects overlapping appointments and notifies affected patients
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => void handleCreateLeave(e)}
            className="mt-4 space-y-4"
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Start Date *
                </label>
                <input
                  type="date"
                  required
                  value={leaveForm.startDate}
                  onChange={(e) =>
                    setLeaveForm({ ...leaveForm, startDate: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  End Date *
                </label>
                <input
                  type="date"
                  required
                  value={leaveForm.endDate}
                  onChange={(e) =>
                    setLeaveForm({ ...leaveForm, endDate: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Reason *
              </label>
              <input
                type="text"
                required
                value={leaveForm.reason}
                onChange={(e) =>
                  setLeaveForm({ ...leaveForm, reason: e.target.value })
                }
                placeholder="e.g. Medical Conference, Personal Leave"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={leaveBusy}
              className="rounded-xl bg-clinical-600 px-4 py-2 text-sm font-semibold text-white hover:bg-clinical-700 disabled:opacity-50"
            >
              {leaveBusy ? "Submitting..." : "Submit Leave"}
            </button>
          </form>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="border-b border-slate-100 pb-4 text-base font-semibold text-slate-900">
            Leave History
          </h2>
          <div className="mt-4 space-y-3">
            {leaves.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No leaves scheduled.
              </p>
            ) : (
              leaves.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-sm"
                >
                  <div>
                    <p className="font-mono text-xs font-semibold text-slate-900">
                      {l.startDate} to {l.endDate}
                    </p>
                    <p className="text-xs text-slate-600">{l.reason}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      label={l.status}
                      variant={l.status === "APPROVED" ? "amber" : "slate"}
                    />
                    {l.status === "APPROVED" ? (
                      <button
                        type="button"
                        disabled={leaveBusy}
                        onClick={() => void handleCancelLeave(l.id)}
                        title="Cancel Leave"
                        className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                      >
                        <XCircle className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
