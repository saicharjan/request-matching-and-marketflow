"use client";

import { ArrowUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { MagneticButton } from "@/components/MagneticButton";
import { WebGLMistCanvas } from "@/components/WebGLMistCanvas";
import { fitText, scrollToTarget } from "@/lib/scroll-engine";

export function ClosingShaderBand() {
  const wordmarkRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!wordmarkRef.current) return;
    return fitText(wordmarkRef.current);
  }, []);

  return (
    <section
      aria-label="Launch MarketFlow workbench"
      className="relative overflow-hidden border-t border-white/[0.08] bg-[#05070C]"
    >
      {/* Real WebGL2 drifting light mesh behind the closing stage */}
      <WebGLMistCanvas />
      <div aria-hidden="true" className="mf-grain pointer-events-none absolute inset-0 opacity-60" />

      <div className="relative z-10 mx-auto max-w-[1380px] px-4 pt-20 pb-8 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-end">
          <div className="space-y-5 lg:col-span-7">
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#93C5FD]">
              Ready to test live on Delhi NCR
            </p>
            <h2 className="font-display text-[clamp(34px,5vw,64px)] font-semibold leading-[0.98] text-white">
              Every weight, seed, and hub is live to inspect.
            </h2>
            <p className="max-w-[54ch] text-[15.5px] leading-relaxed text-[#CBD5E1]">
              Submit a Hinglish RFQ, slide the 7 supplier weights, run a 5-seed paired dispatch
              experiment, or sign in to the owner telemetry console.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <MagneticButton href="/procurement" variant="primary">
                Try B2B RFQ Matcher
              </MagneticButton>
              <MagneticButton href="/dispatch" variant="ghost">
                Run 3D NCR Dispatch
              </MagneticButton>
              <MagneticButton href="/experiments" variant="ghost">
                Open A/B Lab
              </MagneticButton>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6 text-sm lg:col-span-5 lg:justify-items-end">
            <div className="space-y-2.5">
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#94A3B8]">
                Modules
              </div>
              <ul className="space-y-2 text-[#CBD5E1]">
                <li>
                  <Link href="/procurement" className="hover:text-white transition">
                    B2B RFQ Match
                  </Link>
                </li>
                <li>
                  <Link href="/dispatch" className="hover:text-white transition">
                    3D NCR Dispatch
                  </Link>
                </li>
                <li>
                  <Link href="/experiments" className="hover:text-white transition">
                    Paired-Seed A/B Lab
                  </Link>
                </li>
                <li>
                  <Link href="/analytics" className="hover:text-white transition">
                    Public Benchmarks
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#94A3B8]">
                Platform
              </div>
              <ul className="space-y-2 text-[#CBD5E1]">
                <li>
                  <Link href="/auth" className="hover:text-white transition">
                    Customer Account
                  </Link>
                </li>
                <li>
                  <Link href="/admin" className="hover:text-white transition">
                    Owner Admin Console
                  </Link>
                </li>
                <li>
                  <Link href="/backend-test" className="hover:text-white transition">
                    Live API Status
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => scrollToTarget(0)}
                    className="inline-flex items-center gap-1 text-[#93C5FD] hover:text-white transition"
                  >
                    Back to top <ArrowUp className="size-3.5" />
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Edge-to-edge dynamically measured giant architectural wordmark */}
        <div className="mt-16 overflow-hidden border-t border-white/10 pt-6 select-none">
          <span
            ref={wordmarkRef}
            className="font-display inline-block whitespace-nowrap font-bold leading-[0.84] tracking-[-0.05em] text-white/90"
          >
            MARKETFLOW
          </span>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] text-[#94A3B8]">
          <span>MarketFlow NCR · Next.js 16 + FastAPI + MapLibre 3D + Three.js + Supabase</span>
          <span>Synthetic Delhi NCR industrial catalog &amp; calibrated Haversine corridor ETAs</span>
        </div>
      </div>
    </section>
  );
}
