"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Package,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore, type FormEvent } from "react";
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
import {
  clearSellerSession,
  getStoredSeller,
  loginSeller,
  registerSeller,
  type SellerProfile,
} from "@/lib/seller-auth";
import { mapCityToNcrZone } from "@/lib/workflow";

const EASE = [0.22, 1, 0.36, 1] as const;
const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const NCR_HUBS = [
  "Noida",
  "Okhla",
  "Gurugram",
  "Faridabad",
  "Mayapuri",
  "Bawana",
  "Ghaziabad",
  "Delhi",
] as const;

type RoleTab = "buyer" | "seller";

let cachedUserKey: string | null | undefined;
let cachedUserSnapshot: AuthUser | null = null;

function subscribeAuth(onStoreChange: () => void) {
  const handleStorage = (e: StorageEvent) => {
    if (e.key === "marketflow_auth_user" || e.key === null) {
      onStoreChange();
    }
  };
  window.addEventListener("marketflow-auth-changed", onStoreChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener("marketflow-auth-changed", onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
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

let cachedSellerKey: string | null | undefined;
let cachedSellerSnapshot: SellerProfile | null = null;

function subscribeSeller(onStoreChange: () => void) {
  window.addEventListener("marketflow-seller-changed", onStoreChange);
  return () => window.removeEventListener("marketflow-seller-changed", onStoreChange);
}

function getSellerSnapshot(): SellerProfile | null {
  const current = getStoredSeller();
  const key = current ? JSON.stringify(current) : null;
  if (key !== cachedSellerKey) {
    cachedSellerKey = key;
    cachedSellerSnapshot = current;
  }
  return cachedSellerSnapshot;
}

function getSellerServerSnapshot(): SellerProfile | null {
  return null;
}

export default function AuthPage() {
  const prefersReducedMotion = useReducedMotion();
  const [roleTab, setRoleTab] = useState<RoleTab>("buyer");

  const user = useSyncExternalStore(
    subscribeAuth,
    getAuthSnapshot,
    getAuthServerSnapshot
  );
  const seller = useSyncExternalStore(
    subscribeSeller,
    getSellerSnapshot,
    getSellerServerSnapshot
  );

  // Buyer Auth state (Supabase)
  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const [fullName, setFullName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Seller Factory Auth state (PBKDF2 + GSTIN + HMAC-SHA256 Bearer)
  const [sellerMode, setSellerMode] = useState<"signin" | "register">("signin");
  const [sellerLoginEmail, setSellerLoginEmail] = useState("");
  const [sellerLoginPassword, setSellerLoginPassword] = useState("");
  const [showSellerLoginPassword, setShowSellerLoginPassword] = useState(false);
  const [sellerFactoryName, setSellerFactoryName] = useState("");
  const [sellerGstin, setSellerGstin] = useState("");
  const [sellerHubCity, setSellerHubCity] = useState<string>("Okhla");
  const [sellerRegEmail, setSellerRegEmail] = useState("");
  const [sellerRegPassword, setSellerRegPassword] = useState("");
  const [showSellerRegPassword, setShowSellerRegPassword] = useState(false);
  const [sellerBusy, setSellerBusy] = useState<"demo" | "signin" | "register" | null>(null);
  const [sellerMessage, setSellerMessage] = useState<string | null>(null);
  const [sellerError, setSellerError] = useState<string | null>(null);

  const authConfigured = isAuthConfigured();
  const sellerGstinValid = GSTIN_PATTERN.test(sellerGstin.trim().toUpperCase());

  async function handleBuyerSubmit(e: FormEvent) {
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

  async function handleSellerDemoLogin() {
    setSellerBusy("demo");
    setSellerError(null);
    setSellerMessage(null);
    try {
      await loginSeller({ demo: true });
      setSellerMessage("Signed in as Verified Demo Factory (Okhla & Noida Consortium).");
    } catch (err) {
      setSellerError(
        err instanceof Error ? err.message : "Demo factory sign-in failed."
      );
    } finally {
      setSellerBusy(null);
    }
  }

  async function handleSellerSignIn(e: FormEvent) {
    e.preventDefault();
    setSellerBusy("signin");
    setSellerError(null);
    setSellerMessage(null);
    try {
      await loginSeller({ email: sellerLoginEmail, password: sellerLoginPassword });
      setSellerLoginPassword("");
      setSellerMessage("Signed in to Seller Factory Account.");
    } catch (err) {
      setSellerError(err instanceof Error ? err.message : "Seller sign-in failed.");
    } finally {
      setSellerBusy(null);
    }
  }

  async function handleSellerRegister(e: FormEvent) {
    e.preventDefault();
    setSellerError(null);
    setSellerMessage(null);
    const cleanedGstin = sellerGstin.trim().toUpperCase();
    if (!GSTIN_PATTERN.test(cleanedGstin)) {
      setSellerError(
        "Enter a valid 15-character Indian GSTIN (format example: 07AABCO1234F1Z5)."
      );
      return;
    }
    if (sellerRegPassword.length < 8) {
      setSellerError("Password must be at least 8 characters for PBKDF2 protection.");
      return;
    }

    setSellerBusy("register");
    try {
      await registerSeller({
        factory_name: sellerFactoryName,
        gstin: cleanedGstin,
        hub_city: sellerHubCity,
        email: sellerRegEmail,
        password: sellerRegPassword,
      });
      setSellerRegPassword("");
      setSellerMessage("NCR Factory registered and authenticated.");
    } catch (err) {
      setSellerError(err instanceof Error ? err.message : "Factory registration failed.");
    } finally {
      setSellerBusy(null);
    }
  }

  function handleRoleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      setRoleTab((prev) => (prev === "buyer" ? "seller" : "buyer"));
    }
  }

  const springTransition = prefersReducedMotion
    ? { duration: 0 }
    : { type: "spring" as const, stiffness: 420, damping: 32 };

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE }}
      className="mx-auto max-w-5xl space-y-8 py-4"
    >
      {/* Top Unified 3-Role Switcher Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#CFCAC0] pb-5">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2.5 py-1 font-mono text-[11px] font-medium text-[#4A4945]">
            <span className="h-2 w-2 rounded-full bg-[#166534]" aria-hidden="true" />
            <span>MarketFlow · 3-Role Access Portal</span>
          </div>
          <p className="text-xs text-[#74716B]">
            Switch cleanly between Buyer Sourcing, Verified Seller Factory, and Owner Admin access
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Account role selector"
          onKeyDown={handleRoleKeyDown}
          className="relative grid w-full grid-cols-2 rounded-[6px] border border-[#CFCAC0] bg-[#E2DED5] p-1 text-xs sm:w-auto sm:min-w-[360px]"
        >
          {(
            [
              {
                id: "buyer" as const,
                label: "Buyer Account",
                icon: UserCheck,
                activeSession: Boolean(user),
                tipTitle: "Buyer Account Portal",
                tipDesc:
                  "Sign up or sign in with Supabase Auth to link Delhi NCR RFQ searches, reverse-auction broadcasts, and Escrow orders to your organization.",
                tipMeta: "Role 1 of 3 · Supabase Buyer Auth",
              },
              {
                id: "seller" as const,
                label: "Seller Factory Account",
                icon: Building2,
                activeSession: Boolean(seller),
                tipTitle: "Seller Factory Account Portal",
                tipDesc:
                  "Authenticate a GSTIN-verified NCR factory or enter the 1-click Demo Consortium to unlock Seller Hub quotes and live SKU publishing.",
                tipMeta: "Role 2 of 3 · PBKDF2 + GSTIN Bearer",
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = roleTab === tab.id;
            return (
              <InspectorTooltip
                key={tab.id}
                title={tab.tipTitle}
                description={tab.tipDesc}
                meta={tab.tipMeta}
                preferredSide="bottom"
                className="flex w-full"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setRoleTab(tab.id)}
                  className={`relative inline-flex w-full items-center justify-center gap-2 rounded-[4px] px-4 py-2 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 ${
                    active ? "text-[#F5F3EE]" : "text-[#4A4945] hover:text-[#141413]"
                  }`}
                >
                  {active ? (
                    <motion.span
                      layoutId="auth-role-pill"
                      transition={springTransition}
                      className="absolute inset-0 rounded-[4px] bg-[#141413]"
                    />
                  ) : null}
                  <span className="relative z-10 inline-flex items-center gap-2">
                    <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
                    <span>{tab.label}</span>
                    {tab.activeSession ? (
                      <span
                        className="h-2 w-2 rounded-full bg-[#166534] ring-2 ring-[#F5F3EE]/80"
                        aria-label="Active session"
                      />
                    ) : null}
                  </span>
                </button>
              </InspectorTooltip>
            );
          })}
        </div>
      </header>

      <div className="grid gap-10 md:grid-cols-12 md:items-start">
        {/* Left Context Column */}
        <div className="space-y-5 md:col-span-6">
          <AnimatePresence mode="wait" initial={false}>
            {roleTab === "buyer" ? (
              <motion.div
                key="context-buyer"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.24, ease: EASE }}
                className="space-y-5"
              >
                <div className="inline-flex items-center gap-2 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2.5 py-1 font-mono text-[11px] font-medium text-[#4A4945]">
                  <span className="h-2 w-2 rounded-full bg-[#166534]" aria-hidden="true" />
                  <span>Delhi NCR Buyer &amp; Operator Portal</span>
                </div>
                <h1 className="font-display text-3xl font-bold leading-tight text-[#141413] text-balance sm:text-4xl">
                  Save your NCR sourcing history &amp; supplier quotes
                </h1>
                <p className="text-sm leading-relaxed text-[#4A4945]">
                  Create a buyer profile to link multi-turn RFQ clarifications, shortlisted NCR
                  manufacturers, and dispatch experiments to your organization.
                </p>
                <ul className="space-y-3 pt-2 text-xs text-[#4A4945]">
                  <li className="flex items-center gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] text-[#E0441A]">
                      <Check className="size-3.5" strokeWidth={2} aria-hidden="true" />
                    </span>
                    <span>Instant access to 22 NCR industrial suppliers across 6 corridors</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] text-[#E0441A]">
                      <Building2 className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <span>Persistent quote feedback to improve future supplier ranking</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] text-[#E0441A]">
                      <ShieldCheck className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <span>Backed by Supabase Auth with row-level profile isolation</span>
                  </li>
                </ul>
              </motion.div>
            ) : (
              <motion.div
                key="context-seller"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.24, ease: EASE }}
                className="space-y-5"
              >
                <div className="inline-flex items-center gap-2 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2.5 py-1 font-mono text-[11px] font-medium text-[#4A4945]">
                  <span className="h-2 w-2 rounded-full bg-[#E0441A]" aria-hidden="true" />
                  <span>Delhi NCR Seller Factory Portal</span>
                </div>
                <h1 className="font-display text-3xl font-bold leading-tight text-[#141413] text-balance sm:text-4xl">
                  Verify your NCR factory &amp; quote live buyer RFQs
                </h1>
                <p className="text-sm leading-relaxed text-[#4A4945]">
                  Authenticate with your GSTIN-validated Seller Factory account—or enter the
                  1-click Verified Demo Consortium—to publish SKUs, quote masked RFQs, and release
                  Escrow-backed fleet pickups.
                </p>
                <ul className="space-y-3 pt-2 text-xs text-[#4A4945]">
                  <li className="flex items-center gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] text-[#E0441A]">
                      <Package className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <span>Publish live NCR SKUs directly into Module 1 Buyer matching</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] text-[#E0441A]">
                      <BadgeCheck className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <span>15-character Indian GSTIN verification across 8 Delhi NCR hubs</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] text-[#E0441A]">
                      <ShieldCheck className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <span>PBKDF2 120k-iter hashes, 12-hour HMAC Bearer tokens &amp; 5-attempt shield</span>
                  </li>
                </ul>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Compact Multi-Role Session Ledger */}
          <div className="mf-panel divide-y divide-[#CFCAC0] overflow-hidden text-xs">
            <div className="flex items-center justify-between gap-2 bg-[#EBE8E1]/70 px-4 py-2 font-mono text-[10.5px] text-[#74716B]">
              <span>Active Workspace Identities</span>
              <span>3-Role Isolation</span>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="font-medium text-[#4A4945]">Buyer Session</span>
              {user ? (
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#166534]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#166534]" aria-hidden="true" />
                  {user.email}
                </span>
              ) : (
                <span className="font-mono text-[11px] text-[#74716B]">Anonymous mode</span>
              )}
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="font-medium text-[#4A4945]">Seller Factory</span>
              {seller ? (
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#166534]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#166534]" aria-hidden="true" />
                  {seller.gstin} · {seller.hub_city}
                </span>
              ) : (
                <span className="font-mono text-[11px] text-[#74716B]">Not authenticated</span>
              )}
            </div>
          </div>
        </div>

        {/* Right Form / Active Session Column */}
        <div className="space-y-4 md:col-span-6">
          <AnimatePresence mode="wait" initial={false}>
            {roleTab === "buyer" ? (
              user ? (
                <TiltSurface key="buyer-active" maxTilt={2} className="rounded-[6px]">
                  <motion.div
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                    transition={{ duration: 0.28, ease: EASE }}
                    className="mf-panel space-y-6 p-7"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1.5">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#166534]/25 bg-[#166534]/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#166534]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#166534]" aria-hidden="true" />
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
                        <UserCheck className="size-5" strokeWidth={1.75} aria-hidden="true" />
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
                          className="mf-btn-accent inline-flex items-center gap-2 px-4 py-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45"
                        >
                          <span>Open B2B RFQ Matcher</span>
                          <ArrowRight className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </Link>
                      </InspectorTooltip>
                      <InspectorTooltip
                        title="Open NCR Dispatch Simulator"
                        description="Launch Module 2 to run 60-minute Delhi NCR fleet dispatch scenarios and compare Greedy Nearest against Batched Bipartite."
                        meta="Route · /dispatch"
                      >
                        <Link
                          href="/dispatch"
                          className="mf-btn-secondary inline-flex items-center px-4 py-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45"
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
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#B91C1C]/30 bg-[#B91C1C]/10 px-4 py-2.5 text-xs font-medium text-[#B91C1C] transition-colors hover:border-[#B91C1C] hover:bg-[#B91C1C] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]/45"
                        >
                          <LogOut className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Sign Out</span>
                        </button>
                      </InspectorTooltip>
                    </div>
                  </motion.div>
                </TiltSurface>
              ) : (
                <motion.div
                  key="buyer-form"
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.28, ease: EASE }}
                  className="mf-panel space-y-5 p-7"
                >
                  {/* Spring-animated buyer mode switcher */}
                  <div
                    role="tablist"
                    aria-label="Buyer authentication mode"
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
                            className={`relative w-full rounded-[3px] py-2 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 ${
                              active ? "text-[#F5F3EE]" : "text-[#4A4945] hover:text-[#141413]"
                            }`}
                          >
                            {active ? (
                              <motion.span
                                layoutId="auth-mode-pill"
                                transition={springTransition}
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
                      <AlertTriangle
                        className="mt-0.5 size-4 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>
                        Supabase Auth env variables are not configured in this local shell. All
                        modules still work anonymously.
                      </span>
                    </div>
                  ) : null}

                  <form onSubmit={(e) => void handleBuyerSubmit(e)} className="space-y-4 text-xs">
                    <AnimatePresence initial={false} mode="popLayout">
                      {mode === "signup" ? (
                        <motion.div
                          key="signup-fields"
                          initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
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
                        <InspectorTooltip
                          title={showPassword ? "Hide Password" : "Show Password"}
                          description="Toggle visibility of your buyer account password."
                          meta="Field Visibility"
                          className="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2"
                        >
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                            className="rounded-[4px] p-1 text-[#74716B] transition-colors hover:text-[#141413] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                          >
                            {showPassword ? (
                              <EyeOff className="size-4" strokeWidth={1.75} aria-hidden="true" />
                            ) : (
                              <Eye className="size-4" strokeWidth={1.75} aria-hidden="true" />
                            )}
                          </button>
                        </InspectorTooltip>
                      </div>
                    </div>

                    {error ? (
                      <div
                        role="alert"
                        className="flex items-center gap-2 rounded-[4px] border border-[#B91C1C]/25 bg-[#B91C1C]/10 p-3 text-xs font-medium text-[#B91C1C]"
                      >
                        <AlertCircle
                          className="size-4 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>{error}</span>
                      </div>
                    ) : null}

                    {message ? (
                      <div
                        role="status"
                        className="flex items-center gap-2 rounded-[4px] border border-[#166534]/25 bg-[#166534]/10 p-3 text-xs font-medium text-[#166534]"
                      >
                        <CheckCircle2
                          className="size-4 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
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
                        className="mf-btn-accent inline-flex w-full items-center justify-center gap-2 py-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 disabled:opacity-50"
                      >
                        {loading ? (
                          <Loader2
                            className="size-3.5 motion-safe:animate-spin"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : null}
                        <span>
                          {loading
                            ? "Authenticating…"
                            : mode === "signup"
                            ? "Create Buyer Account"
                            : "Sign In"}
                        </span>
                      </button>
                    </InspectorTooltip>
                  </form>
                </motion.div>
              )
            ) : seller ? (
              <TiltSurface key="seller-active" maxTilt={2} className="rounded-[6px]">
                <motion.div
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.28, ease: EASE }}
                  className="mf-panel space-y-6 p-7"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                          seller.is_demo_account
                            ? "border-[#E0441A]/30 bg-[#E0441A]/10 text-[#C53611]"
                            : "border-[#166534]/25 bg-[#166534]/10 text-[#166534]"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            seller.is_demo_account ? "bg-[#E0441A]" : "bg-[#166534]"
                          }`}
                          aria-hidden="true"
                        />
                        {seller.is_demo_account ? "DEMO CONSORTIUM" : "VERIFIED FACTORY"}
                      </span>
                      <h2 className="pt-2 font-display text-2xl font-bold text-[#141413]">
                        {seller.factory_name}
                      </h2>
                      <p className="font-mono text-xs text-[#4A4945]">{seller.email}</p>
                    </div>
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[4px] border border-[#166534]/25 bg-[#166534]/10 text-[#166534]">
                      <BadgeCheck className="size-5" strokeWidth={1.75} aria-hidden="true" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-3.5 sm:grid-cols-2">
                    <div>
                      <div className="font-mono text-[10px] text-[#74716B]">Verified GSTIN</div>
                      <div
                        translate="no"
                        className="mt-0.5 font-mono text-xs font-semibold text-[#141413]"
                      >
                        {seller.gstin}
                      </div>
                    </div>
                    <div>
                      <div className="font-mono text-[10px] text-[#74716B]">Primary NCR Hub</div>
                      <div className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#141413]">
                        <MapPin size={12} strokeWidth={1.75} className="text-[#E0441A]" aria-hidden="true" />
                        <span>
                          {seller.hub_city} ({mapCityToNcrZone(seller.hub_city).zoneId})
                        </span>
                      </div>
                    </div>
                  </div>

                  {sellerMessage ? (
                    <div
                      role="status"
                      className="flex items-center gap-2 rounded-[4px] border border-[#166534]/25 bg-[#166534]/10 p-3 text-xs font-medium text-[#166534]"
                    >
                      <CheckCircle2 className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <span>{sellerMessage}</span>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2.5 border-t border-[#CFCAC0] pt-5">
                    <InspectorTooltip
                      title="Open Seller Hub"
                      description="Launch the authenticated Delhi NCR Seller Hub with your signed Bearer token to quote incoming RFQs and manage live SKUs."
                      meta="Route · /seller"
                    >
                      <Link
                        href="/seller"
                        className="mf-btn-accent inline-flex items-center gap-2 px-4 py-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45"
                      >
                        <span>Open Seller Hub →</span>
                      </Link>
                    </InspectorTooltip>
                    <InspectorTooltip
                      title="Sign Out Seller Session"
                      description="Removes your signed Seller Bearer token from sessionStorage so you can switch factory accounts."
                      meta="Clear Seller Credentials"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          clearSellerSession();
                          setSellerMessage(null);
                          setSellerError(null);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#B91C1C]/30 bg-[#B91C1C]/10 px-4 py-2.5 text-xs font-medium text-[#B91C1C] transition-colors hover:border-[#B91C1C] hover:bg-[#B91C1C] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]/45"
                      >
                        <LogOut className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>Sign Out Seller</span>
                      </button>
                    </InspectorTooltip>
                  </div>
                </motion.div>
              </TiltSurface>
            ) : (
              <motion.div
                key="seller-form"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.28, ease: EASE }}
                className="mf-panel overflow-hidden"
              >
                {/* 1-Click Verified Demo Factory Strip */}
                <div className="space-y-3 border-b border-[#CFCAC0] bg-[#141413] p-6 text-[#F5F3EE]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 font-mono text-[11px] font-medium text-[#E0441A]">
                      <KeyRound size={14} strokeWidth={1.75} aria-hidden="true" />
                      <span>1-Click Demo Factory Login</span>
                    </div>
                    <span className="rounded-[3px] border border-white/15 bg-white/10 px-2 py-0.5 font-mono text-[10px] text-[#CFCAC0]">
                      Signed Bearer Token
                    </span>
                  </div>

                  <InspectorTooltip
                    title="Enter as Verified Demo Factory"
                    description="Issues a signed 12-hour Seller Bearer token for the Okhla & Noida Demo Consortium so you can open Seller Hub immediately."
                    meta="POST /api/v1/marketplace/seller/login · demo: true"
                    className="flex w-full"
                  >
                    <button
                      type="button"
                      disabled={sellerBusy !== null}
                      onClick={() => void handleSellerDemoLogin()}
                      className="mf-btn-accent inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5F3EE]/60 disabled:opacity-60"
                    >
                      {sellerBusy === "demo" ? (
                        <>
                          <Loader2
                            size={14}
                            className="motion-safe:animate-spin"
                            aria-hidden="true"
                          />
                          <span>Issuing Signed Token…</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck size={15} strokeWidth={1.75} aria-hidden="true" />
                          <span>Enter as Verified Demo Factory (Okhla &amp; Noida Consortium)</span>
                        </>
                      )}
                    </button>
                  </InspectorTooltip>

                  <div
                    translate="no"
                    className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-[#A9A396]"
                  >
                    <span>seller@ncr-demo.marketflow.in</span>
                    <span>GSTIN 07AABCM2026F1Z5</span>
                  </div>
                </div>

                {/* Seller Sign In / Register Mode Switcher & Form */}
                <div className="space-y-5 p-6">
                  <div
                    role="tablist"
                    aria-label="Seller authentication mode"
                    className="relative grid grid-cols-2 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] p-1 text-xs"
                  >
                    {(
                      [
                        {
                          id: "signin",
                          label: "Seller Sign In",
                          tipTitle: "Sign In to Existing Factory Account",
                          tipDesc:
                            "Authenticate with your registered factory work email and PBKDF2 password to unlock Seller Hub.",
                          tipMeta: "POST /api/v1/marketplace/seller/login",
                        },
                        {
                          id: "register",
                          label: "Register New NCR Factory",
                          tipTitle: "Register New Delhi NCR Factory",
                          tipDesc:
                            "Create a new GSTIN-verified seller profile with PBKDF2 hashing and immediate Seller Hub access.",
                          tipMeta: "POST /api/v1/marketplace/seller/register",
                        },
                      ] as const
                    ).map((tab) => {
                      const active = sellerMode === tab.id;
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
                              setSellerMode(tab.id);
                              setSellerError(null);
                              setSellerMessage(null);
                            }}
                            className={`relative w-full rounded-[3px] py-2 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 ${
                              active ? "text-[#F5F3EE]" : "text-[#4A4945] hover:text-[#141413]"
                            }`}
                          >
                            {active ? (
                              <motion.span
                                layoutId="auth-seller-mode-pill"
                                transition={springTransition}
                                className="absolute inset-0 rounded-[3px] bg-[#141413]"
                              />
                            ) : null}
                            <span className="relative z-10">{tab.label}</span>
                          </button>
                        </InspectorTooltip>
                      );
                    })}
                  </div>

                  {sellerError ? (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-[4px] border border-[#B91C1C]/25 bg-[#B91C1C]/10 p-3 text-xs font-medium text-[#B91C1C]"
                    >
                      <AlertCircle
                        className="mt-0.5 size-4 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>{sellerError}</span>
                    </div>
                  ) : null}

                  {sellerMode === "signin" ? (
                    <form onSubmit={(e) => void handleSellerSignIn(e)} className="space-y-4 text-xs">
                      <div>
                        <label
                          htmlFor="auth-seller-login-email"
                          className="font-medium text-[#4A4945]"
                        >
                          Factory Work Email
                        </label>
                        <input
                          id="auth-seller-login-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={sellerLoginEmail}
                          onChange={(e) => setSellerLoginEmail(e.target.value)}
                          placeholder="ops@ncrfactory.in"
                          className="mf-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="auth-seller-login-password"
                          className="font-medium text-[#4A4945]"
                        >
                          Password
                        </label>
                        <div className="relative mt-1.5">
                          <input
                            id="auth-seller-login-password"
                            type={showSellerLoginPassword ? "text" : "password"}
                            required
                            autoComplete="current-password"
                            value={sellerLoginPassword}
                            onChange={(e) => setSellerLoginPassword(e.target.value)}
                            placeholder="••••••••"
                            className="mf-input w-full py-2.5 pl-3.5 pr-10 text-sm"
                          />
                          <InspectorTooltip
                            title={showSellerLoginPassword ? "Hide Password" : "Show Password"}
                            description="Toggle visibility of your seller factory password."
                            meta="Field Visibility"
                            className="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2"
                          >
                            <button
                              type="button"
                              onClick={() => setShowSellerLoginPassword((prev) => !prev)}
                              aria-label={
                                showSellerLoginPassword ? "Hide password" : "Show password"
                              }
                              className="rounded-[4px] p-1 text-[#74716B] transition-colors hover:text-[#141413] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                            >
                              {showSellerLoginPassword ? (
                                <EyeOff className="size-4" strokeWidth={1.75} aria-hidden="true" />
                              ) : (
                                <Eye className="size-4" strokeWidth={1.75} aria-hidden="true" />
                              )}
                            </button>
                          </InspectorTooltip>
                        </div>
                      </div>

                      <InspectorTooltip
                        title="Sign In to Seller Factory Account"
                        description="Verifies PBKDF2 password credentials and mints a 12-hour HMAC-SHA256 Bearer token for Seller Hub."
                        meta="POST /api/v1/marketplace/seller/login"
                        className="flex w-full"
                      >
                        <button
                          type="submit"
                          disabled={sellerBusy !== null}
                          className="mf-btn-primary inline-flex w-full items-center justify-center gap-2 py-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/50 disabled:opacity-60"
                        >
                          {sellerBusy === "signin" ? (
                            <>
                              <Loader2
                                className="size-3.5 motion-safe:animate-spin"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span>Verifying Factory Credentials…</span>
                            </>
                          ) : (
                            <>
                              <Lock className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>Sign In as Seller Factory</span>
                            </>
                          )}
                        </button>
                      </InspectorTooltip>
                    </form>
                  ) : (
                    <form
                      onSubmit={(e) => void handleSellerRegister(e)}
                      className="space-y-4 text-xs"
                    >
                      <div>
                        <label
                          htmlFor="auth-seller-factory-name"
                          className="font-medium text-[#4A4945]"
                        >
                          Factory / Manufacturing Unit Name
                        </label>
                        <input
                          id="auth-seller-factory-name"
                          type="text"
                          required
                          minLength={2}
                          maxLength={120}
                          autoComplete="organization"
                          value={sellerFactoryName}
                          onChange={(e) => setSellerFactoryName(e.target.value)}
                          placeholder="e.g. Okhla Precision Polymers Pvt Ltd"
                          className="mf-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="auth-seller-gstin"
                              className="font-medium text-[#4A4945]"
                            >
                              15-Char Indian GSTIN
                            </label>
                            <span
                              className={`font-mono text-[10.5px] tabular-nums ${
                                sellerGstinValid ? "text-[#166534]" : "text-[#74716B]"
                              }`}
                            >
                              {sellerGstin.length}/15
                            </span>
                          </div>
                          <input
                            id="auth-seller-gstin"
                            type="text"
                            required
                            minLength={15}
                            maxLength={15}
                            autoComplete="off"
                            value={sellerGstin}
                            onChange={(e) =>
                              setSellerGstin(
                                e.target.value
                                  .toUpperCase()
                                  .replace(/[^0-9A-Z]/g, "")
                                  .slice(0, 15)
                              )
                            }
                            placeholder="07AABCO1234F1Z5"
                            className="mf-input mt-1.5 w-full px-3.5 py-2.5 font-mono text-sm uppercase tracking-wide"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="auth-seller-hub"
                            className="font-medium text-[#4A4945]"
                          >
                            Primary Delhi NCR Hub
                          </label>
                          <select
                            id="auth-seller-hub"
                            value={sellerHubCity}
                            onChange={(e) => setSellerHubCity(e.target.value)}
                            className="mf-input mt-1.5 w-full px-3 py-2.5 text-sm"
                          >
                            {NCR_HUBS.map((hub) => (
                              <option key={hub} value={hub}>
                                {hub} ({mapCityToNcrZone(hub).zoneId})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="auth-seller-reg-email"
                          className="font-medium text-[#4A4945]"
                        >
                          Factory Work Email
                        </label>
                        <input
                          id="auth-seller-reg-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={sellerRegEmail}
                          onChange={(e) => setSellerRegEmail(e.target.value)}
                          placeholder="dispatch@yourfactory.in"
                          className="mf-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="auth-seller-reg-password"
                          className="font-medium text-[#4A4945]"
                        >
                          Password (min 8 characters)
                        </label>
                        <div className="relative mt-1.5">
                          <input
                            id="auth-seller-reg-password"
                            type={showSellerRegPassword ? "text" : "password"}
                            required
                            minLength={8}
                            maxLength={128}
                            autoComplete="new-password"
                            value={sellerRegPassword}
                            onChange={(e) => setSellerRegPassword(e.target.value)}
                            placeholder="Minimum 8 characters"
                            className="mf-input w-full py-2.5 pl-3.5 pr-10 text-sm"
                          />
                          <InspectorTooltip
                            title={showSellerRegPassword ? "Hide Password" : "Show Password"}
                            description="Toggle visibility while creating your seller factory password."
                            meta="Field Visibility"
                            className="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2"
                          >
                            <button
                              type="button"
                              onClick={() => setShowSellerRegPassword((prev) => !prev)}
                              aria-label={
                                showSellerRegPassword ? "Hide password" : "Show password"
                              }
                              className="rounded-[4px] p-1 text-[#74716B] transition-colors hover:text-[#141413] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                            >
                              {showSellerRegPassword ? (
                                <EyeOff className="size-4" strokeWidth={1.75} aria-hidden="true" />
                              ) : (
                                <Eye className="size-4" strokeWidth={1.75} aria-hidden="true" />
                              )}
                            </button>
                          </InspectorTooltip>
                        </div>
                      </div>

                      <InspectorTooltip
                        title="Register New NCR Factory"
                        description="Validates your 15-character GSTIN, hashes your password with PBKDF2-HMAC-SHA256, and issues an immediate Seller Hub session."
                        meta="POST /api/v1/marketplace/seller/register"
                        className="flex w-full"
                      >
                        <button
                          type="submit"
                          disabled={sellerBusy !== null}
                          className="mf-btn-primary inline-flex w-full items-center justify-center gap-2 py-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/50 disabled:opacity-60"
                        >
                          {sellerBusy === "register" ? (
                            <>
                              <Loader2
                                className="size-3.5 motion-safe:animate-spin"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span>Verifying GSTIN &amp; Registering…</span>
                            </>
                          ) : (
                            <>
                              <UserPlus className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>Register New NCR Factory</span>
                            </>
                          )}
                        </button>
                      </InspectorTooltip>
                    </form>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Subtle Bottom Role 3 Link: Owner Admin Console */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#CFCAC0] bg-[#F5F3EE] px-5 py-3.5 text-xs text-[#74716B]">
            <span>Platform owner or telemetry auditor?</span>
            <InspectorTooltip
              title="Owner Admin Console"
              description="Navigate to the restricted Role 3 administrator login page for telemetry inspection, customer rosters, and verified JSON/CSV exports."
              meta="Role 3 of 3 · Protected Route /admin"
            >
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 font-semibold text-[#E0441A] transition-colors hover:text-[#C53611] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/45"
              >
                <Lock size={12} strokeWidth={1.75} aria-hidden="true" />
                <span>Owner Admin Console →</span>
              </Link>
            </InspectorTooltip>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
