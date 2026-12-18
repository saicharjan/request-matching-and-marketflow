"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  getStoredUser,
  isAuthConfigured,
  signInCustomer,
  signOutCustomer,
  signUpCustomer,
  type AuthUser,
} from "@/lib/auth";

export default function AuthPage() {
  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [fullName, setFullName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setUser(getStoredUser());
    sync();
    window.addEventListener("marketflow-auth-changed", sync);
    return () => window.removeEventListener("marketflow-auth-changed", sync);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      if (mode === "signup") {
        const res = await signUpCustomer({ email, password, fullName, company });
        if (res.needsEmailConfirm) {
          setMessage(
            "Account registered! Please confirm the verification email from Supabase, then sign in."
          );
        } else {
          setMessage("Welcome to MarketFlow NCR. Your enquiries are now linked to your profile.");
        }
      } else {
        await signInCustomer(email, password);
        setMessage("Signed in successfully.");
      }
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl py-4 mf-fade-up">
      <div className="grid gap-8 md:grid-cols-12 md:items-center">
        {/* Left Context Column */}
        <div className="space-y-4 md:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#CBD5E1] bg-white px-3 py-1 text-xs font-medium text-[#475569]">
            <span className="h-2 w-2 rounded-full bg-[#059669]" />
            Delhi NCR Buyer &amp; Operator Portal
          </div>
          <h1 className="font-display text-4xl font-semibold leading-tight text-[#0B1120]">
            Save your NCR sourcing history &amp; supplier quotes.
          </h1>
          <p className="text-sm leading-relaxed text-[#475569]">
            Create a buyer profile to link multi-turn RFQ clarifications, shortlisted NCR manufacturers, and dispatch experiments to your organization.
          </p>
          <ul className="space-y-2.5 pt-2 text-xs text-[#475569]">
            <li className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#EFF6FF] font-mono font-bold text-[#2563EB]">✓</span>
              Instant access to 22 NCR industrial suppliers across 6 corridors
            </li>
            <li className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#EFF6FF] font-mono font-bold text-[#2563EB]">✓</span>
              Persistent quote feedback to improve future supplier ranking
            </li>
            <li className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#EFF6FF] font-mono font-bold text-[#2563EB]">✓</span>
              Backed by Supabase Auth with row-level profile isolation
            </li>
          </ul>
        </div>

        {/* Right Form Card */}
        <div className="md:col-span-6">
          {user ? (
            <div className="mf-panel p-7 space-y-5">
              <div className="space-y-1">
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">
                  Active Buyer Session
                </span>
                <h2 className="pt-2 text-xl font-bold text-[#0B1120]">
                  {user.full_name || user.email}
                </h2>
                <p className="font-mono text-xs text-[#64748B]">{user.email}</p>
                {user.company ? (
                  <p className="text-xs font-medium text-[#475569]">{user.company}</p>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2.5 pt-2">
                <Link href="/procurement" className="mf-btn-accent px-4 py-2.5 text-xs font-semibold">
                  Open B2B RFQ Matcher →
                </Link>
                <Link href="/dispatch" className="mf-btn-secondary px-4 py-2.5 text-xs font-semibold">
                  NCR Dispatch Sim
                </Link>
                <button
                  type="button"
                  onClick={() => void signOutCustomer()}
                  className="rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <div className="mf-panel p-7 space-y-5">
              <div className="grid grid-cols-2 rounded-xl border border-[#E3E8EF] bg-[#F1F5F9] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                    setError(null);
                    setMessage(null);
                  }}
                  className={`rounded-lg py-2 font-semibold transition ${
                    mode === "signup" ? "bg-white text-[#0B1120] shadow-xs" : "text-[#64748B]"
                  }`}
                >
                  Create Account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("signin");
                    setError(null);
                    setMessage(null);
                  }}
                  className={`rounded-lg py-2 font-semibold transition ${
                    mode === "signin" ? "bg-white text-[#0B1120] shadow-xs" : "text-[#64748B]"
                  }`}
                >
                  Sign In
                </button>
              </div>

              {!isAuthConfigured() ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  Supabase Auth env variables are not configured in this local shell. All modules still work anonymously.
                </div>
              ) : null}

              <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
                {mode === "signup" ? (
                  <>
                    <div>
                      <label className="font-semibold text-[#0B1120]">Full Name</label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Aarav Sharma"
                        className="mt-1 w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0B1120] focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[#0B1120]">Company / Industrial Unit (optional)</label>
                      <input
                        type="text"
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        placeholder="e.g. Okhla Precision Packaging Pvt Ltd"
                        className="mt-1 w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0B1120] focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                  </>
                ) : null}

                <div>
                  <label className="font-semibold text-[#0B1120]">Work Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.in"
                    className="mt-1 w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0B1120] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="font-semibold text-[#0B1120]">Password (min 6 characters)</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1 w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0B1120] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                {error ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                    {error}
                  </div>
                ) : null}

                {message ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
                    {message}
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={loading || !isAuthConfigured()}
                  className="mf-btn-accent w-full py-2.5 text-xs font-semibold disabled:opacity-50"
                >
                  {loading ? "Authenticating..." : mode === "signup" ? "Create Buyer Account" : "Sign In"}
                </button>
              </form>

              <div className="border-t border-[#E3E8EF] pt-3 text-center text-[11px] text-[#64748B]">
                Platform owner?{" "}
                <Link href="/admin" className="font-semibold text-[#2563EB] hover:underline">
                  Sign in to Admin Console →
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
