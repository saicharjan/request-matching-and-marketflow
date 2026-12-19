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

      <header className="sticky top-0 z-40 border-b border-[#CFCAC0] bg-[#EBE8E1]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 sm:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-7">
            <Link href="/" className="group flex shrink-0 items-center gap-2.5 py-3">
              {/* Crisp Swiss Industrial Registration Mark */}
              <span className="flex h-7 w-7 items-center justify-center rounded-[3px] bg-[#141413] text-[#EBE8E1] transition-colors duration-200 group-hover:bg-[#E0441A]">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <rect x="2" y="2" width="4" height="4" fill="currentColor" />
                  <rect x="10" y="2" width="4" height="4" fill="#E0441A" className="group-hover:fill-white transition-colors" />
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

            <nav className="hidden min-w-0 items-center gap-1 overflow-x-auto md:flex">
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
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
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2 py-2">
            <Link
              href="/admin"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[11px] font-medium transition ${
                pathname.startsWith("/admin")
                  ? "border-[#141413] bg-[#141413] text-[#EBE8E1]"
                  : isAdmin
                  ? "border-[#166534]/40 bg-[#166534]/10 text-[#166534] hover:bg-[#166534]/15"
                  : "border-[#A9A396] bg-[#F5F3EE] text-[#4A4945] hover:border-[#141413] hover:text-[#141413]"
              }`}
              title="Platform Owner Admin Console"
            >
              {isAdmin ? <LockOpen className="size-3.5" /> : <Lock className="size-3.5" />}
              <span>{isAdmin ? "Admin Open" : "Admin"}</span>
            </Link>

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
          </div>
        </div>

        {/* Mobile Secondary Nav Bar (clean horizontal scroll inside 100vw, never overflows body) */}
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
            <div className="flex items-center gap-4 font-mono text-[11px]">
              <span>Synthetic NCR catalog &amp; calibrated Haversine corridor ETAs</span>
              <Link href="/backend-test" className="font-semibold text-[#E0441A] hover:underline">
                API Status
              </Link>
            </div>
          </div>
        </footer>
      ) : null}
    </div>
  );
}
