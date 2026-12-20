"use client";

import {
  ArrowRight,
  BarChart3,
  FlaskConical,
  MapPin,
  PackageCheck,
  Store,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { InspectorTooltip } from "@/components/InspectorTooltip";
import {
  clearDispatchHandoff,
  clearProcurementHandoff,
  getDispatchHandoff,
  getProcurementHandoff,
  type DispatchHandoff,
  type ProcurementHandoff,
} from "@/lib/workflow";

const STAGES = [
  {
    step: "01",
    href: "/procurement",
    label: "Buyer RFQ",
    icon: PackageCheck,
    tip: "Qualify English, Hindi, or Hinglish buyer demand, review masked NCR matches, and open an on-platform Deal Room.",
  },
  {
    step: "02",
    href: "/seller",
    label: "Seller Quote & Escrow",
    icon: Store,
    tip: "List live Delhi NCR industrial SKUs, answer masked buyer RFQs with binding quotes, and advance Escrow-locked orders.",
  },
  {
    step: "03",
    href: "/dispatch",
    label: "3D NCR Dispatch",
    icon: MapPin,
    tip: "Simulate live vehicle pickup routing across Delhi NCR's 6 hubs for your verified order and compare Greedy vs. Kuhn-Munkres batching.",
  },
  {
    step: "04",
    href: "/experiments",
    label: "Paired A/B Lab",
    icon: FlaskConical,
    tip: "Stress-test your active dispatch scenario across 5 identical random seeds and verify all 25 multilingual NLU edge cases.",
  },
  {
    step: "05",
    href: "/analytics",
    label: "Live Benchmarks",
    icon: BarChart3,
    tip: "Inspect aggregate marketplace latency, Recall@5, completion rates, and p95 wait trends across every run.",
  },
];

export function ConnectedJourneyBar() {
  const pathname = usePathname();
  const [order, setOrder] = useState<ProcurementHandoff | null>(null);
  const [dispatchCtx, setDispatchCtx] = useState<DispatchHandoff | null>(null);

  useEffect(() => {
    const sync = () => {
      setOrder(getProcurementHandoff());
      setDispatchCtx(getDispatchHandoff());
    };
    sync();
    window.addEventListener("marketflow-workflow-changed", sync);
    return () => window.removeEventListener("marketflow-workflow-changed", sync);
  }, [pathname]);

  const showBar = ["/procurement", "/seller", "/dispatch", "/experiments", "/analytics"].some(
    (p) => pathname.startsWith(p)
  );
  if (!showBar) return null;

  return (
    <div className="border-b border-[#CFCAC0] bg-[#E2DED5]/75">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-8">
        <div className="flex flex-wrap items-center gap-1.5 overflow-x-auto">
          {STAGES.map((st, idx) => {
            const Icon = st.icon;
            const active = pathname.startsWith(st.href);
            return (
              <div key={st.href} className="flex items-center gap-1.5">
                <InspectorTooltip
                  title={`Stage ${st.step} · ${st.label}`}
                  description={st.tip}
                  meta={`Route: ${st.href}`}
                  preferredSide="bottom"
                >
                  <Link
                    href={st.href}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] font-semibold transition ${
                      active
                        ? "border-[#141413] bg-[#141413] text-[#F5F3EE]"
                        : "border-[#CFCAC0] bg-[#F5F3EE] text-[#4A4945] hover:border-[#141413] hover:text-[#141413]"
                    }`}
                  >
                    <Icon className="size-3" />
                    <span className={active ? "text-[#E0441A]" : "text-[#74716B]"}>{st.step}</span>
                    <span>{st.label}</span>
                  </Link>
                </InspectorTooltip>
                {idx < STAGES.length - 1 ? (
                  <ArrowRight className="size-3 shrink-0 text-[#A9A396]" aria-hidden="true" />
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Live Cross-Page Handoff Pill */}
        {order ? (
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E0441A]/35 bg-[#F5F3EE] px-3 py-1 font-mono text-[10.5px] text-[#141413]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#E0441A]" />
            <span className="truncate max-w-[300px]">
              Active Order: <strong>{order.supplierName}</strong> ({order.city} · {order.zoneId})
            </span>
            {!pathname.startsWith("/dispatch") ? (
              <Link
                href="/dispatch"
                className="font-semibold text-[#E0441A] hover:underline"
              >
                Dispatch →
              </Link>
            ) : null}
            <button
              type="button"
              onClick={clearProcurementHandoff}
              aria-label="Clear active order handoff"
              className="rounded-sm text-[#74716B] transition-colors hover:text-[#141413] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          </div>
        ) : dispatchCtx ? (
          <div className="inline-flex items-center gap-2 rounded-full border border-[#166534]/35 bg-[#F5F3EE] px-3 py-1 font-mono text-[10.5px] text-[#141413]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#166534]" />
            <span className="truncate max-w-[300px]">
              Last Sim: <strong>{dispatchCtx.scenarioName}</strong> (Seed #{dispatchCtx.seed})
            </span>
            {!pathname.startsWith("/experiments") ? (
              <Link href="/experiments" className="font-semibold text-[#166534] hover:underline">
                A/B Test →
              </Link>
            ) : null}
            <button
              type="button"
              onClick={clearDispatchHandoff}
              aria-label="Clear last simulation handoff"
              className="rounded-sm text-[#74716B] transition-colors hover:text-[#141413] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
