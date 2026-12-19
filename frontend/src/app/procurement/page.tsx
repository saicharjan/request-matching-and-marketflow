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
} from "lucide-react";
import { useEffect, useState } from "react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { apiFetch } from "@/lib/api";
import { getStoredUser } from "@/lib/auth";
import { getVisitorId } from "@/lib/telemetry";
import type { CatalogSupplier, MatchResponse } from "@/lib/types";

const PRESET_PROMPTS = [
  { label: "500 kg Food-Grade PP · Noida", text: "Need 500 kg food-grade PP granules in Noida" },
  { label: "Clarify NCR Hub", text: "Need 25 sheets 6061 2mm aluminum sheet" },
  { label: "Hindi Buyer · नोएडा", text: "नोएडा में 400 किलो फूड ग्रेड पीपी ग्रैन्यूल चाहिए" },
  { label: "Hinglish + Typo · Gurgoan", text: "Need 500 pcs corugated boxes in Gurgoan urgent" },
  { label: "1.5 Ton → Kg · Okhla", text: "Need 1.5 ton food-grade PP granules in Okhla" },
  { label: "Below MOQ (Blocker)", text: "Need 20 kg food-grade PP granules in Delhi" },
];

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
    return "border-emerald-400/30 bg-emerald-500/15 text-[#34D399]";
  }
  if (norm.includes("limited") || norm.includes("low") || norm.includes("made")) {
    return "border-amber-400/30 bg-amber-500/15 text-[#FBBF24]";
  }
  return "border-white/10 bg-white/[0.05] text-[#94A3B8]";
}

export default function ProcurementPage() {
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
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl font-semibold text-[#F8FAFC] sm:text-4xl">
            Delhi NCR B2B RFQ Matcher
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#94A3B8]">
            Qualify English, Hindi &amp; Hinglish buyer enquiries and rank eligible manufacturers across Bawana, Okhla, Noida, Mayapuri, Gurugram &amp; Faridabad.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Procurement workspace views"
          className="inline-flex items-center rounded-full border border-white/[0.08] bg-white/[0.03] p-1 text-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "assistant"}
            onClick={() => setTab("assistant")}
            className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]/60 ${
              tab === "assistant" ? "text-[#F8FAFC]" : "text-[#94A3B8] hover:text-[#F8FAFC]"
            }`}
          >
            {tab === "assistant" ? (
              <motion.span
                layoutId="procurement-tab-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-full border border-blue-400/30 bg-blue-500/15"
              />
            ) : null}
            <MessageSquare size={15} strokeWidth={1.75} className="relative z-10" />
            <span className="relative z-10">RFQ Assistant</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === "catalog"}
            onClick={() => setTab("catalog")}
            className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]/60 ${
              tab === "catalog" ? "text-[#F8FAFC]" : "text-[#94A3B8] hover:text-[#F8FAFC]"
            }`}
          >
            {tab === "catalog" ? (
              <motion.span
                layoutId="procurement-tab-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-full border border-blue-400/30 bg-blue-500/15"
              />
            ) : null}
            <Building2 size={15} strokeWidth={1.75} className="relative z-10" />
            <span className="relative z-10">NCR Supplier Directory</span>
            <span className="relative z-10 rounded-full border border-white/10 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#94A3B8]">
              {catalog.length}
            </span>
          </button>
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
              <div className="mf-panel p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Search size={15} strokeWidth={1.75} className="text-[#60A5FA]" />
                    <h2 className="text-sm font-semibold text-[#F8FAFC]">
                      Buyer Requirement
                    </h2>
                  </div>
                  {sessionId ? (
                    <button
                      type="button"
                      onClick={resetConversation}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#60A5FA] transition-colors hover:text-[#93C5FD] focus-visible:outline-none focus-visible:underline"
                    >
                      <RotateCcw size={14} strokeWidth={1.75} />
                      <span>New enquiry</span>
                    </button>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {PRESET_PROMPTS.map((preset) => {
                    const isSelected = input.trim() === preset.text;
                    return (
                      <motion.button
                        key={preset.label}
                        type="button"
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.98 }}
                        transition={{ type: "spring", stiffness: 450, damping: 30 }}
                        onClick={() => {
                          setInput(preset.text);
                          void runMatch(preset.text, true);
                        }}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]/60 ${
                          isSelected
                            ? "border-blue-400/35 bg-blue-500/15 text-[#60A5FA]"
                            : "border-white/10 bg-white/[0.04] text-[#94A3B8] hover:border-white/20 hover:bg-white/[0.07] hover:text-[#F8FAFC]"
                        }`}
                      >
                        {preset.label}
                      </motion.button>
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

                  {sessionId ? (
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
                      <div className="space-y-2 border-t border-white/[0.08] pt-3.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                          <span className="font-medium">Multi-turn thread</span>
                          <span className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-[#94A3B8]">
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
                              className="rounded-xl border border-white/[0.08] bg-[#05070C]/60 px-3 py-2 text-xs text-[#F8FAFC]"
                            >
                              <span className="mr-2 font-mono font-semibold text-[#60A5FA]">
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
              <div className="mf-panel p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal size={15} strokeWidth={1.75} className="text-[#60A5FA]" />
                      <h2 className="text-sm font-semibold text-[#F8FAFC]">
                        Supplier Ranking Priorities
                      </h2>
                    </div>
                    <p className="mt-1 text-xs text-[#64748B]">
                      Tune trade-offs between unit price, stock certainty &amp; fulfilment history.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setWeights(DEFAULT_WEIGHTS);
                      if (result && turns.length > 0) {
                        void runMatch(turns[turns.length - 1], false, DEFAULT_WEIGHTS);
                      }
                    }}
                    className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#60A5FA] transition-colors hover:text-[#93C5FD] focus-visible:outline-none focus-visible:underline"
                  >
                    <RotateCcw size={13} strokeWidth={1.75} />
                    <span>Reset</span>
                  </button>
                </div>

                <div className="space-y-3 pt-1">
                  {Object.entries(weights).map(([key, val]) => {
                    const pct = Math.round((val / totalWeight) * 100);
                    return (
                      <div key={key} className="grid grid-cols-12 items-center gap-2.5 text-xs">
                        <label
                          htmlFor={`weight-${key}`}
                          className="col-span-4 font-medium capitalize text-[#94A3B8]"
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
                          className={`col-span-2 text-right font-mono text-[11px] font-medium tabular-nums ${
                            pct > 0 ? "text-[#F8FAFC]" : "text-[#64748B]"
                          }`}
                        >
                          {pct}%
                        </span>
                      </div>
                    );
                  })}
                </div>

                {result ? (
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
                    className="flex items-start gap-2.5 rounded-xl border border-rose-400/30 bg-rose-500/15 p-4 text-xs font-medium text-[#FB7185]"
                  >
                    <AlertCircle size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" />
                    <span>{error}</span>
                  </motion.div>
                ) : null}
              </AnimatePresence>

              {loading ? (
                <div className="space-y-4" aria-busy="true" aria-label="Analyzing RFQ">
                  <div className="mf-panel p-5 space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex gap-2">
                        <div className="h-6 w-24 animate-pulse rounded-full bg-white/[0.06]" />
                        <div className="h-6 w-28 animate-pulse rounded-full bg-white/[0.06]" />
                        <div className="h-6 w-28 animate-pulse rounded-full bg-white/[0.06]" />
                      </div>
                      <div className="h-6 w-24 animate-pulse rounded-full bg-white/[0.06]" />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {[0, 1, 2, 3].map((idx) => (
                        <div
                          key={idx}
                          className="h-16 animate-pulse rounded-xl border border-white/[0.06] bg-white/[0.03]"
                        />
                      ))}
                    </div>
                  </div>
                  {[0, 1].map((cardIdx) => (
                    <div key={cardIdx} className="mf-panel p-5 space-y-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-2">
                          <div className="h-5 w-48 animate-pulse rounded-md bg-white/[0.06]" />
                          <div className="h-3.5 w-64 animate-pulse rounded-md bg-white/[0.04]" />
                        </div>
                        <div className="space-y-2 text-right">
                          <div className="ml-auto h-6 w-20 animate-pulse rounded-md bg-white/[0.06]" />
                          <div className="ml-auto h-3.5 w-28 animate-pulse rounded-md bg-white/[0.04]" />
                        </div>
                      </div>
                      <div className="h-2 w-full animate-pulse rounded-full bg-white/[0.06]" />
                      <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-white/[0.06] bg-[#05070C]/50 p-3 sm:grid-cols-4">
                        {[0, 1, 2, 3].map((sigIdx) => (
                          <div
                            key={sigIdx}
                            className="mx-auto h-8 w-16 animate-pulse rounded-md bg-white/[0.04]"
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
                  <div className="mf-panel p-5 space-y-4">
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
                                ? "border-blue-400/30 bg-blue-500/15 text-[#60A5FA]"
                                : "border-white/[0.08] bg-white/[0.03] text-[#64748B]"
                            }`}
                          >
                            {st.done ? <Check size={12} strokeWidth={2} /> : null}
                            <span>{st.label}</span>
                          </span>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#94A3B8]">
                        <span className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[#F8FAFC]">
                          {result.extracted.language.toUpperCase()}
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums text-[#64748B]">
                          <Clock size={12} strokeWidth={1.75} />
                          <span>{result.latency_ms} ms</span>
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-medium ${
                            result.status === "matches"
                              ? "border-emerald-400/30 bg-emerald-500/15 text-[#34D399]"
                              : result.status === "clarify"
                              ? "border-amber-400/30 bg-amber-500/15 text-[#FBBF24]"
                              : "border-rose-400/30 bg-rose-500/15 text-[#FB7185]"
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
                          className={`rounded-xl border p-3 ${
                            slot.missing
                              ? "border-amber-400/30 bg-amber-500/10"
                              : "border-white/[0.08] bg-[#05070C]/60"
                          }`}
                        >
                          <div className="text-[11px] font-medium text-[#64748B]">
                            {slot.label}
                          </div>
                          <div
                            className={`mt-1 font-mono text-xs font-semibold ${
                              slot.missing ? "text-[#FBBF24]" : "text-[#F8FAFC]"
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
                          className="flex items-start gap-2.5 rounded-xl border border-amber-400/30 bg-amber-500/15 px-4 py-3 text-sm text-[#F8FAFC]"
                        >
                          <AlertTriangle
                            size={16}
                            strokeWidth={1.75}
                            className="mt-0.5 shrink-0 text-[#FBBF24]"
                          />
                          <div>
                            <span className="font-semibold text-[#FBBF24]">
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
                          className="flex items-start gap-2.5 rounded-xl border border-rose-400/30 bg-rose-500/15 px-4 py-3 text-sm text-[#F8FAFC]"
                        >
                          <AlertCircle
                            size={16}
                            strokeWidth={1.75}
                            className="mt-0.5 shrink-0 text-[#FB7185]"
                          />
                          <div>
                            <span className="font-semibold text-[#FB7185]">
                              Eligibility blocker:{" "}
                            </span>
                            <span>{result.diagnostic}</span>
                          </div>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </div>

                  {/* Ranked Supplier Shortlist */}
                  {result.matches.length > 0 ? (
                    <div className="space-y-4">
                      {result.matches.map((m, idx) => {
                        const showBreakdown = expandedBreakdownId === m.id;
                        const currentFeedback = feedbackLog[m.id];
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
                            className="mf-panel mf-panel-interactive p-5 space-y-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <div className="flex flex-wrap items-center gap-2.5">
                                  <span
                                    className={`flex h-6 w-6 items-center justify-center rounded-full border font-mono text-xs font-semibold tabular-nums ${
                                      idx === 0
                                        ? "border-blue-400/40 bg-blue-500/15 text-[#60A5FA]"
                                        : "border-white/10 bg-white/[0.05] text-[#94A3B8]"
                                    }`}
                                  >
                                    {idx + 1}
                                  </span>
                                  <h3 className="font-display text-base font-semibold text-[#F8FAFC]">
                                    {m.name}
                                  </h3>
                                  <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[11px] text-[#94A3B8]">
                                    <MapPin size={11} strokeWidth={1.75} className="text-[#64748B]" />
                                    <span>{m.city}</span>
                                  </span>
                                </div>
                                <p className="mt-1.5 text-xs text-[#64748B]">
                                  {m.product_name} · {m.specs.join(", ")} · MOQ{" "}
                                  {m.moq.toLocaleString()}–{m.capacity.toLocaleString()} {m.unit}
                                </p>
                              </div>

                              <div className="text-right">
                                <div className="font-mono text-2xl font-semibold tabular-nums text-[#F8FAFC]">
                                  <AnimatedNumber value={m.score * 100} decimals={1} />
                                  <span className="text-xs font-normal text-[#64748B]"> / 100</span>
                                </div>
                                <div className="mt-0.5 font-mono text-xs font-medium tabular-nums text-[#94A3B8]">
                                  ₹{m.unit_price.toLocaleString()}/{m.unit} · {m.lead_time_days}d NCR delivery
                                </div>
                              </div>
                            </div>

                            {/* Animated Gradient Composite Score Bar */}
                            <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.07]">
                              <motion.div
                                initial={{ scaleX: 0 }}
                                animate={{ scaleX: Math.min(1, Math.max(0, m.score)) }}
                                transition={{ duration: 0.72, ease: EASE_OUT }}
                                style={{ transformOrigin: "left" }}
                                className="h-full w-full rounded-full bg-gradient-to-r from-[#3B82F6] via-[#60A5FA] to-[#34D399]"
                              />
                            </div>

                            {/* 4 Key Operational Signals */}
                            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-white/[0.08] bg-[#05070C]/60 p-3 text-center text-xs sm:grid-cols-4">
                              <div>
                                <div className="text-[11px] font-medium text-[#64748B]">
                                  Stock Status
                                </div>
                                <div className="mt-1 font-mono font-semibold capitalize text-[#F8FAFC]">
                                  {m.availability.replace(/_/g, " ")}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] font-medium text-[#64748B]">
                                  Reply Est.
                                </div>
                                <div className="mt-1 font-mono font-semibold tabular-nums text-[#60A5FA]">
                                  {(m.response_probability * 100).toFixed(0)}%
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] font-medium text-[#64748B]">
                                  Grade Quality
                                </div>
                                <div className="mt-1 font-mono font-semibold tabular-nums text-[#F8FAFC]">
                                  {(m.quality * 100).toFixed(0)}%
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] font-medium text-[#64748B]">
                                  Fulfilment Rel.
                                </div>
                                <div className="mt-1 font-mono font-semibold tabular-nums text-[#34D399]">
                                  {(m.reliability * 100).toFixed(0)}%
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap gap-1.5">
                                {m.reasons.map((r) => (
                                  <span
                                    key={r}
                                    className="rounded-md border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-medium text-[#94A3B8]"
                                  >
                                    {r}
                                  </span>
                                ))}
                              </div>
                              <button
                                type="button"
                                aria-expanded={showBreakdown}
                                onClick={() => setExpandedBreakdownId(showBreakdown ? null : m.id)}
                                className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#60A5FA] transition-colors hover:text-[#93C5FD] focus-visible:outline-none focus-visible:underline"
                              >
                                <span>{showBreakdown ? "Hide math" : "Score breakdown"}</span>
                                {showBreakdown ? (
                                  <ChevronUp size={15} strokeWidth={1.75} />
                                ) : (
                                  <ChevronDown size={15} strokeWidth={1.75} />
                                )}
                              </button>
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
                                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/[0.08] bg-[#05070C]/60 p-3 font-mono text-[11px] sm:grid-cols-4">
                                    {Object.entries(m.score_breakdown).map(([k, pts]) => (
                                      <div
                                        key={k}
                                        className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5"
                                      >
                                        <span className="capitalize text-[#94A3B8]">{k}</span>
                                        <span className="font-semibold tabular-nums text-[#60A5FA]">
                                          +{(pts * 100).toFixed(1)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </motion.div>
                              ) : null}
                            </AnimatePresence>

                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3.5">
                              <div className="flex flex-wrap gap-2">
                                {(["quoted", "accepted", "rejected"] as const).map((action) => {
                                  const isSelected = currentFeedback === action;
                                  const activeStyle =
                                    action === "quoted"
                                      ? "border-blue-400/40 bg-blue-500/15 text-[#60A5FA]"
                                      : action === "accepted"
                                      ? "border-emerald-400/40 bg-emerald-500/15 text-[#34D399]"
                                      : "border-rose-400/40 bg-rose-500/15 text-[#FB7185]";
                                  return (
                                    <motion.button
                                      key={action}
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
                                  );
                                })}
                              </div>

                              <AnimatePresence>
                                {currentFeedback ? (
                                  <motion.span
                                    initial={{ opacity: 0, x: 6 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: 6 }}
                                    className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#34D399]"
                                  >
                                    <CheckCircle2 size={15} strokeWidth={1.75} />
                                    <span>Saved ({currentFeedback})</span>
                                  </motion.span>
                                ) : null}
                              </AnimatePresence>
                            </div>
                          </motion.article>
                        );
                      })}
                    </div>
                  ) : null}
                </motion.div>
              ) : (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, ease: EASE_OUT }}
                  className="mf-panel flex min-h-80 flex-col items-center justify-center p-8 text-center"
                >
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/30 bg-blue-500/15 px-3 py-1 font-mono text-xs font-medium text-[#60A5FA]">
                    <Package size={14} strokeWidth={1.75} />
                    <span>Ready for RFQ</span>
                  </div>
                  <h3 className="mt-4 font-display text-lg font-semibold text-[#F8FAFC]">
                    Test a Delhi NCR Industrial Requirement
                  </h3>
                  <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#94A3B8]">
                    Select any preset chip on the left or write your own requirement in English, Hindi, or Hinglish to inspect multi-turn clarification, hard eligibility filtering, and weighted ranking.
                  </p>
                </motion.div>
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
                <div className="py-12 text-center text-xs text-[#64748B]">
                  Loading Delhi NCR supplier directory...
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] font-mono text-[11px] font-medium text-[#64748B]">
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
                  <tbody className="divide-y divide-white/[0.06]">
                    {catalog.map((s) => (
                      <tr key={s.id} className="transition-colors hover:bg-white/[0.03]">
                        <td className="py-3 pr-4 font-mono font-semibold text-[#60A5FA]">
                          {s.id}
                        </td>
                        <td className="py-3 pr-4 font-medium text-[#F8FAFC]">
                          <span>{s.name}</span>
                          <span className="ml-1.5 font-normal text-[#64748B]">({s.city})</span>
                        </td>
                        <td className="py-3 pr-4 text-[#F8FAFC]">{s.product_name}</td>
                        <td className="py-3 pr-4 font-mono text-[11px] text-[#94A3B8]">
                          {s.specs.join(", ")}
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-[#F8FAFC]">
                          {s.moq.toLocaleString()}–{s.capacity.toLocaleString()} {s.unit}
                        </td>
                        <td className="py-3 pr-4 font-mono font-medium tabular-nums text-[#F8FAFC]">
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
                        <td className="py-3 pr-4 text-[#94A3B8]">{s.serviceable.join(", ")}</td>
                        <td className="py-3 text-right font-mono tabular-nums">
                          <span className="text-[#60A5FA]">
                            {(s.response_probability * 100).toFixed(0)}%
                          </span>
                          <span className="mx-1 text-[#64748B]">/</span>
                          <span className="text-[#34D399]">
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
