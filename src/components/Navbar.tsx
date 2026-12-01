"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Menu, ShieldCheck } from "lucide-react";
import { logoutAction } from "@/actions/auth";
import { NotificationBell } from "@/components/NotificationBell";
import { DemoSwitcher } from "@/components/DemoSwitcher";
import { StatusBadge, getRoleBadgeVariant } from "@/components/ui/StatusBadge";
import type { SessionUser } from "@/types";

interface NavbarProps {
  user: SessionUser;
  onToggleSidebar: () => void;
}

export function Navbar({ user, onToggleSidebar }: NavbarProps) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    await logoutAction();
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between border-b border-clinical-100 bg-white/95 px-4 backdrop-blur sm:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle navigation menu"
          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="hidden items-center gap-2 text-xs text-slate-500 sm:flex">
          <ShieldCheck className="h-4 w-4 text-clinical-600" />
          <span>Authenticated Clinical Session</span>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        <DemoSwitcher currentEmail={user.email} />
        <NotificationBell />

        <div className="hidden items-center gap-2.5 border-l border-slate-200 pl-3 sm:flex">
          <div className="text-right">
            <p className="text-sm font-medium leading-tight text-slate-900">
              {user.name}
            </p>
            <p className="text-xs text-slate-500">{user.email}</p>
          </div>
          <StatusBadge
            label={user.role}
            variant={getRoleBadgeVariant(user.role)}
          />
        </div>

        <button
          type="button"
          onClick={() => void handleLogout()}
          disabled={loggingOut}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">
            {loggingOut ? "Signing out..." : "Logout"}
          </span>
        </button>
      </div>
    </header>
  );
}
