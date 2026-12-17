import Link from "next/link";

const ENGINE_SPEC = [
  {
    attribute: "Module",
    m1: "01 · Buyer & Supplier Intelligence",
    m2: "02 · Real-Time Dispatch Simulator",
  },
  {
    attribute: "Time Horizon",
    m1: "Asynchronous (hours to quote)",
    m2: "Synchronous (seconds to offer)",
  },
  {
    attribute: "Demand Parsing",
    m1: "EN / Hindi / Hinglish + unit normalization + fuzzy typo fallback",
    m2: "Poisson arrival streams across 6 synthetic zones (Meridian Metro)",
  },
  {
    attribute: "Eligibility Gate",
    m1: "MOQ, capacity, specs, serviceable city, non-unknown stock",
    m2: "Available status, vehicle class, max wait, rejection exclusion",
  },
  {
    attribute: "Optimization",
    m1: "7-factor configurable scoring (response decoupled from reliability)",
    m2: "Greedy Nearest vs. Batched Kuhn-Munkres Bipartite Solver",
  },
  {
    attribute: "Primary Route",
    m1: "/procurement",
    m2: "/dispatch",
  },
];

const CORE_QUESTIONS = [
  {
    num: "01",
    q: "Why might the nearest driver not be the best driver?",
    a: "Greedily assigning the closest partner to request R1 can force R2 into a cross-zone pickup, inflating collective waiting time and triggering cancellations.",
  },
  {
    num: "02",
    q: "Why separate response probability from supplier reliability?",
    a: "A trader can reply to 95% of RFQs quickly yet fail fulfilment, while a specialized manufacturer replies slower but delivers reliably.",
  },
  {
    num: "03",
    q: "Why measure p90/p95 by zone instead of city-wide averages?",
    a: "An allocation policy can improve city-wide mean ETA while quietly starving peripheral or spiked zones like Central or Airport.",
  },
  {
    num: "04",
    q: "When does batching hurt instead of help?",
    a: "When arrival rate is low and supply is abundant, holding requests for a batch window adds matching latency without improving assignment geometry.",
  },
];

export default function OverviewPage() {
  return (
    <div className="space-y-10">
      {/* Editorial Hero + Dual-Engine Spec Sheet */}
      <section className="grid gap-8 lg:grid-cols-12 lg:items-start">
        <div className="space-y-5 lg:col-span-6">
          <div className="inline-flex items-center gap-2 border-b border-[#C9C4B8] pb-1 font-mono text-[11px] uppercase tracking-widest text-[#5C6068]">
            Marketplace Intelligence &amp; Matching Platform
          </div>
          <h1 className="font-serif text-4xl leading-[1.08] tracking-tight text-[#121316] sm:text-5xl">
            Understand demand, match constrained supply,{" "}
            <span className="italic text-[#5C6068]">measure every trade-off.</span>
          </h1>
          <p className="max-w-xl text-[15px] leading-relaxed text-[#5C6068]">
            MarketFlow pairs two intentionally separate matching engines inside one modular
            platform: asynchronous <strong className="font-semibold text-[#121316]">B2B supplier discovery</strong>{" "}
            and <strong className="font-semibold text-[#121316]">discrete-event urban dispatch</strong>,
            backed by paired-seed A/B experimentation and telemetry export.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/procurement"
              className="mf-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-[13px] font-medium"
            >
              Open Buyer Assistant
              <span aria-hidden="true">→</span>
            </Link>
            <Link
              href="/dispatch"
              className="mf-btn-secondary inline-flex items-center gap-2 px-4 py-2.5 text-[13px] font-medium"
            >
              Launch Dispatch Simulator
            </Link>
            <Link
              href="/experiments"
              className="px-3 py-2 text-[13px] font-medium text-[#5C6068] underline decoration-[#C9C4B8] underline-offset-4 transition-colors hover:text-[#121316]"
            >
              Run Paired A/B Lab →
            </Link>
          </div>
        </div>

        <div className="mf-panel overflow-hidden lg:col-span-6">
          <div className="flex items-center justify-between border-b border-[#DFDCD2] bg-[#FAF9F5] px-4 py-3">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#121316]">
              Platform Architecture Specification
            </span>
            <span className="font-mono text-[11px] text-[#868B94]">
              2 Decoupled Engines
            </span>
          </div>
          <div className="divide-y divide-[#ECEAE2] text-xs">
            {ENGINE_SPEC.map((row) => (
              <div
                key={row.attribute}
                className="grid grid-cols-12 gap-3 px-4 py-2.5 items-baseline"
              >
                <div className="col-span-3 font-mono text-[11px] text-[#868B94]">
                  {row.attribute}
                </div>
                <div className="col-span-4 text-[#121316]">{row.m1}</div>
                <div className="col-span-5 text-[#5C6068]">{row.m2}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Core Marketplace Questions */}
      <section className="space-y-4 border-t border-[#DFDCD2] pt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight text-[#121316]">
            Product &amp; Algorithmic Questions Answered
          </h2>
          <Link
            href="/analytics"
            className="font-mono text-xs text-[#1D4ED8] hover:underline"
          >
            Inspect live metrics &amp; telemetry export →
          </Link>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {CORE_QUESTIONS.map((item) => (
            <div key={item.num} className="mf-panel mf-panel-interactive flex flex-col justify-between p-5">
              <div>
                <div className="font-mono text-[11px] text-[#868B94]">{item.num}</div>
                <h3 className="mt-2 text-sm font-semibold leading-snug text-[#121316]">
                  {item.q}
                </h3>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[#5C6068]">{item.a}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
