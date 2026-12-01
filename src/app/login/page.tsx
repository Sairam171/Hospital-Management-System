"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  Lock,
  Mail,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { loginAction } from "@/actions/auth";
import { DEMO_ACCOUNTS } from "@/lib/config/demo-accounts";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitCredentials(targetEmail: string, targetPassword: string) {
    setError(null);
    setLoading(true);
    const result = await loginAction({
      email: targetEmail,
      password: targetPassword,
    });
    setLoading(false);

    if (!result.success || !result.data) {
      setError(result.error ?? "Invalid credentials");
      return;
    }

    router.push(result.data.redirectTo);
    router.refresh();
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await submitCredentials(email, password);
  }

  const showDemoPanel = process.env.NEXT_PUBLIC_ENABLE_DEMO_SWITCHER !== "false";

  return (
    <div className="min-h-screen bg-gradient-to-br from-clinical-50 via-white to-sky-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 lg:flex-row lg:items-start">
        <div className="flex-1 rounded-2xl border border-clinical-100 bg-white p-6 shadow-xl shadow-clinical-900/5 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-clinical-600 text-white shadow-sm">
              <Activity className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Hospital Management System
              </h1>
              <p className="text-xs font-medium text-clinical-700">
                Role-Based Clinical &amp; Operations Portal
              </p>
            </div>
          </div>

          <div className="mt-6">
            <h2 className="text-lg font-semibold text-slate-900">
              Sign in to your account
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Enter your registered email and password to access your dashboard.
            </p>
          </div>

          {error ? (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
            >
              {error}
            </div>
          ) : null}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-sm font-medium text-slate-700"
              >
                Email Address
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@hospital.in"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-sm text-slate-900 outline-none transition focus:border-clinical-500 focus:ring-2 focus:ring-clinical-100"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-slate-700"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-sm text-slate-900 outline-none transition focus:border-clinical-500 focus:ring-2 focus:ring-clinical-100"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-clinical-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-clinical-700 disabled:opacity-60"
            >
              <span>{loading ? "Signing in..." : "Sign In"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-5 text-sm">
            <span className="text-slate-500">New patient?</span>
            <Link
              href="/register"
              className="inline-flex items-center gap-1.5 font-semibold text-clinical-700 hover:text-clinical-800"
            >
              <UserPlus className="h-4 w-4" />
              Create Patient Account
            </Link>
          </div>
        </div>

        {showDemoPanel ? (
          <div className="w-full rounded-2xl border border-clinical-200 bg-white p-6 shadow-lg shadow-clinical-900/5 lg:w-96">
            <div className="flex items-center gap-2 text-clinical-700">
              <ShieldCheck className="h-5 w-5" />
              <h2 className="text-sm font-bold uppercase tracking-wide">
                Demo Quick Login (Academic Demo)
              </h2>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Available in development once demo data is seeded. Each click
              authenticates securely via bcrypt + HS256 JWT.
            </p>
            <div className="mt-4 space-y-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword(acc.password);
                    void submitCredentials(acc.email, acc.password);
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-left transition hover:border-clinical-300 hover:bg-clinical-50 disabled:opacity-50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {acc.label}
                    </p>
                    <p className="truncate font-mono text-[11px] text-slate-500">
                      {acc.email}
                    </p>
                  </div>
                  <span className="ml-2 shrink-0 rounded-md bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-clinical-700 ring-1 ring-clinical-200">
                    {acc.role}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
