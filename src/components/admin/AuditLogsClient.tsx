"use client";

import { useState } from "react";
import { ScrollText, Search } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";

export interface AuditLogRow {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  details: string | null;
  ipAddress: string | null;
  createdAt: string;
  user: { name: string; email: string; role: string } | null;
}

interface AuditLogsClientProps {
  initialLogs: AuditLogRow[];
}

export function AuditLogsClient({ initialLogs }: AuditLogsClientProps) {
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("ALL");

  const uniqueActions = Array.from(
    new Set(initialLogs.map((l) => l.action))
  ).sort();

  const filtered = initialLogs.filter((l) => {
    if (actionFilter !== "ALL" && l.action !== actionFilter) return false;
    const q = search.trim().toLowerCase();
    return (
      !q ||
      l.action.toLowerCase().includes(q) ||
      (l.details ?? "").toLowerCase().includes(q) ||
      (l.user?.name ?? "").toLowerCase().includes(q) ||
      (l.user?.email ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search user, action, or details..."
            className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-clinical-500"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-clinical-500"
        >
          <option value="ALL">All Actions</option>
          {uniqueActions.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          {filtered.length === 0 ? (
            <div className="py-12 text-center">
              <ScrollText className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-2 text-sm text-slate-500">
                No audit log entries match your filter.
              </p>
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Details</th>
                  <th className="px-4 py-3">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {new Date(log.createdAt).toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {log.user ? (
                        <div>
                          <p className="font-medium text-slate-900">
                            {log.user.name}
                          </p>
                          <p className="text-slate-500">
                            {log.user.email} ({log.user.role})
                          </p>
                        </div>
                      ) : (
                        <span className="text-slate-400">System</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge label={log.action} variant="blue" />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {log.details || "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {log.ipAddress || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
