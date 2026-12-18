"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ScrollProgressBar } from "@/components/MotionPrimitives";
import { isAdminAuthenticated } from "@/lib/admin";
import { getStoredUser, type AuthUser } from "@/lib/auth";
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
    trackEvent("page_view", pathname);
  }, [pathname]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FB] text-[#0B1120]">
      <ScrollProgressBar />
      <header className="sticky top-0 z-40 border-b border-[#E3E8EF] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1340px] flex-wrap items-center justify-between gap-4 px-4 sm:px-8">
          <div className="flex items-center gap-6">
            <Link href="/" className="group flex items-center gap-2.5 py-3.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B1120] text-white shadow-xs transition-transform duration-200 group-hover:scale-105">
                <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <circle cx="5" cy="10" r="2.3" fill="#60A5FA" />
                  <circle cx="15" cy="5.5" r="2.1" fill="#34D399" />
                  <circle cx="15" cy="14.5" r="2.1" fill="#FB923C" />
                  <path
                    d="M7.2 9.2L12.8 6.4M7.2 10.8L12.8 13.6"
                    stroke="#F8FAFC"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-[16px] font-bold tracking-tight text-[#0B1120]">
                  MarketFlow
                </span>
                <span className="hidden md:inline-flex items-center gap-1 rounded-full bg-[#F1F5F9] px-2 py-0.5 font-mono text-[10px] font-medium text-[#475569]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" />
                  Delhi NCR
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
                    className={`relative whitespace-nowrap px-3 py-4 text-[13px] font-medium transition-colors ${
                      active
                        ? "text-[#0B1120]"
                        : "text-[#64748B] hover:text-[#0B1120]"
                    }`}
                  >
                    {item.label}
                    {active ? (
                      <motion.span
                        layoutId="mf-nav-indicator"
                        transition={{ type: "spring", stiffness: 420, damping: 34 }}
                        className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-[#2563EB]"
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
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                pathname.startsWith("/admin")
                  ? "border-[#0B1120] bg-[#0B1120] text-white"
                  : isAdmin
                  ? "border-[#059669]/35 bg-[#ECFDF5] text-[#059669] hover:bg-[#D1FAE5]"
                  : "border-[#E3E8EF] bg-white text-[#64748B] hover:border-[#CBD5E1] hover:text-[#0B1120]"
              }`}
              title="Platform Owner Admin Console"
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
              <span>{isAdmin ? "Admin Unlocked" : "Admin"}</span>
            </Link>

            <Link
              href="/auth"
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                pathname.startsWith("/auth")
                  ? "bg-[#2563EB] text-white shadow-xs"
                  : user
                  ? "border border-[#CBD5E1] bg-white text-[#0B1120] hover:bg-[#F1F5F9]"
                  : "mf-btn-primary"
              }`}
            >
              {user ? user.full_name || user.email.split("@")[0] : "Sign In"}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1340px] flex-1 px-4 py-8 sm:px-8">
        <motion.div
          key={pathname}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        >
          {children}
        </motion.div>
      </main>

      <footer className="border-t border-[#E3E8EF] bg-white py-5 text-xs text-[#64748B]">
        <div className="mx-auto flex max-w-[1340px] flex-wrap items-center justify-between gap-3 px-4 sm:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-[#0B1120]">MarketFlow NCR</span>
            <span>·</span>
            <span>
              Delhi NCR Industrial Procurement &amp; Dispatch Allocation Platform
            </span>
          </div>
          <div className="flex items-center gap-4 font-mono text-[11px]">
            <span>Data note: Synthetic NCR industrial catalog &amp; calibrated Haversine corridor ETAs</span>
            <Link href="/backend-test" className="text-[#2563EB] hover:underline">
              API Status
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
