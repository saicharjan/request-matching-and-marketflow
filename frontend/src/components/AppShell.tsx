"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { getStoredUser, type AuthUser } from "@/lib/auth";
import { trackEvent } from "@/lib/telemetry";

const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/procurement", label: "Procurement" },
  { href: "/dispatch", label: "Dispatch Sim" },
  { href: "/experiments", label: "Experiments" },
  { href: "/analytics", label: "Analytics & Data" },
  { href: "/backend-test", label: "Health" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    const sync = () => setUser(getStoredUser());
    sync();
    window.addEventListener("marketflow-auth-changed", sync);
    return () => window.removeEventListener("marketflow-auth-changed", sync);
  }, []);

  useEffect(() => {
    trackEvent("page_view", pathname);
  }, [pathname]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F5F0] text-[#121316]">
      <header className="sticky top-0 z-40 border-b border-[#DFDCD2] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-4 sm:px-8">
          <Link href="/" className="flex items-center gap-3 py-3">
            <svg
              width="28"
              height="28"
              viewBox="0 0 28 28"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect width="28" height="28" rx="6" fill="#121316" />
              <circle cx="9.5" cy="14" r="3" fill="#F6F5F0" />
              <circle cx="18.5" cy="10" r="2.5" fill="#93C5FD" />
              <circle cx="18.5" cy="18" r="2.5" fill="#6EE7B7" />
              <path
                d="M12.5 13L16 10.8M12.5 15L16 17.2"
                stroke="#F6F5F0"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
            <div className="flex items-baseline gap-2.5">
              <span className="text-[15px] font-semibold tracking-tight text-[#121316]">
                MarketFlow
              </span>
              <span className="hidden sm:inline font-mono text-[11px] text-[#868B94]">
                Workbench v0.2
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-1 overflow-x-auto">
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`whitespace-nowrap border-b-2 px-3 py-4 text-[13px] font-medium transition-colors ${
                    active
                      ? "border-[#121316] text-[#121316]"
                      : "border-transparent text-[#5C6068] hover:text-[#121316]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href="/auth"
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                pathname.startsWith("/auth")
                  ? "border-[#121316] bg-[#121316] text-white"
                  : "border-[#C9C4B8] bg-white text-[#121316] hover:bg-[#EFECE4]"
              }`}
            >
              {user ? user.email.split("@")[0] : "Sign In / Sign Up"}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-8 sm:px-8 mf-fade-up">
        {children}
      </main>

      <footer className="border-t border-[#DFDCD2] bg-[#EFECE4]/60 py-4 text-xs text-[#5C6068]">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-2 px-4 sm:px-8">
          <span>
            MarketFlow — Independent Marketplace Architecture (Synthetic Suppliers &amp; Simulated City Dispatch)
          </span>
          <span className="font-mono text-[11px] text-[#868B94]">
            Procurement • Discrete-Event Dispatch • Paired A/B Lab
          </span>
        </div>
      </footer>
    </div>
  );
}
