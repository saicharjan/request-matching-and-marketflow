"use client";

import { ArrowUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { MagneticButton } from "@/components/MagneticButton";
import { fitText, scrollToTarget } from "@/lib/scroll-engine";

export function ClosingManifestBand() {
  const wordmarkRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!wordmarkRef.current) return;
    return fitText(wordmarkRef.current);
  }, []);

  return (
    <section
      aria-label="MarketFlow closing manifest"
      className="relative overflow-hidden border-t border-[#2B2B28] bg-[#141413] text-[#EBE8E1]"
    >
      <div className="mx-auto max-w-[1400px] px-4 pt-20 pb-8 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-end">
          <div className="space-y-5 lg:col-span-7">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#E0441A]">
              Live Delhi NCR Platform
            </p>
            <h2 className="font-display text-[clamp(34px,5vw,62px)] font-bold leading-[0.98] text-[#EBE8E1]">
              Every weight, seed, and corridor is live to inspect.
            </h2>
            <p className="max-w-[54ch] text-[15.5px] leading-relaxed text-[#A9A396]">
              Submit a Hinglish RFQ, slide the 7 supplier weights, run a 5-seed paired dispatch
              experiment, or open the RBAC-protected owner telemetry console.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <MagneticButton href="/procurement" variant="light">
                Try B2B RFQ Matcher
              </MagneticButton>
              <Link
                href="/dispatch"
                className="rounded-full border border-[#EBE8E1]/30 px-5 py-3 text-sm font-semibold text-[#EBE8E1] transition hover:border-[#E0441A] hover:bg-[#E0441A] hover:text-white"
              >
                Open 3D NCR Dispatch
              </Link>
              <Link
                href="/experiments"
                className="px-3 py-3 font-mono text-xs uppercase tracking-wider text-[#A9A396] transition hover:text-[#EBE8E1]"
              >
                A/B Lab →
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 text-sm lg:col-span-5 lg:justify-items-end">
            <div className="space-y-2.5">
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#74716B]">
                Modules
              </div>
              <ul className="space-y-2 text-[#CFCAC0]">
                <li>
                  <Link href="/procurement" className="hover:text-[#E0441A] transition">
                    B2B RFQ Match
                  </Link>
                </li>
                <li>
                  <Link href="/dispatch" className="hover:text-[#E0441A] transition">
                    3D NCR Dispatch
                  </Link>
                </li>
                <li>
                  <Link href="/experiments" className="hover:text-[#E0441A] transition">
                    Paired-Seed A/B Lab
                  </Link>
                </li>
                <li>
                  <Link href="/analytics" className="hover:text-[#E0441A] transition">
                    Public Benchmarks
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#74716B]">
                Platform
              </div>
              <ul className="space-y-2 text-[#CFCAC0]">
                <li>
                  <Link href="/auth" className="hover:text-[#E0441A] transition">
                    Customer Account
                  </Link>
                </li>
                <li>
                  <Link href="/admin" className="hover:text-[#E0441A] transition">
                    Owner Admin Console
                  </Link>
                </li>
                <li>
                  <Link href="/backend-test" className="hover:text-[#E0441A] transition">
                    Live API Status
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => scrollToTarget(0)}
                    className="inline-flex items-center gap-1 text-[#E0441A] hover:text-[#EBE8E1] transition"
                  >
                    Back to top <ArrowUp className="size-3.5" />
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Edge-to-edge dynamically measured architectural wordmark */}
        <div className="mt-16 overflow-hidden border-t border-white/12 pt-6 select-none">
          <span
            ref={wordmarkRef}
            className="font-display inline-block whitespace-nowrap font-bold leading-[0.84] tracking-[-0.05em] text-[#EBE8E1]"
          >
            MARKETFLOW
          </span>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] text-[#74716B]">
          <span>MARKETFLOW NCR · NEXT.JS 16 · FASTAPI · MAPLIBRE 3D · SUPABASE</span>
          <span>SYNTHETIC DELHI NCR CATALOG &amp; CALIBRATED HAVERSINE CORRIDOR ETAS</span>
        </div>
      </div>
    </section>
  );
}
