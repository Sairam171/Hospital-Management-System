"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Users } from "lucide-react";
import { loginAction } from "@/actions/auth";
import { DEMO_ACCOUNTS } from "@/lib/config/demo-accounts";

interface DemoSwitcherProps {
  currentEmail?: string;
}

export function DemoSwitcher({ currentEmail }: DemoSwitcherProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [switchingEmail, setSwitchingEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (process.env.NEXT_PUBLIC_ENABLE_DEMO_SWITCHER === "false") {
    return null;
  }

  async function handleSwitch(email: string, password: string) {
    setError(null);
    setSwitchingEmail(email);
    const result = await loginAction({ email, password });
    setSwitchingEmail(null);

    if (!result.success || !result.data) {
      setError(result.error ?? "Demo account not available in database yet");
      return;
    }

    setOpen(false);
    router.push(result.data.redirectTo);
    router.refresh();
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-clinical-200 bg-clinical-50 px-2.5 py-1.5 text-xs font-medium text-clinical-800 transition hover:bg-clinical-100"
      >
        <Users className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Demo Switcher (7)</span>
        <span className="sm:hidden">Demo</span>
        <ChevronDown className="h-3.5 w-3.5" />
      </button>

      {open ? (
        <div className="absolute right-0 z-50 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <div className="border-b border-slate-100 px-2.5 py-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Development Quick-Switch Accounts
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Authenticates via bcrypt + HS256 JWT against PostgreSQL
            </p>
          </div>
          {error ? (
            <div className="mx-2 mt-2 rounded-lg bg-rose-50 px-2.5 py-2 text-xs text-rose-700">
              {error}
            </div>
          ) : null}
          <div className="mt-1 max-h-72 space-y-1 overflow-y-auto">
            {DEMO_ACCOUNTS.map((acc) => {
              const isCurrent = acc.email === currentEmail;
              const isBusy = switchingEmail === acc.email;
              return (
                <button
                  key={acc.email}
                  type="button"
                  disabled={Boolean(switchingEmail)}
                  onClick={() => void handleSwitch(acc.email, acc.password)}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition ${
                    isCurrent
                      ? "bg-clinical-50 text-clinical-900"
                      : "hover:bg-slate-50 text-slate-700"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {acc.label}
                      {isCurrent ? " (Current)" : ""}
                    </p>
                    <p className="truncate font-mono text-[11px] text-slate-500">
                      {acc.email}
                    </p>
                  </div>
                  <span className="ml-2 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                    {isBusy ? "..." : acc.role}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
