"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { InspectorTooltip } from "@/components/InspectorTooltip";
import { TiltSurface } from "@/components/TiltSurface";
import {
  getStoredUser,
  isAuthConfigured,
  signInCustomer,
  signOutCustomer,
  signUpCustomer,
  type AuthUser,
} from "@/lib/auth";

const EASE = [0.22, 1, 0.36, 1] as const;

let cachedUserKey: string | null | undefined;
let cachedUserSnapshot: AuthUser | null = null;

function subscribeAuth(onStoreChange: () => void) {
  window.addEventListener("marketflow-auth-changed", onStoreChange);
  return () => window.removeEventListener("marketflow-auth-changed", onStoreChange);
}

function getAuthSnapshot(): AuthUser | null {
  const current = getStoredUser();
  const key = current ? JSON.stringify(current) : null;
  if (key !== cachedUserKey) {
    cachedUserKey = key;
    cachedUserSnapshot = current;
  }
  return cachedUserSnapshot;
}

function getAuthServerSnapshot(): AuthUser | null {
  return null;
}

export default function AuthPage() {
  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const user = useSyncExternalStore(
    subscribeAuth,
    getAuthSnapshot,
    getAuthServerSnapshot
  );
  const [fullName, setFullName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const authConfigured = isAuthConfigured();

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
            "Account registered. Confirm the verification email from Supabase, then sign in."
          );
        } else {
          setMessage("Account ready. Your NCR enquiries are now linked to your profile.");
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
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE }}
      className="mx-auto max-w-5xl py-6"
    >
      <div className="grid gap-10 md:grid-cols-12 md:items-center">
        {/* Left Context Column */}
        <div className="space-y-5 md:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2.5 py-1 font-mono text-[11px] font-medium text-[#4A4945]">
            <span className="h-2 w-2 rounded-full bg-[#166534]" />
            <span>Delhi NCR Buyer &amp; Operator Portal</span>
          </div>
          <h1 className="font-display text-3xl font-bold leading-tight text-[#141413] sm:text-4xl">
            Save your NCR sourcing history &amp; supplier quotes
          </h1>
          <p className="text-sm leading-relaxed text-[#4A4945]">
            Create a buyer profile to link multi-turn RFQ clarifications, shortlisted NCR manufacturers, and dispatch experiments to your organization.
          </p>
          <ul className="space-y-3 pt-2 text-xs text-[#4A4945]">
            <li className="flex items-center gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] text-[#E0441A]">
                <Check className="size-3.5" strokeWidth={2} />
              </span>
              <span>Instant access to 22 NCR industrial suppliers across 6 corridors</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] text-[#E0441A]">
                <Building2 className="size-3.5" strokeWidth={1.75} />
              </span>
              <span>Persistent quote feedback to improve future supplier ranking</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] text-[#E0441A]">
                <ShieldCheck className="size-3.5" strokeWidth={1.75} />
              </span>
              <span>Backed by Supabase Auth with row-level profile isolation</span>
            </li>
          </ul>
        </div>

        {/* Right Form Card */}
        <div className="md:col-span-6">
          {user ? (
            <TiltSurface maxTilt={2} className="rounded-[6px]">
              <motion.div
                key="active-session"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.32, ease: EASE }}
                className="mf-panel space-y-6 p-7"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#166534]/25 bg-[#166534]/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#166534]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#166534]" />
                      Active Buyer Session
                    </span>
                    <h2 className="pt-2 font-display text-2xl font-bold text-[#141413]">
                      {user.full_name || user.email}
                    </h2>
                    <p className="font-mono text-xs text-[#4A4945]">{user.email}</p>
                    {user.company ? (
                      <p className="text-xs font-medium text-[#74716B]">{user.company}</p>
                    ) : null}
                  </div>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[4px] border border-[#166534]/25 bg-[#166534]/10 text-[#166534]">
                    <UserCheck className="size-5" strokeWidth={1.75} />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5 border-t border-[#CFCAC0] pt-5">
                  <InspectorTooltip
                    title="Open B2B RFQ Matcher"
                    description="Jump directly into Module 1 with your authenticated buyer email linked to every enquiry and supplier quote action."
                    meta="Route · /procurement"
                  >
                    <Link
                      href="/procurement"
                      className="mf-btn-accent inline-flex items-center gap-2 px-4 py-2.5 text-xs"
                    >
                      <span>Open B2B RFQ Matcher</span>
                      <ArrowRight className="size-3.5" strokeWidth={1.75} />
                    </Link>
                  </InspectorTooltip>
                  <InspectorTooltip
                    title="Open NCR Dispatch Simulator"
                    description="Launch Module 2 to run 60-minute Delhi NCR fleet dispatch scenarios and compare Greedy Nearest against Batched Bipartite."
                    meta="Route · /dispatch"
                  >
                    <Link
                      href="/dispatch"
                      className="mf-btn-secondary inline-flex items-center px-4 py-2.5 text-xs"
                    >
                      NCR Dispatch Sim
                    </Link>
                  </InspectorTooltip>
                  <InspectorTooltip
                    title="Sign Out Buyer Session"
                    description="Clears your local Supabase customer session and returns to anonymous mode; all marketplace tools remain accessible without an account."
                    meta="Clear Buyer Credentials"
                  >
                    <button
                      type="button"
                      onClick={() => void signOutCustomer()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#B91C1C]/30 bg-[#B91C1C]/10 px-4 py-2.5 text-xs font-medium text-[#B91C1C] transition-colors hover:border-[#B91C1C] hover:bg-[#B91C1C] hover:text-white"
                    >
                      <LogOut className="size-3.5" strokeWidth={1.75} />
                      <span>Sign Out</span>
                    </button>
                  </InspectorTooltip>
                </div>
              </motion.div>
            </TiltSurface>
          ) : (
            <motion.div
              key="auth-form"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, ease: EASE }}
              className="mf-panel space-y-5 p-7"
            >
              {/* Spring-animated mode switcher */}
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="relative grid grid-cols-2 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] p-1 text-xs"
              >
                {(
                  [
                    {
                      id: "signup",
                      label: "Create Account",
                      tipTitle: "Register New Buyer Account",
                      tipDesc:
                        "Creates a Supabase Auth buyer profile with your name and optional company so RFQ queries and supplier quote feedback stay linked to you.",
                      tipMeta: "Mode · New Buyer Profile",
                    },
                    {
                      id: "signin",
                      label: "Sign In",
                      tipTitle: "Sign In to Existing Account",
                      tipDesc:
                        "Authenticates your existing MarketFlow work email and password to restore your linked NCR sourcing identity.",
                      tipMeta: "Mode · Returning Buyer",
                    },
                  ] as const
                ).map((tab) => {
                  const active = mode === tab.id;
                  return (
                    <InspectorTooltip
                      key={tab.id}
                      title={tab.tipTitle}
                      description={tab.tipDesc}
                      meta={tab.tipMeta}
                      className="flex w-full"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setMode(tab.id);
                          setError(null);
                          setMessage(null);
                        }}
                        className={`relative w-full rounded-[3px] py-2 font-semibold transition-colors ${
                          active ? "text-[#F5F3EE]" : "text-[#4A4945] hover:text-[#141413]"
                        }`}
                      >
                        {active ? (
                          <motion.span
                            layoutId="auth-mode-pill"
                            transition={{ type: "spring", stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-[3px] bg-[#141413]"
                          />
                        ) : null}
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    </InspectorTooltip>
                  );
                })}
              </div>

              {!authConfigured ? (
                <div className="flex items-start gap-2.5 rounded-[4px] border border-[#B45309]/25 bg-[#B45309]/10 p-3 text-xs text-[#B45309]">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
                  <span>
                    Supabase Auth env variables are not configured in this local shell. All modules still work anonymously.
                  </span>
                </div>
              ) : null}

              <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                <AnimatePresence initial={false} mode="popLayout">
                  {mode === "signup" ? (
                    <motion.div
                      key="signup-fields"
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2, ease: EASE }}
                      className="space-y-4"
                    >
                      <div>
                        <label htmlFor="auth-full-name" className="font-medium text-[#4A4945]">
                          Full Name
                        </label>
                        <input
                          id="auth-full-name"
                          type="text"
                          required
                          autoComplete="name"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="e.g. Aarav Sharma"
                          className="mf-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
                        />
                      </div>
                      <div>
                        <label htmlFor="auth-company" className="font-medium text-[#4A4945]">
                          Company / Industrial Unit (optional)
                        </label>
                        <input
                          id="auth-company"
                          type="text"
                          autoComplete="organization"
                          value={company}
                          onChange={(e) => setCompany(e.target.value)}
                          placeholder="e.g. Okhla Precision Packaging Pvt Ltd"
                          className="mf-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
                        />
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                <div>
                  <label htmlFor="auth-email" className="font-medium text-[#4A4945]">
                    Work Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.in"
                    className="mf-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="auth-password" className="font-medium text-[#4A4945]">
                    Password (min 6 characters)
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="auth-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="mf-input w-full py-2.5 pl-3.5 pr-10 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-[4px] p-1 text-[#74716B] transition-colors hover:text-[#141413]"
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" strokeWidth={1.75} />
                      ) : (
                        <Eye className="size-4" strokeWidth={1.75} />
                      )}
                    </button>
                  </div>
                </div>

                {error ? (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-[4px] border border-[#B91C1C]/25 bg-[#B91C1C]/10 p-3 text-xs font-medium text-[#B91C1C]"
                  >
                    <AlertCircle className="size-4 shrink-0" strokeWidth={1.75} />
                    <span>{error}</span>
                  </div>
                ) : null}

                {message ? (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-[4px] border border-[#166534]/25 bg-[#166534]/10 p-3 text-xs font-medium text-[#166534]"
                  >
                    <CheckCircle2 className="size-4 shrink-0" strokeWidth={1.75} />
                    <span>{message}</span>
                  </div>
                ) : null}

                <InspectorTooltip
                  title={mode === "signup" ? "Create Buyer Account" : "Sign In to Buyer Portal"}
                  description={
                    mode === "signup"
                      ? "Submits your profile to Supabase Auth with row-level isolation so future Delhi NCR enquiries and supplier feedback persist under your account."
                      : "Verifies your work email and password with Supabase Auth to start an active buyer session."
                  }
                  meta={mode === "signup" ? "Supabase Auth · Sign Up" : "Supabase Auth · Sign In"}
                  className="flex w-full"
                >
                  <button
                    type="submit"
                    disabled={loading || !authConfigured}
                    className="mf-btn-accent inline-flex w-full items-center justify-center gap-2 py-2.5 text-xs disabled:opacity-50"
                  >
                    {loading ? (
                      <Loader2 className="size-3.5 animate-spin" strokeWidth={1.75} />
                    ) : null}
                    <span>
                      {loading
                        ? "Authenticating..."
                        : mode === "signup"
                        ? "Create Buyer Account"
                        : "Sign In"}
                    </span>
                  </button>
                </InspectorTooltip>
              </form>

              <div className="border-t border-[#CFCAC0] pt-4 text-center text-xs text-[#74716B]">
                Platform owner?{" "}
                <InspectorTooltip
                  title="Owner Admin Console"
                  description="Navigate to the restricted administrator login page for telemetry inspection and verified JSON/CSV exports."
                  meta="Protected Route · /admin"
                >
                  <Link
                    href="/admin"
                    className="font-semibold text-[#E0441A] transition-colors hover:text-[#C53611]"
                  >
                    Sign in to Admin Console →
                  </Link>
                </InspectorTooltip>
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
