"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Building2,
  CalendarCheck,
  IndianRupee,
  Search,
  Shield,
  Stethoscope,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import {
  toggleUserActiveAction,
  type AdminOverviewStats,
  type AdminUserSummary,
} from "@/actions/admin";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { StatusBadge, getRoleBadgeVariant } from "@/components/ui/StatusBadge";
import { formatINR } from "@/lib/utils";
import type { UserRole } from "@/types";

interface AdminOverviewClientProps {
  currentUserId: string;
  stats: AdminOverviewStats;
  initialUsers: AdminUserSummary[];
}

export function AdminOverviewClient({
  currentUserId,
  stats,
  initialUsers,
}: AdminOverviewClientProps) {
  const [users, setUsers] = useState(initialUsers);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "ALL">("ALL");
  const [pendingToggle, setPendingToggle] = useState<AdminUserSummary | null>(
    null
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const filteredUsers = users.filter((u) => {
    const matchesRole = roleFilter === "ALL" || u.role === roleFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q);
    return matchesRole && matchesSearch;
  });

  async function handleConfirmToggle() {
    if (!pendingToggle) return;
    setBusy(true);
    setFeedback(null);
    const nextActive = !pendingToggle.isActive;
    const res = await toggleUserActiveAction(pendingToggle.id, nextActive);
    setBusy(false);

    if (!res.success) {
      setFeedback({
        type: "error",
        text: res.error ?? "Failed to update user status",
      });
      setPendingToggle(null);
      return;
    }

    setUsers((prev) =>
      prev.map((u) =>
        u.id === pendingToggle.id ? { ...u, isActive: nextActive } : u
      )
    );
    setFeedback({
      type: "success",
      text: `${pendingToggle.name} is now ${nextActive ? "Active" : "Deactivated"}.`,
    });
    setPendingToggle(null);
  }

  const statCards = [
    {
      label: "Total Patients",
      value: String(stats.totalPatients),
      sub: `${stats.activePatients} active`,
      icon: Users,
      href: "/admin/patients",
      accent: "bg-clinical-50 text-clinical-700",
    },
    {
      label: "Doctors",
      value: String(stats.totalDoctors),
      sub: `${stats.activeDoctors} available`,
      icon: Stethoscope,
      href: "/admin/doctors",
      accent: "bg-sky-50 text-sky-700",
    },
    {
      label: "Departments",
      value: String(stats.totalDepartments),
      sub: `${stats.activeDepartments} active`,
      icon: Building2,
      href: "/admin/departments",
      accent: "bg-indigo-50 text-indigo-700",
    },
    {
      label: "Appointments",
      value: String(stats.totalAppointments),
      sub: `${stats.pendingAppointments} active • ${stats.completedAppointments} done`,
      icon: CalendarCheck,
      href: "/admin/appointments",
      accent: "bg-teal-50 text-teal-700",
    },
    {
      label: "Collected Revenue",
      value: formatINR(stats.totalRevenueINR),
      sub: "INR total payments",
      icon: IndianRupee,
      href: "/reports",
      accent: "bg-emerald-50 text-emerald-700",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              href={card.href}
              className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-clinical-200 hover:shadow-md"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {card.label}
                </p>
                <div className={`rounded-xl p-2 ${card.accent}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold text-slate-900">
                {card.value}
              </p>
              <p className="mt-1 text-xs text-slate-500">{card.sub}</p>
            </Link>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Link
          href="/admin/doctors"
          className="flex items-center justify-between rounded-2xl border border-clinical-100 bg-white p-4 transition hover:border-clinical-300 hover:bg-clinical-50/40"
        >
          <div>
            <p className="font-semibold text-slate-900">Manage Doctors</p>
            <p className="text-xs text-slate-500">
              Onboard specialists, fees, and active status
            </p>
          </div>
          <Stethoscope className="h-5 w-5 text-clinical-600" />
        </Link>

        <Link
          href="/admin/patients"
          className="flex items-center justify-between rounded-2xl border border-clinical-100 bg-white p-4 transition hover:border-clinical-300 hover:bg-clinical-50/40"
        >
          <div>
            <p className="font-semibold text-slate-900">Manage Patients</p>
            <p className="text-xs text-slate-500">
              Register, edit profiles, and search MRN records
            </p>
          </div>
          <Users className="h-5 w-5 text-clinical-600" />
        </Link>

        <Link
          href="/admin/departments"
          className="flex items-center justify-between rounded-2xl border border-clinical-100 bg-white p-4 transition hover:border-clinical-300 hover:bg-clinical-50/40"
        >
          <div>
            <p className="font-semibold text-slate-900">Manage Departments</p>
            <p className="text-xs text-slate-500">
              Configure hospital departments with delete protection
            </p>
          </div>
          <Building2 className="h-5 w-5 text-clinical-600" />
        </Link>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-clinical-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                User Directory &amp; Access Control
              </h2>
              <p className="text-xs text-slate-500">
                {users.length} total accounts across Admin, Doctor, Receptionist, and Patient roles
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
                placeholder="Search name or email..."
                className="rounded-xl border border-slate-200 py-1.5 pl-9 pr-3 text-sm outline-none focus:border-clinical-500"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) =>
                setRoleFilter(e.target.value as UserRole | "ALL")
              }
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-clinical-500"
            >
              <option value="ALL">All Roles</option>
              <option value="ADMIN">Admin</option>
              <option value="DOCTOR">Doctor</option>
              <option value="RECEPTIONIST">Receptionist</option>
              <option value="PATIENT">Patient</option>
            </select>
          </div>
        </div>

        {feedback ? (
          <div
            className={`mx-5 mt-4 rounded-xl border px-4 py-2.5 text-sm ${
              feedback.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {feedback.text}
          </div>
        ) : null}

        <div className="overflow-x-auto p-5">
          {filteredUsers.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No users match the selected filters.
            </p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="pb-3 pr-4">Name</th>
                  <th className="pb-3 pr-4">Email</th>
                  <th className="pb-3 pr-4">Role</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3 text-right">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 font-medium text-slate-900">
                      {u.name}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-600">
                      {u.email}
                    </td>
                    <td className="py-3 pr-4">
                      <StatusBadge
                        label={u.role}
                        variant={getRoleBadgeVariant(u.role)}
                      />
                    </td>
                    <td className="py-3 pr-4">
                      <StatusBadge
                        label={u.isActive ? "Active" : "Inactive"}
                        variant={u.isActive ? "green" : "red"}
                      />
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        disabled={u.id === currentUserId}
                        onClick={() => setPendingToggle(u)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                          u.isActive
                            ? "border-rose-200 text-rose-700 hover:bg-rose-50"
                            : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                        }`}
                      >
                        {u.isActive ? (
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <ConfirmDialog
        isOpen={Boolean(pendingToggle)}
        onClose={() => setPendingToggle(null)}
        onConfirm={() => void handleConfirmToggle()}
        loading={busy}
        variant={pendingToggle?.isActive ? "danger" : "primary"}
        title={
          pendingToggle?.isActive ? "Deactivate User Account" : "Activate User Account"
        }
        description={
          pendingToggle?.isActive
            ? `Are you sure you want to deactivate ${pendingToggle.name} (${pendingToggle.email})? They will immediately lose portal access.`
            : `Restore portal access for ${pendingToggle?.name} (${pendingToggle?.email})?`
        }
        confirmLabel={pendingToggle?.isActive ? "Deactivate" : "Activate"}
      />
    </div>
  );
}
