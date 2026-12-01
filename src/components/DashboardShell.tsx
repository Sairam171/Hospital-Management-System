"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  Building2,
  CalendarClock,
  ClipboardList,
  LayoutDashboard,
  Receipt,
  ScrollText,
  Settings,
  Stethoscope,
  Users,
  X,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import type { SessionUser, UserRole } from "@/types";

interface NavItem {
  label: string;
  href: string;
  icon:
    | "dashboard"
    | "doctors"
    | "patients"
    | "departments"
    | "appointments"
    | "schedule"
    | "frontdesk"
    | "portal"
    | "billing"
    | "reports"
    | "audit"
    | "settings";
}

const ROLE_NAV_ITEMS: Record<UserRole, NavItem[]> = {
  ADMIN: [
    { label: "Admin Overview", href: "/admin", icon: "dashboard" },
    { label: "Appointments", href: "/admin/appointments", icon: "appointments" },
    { label: "Doctors", href: "/admin/doctors", icon: "doctors" },
    { label: "Patients", href: "/admin/patients", icon: "patients" },
    { label: "Departments", href: "/admin/departments", icon: "departments" },
    { label: "Billing & Invoices", href: "/billing", icon: "billing" },
    { label: "Reports & CSV", href: "/reports", icon: "reports" },
    { label: "Audit Logs", href: "/admin/audit-logs", icon: "audit" },
    { label: "System Settings", href: "/admin/settings", icon: "settings" },
  ],
  DOCTOR: [
    { label: "Doctor Dashboard", href: "/doctor", icon: "dashboard" },
    { label: "Schedule & Leave", href: "/doctor/schedule", icon: "schedule" },
    { label: "Consultation Bills", href: "/billing", icon: "billing" },
  ],
  RECEPTIONIST: [
    { label: "Reception Desk", href: "/receptionist", icon: "frontdesk" },
    { label: "Billing & Payments", href: "/billing", icon: "billing" },
  ],
  PATIENT: [
    { label: "Patient Portal", href: "/patient", icon: "portal" },
    { label: "Bills & Invoices", href: "/billing", icon: "billing" },
  ],
};

function renderIcon(icon: NavItem["icon"]) {
  const cls = "h-4 w-4 shrink-0";
  switch (icon) {
    case "doctors":
      return <Stethoscope className={cls} />;
    case "patients":
      return <Users className={cls} />;
    case "departments":
      return <Building2 className={cls} />;
    case "appointments":
    case "schedule":
      return <CalendarClock className={cls} />;
    case "frontdesk":
      return <ClipboardList className={cls} />;
    case "billing":
      return <Receipt className={cls} />;
    case "reports":
      return <BarChart3 className={cls} />;
    case "audit":
      return <ScrollText className={cls} />;
    case "settings":
      return <Settings className={cls} />;
    case "portal":
      return <Activity className={cls} />;
    default:
      return <LayoutDashboard className={cls} />;
  }
}

interface DashboardShellProps {
  user: SessionUser;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export function DashboardShell({
  user,
  title,
  subtitle,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navItems = ROLE_NAV_ITEMS[user.role] ?? [];

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-clinical-100 bg-white">
      <div className="flex h-16 items-center justify-between border-b border-clinical-100 px-5">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-clinical-600 text-white shadow-sm">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight text-slate-900">
              MedCore HMS
            </p>
            <p className="text-[11px] font-medium text-clinical-600">
              Clinical Suite
            </p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 p-3">
        <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {user.role} Workspace
        </p>
        {navItems.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? "bg-clinical-50 text-clinical-700 ring-1 ring-clinical-200"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              {renderIcon(item.icon)}
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-100 p-4">
        <div className="rounded-xl bg-clinical-50/70 p-3">
          <p className="text-xs font-semibold text-clinical-900">{user.name}</p>
          <p className="mt-0.5 truncate text-[11px] text-clinical-700">
            {user.email}
          </p>
          <p className="mt-1 font-mono text-[10px] uppercase text-clinical-600">
            Role: {user.role}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="no-print hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {sidebarOpen ? (
        <div className="no-print fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-50 w-64 max-w-[80vw]">{sidebarContent}</div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <Navbar
          user={user}
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        />
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl space-y-6">
            <div className="border-b border-slate-200 pb-4">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {title}
              </h1>
              {subtitle ? (
                <p className="mt-1 text-sm text-slate-600">{subtitle}</p>
              ) : null}
            </div>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
