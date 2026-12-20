"use client";

import { motion } from "framer-motion";
import { Info, Lock, LockOpen, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ConnectedJourneyBar } from "@/components/ConnectedJourneyBar";
import {
  HoverGuideProvider,
  InspectorTooltip,
  useHoverGuide,
} from "@/components/InspectorTooltip";
import { ScrollProgressBar } from "@/components/MotionPrimitives";
import { isAdminAuthenticated } from "@/lib/admin";
import { getStoredUser, type AuthUser } from "@/lib/auth";
import { resetScrollForRoute, startScroll } from "@/lib/scroll-engine";
import { trackEvent } from "@/lib/telemetry";

const NAV_ITEMS = [
  {
    href: "/",
    label: "Overview",
    tipTitle: "Platform Overview & 3D Maquette",
    tipDesc:
      "Explore the sunlit Delhi NCR freight hero, interactive 3D architectural maquette, draggable bipartite solver, and live satellite map.",
    tipMeta: "Route: /",
  },
  {
    href: "/procurement",
    label: "B2B RFQ Match",
    tipTitle: "Module 1 · B2B Buyer & Supplier Intelligence",
    tipDesc:
      "Test English, Hindi & Hinglish industrial RFQs with multi-turn clarification, hard MOQ/NCR eligibility gates, and 7 tunable ranking weights.",
    tipMeta: "POST /api/v1/procurement/match",
  },
  {
    href: "/seller",
    label: "Seller Hub",
    tipTitle: "Seller Hub · Live Listings & Quote Inbox",
    tipDesc:
      "List Delhi NCR industrial SKUs, toggle live inventory, respond to masked buyer RFQs with binding quotes, and manage Escrow-locked orders.",
    tipMeta: "Two-Sided Supply Portal",
  },
  {
    href: "/dispatch",
    label: "NCR Dispatch",
    tipTitle: "Module 2 · Real-Time 3D NCR Dispatch Simulator",
    tipDesc:
      "Run 60-minute discrete-event fleet simulations across 6 Delhi NCR hubs comparing Greedy Nearest vs. 8-second Kuhn-Munkres batching.",
    tipMeta: "POST /api/v1/simulator/run",
  },
  {
    href: "/experiments",
    label: "A/B Lab",
    tipTitle: "Paired-Seed Experiment Lab & 25-Case Suite",
    tipDesc:
      "Compare Greedy and Batched matching on identical random arrival seeds and execute the 25-profile adversarial multilingual NLU suite.",
    tipMeta: "POST /api/v1/simulator/compare",
  },
  {
    href: "/analytics",
    label: "Benchmarks",
    tipTitle: "Public Aggregate Performance Benchmarks",
    tipDesc:
      "Inspect city-wide extraction accuracy, Recall@5, and dispatch wait metrics. Raw customer PII and exports are strictly hidden here.",
    tipMeta: "Public Read-Only Telemetry",
  },
];

function ShellInner({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { enabled: guideOn, toggle: toggleGuide } = useHoverGuide();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [istClock, setIstClock] = useState("");

  useEffect(() => {
    return startScroll();
  }, []);

  useEffect(() => {
    const syncAuth = () => setUser(getStoredUser());
    const syncAdmin = () => setIsAdmin(isAdminAuthenticated());
    syncAuth();
    syncAdmin();
    window.addEventListener("marketflow-auth-changed", syncAuth);
    window.addEventListener("marketflow-admin-changed", syncAdmin);
    return () => {
      window.removeEventListener("marketflow-auth-changed", syncAuth);
      window.removeEventListener("marketflow-admin-changed", syncAdmin);
    };
  }, []);

  useEffect(() => {
    const updateClock = () => {
      const t = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date());
      setIstClock(`${t} IST`);
    };
    updateClock();
    const id = window.setInterval(updateClock, 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    resetScrollForRoute();
    trackEvent("page_view", pathname);
  }, [pathname]);

  const isLanding = pathname === "/";

  return (
    <div className="min-h-screen flex flex-col bg-[#EBE8E1] text-[#141413]">
      <ScrollProgressBar />

      <header className="sticky top-0 z-40 border-b border-[#CFCAC0] bg-[#EBE8E1]/94 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 sm:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-7">
            <InspectorTooltip
              title="MarketFlow NCR Home"
              description="Return to the flagship overview featuring the 3D Delhi NCR maquette, draggable solver, and live satellite corridor map."
              meta="Delhi NCR · Live Platform"
              preferredSide="bottom"
            >
              <Link href="/" className="group flex shrink-0 items-center gap-2.5 py-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-[3px] bg-[#141413] text-[#EBE8E1] transition-colors duration-200 group-hover:bg-[#E0441A]">
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <rect x="2" y="2" width="4" height="4" fill="currentColor" />
                    <rect
                      x="10"
                      y="2"
                      width="4"
                      height="4"
                      fill="#E0441A"
                      className="group-hover:fill-white transition-colors"
                    />
                    <rect x="2" y="10" width="4" height="4" fill="currentColor" />
                    <path d="M6 4H10M4 6V10M6 12L12 6" stroke="currentColor" strokeWidth="1.4" />
                  </svg>
                </span>
                <div className="flex items-baseline gap-2.5">
                  <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-[#141413]">
                    MARKETFLOW
                  </span>
                  <span className="hidden lg:inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#74716B]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#166534]" />
                    NCR {istClock ? `· ${istClock}` : ""}
                  </span>
                </div>
              </Link>
            </InspectorTooltip>

            <nav className="hidden min-w-0 items-center gap-1 overflow-x-auto md:flex">
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <InspectorTooltip
                    key={item.href}
                    title={item.tipTitle}
                    description={item.tipDesc}
                    meta={item.tipMeta}
                    preferredSide="bottom"
                  >
                    <Link
                      href={item.href}
                      className={`relative whitespace-nowrap px-3.5 py-3.5 text-[13px] font-medium transition-colors ${
                        active ? "text-[#141413]" : "text-[#74716B] hover:text-[#141413]"
                      }`}
                    >
                      {item.label}
                      {active ? (
                        <motion.span
                          layoutId="mf-nav-indicator"
                          transition={{ type: "spring", stiffness: 420, damping: 34 }}
                          className="absolute inset-x-2.5 bottom-0 h-[2px] bg-[#E0441A]"
                        />
                      ) : null}
                    </Link>
                  </InspectorTooltip>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2 py-2">
            <button
              type="button"
              onClick={toggleGuide}
              title="Toggle hover explanations on buttons and controls"
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 font-mono text-[10.5px] font-medium transition ${
                guideOn
                  ? "border-[#E0441A]/45 bg-[#E0441A]/10 text-[#E0441A]"
                  : "border-[#CFCAC0] bg-[#F5F3EE] text-[#74716B] hover:text-[#141413]"
              }`}
            >
              <Info className="size-3" />
              <span>{guideOn ? "Hover Guide: ON" : "Hover Guide: OFF"}</span>
            </button>

            <InspectorTooltip
              title="Owner Admin Console (RBAC)"
              description="Restricted to the platform owner. Sign in with your Admin Key to view registered users, raw RFQ blocker logs, and download verified CSV/JSON exports."
              meta="HMAC-SHA256 Bearer Auth"
              preferredSide="bottom"
            >
              <Link
                href="/admin"
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[11px] font-medium transition ${
                  pathname.startsWith("/admin")
                    ? "border-[#141413] bg-[#141413] text-[#EBE8E1]"
                    : isAdmin
                    ? "border-[#166534]/40 bg-[#166534]/10 text-[#166534] hover:bg-[#166534]/15"
                    : "border-[#A9A396] bg-[#F5F3EE] text-[#4A4945] hover:border-[#141413] hover:text-[#141413]"
                }`}
              >
                {isAdmin ? <LockOpen className="size-3.5" /> : <Lock className="size-3.5" />}
                <span>{isAdmin ? "Admin Open" : "Admin"}</span>
              </Link>
            </InspectorTooltip>

            <InspectorTooltip
              title={user ? `Signed in as ${user.email}` : "Buyer & Tester Account"}
              description={
                user
                  ? "View your active Supabase account session or sign out."
                  : "Create a free buyer account or sign in via Supabase Auth so your RFQs and feedback are saved."
              }
              meta="Supabase Auth · /auth"
              preferredSide="bottom"
            >
              <Link
                href="/auth"
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  pathname.startsWith("/auth")
                    ? "bg-[#E0441A] text-white"
                    : user
                    ? "border border-[#141413] bg-[#F5F3EE] text-[#141413] hover:bg-[#141413] hover:text-[#F5F3EE]"
                    : "bg-[#141413] text-[#F5F3EE] hover:bg-[#E0441A] hover:text-white"
                }`}
              >
                {user ? user.full_name || user.email.split("@")[0] : "Sign In"}
              </Link>
            </InspectorTooltip>
          </div>
        </div>

        {/* Mobile Secondary Nav Bar */}
        <nav className="flex w-full items-center gap-1 overflow-x-auto border-t border-[#CFCAC0]/80 px-3 md:hidden">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={`mob-${item.href}`}
                href={item.href}
                className={`relative whitespace-nowrap px-3 py-2.5 text-xs font-medium transition-colors ${
                  active ? "text-[#141413]" : "text-[#74716B]"
                }`}
              >
                {item.label}
                {active ? (
                  <span className="absolute inset-x-2 bottom-0 h-[2px] bg-[#E0441A]" />
                ) : null}
              </Link>
            );
          })}
        </nav>
      </header>

      <ConnectedJourneyBar />

      <main
        className={
          isLanding
            ? "w-full flex-1"
            : "mx-auto w-full max-w-[1400px] flex-1 px-4 py-8 sm:px-8"
        }
      >
        {children}
      </main>

      {!isLanding ? (
        <footer className="border-t border-[#CFCAC0] bg-[#E2DED5] py-5 text-xs text-[#4A4945]">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 sm:px-8">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-display font-bold text-[#141413]">MARKETFLOW NCR</span>
              <span>·</span>
              <span>Delhi NCR Industrial Procurement &amp; Dispatch Allocation Platform</span>
            </div>
            <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
              <InspectorTooltip
                title="Active OWASP Cybersecurity Hardening"
                description="Protected with strict Content-Security-Policy, HSTS, X-Frame-Options DENY, 64 KB payload guard, sliding-window 429 rate limiting, and HMAC-SHA256 Admin RBAC."
                meta="Click to inspect live security status"
              >
                <Link
                  href="/backend-test"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#166534]/35 bg-[#166534]/10 px-2.5 py-0.5 font-semibold text-[#166534] transition hover:bg-[#166534] hover:text-white"
                >
                  <ShieldCheck className="size-3" />
                  <span>CSP · HSTS · Rate-Limited</span>
                </Link>
              </InspectorTooltip>
              <span>Synthetic NCR catalog &amp; calibrated Haversine corridor ETAs</span>
              <InspectorTooltip
                title="Live FastAPI Diagnostics"
                description="Ping the serverless Python FastAPI backend live and verify response latency, active runtime version, and security controls."
                meta="GET /health"
              >
                <Link href="/backend-test" className="font-semibold text-[#E0441A] hover:underline">
                  API &amp; Security Status
                </Link>
              </InspectorTooltip>
            </div>
          </div>
        </footer>
      ) : null}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <HoverGuideProvider>
      <ShellInner>{children}</ShellInner>
    </HoverGuideProvider>
  );
}
