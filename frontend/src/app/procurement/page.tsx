"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  MapPin,
  MessageSquare,
  Package,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  Truck,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { InspectorTooltip } from "@/components/InspectorTooltip";
import { TiltSurface } from "@/components/TiltSurface";
import { apiFetch } from "@/lib/api";
import { getStoredUser } from "@/lib/auth";
import { getVisitorId } from "@/lib/telemetry";
import type { CatalogSupplier, MatchResponse, SupplierMatch } from "@/lib/types";
import { mapCityToNcrZone, saveProcurementHandoff } from "@/lib/workflow";

const PRESET_PROMPTS = [
  {
    label: "500 kg Food-Grade PP · Noida",
    text: "Need 500 kg food-grade PP granules in Noida",
    tipTitle: "Baseline English RFQ",
    tipDesc:
      "Happy-path industrial query with explicit product, food-grade spec, quantity, and Noida hub to demonstrate full 3-stage extraction and 7-factor supplier ranking.",
    tipMeta: "Tests · Standard English Extraction",
  },
  {
    label: "Clarify NCR Hub",
    text: "Need 25 sheets 6061 2mm aluminum sheet",
    tipTitle: "Missing NCR Hub Clarification",
    tipDesc:
      "Intentionally omits delivery city so Engine 01 pauses before ranking and asks a targeted follow-up question instead of guessing a corridor.",
    tipMeta: "Tests · Multi-Turn Slot Clarification",
  },
  {
    label: "Hindi Buyer · नोएडा",
    text: "नोएडा में 400 किलो फूड ग्रेड पीपी ग्रैन्यूल चाहिए",
    tipTitle: "Devanagari Hindi NLU",
    tipDesc:
      "Extracts 400 kg quantity, food-grade PP specification, and Noida hub directly from native Hindi script without relying on English keywords.",
    tipMeta: "Tests · Hindi Script Parsing",
  },
  {
    label: "Hinglish + Typo · Gurgoan",
    text: "Need 500 pcs corugated boxes in Gurgoan urgent",
    tipTitle: "Typo & Hinglish Normalization",
    tipDesc:
      "Resolves misspelled 'corugated' and 'Gurgoan' into corrugated boxes for Gurugram while preserving urgent delivery intent.",
    tipMeta: "Tests · Fuzzy Spelling + Urgency",
  },
  {
    label: "1.5 Ton → Kg · Okhla",
    text: "Need 1.5 ton food-grade PP granules in Okhla",
    tipTitle: "Metric Tonne → Kg Conversion",
    tipDesc:
      "Normalizes '1.5 ton' into 1,500 kg before running supplier MOQ and production capacity gates across Okhla-serviceable manufacturers.",
    tipMeta: "Tests · Unit Normalization Gate",
  },
  {
    label: "Below MOQ (Blocker)",
    text: "Need 20 kg food-grade PP granules in Delhi",
    tipTitle: "Hard MOQ Eligibility Blocker",
    tipDesc:
      "Requests 20 kg—below every polymer manufacturer's minimum order quantity—triggering an explicit diagnostic blocker instead of returning unqualified suppliers.",
    tipMeta: "Tests · Hard MOQ Rejection",
  },
];

const WEIGHT_TOOLTIPS: Record<string, { title: string; description: string; meta: string }> = {
  product: {
    title: "Product & Spec Match Weight",
    description:
      "Controls how strongly exact grade, alloy, or spec alignment boosts a supplier in the final score.",
    meta: "Factor 1 of 7 · Spec Fidelity",
  },
  availability: {
    title: "Stock Availability Weight",
    description:
      "Prioritizes manufacturers with verified ready stock over limited or made-to-order inventory.",
    meta: "Factor 2 of 7 · Inventory Certainty",
  },
  price: {
    title: "Unit Price Competitiveness Weight",
    description:
      "Rewards lower per-unit INR quotes normalized against the other eligible NCR suppliers in this shortlist.",
    meta: "Factor 3 of 7 · Normalized Cost",
  },
  delivery: {
    title: "NCR Delivery Speed Weight",
    description:
      "Favors shorter dispatch lead times across Bawana, Okhla, Noida, Mayapuri, Gurugram, and Faridabad.",
    meta: "Factor 4 of 7 · Lead-Time Velocity",
  },
  response: {
    title: "Supplier Reply Probability Weight",
    description:
      "Weights historical quote responsiveness so fast-replying factories rank higher for urgent RFQs.",
    meta: "Factor 5 of 7 · Response Likelihood",
  },
  quality: {
    title: "Material Grade Quality Weight",
    description:
      "Emphasizes batch QA consistency and verified material certification scores across past NCR orders.",
    meta: "Factor 6 of 7 · QA Track Record",
  },
  reliability: {
    title: "Fulfilment Reliability Weight",
    description:
      "Weights on-time, in-full delivery completion history to penalize flaky traders on bulk orders.",
    meta: "Factor 7 of 7 · Fulfilment Trust",
  },
};

const FEEDBACK_TOOLTIPS: Record<
  "quoted" | "accepted" | "rejected",
  { title: string; description: string; meta: string }
> = {
  quoted: {
    title: "Request Supplier Quote",
    description:
      "Logs high-intent quote interest for this manufacturer in buyer telemetry and updates marketplace conversion metrics.",
    meta: "POST /api/v1/procurement/feedback · quoted",
  },
  accepted: {
    title: "Accept Ranked Match",
    description:
      "Confirms this supplier meets your RFQ requirements, recording positive match acceptance in procurement telemetry.",
    meta: "POST /api/v1/procurement/feedback · accepted",
  },
  rejected: {
    title: "Reject Ranked Match",
    description:
      "Flags this supplier as a poor fit for the current enquiry so offline analytics can calibrate future ranking weights.",
    meta: "POST /api/v1/procurement/feedback · rejected",
  },
};

const DEFAULT_WEIGHTS: Record<string, number> = {
  product: 0.15,
  availability: 0.25,
  price: 0.15,
  delivery: 0.15,
  response: 0.08,
  quality: 0.10,
  reliability: 0.12,
};

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

function stockBadgeClass(availability: string): string {
  const norm = availability.toLowerCase();
  if (norm.includes("in_stock") || norm === "available" || norm === "ready") {
    return "border-[#166534]/25 bg-[#166534]/10 text-[#166534]";
  }
  if (norm.includes("limited") || norm.includes("low") || norm.includes("made")) {
    return "border-[#B45309]/25 bg-[#B45309]/10 text-[#B45309]";
  }
  return "border-[#CFCAC0] bg-[#E2DED5] text-[#4A4945]";
}

export default function ProcurementPage() {
  const router = useRouter();
  const [input, setInput] = useState("Need 500 kg food-grade PP granules in Noida");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [turns, setTurns] = useState<string[]>([]);
  const [weights, setWeights] = useState<Record<string, number>>(DEFAULT_WEIGHTS);
  const [result, setResult] = useState<MatchResponse | null>(null);
  const [catalog, setCatalog] = useState<CatalogSupplier[]>([]);
  const [tab, setTab] = useState<"assistant" | "catalog">("assistant");
  const [expandedBreakdownId, setExpandedBreakdownId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedbackLog, setFeedbackLog] = useState<Record<string, string>>({});

  useEffect(() => {
    apiFetch<{ suppliers: CatalogSupplier[] }>("/api/v1/procurement/catalog")
      .then((res) => setCatalog(res.suppliers))
      .catch(() => {});
  }, []);

  async function runMatch(textOverride?: string, forceReset = false, customWeights = weights) {
    const query = (textOverride ?? input).trim();
    if (!query) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<MatchResponse>("/api/v1/procurement/match", {
        method: "POST",
        body: JSON.stringify({
          text: query,
          session_id: forceReset ? null : sessionId,
          session_token: forceReset ? null : sessionToken,
          reset_session: forceReset,
          visitor_id: getVisitorId(),
          user_email: getStoredUser()?.email ?? null,
          weights: customWeights,
        }),
      });
      setSessionId(data.session_id);
      setSessionToken(data.session_token ?? null);
      setTurns((prev) => (forceReset ? [query] : [...prev, query]));
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to contact backend.");
    } finally {
      setLoading(false);
    }
  }

  async function sendFeedback(supplierId: string, action: "accepted" | "quoted" | "rejected") {
    if (!result) return;
    try {
      await apiFetch("/api/v1/procurement/feedback", {
        method: "POST",
        body: JSON.stringify({
          session_id: result.session_id,
          supplier_id: supplierId,
          action,
          visitor_id: getVisitorId(),
          user_email: getStoredUser()?.email ?? null,
        }),
      });
      setFeedbackLog((prev) => ({ ...prev, [supplierId]: action }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Feedback error");
    }
  }

  function handleDispatchPickup(supplier: SupplierMatch) {
    if (!result) return;
    const city = supplier.city || result.extracted.city || "Delhi";
    const { zoneId, scenarioId } = mapCityToNcrZone(city);
    saveProcurementHandoff({
      supplierId: supplier.id,
      supplierName: supplier.name,
      productName: result.extracted.product_name || supplier.product_name || "Industrial Cargo",
      quantity: result.extracted.quantity ?? null,
      unit: result.extracted.unit ?? null,
      city: supplier.city || "Delhi NCR",
      zoneId,
      recommendedScenario: scenarioId,
      createdAt: new Date().toISOString(),
    });
    router.push("/dispatch");
  }

  function resetConversation() {
    setSessionId(null);
    setSessionToken(null);
    setTurns([]);
    setResult(null);
    setFeedbackLog({});
    setExpandedBreakdownId(null);
  }

  const totalWeight = Object.values(weights).reduce((acc, v) => acc + v, 0) || 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#CFCAC0] pb-5">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl font-bold text-[#141413] sm:text-4xl">
            Delhi NCR B2B RFQ Matcher
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#4A4945]">
            Qualify English, Hindi &amp; Hinglish buyer enquiries and rank eligible manufacturers across Bawana, Okhla, Noida, Mayapuri, Gurugram &amp; Faridabad.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Procurement workspace views"
          className="inline-flex items-center rounded-full border border-[#CFCAC0] bg-[#E2DED5] p-1 text-xs"
        >
          <InspectorTooltip
            title="RFQ Assistant Workspace"
            description="Submit English, Hindi, or Hinglish enquiries, answer slot clarifications, tune 7-factor weights, and score ranked Delhi NCR suppliers."
            meta="View · Live Qualification Engine"
            preferredSide="bottom"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "assistant"}
              onClick={() => setTab("assistant")}
              className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40 ${
                tab === "assistant" ? "text-[#F5F3EE]" : "text-[#4A4945] hover:text-[#141413]"
              }`}
            >
              {tab === "assistant" ? (
                <motion.span
                  layoutId="procurement-tab-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-[#141413]"
                />
              ) : null}
              <MessageSquare size={15} strokeWidth={1.75} className="relative z-10" />
              <span className="relative z-10">RFQ Assistant</span>
            </button>
          </InspectorTooltip>

          <InspectorTooltip
            title="NCR Supplier Directory"
            description="Inspect all verified Delhi NCR manufacturers in the catalog—comparing MOQ bands, unit pricing, ready stock, and corridor serviceability."
            meta={`Catalog · ${catalog.length} NCR Suppliers`}
            preferredSide="bottom"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "catalog"}
              onClick={() => setTab("catalog")}
              className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40 ${
                tab === "catalog" ? "text-[#F5F3EE]" : "text-[#4A4945] hover:text-[#141413]"
              }`}
            >
              {tab === "catalog" ? (
                <motion.span
                  layoutId="procurement-tab-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-[#141413]"
                />
              ) : null}
              <Building2 size={15} strokeWidth={1.75} className="relative z-10" />
              <span className="relative z-10">NCR Supplier Directory</span>
              <span
                className={`relative z-10 rounded-full border px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                  tab === "catalog"
                    ? "border-[#F5F3EE]/25 bg-[#F5F3EE]/15 text-[#F5F3EE]"
                    : "border-[#CFCAC0] bg-[#F5F3EE] text-[#4A4945]"
                }`}
              >
                {catalog.length}
              </span>
            </button>
          </InspectorTooltip>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {tab === "assistant" ? (
          <motion.div
            key="assistant"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: EASE_OUT }}
            className="grid gap-6 lg:grid-cols-12"
          >
            {/* Left Pane */}
            <div className="space-y-5 lg:col-span-5">
              <div className="mf-panel space-y-4 p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Search size={15} strokeWidth={1.75} className="text-[#4A4945]" />
                    <h2 className="font-display text-sm font-bold text-[#141413]">
                      Buyer Requirement
                    </h2>
                  </div>
                  {sessionId ? (
                    <InspectorTooltip
                      title="Clear Multi-Turn Thread"
                      description="Resets the active RFQ session, clears previous clarification turns, and wipes temporary quote feedback state."
                      meta="Reset Local Thread"
                    >
                      <button
                        type="button"
                        onClick={resetConversation}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E0441A] transition-colors hover:text-[#C53611] focus-visible:outline-none focus-visible:underline"
                      >
                        <RotateCcw size={14} strokeWidth={1.75} />
                        <span>New enquiry</span>
                      </button>
                    </InspectorTooltip>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {PRESET_PROMPTS.map((preset) => {
                    const isSelected = input.trim() === preset.text;
                    return (
                      <InspectorTooltip
                        key={preset.label}
                        title={preset.tipTitle}
                        description={preset.tipDesc}
                        meta={preset.tipMeta}
                      >
                        <motion.button
                          type="button"
                          whileHover={{ y: -1 }}
                          whileTap={{ scale: 0.98 }}
                          transition={{ type: "spring", stiffness: 450, damping: 30 }}
                          onClick={() => {
                            setInput(preset.text);
                            void runMatch(preset.text, true);
                          }}
                          className={`rounded-[4px] border px-2.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40 ${
                            isSelected
                              ? "border-[#141413] bg-[#141413] text-[#F5F3EE]"
                              : "border-[#CFCAC0] bg-[#EBE8E1] text-[#4A4945] hover:border-[#141413] hover:bg-[#E2DED5] hover:text-[#141413]"
                          }`}
                        >
                          {preset.label}
                        </motion.button>
                      </InspectorTooltip>
                    );
                  })}
                </div>

                <div>
                  <label htmlFor="rfq-query-input" className="sr-only">
                    Buyer requirement text
                  </label>
                  <textarea
                    id="rfq-query-input"
                    rows={3}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !loading) {
                        e.preventDefault();
                        void runMatch();
                      }
                    }}
                    placeholder="Describe product, grade/specs, quantity, and Delhi NCR hub (e.g. 'Need 500 kg food-grade PP granules in Noida')..."
                    className="mf-input w-full resize-none p-3.5 text-sm leading-relaxed"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <InspectorTooltip
                    title={sessionId ? "Send Multi-Turn Follow-Up" : "Find Eligible NCR Suppliers"}
                    description={
                      sessionId
                        ? "Merges this reply into the active RFQ thread to fill missing slots, adjust quantity or hub, and re-run hard eligibility and 7-factor ranking."
                        : "Runs deterministic English/Hindi/Hinglish NLU slot extraction, enforces MOQ and NCR corridor serviceability, and ranks eligible manufacturers."
                    }
                    meta="POST /api/v1/procurement/match · Ctrl+Enter"
                  >
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      onClick={() => void runMatch()}
                      disabled={loading}
                      className="mf-btn-accent inline-flex items-center gap-2 px-4 py-2.5 text-xs disabled:opacity-50"
                    >
                      {loading ? (
                        <Loader2 size={15} strokeWidth={1.75} className="animate-spin" />
                      ) : (
                        <Send size={15} strokeWidth={1.75} />
                      )}
                      <span>
                        {loading
                          ? "Analyzing RFQ..."
                          : sessionId
                          ? "Send Follow-Up Reply"
                          : "Find NCR Suppliers"}
                      </span>
                    </motion.button>
                  </InspectorTooltip>

                  {sessionId ? (
                    <InspectorTooltip
                      title="Run as Brand-New Session"
                      description="Submits the current requirement text as Turn #1 in a fresh session instead of merging slots from prior clarification turns."
                      meta="reset_session=true"
                    >
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        onClick={() => void runMatch(undefined, true)}
                        disabled={loading}
                        className="mf-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs disabled:opacity-50"
                      >
                        <RotateCcw size={14} strokeWidth={1.75} />
                        <span>Start Fresh</span>
                      </motion.button>
                    </InspectorTooltip>
                  ) : null}
                </div>

                <AnimatePresence initial={false}>
                  {turns.length > 0 ? (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.22, ease: EASE_OUT }}
                      className="overflow-hidden"
                    >
                      <div className="space-y-2 border-t border-[#CFCAC0] pt-3.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#74716B]">
                          <span className="font-medium">Multi-turn thread</span>
                          <span className="rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2 py-0.5 font-mono text-[10px] text-[#4A4945]">
                            {sessionId}
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {turns.map((t, i) => (
                            <motion.div
                              key={`${i}-${t}`}
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.2, ease: EASE_OUT }}
                              className="rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] px-3 py-2 text-xs text-[#141413]"
                            >
                              <span className="mr-2 font-mono font-semibold text-[#E0441A]">
                                #{i + 1}
                              </span>
                              <span>{t}</span>
                            </motion.div>
                          ))}
                        </div>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>

              {/* Ranking Priority Sliders */}
              <div className="mf-panel space-y-4 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal size={15} strokeWidth={1.75} className="text-[#4A4945]" />
                      <h2 className="font-display text-sm font-bold text-[#141413]">
                        Supplier Ranking Priorities
                      </h2>
                    </div>
                    <p className="mt-1 text-xs text-[#74716B]">
                      Tune trade-offs between unit price, stock certainty &amp; fulfilment history.
                    </p>
                  </div>
                  <InspectorTooltip
                    title="Reset Ranking Weights"
                    description="Restores all 7 scoring sliders to balanced NCR defaults (availability 25%, product/price/delivery 15%, reliability 12%, quality 10%, response 8%) and re-ranks active results."
                    meta="Restore Production Defaults"
                    className="inline-flex shrink-0"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setWeights(DEFAULT_WEIGHTS);
                        if (result && turns.length > 0) {
                          void runMatch(turns[turns.length - 1], false, DEFAULT_WEIGHTS);
                        }
                      }}
                      className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#E0441A] transition-colors hover:text-[#C53611] focus-visible:outline-none focus-visible:underline"
                    >
                      <RotateCcw size={13} strokeWidth={1.75} />
                      <span>Reset</span>
                    </button>
                  </InspectorTooltip>
                </div>

                <div className="space-y-3 pt-1">
                  {Object.entries(weights).map(([key, val]) => {
                    const pct = Math.round((val / totalWeight) * 100);
                    const tip = WEIGHT_TOOLTIPS[key] ?? {
                      title: `${key} weight`,
                      description: "Adjusts this factor's normalized share in the 7-factor supplier ranking score.",
                      meta: "Normalized Weight",
                    };
                    return (
                      <InspectorTooltip
                        key={key}
                        title={tip.title}
                        description={tip.description}
                        meta={`${tip.meta} · ${pct}%`}
                        className="block w-full"
                      >
                        <div className="grid grid-cols-12 items-center gap-2.5 text-xs">
                          <label
                            htmlFor={`weight-${key}`}
                            className="col-span-4 font-medium capitalize text-[#4A4945]"
                          >
                            {key}
                          </label>
                          <input
                            id={`weight-${key}`}
                            type="range"
                            min="0"
                            max="1"
                            step="0.05"
                            value={val}
                            onChange={(e) =>
                              setWeights((prev) => ({
                                ...prev,
                                [key]: parseFloat(e.target.value),
                              }))
                            }
                            className="col-span-6"
                          />
                          <span
                            className={`col-span-2 text-right font-mono text-[11px] font-semibold tabular-nums ${
                              pct > 0 ? "text-[#141413]" : "text-[#74716B]"
                            }`}
                          >
                            {pct}%
                          </span>
                        </div>
                      </InspectorTooltip>
                    );
                  })}
                </div>

                {result ? (
                  <InspectorTooltip
                    title="Re-Rank Active Shortlist"
                    description="Applies your customized 7-factor priority weights immediately to the current eligible supplier pool without resetting your RFQ session."
                    meta="Live Weighted Re-Score"
                    className="flex w-full"
                  >
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.985 }}
                      onClick={() => void runMatch("apply updated weights", false, weights)}
                      disabled={loading}
                      className="mf-btn-secondary inline-flex w-full items-center justify-center gap-2 py-2.5 text-xs font-medium disabled:opacity-50"
                    >
                      <SlidersHorizontal size={14} strokeWidth={1.75} />
                      <span>Re-Rank Suppliers With New Priorities</span>
                    </motion.button>
                  </InspectorTooltip>
                ) : null}
              </div>
            </div>

            {/* Right Pane */}
            <div className="space-y-5 lg:col-span-7">
              <AnimatePresence>
                {error ? (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    role="alert"
                    className="flex items-start gap-2.5 rounded-[6px] border border-[#B91C1C]/25 bg-[#B91C1C]/10 p-4 text-xs font-medium text-[#B91C1C]"
                  >
                    <AlertCircle size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" />
                    <span>{error}</span>
                  </motion.div>
                ) : null}
              </AnimatePresence>

              {loading ? (
                <div className="space-y-4" aria-busy="true" aria-label="Analyzing RFQ">
                  <div className="mf-panel space-y-4 p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex gap-2">
                        <div className="h-6 w-24 animate-pulse rounded-full bg-[#E2DED5]" />
                        <div className="h-6 w-28 animate-pulse rounded-full bg-[#E2DED5]" />
                        <div className="h-6 w-28 animate-pulse rounded-full bg-[#E2DED5]" />
                      </div>
                      <div className="h-6 w-24 animate-pulse rounded-full bg-[#E2DED5]" />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {[0, 1, 2, 3].map((idx) => (
                        <div
                          key={idx}
                          className="h-16 animate-pulse rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]"
                        />
                      ))}
                    </div>
                  </div>
                  {[0, 1].map((cardIdx) => (
                    <div key={cardIdx} className="mf-panel space-y-4 p-5">
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-2">
                          <div className="h-5 w-48 animate-pulse rounded-[4px] bg-[#E2DED5]" />
                          <div className="h-3.5 w-64 animate-pulse rounded-[4px] bg-[#EBE8E1]" />
                        </div>
                        <div className="space-y-2 text-right">
                          <div className="ml-auto h-6 w-20 animate-pulse rounded-[4px] bg-[#E2DED5]" />
                          <div className="ml-auto h-3.5 w-28 animate-pulse rounded-[4px] bg-[#EBE8E1]" />
                        </div>
                      </div>
                      <div className="h-2 w-full animate-pulse rounded-[2px] bg-[#E2DED5]" />
                      <div className="grid grid-cols-2 gap-2.5 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] p-3 sm:grid-cols-4">
                        {[0, 1, 2, 3].map((sigIdx) => (
                          <div
                            key={sigIdx}
                            className="mx-auto h-8 w-16 animate-pulse rounded-[4px] bg-[#E2DED5]"
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : result ? (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, ease: EASE_OUT }}
                  className="space-y-5"
                >
                  {/* 3-Stage Pipeline Indicator + Extracted Slots */}
                  <TiltSurface maxTilt={1.6} className="rounded-[6px]">
                    <div className="mf-panel space-y-4 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
                        {[
                          { label: "1. NLU Parse", done: true },
                          { label: "2. NCR & MOQ Gate", done: result.status !== "clarify" },
                          { label: "3. 7-Factor Rank", done: result.status === "matches" },
                        ].map((st) => (
                          <span
                            key={st.label}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                              st.done
                                ? "border-[#141413] bg-[#141413] text-[#F5F3EE]"
                                : "border-[#CFCAC0] bg-[#EBE8E1] text-[#74716B]"
                            }`}
                          >
                            {st.done ? <Check size={12} strokeWidth={2} /> : null}
                            <span>{st.label}</span>
                          </span>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#4A4945]">
                        <span className="rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2 py-0.5 font-semibold text-[#141413]">
                          {result.extracted.language.toUpperCase()}
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums text-[#74716B]">
                          <Clock size={12} strokeWidth={1.75} />
                          <span>{result.latency_ms} ms</span>
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-medium ${
                            result.status === "matches"
                              ? "border-[#166534]/25 bg-[#166534]/10 text-[#166534]"
                              : result.status === "clarify"
                              ? "border-[#B45309]/25 bg-[#B45309]/10 text-[#B45309]"
                              : "border-[#B91C1C]/25 bg-[#B91C1C]/10 text-[#B91C1C]"
                          }`}
                        >
                          {result.status === "matches"
                            ? `${result.matches.length} Eligible`
                            : result.status === "clarify"
                            ? "Needs Clarification"
                            : "No Eligible Match"}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {[
                        {
                          label: "Product",
                          value: result.extracted.product_name ?? "Missing",
                          missing: !result.extracted.product_name,
                        },
                        {
                          label: "Specifications",
                          value: result.extracted.specs.length
                            ? result.extracted.specs.join(", ")
                            : "Standard",
                          missing: false,
                        },
                        {
                          label: "Normalized qty",
                          value:
                            result.extracted.quantity !== null
                              ? `${result.extracted.quantity.toLocaleString()} ${result.extracted.unit ?? ""}`.trim()
                              : "Missing",
                          missing: result.extracted.quantity === null,
                        },
                        {
                          label: "NCR hub",
                          value: result.extracted.city ?? "Missing",
                          missing: !result.extracted.city,
                        },
                      ].map((slot) => (
                        <div
                          key={slot.label}
                          className={`rounded-[4px] border p-3 ${
                            slot.missing
                              ? "border-[#E0441A]/25 bg-[#E0441A]/10"
                              : "border-[#CFCAC0] bg-[#EBE8E1]"
                          }`}
                        >
                          <div className="text-[11px] font-medium text-[#74716B]">
                            {slot.label}
                          </div>
                          <div
                            className={`mt-1 font-mono text-xs font-semibold ${
                              slot.missing ? "text-[#E0441A]" : "text-[#141413]"
                            }`}
                          >
                            {slot.value}
                          </div>
                        </div>
                      ))}
                    </div>

                    <AnimatePresence initial={false}>
                      {result.question ? (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          className="flex items-start gap-2.5 rounded-[4px] border border-[#B45309]/25 bg-[#B45309]/10 px-4 py-3 text-sm text-[#141413]"
                        >
                          <AlertTriangle
                            size={16}
                            strokeWidth={1.75}
                            className="mt-0.5 shrink-0 text-[#B45309]"
                          />
                          <div>
                            <span className="font-semibold text-[#B45309]">
                              Follow-up required:{" "}
                            </span>
                            <span>{result.question}</span>
                          </div>
                        </motion.div>
                      ) : null}

                      {result.diagnostic ? (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          className="flex items-start gap-2.5 rounded-[4px] border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-4 py-3 text-sm text-[#141413]"
                        >
                          <AlertCircle
                            size={16}
                            strokeWidth={1.75}
                            className="mt-0.5 shrink-0 text-[#B91C1C]"
                          />
                          <div>
                            <span className="font-semibold text-[#B91C1C]">
                              Eligibility blocker:{" "}
                            </span>
                            <span>{result.diagnostic}</span>
                          </div>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                    </div>
                  </TiltSurface>

                  {/* Ranked Supplier Shortlist */}
                  {result.matches.length > 0 ? (
                    <div className="space-y-4">
                      {result.matches.map((m, idx) => {
                        const showBreakdown = expandedBreakdownId === m.id;
                        const currentFeedback = feedbackLog[m.id];
                        const handoffTarget = mapCityToNcrZone(
                          m.city || result.extracted.city || "Delhi"
                        );
                        return (
                          <motion.article
                            key={m.id}
                            layout
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              layout: { type: "spring", stiffness: 360, damping: 32 },
                              opacity: { duration: 0.28, delay: Math.min(idx, 5) * 0.04 },
                              y: {
                                duration: 0.34,
                                delay: Math.min(idx, 5) * 0.04,
                                ease: EASE_OUT,
                              },
                            }}
                            className="mf-panel mf-panel-interactive space-y-4 p-5"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <div className="flex flex-wrap items-center gap-2.5">
                                  <span
                                    className={`flex h-6 w-6 items-center justify-center rounded-[4px] border font-mono text-xs font-semibold tabular-nums ${
                                      idx === 0
                                        ? "border-[#E0441A] bg-[#E0441A] text-white"
                                        : "border-[#CFCAC0] bg-[#E2DED5] text-[#4A4945]"
                                    }`}
                                  >
                                    {idx + 1}
                                  </span>
                                  <h3 className="font-display text-base font-bold text-[#141413]">
                                    {m.name}
                                  </h3>
                                  <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] px-2 py-0.5 font-mono text-[11px] text-[#4A4945]">
                                    <MapPin size={11} strokeWidth={1.75} className="text-[#74716B]" />
                                    <span>{m.city}</span>
                                  </span>
                                </div>
                                <p className="mt-1.5 text-xs text-[#74716B]">
                                  {m.product_name} · {m.specs.join(", ")} · MOQ{" "}
                                  {m.moq.toLocaleString()}–{m.capacity.toLocaleString()} {m.unit}
                                </p>
                              </div>

                              <div className="text-right">
                                <div className="font-mono text-2xl font-semibold tabular-nums text-[#141413]">
                                  <AnimatedNumber value={m.score * 100} decimals={1} />
                                  <span className="text-xs font-normal text-[#74716B]"> / 100</span>
                                </div>
                                <div className="mt-0.5 font-mono text-xs font-medium tabular-nums text-[#4A4945]">
                                  ₹{m.unit_price.toLocaleString()}/{m.unit} · {m.lead_time_days}d NCR delivery
                                </div>
                              </div>
                            </div>

                            {/* Precision Industrial Composite Score Bar */}
                            <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#E2DED5]">
                              <motion.div
                                initial={{ scaleX: 0 }}
                                animate={{ scaleX: Math.min(1, Math.max(0, m.score)) }}
                                transition={{ duration: 0.72, ease: EASE_OUT }}
                                style={{ transformOrigin: "left" }}
                                className={`h-full w-full rounded-[2px] ${
                                  idx === 0 ? "bg-[#E0441A]" : "bg-[#141413]"
                                }`}
                              />
                            </div>

                            {/* 4 Key Operational Signals */}
                            <div className="grid grid-cols-2 gap-2.5 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] p-3 text-center text-xs sm:grid-cols-4">
                              <div>
                                <div className="text-[11px] font-medium text-[#74716B]">
                                  Stock Status
                                </div>
                                <div className="mt-1 font-mono font-semibold capitalize text-[#141413]">
                                  {m.availability.replace(/_/g, " ")}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] font-medium text-[#74716B]">
                                  Reply Est.
                                </div>
                                <div className="mt-1 font-mono font-semibold tabular-nums text-[#141413]">
                                  {(m.response_probability * 100).toFixed(0)}%
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] font-medium text-[#74716B]">
                                  Grade Quality
                                </div>
                                <div className="mt-1 font-mono font-semibold tabular-nums text-[#141413]">
                                  {(m.quality * 100).toFixed(0)}%
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] font-medium text-[#74716B]">
                                  Fulfilment Rel.
                                </div>
                                <div className="mt-1 font-mono font-semibold tabular-nums text-[#166534]">
                                  {(m.reliability * 100).toFixed(0)}%
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap gap-1.5">
                                {m.reasons.map((r) => (
                                  <span
                                    key={r}
                                    className="rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2.5 py-0.5 text-[11px] font-medium text-[#4A4945]"
                                  >
                                    {r}
                                  </span>
                                ))}
                              </div>
                              <InspectorTooltip
                                title={showBreakdown ? "Hide Factor Breakdown" : "Inspect 7-Factor Score Math"}
                                description="Reveals the exact weighted point contribution from product, availability, price, delivery, response, quality, and reliability summing to this supplier's /100 rank."
                                meta="Explainable Composite Score"
                              >
                                <button
                                  type="button"
                                  aria-expanded={showBreakdown}
                                  onClick={() => setExpandedBreakdownId(showBreakdown ? null : m.id)}
                                  className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#E0441A] transition-colors hover:text-[#C53611] focus-visible:outline-none focus-visible:underline"
                                >
                                  <span>{showBreakdown ? "Hide math" : "Score breakdown"}</span>
                                  {showBreakdown ? (
                                    <ChevronUp size={15} strokeWidth={1.75} />
                                  ) : (
                                    <ChevronDown size={15} strokeWidth={1.75} />
                                  )}
                                </button>
                              </InspectorTooltip>
                            </div>

                            <AnimatePresence initial={false}>
                              {showBreakdown ? (
                                <motion.div
                                  initial={{ opacity: 0, height: 0 }}
                                  animate={{ opacity: 1, height: "auto" }}
                                  exit={{ opacity: 0, height: 0 }}
                                  transition={{ duration: 0.22, ease: EASE_OUT }}
                                  className="overflow-hidden"
                                >
                                  <div className="grid grid-cols-2 gap-2 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] p-3 font-mono text-[11px] sm:grid-cols-4">
                                    {Object.entries(m.score_breakdown).map(([k, pts]) => (
                                      <div
                                        key={k}
                                        className="flex items-center justify-between rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] px-2.5 py-1.5"
                                      >
                                        <span className="capitalize text-[#4A4945]">{k}</span>
                                        <span className="font-semibold tabular-nums text-[#E0441A]">
                                          +{(pts * 100).toFixed(1)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </motion.div>
                              ) : null}
                            </AnimatePresence>

                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#CFCAC0] pt-3.5">
                              <div className="flex flex-wrap gap-2">
                                {(["quoted", "accepted", "rejected"] as const).map((action) => {
                                  const isSelected = currentFeedback === action;
                                  const fbTip = FEEDBACK_TOOLTIPS[action];
                                  const activeStyle =
                                    action === "quoted"
                                      ? "border-[#141413] bg-[#141413] text-[#F5F3EE]"
                                      : action === "accepted"
                                      ? "border-[#166534]/35 bg-[#166534]/10 text-[#166534]"
                                      : "border-[#B91C1C]/35 bg-[#B91C1C]/10 text-[#B91C1C]";
                                  return (
                                    <InspectorTooltip
                                      key={action}
                                      title={fbTip.title}
                                      description={fbTip.description}
                                      meta={fbTip.meta}
                                    >
                                      <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.97 }}
                                        aria-pressed={isSelected}
                                        onClick={() => void sendFeedback(m.id, action)}
                                        className={`rounded-full px-3.5 py-1.5 text-xs font-medium capitalize transition-colors ${
                                          isSelected ? `border ${activeStyle}` : "mf-btn-secondary"
                                        }`}
                                      >
                                        {action === "quoted" ? "Request Quote" : action}
                                      </motion.button>
                                    </InspectorTooltip>
                                  );
                                })}
                              </div>

                              <div className="flex flex-wrap items-center gap-2.5">
                                <AnimatePresence>
                                  {currentFeedback ? (
                                    <motion.span
                                      initial={{ opacity: 0, x: 6 }}
                                      animate={{ opacity: 1, x: 0 }}
                                      exit={{ opacity: 0, x: 6 }}
                                      className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#166534]"
                                    >
                                      <CheckCircle2 size={15} strokeWidth={1.75} />
                                      <span>Saved ({currentFeedback})</span>
                                    </motion.span>
                                  ) : null}
                                </AnimatePresence>

                                <InspectorTooltip
                                  title="Dispatch Pickup in NCR Sim"
                                  description={`Hands off ${m.name} (${m.city || "Delhi NCR"}) and your extracted RFQ cargo specs directly to Module 2 Dispatch Simulator, auto-selecting the ${handoffTarget.scenarioId.replace(/_/g, " ")} corridor scenario.`}
                                  meta={`Module 1 → Module 2 · Hub ${handoffTarget.zoneId}`}
                                >
                                  <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.97 }}
                                    onClick={() => handleDispatchPickup(m)}
                                    className="group mf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                                  >
                                    <Truck
                                      size={14}
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                      className="text-[#E0441A] transition-colors group-hover:text-white"
                                    />
                                    <span>Dispatch Pickup in NCR Sim →</span>
                                  </motion.button>
                                </InspectorTooltip>
                              </div>
                            </div>
                          </motion.article>
                        );
                      })}
                    </div>
                  ) : null}
                </motion.div>
              ) : (
                <TiltSurface maxTilt={1.8} className="rounded-[6px]">
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, ease: EASE_OUT }}
                    className="mf-panel flex min-h-80 flex-col items-center justify-center p-8 text-center"
                  >
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E0441A]/25 bg-[#E0441A]/10 px-3 py-1 font-mono text-xs font-medium text-[#E0441A]">
                      <Package size={14} strokeWidth={1.75} />
                      <span>Ready for RFQ</span>
                    </div>
                    <h3 className="mt-4 font-display text-lg font-bold text-[#141413]">
                      Test a Delhi NCR Industrial Requirement
                    </h3>
                    <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#4A4945]">
                      Select any preset chip on the left or write your own requirement in English, Hindi, or Hinglish to inspect multi-turn clarification, hard eligibility filtering, and weighted ranking.
                    </p>
                  </motion.div>
                </TiltSurface>
              )}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="catalog"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: EASE_OUT }}
            className="mf-panel overflow-hidden"
          >
            <div className="overflow-x-auto p-5">
              {catalog.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#74716B]">
                  Loading Delhi NCR supplier directory...
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#CFCAC0] font-mono text-[11px] font-medium text-[#74716B]">
                      <th className="py-3 pr-4">ID</th>
                      <th className="py-3 pr-4">Manufacturer / Trader</th>
                      <th className="py-3 pr-4">Product</th>
                      <th className="py-3 pr-4">Specs</th>
                      <th className="py-3 pr-4">MOQ–Capacity</th>
                      <th className="py-3 pr-4">Unit Price</th>
                      <th className="py-3 pr-4">Stock</th>
                      <th className="py-3 pr-4">NCR Coverage</th>
                      <th className="py-3 text-right">Reply / Rel.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#CFCAC0]/70">
                    {catalog.map((s) => (
                      <tr key={s.id} className="transition-colors hover:bg-[#EBE8E1]/70">
                        <td className="py-3 pr-4 font-mono font-semibold text-[#E0441A]">
                          {s.id}
                        </td>
                        <td className="py-3 pr-4 font-medium text-[#141413]">
                          <span>{s.name}</span>
                          <span className="ml-1.5 font-normal text-[#74716B]">({s.city})</span>
                        </td>
                        <td className="py-3 pr-4 text-[#141413]">{s.product_name}</td>
                        <td className="py-3 pr-4 font-mono text-[11px] text-[#4A4945]">
                          {s.specs.join(", ")}
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-[#141413]">
                          {s.moq.toLocaleString()}–{s.capacity.toLocaleString()} {s.unit}
                        </td>
                        <td className="py-3 pr-4 font-mono font-medium tabular-nums text-[#141413]">
                          ₹{s.unit_price.toLocaleString()}
                        </td>
                        <td className="py-3 pr-4">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${stockBadgeClass(
                              s.availability
                            )}`}
                          >
                            {s.availability.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-[#4A4945]">{s.serviceable.join(", ")}</td>
                        <td className="py-3 text-right font-mono tabular-nums">
                          <span className="font-semibold text-[#141413]">
                            {(s.response_probability * 100).toFixed(0)}%
                          </span>
                          <span className="mx-1 text-[#74716B]">/</span>
                          <span className="font-semibold text-[#166534]">
                            {(s.reliability * 100).toFixed(0)}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
