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
            "Account created! Check your inbox for the Supabase confirmation link, then sign in here."
          );
        } else {
          setMessage("Account created and signed in. Your sessions are now linked to your profile.");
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
    <div className="mx-auto max-w-md space-y-6">
      <div className="border-b border-[#DFDCD2] pb-4">
        <div className="font-mono text-[11px] uppercase tracking-wider text-[#5C6068]">
          Customer Account · Supabase Auth
        </div>
        <h1 className="mt-1 font-serif text-3xl tracking-tight text-[#121316]">
          {user ? "Your MarketFlow Account" : mode === "signup" ? "Create an Account" : "Sign In"}
        </h1>
        <p className="mt-1 text-xs text-[#5C6068]">
          Sign up to save your procurement enquiries, supplier feedback, and dispatch runs under your profile.
        </p>
      </div>

      {!isAuthConfigured() ? (
        <div className="mf-panel border-l-4 border-l-[#C2410C] p-4 text-xs text-[#7C2D12]">
          Supabase Auth environment variables are not set locally. You can still use all MarketFlow modules anonymously.
        </div>
      ) : null}

      {user ? (
        <div className="mf-panel p-6 space-y-4">
          <div className="space-y-1">
            <div className="font-mono text-[11px] uppercase text-[#0D7A5F]">Signed In</div>
            <div className="text-base font-semibold text-[#121316]">{user.full_name || user.email}</div>
            <div className="font-mono text-xs text-[#5C6068]">{user.email}</div>
            {user.company ? <div className="text-xs text-[#5C6068]">{user.company}</div> : null}
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <Link
              href="/procurement"
              className="rounded-md bg-[#121316] px-4 py-2 text-xs font-medium text-white hover:bg-[#272A30]"
            >
              Open Procurement
            </Link>
            <Link
              href="/dispatch"
              className="rounded-md border border-[#C9C4B8] bg-white px-4 py-2 text-xs font-medium text-[#121316] hover:bg-[#EFECE4]"
            >
              Open Dispatch Sim
            </Link>
            <button
              onClick={() => void signOutCustomer()}
              className="rounded-md border border-[#DFDCD2] px-3 py-2 text-xs text-[#5C6068] hover:text-[#BE123C]"
            >
              Sign Out
            </button>
          </div>
        </div>
      ) : (
        <div className="mf-panel p-6 space-y-5">
          <div className="grid grid-cols-2 rounded-md border border-[#DFDCD2] bg-[#EFECE4] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError(null);
                setMessage(null);
              }}
              className={`rounded py-1.5 font-medium ${
                mode === "signup" ? "bg-white text-[#121316]" : "text-[#5C6068]"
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
              className={`rounded py-1.5 font-medium ${
                mode === "signin" ? "bg-white text-[#121316]" : "text-[#5C6068]"
              }`}
            >
              Sign In
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            {mode === "signup" ? (
              <>
                <div>
                  <label className="font-medium text-[#5C6068]">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Rohan Kulkarni"
                    className="mt-1 w-full rounded-md border border-[#C9C4B8] bg-white px-3 py-2 text-sm text-[#121316]"
                  />
                </div>
                <div>
                  <label className="font-medium text-[#5C6068]">Company / Organization (optional)</label>
                  <input
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="e.g. Deccan Packaging"
                    className="mt-1 w-full rounded-md border border-[#C9C4B8] bg-white px-3 py-2 text-sm text-[#121316]"
                  />
                </div>
              </>
            ) : null}

            <div>
              <label className="font-medium text-[#5C6068]">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="mt-1 w-full rounded-md border border-[#C9C4B8] bg-white px-3 py-2 text-sm text-[#121316]"
              />
            </div>

            <div>
              <label className="font-medium text-[#5C6068]">Password (min 6 characters)</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#C9C4B8] bg-white px-3 py-2 text-sm text-[#121316]"
              />
            </div>

            {error ? (
              <div className="rounded border border-[#BE123C]/30 bg-[#FFF1F2] p-2.5 text-xs text-[#BE123C]">
                {error}
              </div>
            ) : null}

            {message ? (
              <div className="rounded border border-[#0D7A5F]/30 bg-[#ECFDF5] p-2.5 text-xs text-[#0D7A5F]">
                {message}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={loading || !isAuthConfigured()}
              className="w-full rounded-md bg-[#121316] py-2.5 text-xs font-medium text-white transition hover:bg-[#272A30] disabled:opacity-50"
            >
              {loading ? "Please wait..." : mode === "signup" ? "Create Account" : "Sign In"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
