"use client";

import { useState } from "react";
import { Calendar, ExternalLink, FileText, Pill } from "lucide-react";
import type { MedicalHistoryEntry } from "@/lib/domain/medical-history";
import { sortMedicalHistoryTimeline } from "@/lib/domain/medical-history";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface MedicalHistoryTimelineProps {
  entries: MedicalHistoryEntry[];
}

export function MedicalHistoryTimeline({
  entries,
}: MedicalHistoryTimelineProps) {
  const [order, setOrder] = useState<"desc" | "asc">("desc");
  const sorted = sortMedicalHistoryTimeline(entries, order);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          {sorted.length} record(s) ordered chronologically via merge sort
        </p>
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setOrder("desc")}
            className={`rounded-lg px-2.5 py-1 font-medium transition ${
              order === "desc"
                ? "bg-white text-clinical-700 shadow-sm"
                : "text-slate-600"
            }`}
          >
            Newest First
          </button>
          <button
            type="button"
            onClick={() => setOrder("asc")}
            className={`rounded-lg px-2.5 py-1 font-medium transition ${
              order === "asc"
                ? "bg-white text-clinical-700 shadow-sm"
                : "text-slate-600"
            }`}
          >
            Oldest First
          </button>
        </div>
      </div>

      {sorted.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
          No medical history entries recorded yet.
        </div>
      ) : (
        <div className="space-y-3">
          {sorted.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200 bg-white p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 rounded-lg bg-clinical-50 p-2 text-clinical-700">
                    {item.kind === "PRESCRIPTION" ? (
                      <Pill className="h-4 w-4" />
                    ) : item.kind === "MEDICAL_REPORT" ? (
                      <FileText className="h-4 w-4" />
                    ) : (
                      <Calendar className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        label={item.kind.replace("_", " ")}
                        variant={
                          item.kind === "PRESCRIPTION"
                            ? "indigo"
                            : item.kind === "MEDICAL_REPORT"
                              ? "teal"
                              : "blue"
                        }
                      />
                      {item.status ? (
                        <StatusBadge label={item.status} variant="slate" />
                      ) : null}
                    </div>
                    <h4 className="mt-1 text-sm font-semibold text-slate-900">
                      {item.title}
                    </h4>
                    <p className="text-xs text-slate-500">
                      {item.subtitle} • {item.doctorName}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs text-slate-400">
                  {new Date(item.timestamp).toLocaleDateString("en-IN")}
                </span>
              </div>

              {item.details ? (
                <p className="mt-2.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  {item.details}
                </p>
              ) : null}

              {item.medications && item.medications.length > 0 ? (
                <div className="mt-2.5 space-y-1">
                  {item.medications.map((med, idx) => (
                    <div
                      key={`${med.name}-${idx}`}
                      className="flex flex-wrap items-center justify-between rounded-lg border border-slate-100 px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-medium text-slate-800">
                        {med.name} ({med.dosage})
                      </span>
                      <span className="text-slate-500">
                        {med.frequency} • {med.duration}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}

              {item.followUpDate ? (
                <p className="mt-2 text-xs font-medium text-clinical-700">
                  Follow-up recommended: {item.followUpDate}
                </p>
              ) : null}

              {item.fileUrl ? (
                <a
                  href={item.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-clinical-700 hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  View Report Metadata URL
                </a>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
