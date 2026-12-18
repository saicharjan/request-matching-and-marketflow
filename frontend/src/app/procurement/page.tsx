"use client";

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
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E3E8EF] pb-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#0B1120] sm:text-4xl">
            Delhi NCR B2B RFQ Matcher
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Qualify English, Hindi &amp; Hinglish buyer enquiries and rank eligible manufacturers across Bawana, Okhla, Noida, Mayapuri, Gurugram &amp; Faridabad.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-[#E3E8EF] bg-[#F1F5F9] p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab("assistant")}
            className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
              tab === "assistant"
                ? "bg-white text-[#0B1120] shadow-xs"
                : "text-[#64748B] hover:text-[#0B1120]"
            }`}
          >
            RFQ Assistant
          </button>
          <button
            type="button"
            onClick={() => setTab("catalog")}
            className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
              tab === "catalog"
                ? "bg-white text-[#0B1120] shadow-xs"
                : "text-[#64748B] hover:text-[#0B1120]"
            }`}
          >
            NCR Supplier Directory ({catalog.length})
          </button>
        </div>
      </div>

      {tab === "assistant" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Pane */}
          <div className="space-y-5 lg:col-span-5">
            <div className="mf-panel p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#0B1120]">
                  Buyer Requirement
                </h2>
                {sessionId ? (
                  <button
                    type="button"
                    onClick={resetConversation}
                    className="text-xs font-medium text-[#2563EB] hover:underline"
                  >
                    New enquiry
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {PRESET_PROMPTS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setInput(preset.text);
                      void runMatch(preset.text, true);
                    }}
                    className="rounded-lg border border-[#E3E8EF] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#475569] transition hover:border-[#2563EB] hover:bg-[#EFF6FF] hover:text-[#2563EB]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={3}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Describe product, grade/specs, quantity, and Delhi NCR hub (e.g. 'Need 500 kg food-grade PP granules in Noida')..."
                className="w-full rounded-xl border border-[#CBD5E1] bg-white p-3.5 text-sm text-[#0B1120] placeholder-[#94A3B8] transition focus:border-[#2563EB] focus:ring-3 focus:ring-[#2563EB]/15 focus:outline-none"
              />

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => void runMatch()}
                  disabled={loading}
                  className="mf-btn-accent px-4 py-2.5 text-xs font-semibold disabled:opacity-50"
                >
                  {loading ? "Analyzing RFQ..." : sessionId ? "Send Follow-Up Reply" : "Find NCR Suppliers"}
                </button>
                {sessionId ? (
                  <button
                    type="button"
                    onClick={() => void runMatch(undefined, true)}
                    disabled={loading}
                    className="mf-btn-secondary px-3.5 py-2.5 text-xs font-semibold"
                  >
                    Start Fresh
                  </button>
                ) : null}
              </div>

              {turns.length > 0 ? (
                <div className="space-y-1.5 border-t border-[#E3E8EF] pt-3">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Multi-Turn Thread · {sessionId}
                  </div>
                  {turns.map((t, i) => (
                    <div
                      key={`${i}-${t}`}
                      className="rounded-lg border border-[#E3E8EF] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0B1120]"
                    >
                      <span className="mr-2 font-mono font-semibold text-[#2563EB]">
                        #{i + 1}
                      </span>
                      {t}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            {/* Ranking Priority Sliders */}
            <div className="mf-panel p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-[#0B1120]">
                    Supplier Ranking Priorities
                  </h2>
                  <p className="text-xs text-[#64748B]">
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
                  className="text-xs font-medium text-[#2563EB] hover:underline"
                >
                  Reset
                </button>
              </div>

              <div className="space-y-3 pt-1">
                {Object.entries(weights).map(([key, val]) => {
                  const pct = Math.round((val / totalWeight) * 100);
                  return (
                    <div key={key} className="grid grid-cols-12 items-center gap-2 text-xs">
                      <span className="col-span-4 font-medium capitalize text-[#0B1120]">
                        {key}
                      </span>
                      <input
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
                      <span className="col-span-2 text-right font-mono text-[11px] tabular-nums text-[#475569]">
                        {pct}%
                      </span>
                    </div>
                  );
                })}
              </div>

              {result ? (
                <button
                  type="button"
                  onClick={() => void runMatch("apply updated weights", false, weights)}
                  disabled={loading}
                  className="mf-btn-secondary w-full py-2 text-xs font-semibold"
                >
                  Re-Rank Suppliers With New Priorities
                </button>
              ) : null}
            </div>
          </div>

          {/* Right Pane */}
          <div className="space-y-5 lg:col-span-7">
            {error ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-medium text-rose-700">
                {error}
              </div>
            ) : null}

            {loading ? (
              <div className="space-y-4">
                <div className="mf-panel h-32 mf-skeleton" />
                <div className="mf-panel h-44 mf-skeleton" />
              </div>
            ) : result ? (
              <>
                {/* Animated 4-Stage Pipeline Indicator + Extracted Slots */}
                <div className="mf-panel mf-fade-up p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                      {[
                        { label: "1. NLU Parse", done: true },
                        { label: "2. NCR & MOQ Gate", done: result.status !== "clarify" },
                        { label: "3. 7-Factor Rank", done: result.status === "matches" },
                      ].map((st) => (
                        <span
                          key={st.label}
                          className={`rounded-full px-2.5 py-0.5 ${
                            st.done
                              ? "bg-[#EFF6FF] text-[#2563EB]"
                              : "bg-[#F1F5F9] text-[#94A3B8]"
                          }`}
                        >
                          {st.label}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px] text-[#64748B]">
                      <span>{result.extracted.language.toUpperCase()}</span>
                      <span>·</span>
                      <span>{result.latency_ms} ms</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold ${
                          result.status === "matches"
                            ? "bg-emerald-50 text-emerald-700"
                            : result.status === "clarify"
                            ? "bg-amber-50 text-amber-700"
                            : "bg-rose-50 text-rose-700"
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
                      ["Product", result.extracted.product_name ?? "Missing"],
                      ["Specifications", result.extracted.specs.length ? result.extracted.specs.join(", ") : "Standard"],
                      [
                        "Normalized Qty",
                        result.extracted.quantity !== null
                          ? `${result.extracted.quantity.toLocaleString()} ${result.extracted.unit ?? ""}`
                          : "Missing",
                      ],
                      ["NCR Hub", result.extracted.city ?? "Missing"],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-xl border border-[#E3E8EF] bg-[#F8FAFC] p-3">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                          {k}
                        </div>
                        <div className="mt-1 font-mono text-xs font-semibold text-[#0B1120]">
                          {v}
                        </div>
                      </div>
                    ))}
                  </div>

                  {result.question ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-900">
                      <span className="font-semibold">Follow-up required: </span>
                      {result.question}
                    </div>
                  ) : null}

                  {result.diagnostic ? (
                    <div className="rounded-xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-sm text-rose-900">
                      <span className="font-semibold">Eligibility blocker: </span>
                      {result.diagnostic}
                    </div>
                  ) : null}
                </div>

                {/* Ranked Supplier Shortlist */}
                {result.matches.length > 0 ? (
                  <div className="space-y-3.5">
                    {result.matches.map((m, idx) => {
                      const showBreakdown = expandedBreakdownId === m.id;
                      return (
                        <div
                          key={m.id}
                          className={`mf-panel mf-panel-interactive mf-fade-up p-5 space-y-4 mf-stagger-${Math.min(4, idx + 1)}`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2.5">
                                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#EFF6FF] font-mono text-xs font-bold text-[#2563EB]">
                                  {idx + 1}
                                </span>
                                <h3 className="text-base font-bold text-[#0B1120]">
                                  {m.name}
                                </h3>
                                <span className="rounded-md bg-[#F1F5F9] px-2 py-0.5 font-mono text-[11px] text-[#475569]">
                                  {m.city}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-[#64748B]">
                                {m.product_name} · {m.specs.join(", ")} · MOQ {m.moq.toLocaleString()}–{m.capacity.toLocaleString()} {m.unit}
                              </p>
                            </div>

                            <div className="text-right">
                              <div className="font-mono text-2xl font-bold text-[#0B1120]">
                                <AnimatedNumber value={m.score * 100} decimals={1} />
                                <span className="text-xs font-normal text-[#94A3B8]"> / 100</span>
                              </div>
                              <div className="font-mono text-xs font-medium text-[#475569]">
                                ₹{m.unit_price.toLocaleString()}/{m.unit} · {m.lead_time_days}d NCR delivery
                              </div>
                            </div>
                          </div>

                          {/* Animated Composite Score Bar */}
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#059669] transition-[width] duration-700 ease-out"
                              style={{ width: `${Math.min(100, m.score * 100)}%` }}
                            />
                          </div>

                          {/* 4 Key Operational Signals */}
                          <div className="grid grid-cols-4 gap-2 rounded-xl border border-[#E3E8EF] bg-[#F8FAFC] p-3 text-center text-xs">
                            <div>
                              <div className="text-[10px] font-medium text-[#64748B]">Stock Status</div>
                              <div className="mt-0.5 font-mono font-semibold capitalize text-[#0B1120]">
                                {m.availability.replace(/_/g, " ")}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-medium text-[#64748B]">Reply Est.</div>
                              <div className="mt-0.5 font-mono font-semibold text-[#2563EB]">
                                {(m.response_probability * 100).toFixed(0)}%
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-medium text-[#64748B]">Grade Quality</div>
                              <div className="mt-0.5 font-mono font-semibold text-[#0B1120]">
                                {(m.quality * 100).toFixed(0)}%
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-medium text-[#64748B]">Fulfilment Rel.</div>
                              <div className="mt-0.5 font-mono font-semibold text-[#059669]">
                                {(m.reliability * 100).toFixed(0)}%
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap gap-1.5">
                              {m.reasons.map((r) => (
                                <span
                                  key={r}
                                  className="rounded-md border border-[#E3E8EF] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#475569]"
                                >
                                  {r}
                                </span>
                              ))}
                            </div>
                            <button
                              type="button"
                              onClick={() => setExpandedBreakdownId(showBreakdown ? null : m.id)}
                              className="font-mono text-[11px] font-medium text-[#2563EB] hover:underline"
                            >
                              {showBreakdown ? "Hide math ↑" : "Score breakdown ↓"}
                            </button>
                          </div>

                          {showBreakdown ? (
                            <div className="mf-fade-up grid grid-cols-2 gap-2 rounded-xl border border-[#E3E8EF] bg-[#F8FAFC] p-3 font-mono text-[11px] sm:grid-cols-4">
                              {Object.entries(m.score_breakdown).map(([k, pts]) => (
                                <div key={k} className="flex items-center justify-between rounded bg-white px-2 py-1 border border-[#E3E8EF]">
                                  <span className="capitalize text-[#64748B]">{k}</span>
                                  <span className="font-semibold text-[#0B1120]">+{(pts * 100).toFixed(1)}</span>
                                </div>
                              ))}
                            </div>
                          ) : null}

                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3E8EF] pt-3">
                            <div className="flex gap-2">
                              {(["quoted", "accepted", "rejected"] as const).map((action) => (
                                <button
                                  key={action}
                                  type="button"
                                  onClick={() => void sendFeedback(m.id, action)}
                                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                                    feedbackLog[m.id] === action
                                      ? "bg-[#0B1120] text-white"
                                      : "mf-btn-secondary"
                                  }`}
                                >
                                  {action === "quoted" ? "Request Quote" : action}
                                </button>
                              ))}
                            </div>
                            {feedbackLog[m.id] ? (
                              <span className="font-mono text-xs font-semibold text-[#059669]">
                                ✓ Saved ({feedbackLog[m.id]})
                              </span>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </>
            ) : (
              <div className="mf-panel flex h-80 flex-col items-center justify-center p-8 text-center">
                <div className="rounded-full bg-[#EFF6FF] px-3 py-1 font-mono text-xs font-semibold text-[#2563EB]">
                  Ready for RFQ
                </div>
                <h3 className="mt-3 text-base font-bold text-[#0B1120]">
                  Test a Delhi NCR Industrial Requirement
                </h3>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
                  Select any preset chip on the left or write your own requirement in English, Hindi, or Hinglish to inspect multi-turn clarification, hard eligibility filtering, and weighted ranking.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="mf-panel overflow-x-auto p-5 mf-fade-up">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E3E8EF] font-mono text-[11px] uppercase text-[#64748B]">
                <th className="py-2.5 pr-3">ID</th>
                <th className="py-2.5 pr-3">Manufacturer / Trader</th>
                <th className="py-2.5 pr-3">Product</th>
                <th className="py-2.5 pr-3">Specs</th>
                <th className="py-2.5 pr-3">MOQ–Capacity</th>
                <th className="py-2.5 pr-3">Unit Price</th>
                <th className="py-2.5 pr-3">Stock</th>
                <th className="py-2.5 pr-3">NCR Coverage</th>
                <th className="py-2.5">Reply / Rel.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {catalog.map((s) => (
                <tr key={s.id} className="transition-colors hover:bg-[#F8FAFC]">
                  <td className="py-2.5 pr-3 font-mono font-semibold text-[#2563EB]">{s.id}</td>
                  <td className="py-2.5 pr-3 font-semibold text-[#0B1120]">
                    {s.name}
                    <span className="ml-1.5 font-normal text-[#64748B]">({s.city})</span>
                  </td>
                  <td className="py-2.5 pr-3">{s.product_name}</td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-[#64748B]">
                    {s.specs.join(", ")}
                  </td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums">
                    {s.moq}–{s.capacity} {s.unit}
                  </td>
                  <td className="py-2.5 pr-3 font-mono font-medium tabular-nums">₹{s.unit_price}</td>
                  <td className="py-2.5 pr-3 capitalize">{s.availability.replace(/_/g, " ")}</td>
                  <td className="py-2.5 pr-3 text-[#64748B]">{s.serviceable.join(", ")}</td>
                  <td className="py-2.5 font-mono tabular-nums">
                    {(s.response_probability * 100).toFixed(0)}% / {(s.reliability * 100).toFixed(0)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
