"use client";

import { motion } from "framer-motion";
import { Lock, LockOpen } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ScrollProgressBar } from "@/components/MotionPrimitives";
import { isAdminAuthenticated } from "@/lib/admin";
import { getStoredUser, type AuthUser } from "@/lib/auth";
import { resetScrollForRoute, startScroll } from "@/lib/scroll-engine";
import { trackEvent } from "@/lib/telemetry";

const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/procurement", label: "B2B RFQ Match" },
  { href: "/dispatch", label: "NCR Dispatch" },
  { href: "/experiments", label: "A/B Lab" },
  { href: "/analytics", label: "Benchmarks" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [istClock, setIstClock] = useState("");

  // Start the shared Lenis + single rAF scroll loop once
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

  // Live Delhi NCR (IST) telemetry clock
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
    <div className="min-h-screen flex flex-col bg-[#05070C] text-[#F8FAFC]">
      <ScrollProgressBar />

      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#05070C]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-4 px-4 sm:px-8">
          <div className="flex items-center gap-7">
            <Link href="/" className="group flex items-center gap-2.5 py-3.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#0F172A] shadow-xs transition-transform duration-200 group-hover:scale-105 group-hover:border-[#3B82F6]/60">
                <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <circle cx="5" cy="10" r="2.3" fill="#60A5FA" />
                  <circle cx="15" cy="5.5" r="2.1" fill="#34D399" />
                  <circle cx="15" cy="14.5" r="2.1" fill="#F59E0B" />
                  <path
                    d="M7.2 9.2L12.8 6.4M7.2 10.8L12.8 13.6"
                    stroke="#F8FAFC"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <div className="flex items-baseline gap-2.5">
                <span className="font-display text-[17px] font-semibold tracking-tight text-white">
                  MarketFlow
                </span>
                <span className="hidden lg:inline-flex items-center gap-1.5 font-mono text-[10.5px] text-[#94A3B8]">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Delhi NCR {istClock ? `· ${istClock}` : ""}
                </span>
              </div>
            </Link>

            <nav className="flex items-center gap-1 overflow-x-auto">
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`relative whitespace-nowrap px-3.5 py-4 text-[13px] font-medium transition-colors ${
                      active ? "text-white" : "text-[#94A3B8] hover:text-white"
                    }`}
                  >
                    {item.label}
                    {active ? (
                      <motion.span
                        layoutId="mf-nav-indicator"
                        transition={{ type: "spring", stiffness: 420, damping: 34 }}
                        className="absolute inset-x-2.5 bottom-0 h-[2px] rounded-full bg-[#3B82F6]"
                      />
                    ) : null}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 py-2">
            <Link
              href="/admin"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                pathname.startsWith("/admin")
                  ? "border-[#3B82F6] bg-[#2563EB]/20 text-white"
                  : isAdmin
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                  : "border-white/12 bg-white/[0.03] text-[#94A3B8] hover:border-white/25 hover:text-white"
              }`}
              title="Platform Owner Admin Console"
            >
              {isAdmin ? <LockOpen className="size-3.5" /> : <Lock className="size-3.5" />}
              <span>{isAdmin ? "Admin Unlocked" : "Admin"}</span>
            </Link>

            <Link
              href="/auth"
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                pathname.startsWith("/auth")
                  ? "bg-[#2563EB] text-white"
                  : user
                  ? "border border-white/15 bg-white/[0.06] text-white hover:bg-white/12"
                  : "bg-[#F8FAFC] text-[#05070C] hover:bg-[#3B82F6] hover:text-white"
              }`}
            >
              {user ? user.full_name || user.email.split("@")[0] : "Sign In"}
            </Link>
          </div>
        </div>
      </header>

      {/* No transform wrapper on main so sticky pinned stages work natively at 120fps */}
      <main
        className={
          isLanding
            ? "w-full flex-1"
            : "mx-auto w-full max-w-[1380px] flex-1 px-4 py-8 sm:px-8"
        }
      >
        {children}
      </main>

      {!isLanding ? (
        <footer className="border-t border-white/[0.08] bg-[#05070C] py-5 text-xs text-[#64748B]">
          <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-3 px-4 sm:px-8">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-display font-semibold text-white">MarketFlow NCR</span>
              <span>·</span>
              <span>Delhi NCR Industrial Procurement &amp; Dispatch Allocation Platform</span>
            </div>
            <div className="flex items-center gap-4 font-mono text-[11px]">
              <span>Synthetic NCR catalog &amp; calibrated Haversine corridor ETAs</span>
              <Link href="/backend-test" className="text-[#60A5FA] hover:underline">
                API Status
              </Link>
            </div>
          </div>
        </footer>
      ) : null}
    </div>
  );
}
