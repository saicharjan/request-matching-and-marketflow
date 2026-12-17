"use client";

import { useEffect, useState } from "react";
import { SimulatedProxyBadge } from "@/components/SimulatedProxyBadge";
import { apiFetch } from "@/lib/api";
import { getStoredUser } from "@/lib/auth";
import { getVisitorId } from "@/lib/telemetry";
import type { CatalogSupplier, MatchResponse } from "@/lib/types";

const PRESET_PROMPTS = [
  { label: "Exact Spec (Mumbai)", text: "Need 500 kg food-grade PP granules in Mumbai" },
  { label: "Clarify City", text: "Need 25 sheets 6061 2mm aluminum sheet" },
  { label: "Hindi Buyer", text: "मुंबई में 400 किलो फूड ग्रेड पीपी ग्रैन्यूल चाहिए" },
  { label: "Hinglish + Typo", text: "Need 500 pcs corugated boxes in Banglore urgent" },
  { label: "Ton → Kg", text: "Need 1.5 ton food-grade PP granules in Pune" },
  { label: "Below MOQ (No Match)", text: "Need 20 kg food-grade PP granules in Mumbai" },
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

function appendLocalTelemetry(kind: "match" | "feedback", payload: Record<string, unknown>) {
  try {
    const key = "marketflow_local_telemetry";
    const existing = JSON.parse(localStorage.getItem(key) || "[]");
    const next = [
      { kind, recorded_at: new Date().toISOString(), payload },
      ...(Array.isArray(existing) ? existing : []),
    ].slice(0, 100);
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export default function ProcurementPage() {
  const [input, setInput] = useState("Need 500 kg food-grade PP granules in Mumbai");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [turns, setTurns] = useState<string[]>([]);
  const [weights, setWeights] = useState<Record<string, number>>(DEFAULT_WEIGHTS);
  const [result, setResult] = useState<MatchResponse | null>(null);
  const [catalog, setCatalog] = useState<CatalogSupplier[]>([]);
  const [tab, setTab] = useState<"assistant" | "catalog">("assistant");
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
      appendLocalTelemetry("match", {
        session_id: data.session_id,
        query,
        status: data.status,
        extracted: data.extracted,
        diagnostic: data.diagnostic,
        matched_ids: data.matches.map((m) => m.id),
      });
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
      appendLocalTelemetry("feedback", {
        session_id: result.session_id,
        supplier_id: supplierId,
        action,
      });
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
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DFDCD2] pb-4">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-wider text-[#5C6068]">
            Module 01 · Buyer &amp; Supplier Intelligence
          </div>
          <h1 className="mt-1 font-serif text-3xl tracking-tight text-[#121316]">
            B2B Procurement Workbench
          </h1>
        </div>

        <div className="inline-flex rounded-md border border-[#DFDCD2] bg-[#EFECE4] p-0.5 text-xs">
          <button
            onClick={() => setTab("assistant")}
            className={`rounded px-3 py-1.5 font-medium transition ${
              tab === "assistant" ? "bg-white text-[#121316] shadow-xs" : "text-[#5C6068] hover:text-[#121316]"
            }`}
          >
            Buyer Assistant
          </button>
          <button
            onClick={() => setTab("catalog")}
            className={`rounded px-3 py-1.5 font-medium transition ${
              tab === "catalog" ? "bg-white text-[#121316] shadow-xs" : "text-[#5C6068] hover:text-[#121316]"
            }`}
          >
            Supplier Directory ({catalog.length})
          </button>
        </div>
      </div>

      {tab === "assistant" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Pane: Intake & Ranking Weights */}
          <div className="space-y-5 lg:col-span-5">
            <div className="mf-panel p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#121316]">
                  Buyer Requirement Intake
                </h2>
                {sessionId ? (
                  <button
                    onClick={resetConversation}
                    className="font-mono text-[11px] text-[#5C6068] underline underline-offset-2 hover:text-[#121316]"
                  >
                    Clear session
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {PRESET_PROMPTS.map((preset) => (
                  <button
                    key={preset.label}
                    onClick={() => {
                      setInput(preset.text);
                      runMatch(preset.text, true);
                    }}
                    className="rounded border border-[#DFDCD2] bg-[#FAF9F5] px-2.5 py-1 text-[11px] text-[#5C6068] transition hover:border-[#121316] hover:text-[#121316]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={3}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Enter product, specs, quantity, and delivery city (English, Hindi, or Hinglish)..."
                className="w-full rounded-md border border-[#C9C4B8] bg-white p-3 text-sm text-[#121316] placeholder-[#868B94] focus:border-[#121316] focus:outline-none"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => runMatch()}
                  disabled={loading}
                  className="mf-btn-primary px-4 py-2 text-xs font-medium disabled:opacity-50"
                >
                  {loading ? "Matching..." : sessionId ? "Send Follow-Up Turn" : "Find Eligible Suppliers"}
                </button>
                {sessionId ? (
                  <button
                    onClick={() => runMatch(undefined, true)}
                    disabled={loading}
                    className="rounded-md border border-[#C9C4B8] bg-white px-3 py-2 text-xs font-medium text-[#121316] hover:bg-[#EFECE4]"
                  >
                    Start Fresh
                  </button>
                ) : null}
              </div>

              {turns.length > 0 ? (
                <div className="space-y-1.5 border-t border-[#ECEAE2] pt-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#868B94]">
                    Conversation Log · {sessionId}
                  </div>
                  {turns.map((t, i) => (
                    <div
                      key={`${i}-${t}`}
                      className="rounded border border-[#ECEAE2] bg-[#FAF9F5] px-2.5 py-1.5 text-xs text-[#121316]"
                    >
                      <span className="mr-2 font-mono text-[11px] text-[#868B94]">
                        0{i + 1}
                      </span>
                      {t}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="mf-panel p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#121316]">
                  Process B Scoring Weights
                </h2>
                <button
                  onClick={() => {
                    setWeights(DEFAULT_WEIGHTS);
                    if (result && turns.length > 0) {
                      runMatch(turns[turns.length - 1], false, DEFAULT_WEIGHTS);
                    }
                  }}
                  className="font-mono text-[11px] text-[#5C6068] hover:text-[#121316]"
                >
                  Reset
                </button>
              </div>
              <p className="text-xs text-[#5C6068]">
                Normalized server-side across 7 independent criteria.
              </p>
              <div className="space-y-2.5 pt-1">
                {Object.entries(weights).map(([key, val]) => (
                  <div key={key} className="grid grid-cols-12 items-center gap-2 text-xs">
                    <span className="col-span-4 capitalize text-[#121316]">{key}</span>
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
                      className="col-span-6 accent-[#121316]"
                    />
                    <span className="col-span-2 text-right font-mono tabular-nums text-[#5C6068]">
                      {val.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
              {result ? (
                <button
                  onClick={() => runMatch("apply updated weights", false, weights)}
                  disabled={loading}
                  className="w-full rounded-md border border-[#121316] bg-[#FAF9F5] py-2 text-xs font-medium text-[#121316] transition hover:bg-[#EFECE4]"
                >
                  Re-Rank With Updated Weights
                </button>
              ) : null}
            </div>
          </div>

          {/* Right Pane: Spec Sheet & Ranked Results */}
          <div className="space-y-5 lg:col-span-7">
            {error ? (
              <div className="rounded-md border border-[#BE123C]/30 bg-[#FFF1F2] p-4 text-xs text-[#BE123C]">
                {error}
              </div>
            ) : null}

            {result ? (
              <>
                <div className="mf-panel p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[#121316]">
                      Normalized RFQ Specification
                    </h2>
                    <div className="flex items-center gap-2 font-mono text-[11px] text-[#5C6068]">
                      <span>lang:{result.extracted.language}</span>
                      <span>·</span>
                      <span>{result.latency_ms}ms</span>
                      <span
                        className={`rounded px-2 py-0.5 font-medium ${
                          result.status === "matches"
                            ? "bg-[#ECFDF5] text-[#0D7A5F]"
                            : result.status === "clarify"
                            ? "bg-[#FFF7ED] text-[#C2410C]"
                            : "bg-[#FFF1F2] text-[#BE123C]"
                        }`}
                      >
                        {result.status}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {[
                      ["Product", result.extracted.product_name ?? "Missing"],
                      ["Specs", result.extracted.specs.length ? result.extracted.specs.join(", ") : "Any"],
                      [
                        "Quantity",
                        result.extracted.quantity !== null
                          ? `${result.extracted.quantity} ${result.extracted.unit ?? ""}`
                          : "Missing",
                      ],
                      ["City", result.extracted.city ?? "Missing"],
                      ["Parser", result.extracted.extraction_source],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded border border-[#ECEAE2] bg-[#FAF9F5] p-2.5">
                        <div className="font-mono text-[10px] uppercase text-[#868B94]">{k}</div>
                        <div className="mt-0.5 font-mono text-xs font-medium text-[#121316]">{v}</div>
                      </div>
                    ))}
                  </div>

                  {result.question ? (
                    <div className="border-l-2 border-[#C2410C] bg-[#FFF7ED] px-4 py-3 text-sm text-[#7C2D12]">
                      <span className="font-semibold">Clarification needed: </span>
                      {result.question}
                    </div>
                  ) : null}

                  {result.diagnostic ? (
                    <div className="border-l-2 border-[#BE123C] bg-[#FFF1F2] px-4 py-3 text-sm text-[#881337]">
                      <span className="font-semibold">Eligibility Blocker: </span>
                      {result.diagnostic}
                    </div>
                  ) : null}
                </div>

                {result.matches.length > 0 ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold text-[#121316]">
                        Shortlisted Suppliers ({result.matches.length})
                      </h2>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[#5C6068]">
                          Response &amp; reliability scored separately
                        </span>
                        <SimulatedProxyBadge />
                      </div>
                    </div>

                    {result.matches.map((m, idx) => (
                      <div key={m.id} className="mf-panel mf-panel-interactive mf-fade-up p-5 space-y-3.5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-[#868B94]">
                                0{idx + 1}
                              </span>
                              <h3 className="text-base font-semibold text-[#121316]">
                                {m.name}
                              </h3>
                              <span className="font-mono text-xs text-[#5C6068]">
                                {m.id} · {m.city}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-[#5C6068]">
                              {m.product_name} · Specs: {m.specs.join(", ")} · MOQ {m.moq}–{m.capacity} {m.unit}
                            </p>
                          </div>

                          <div className="text-right">
                            <div className="font-mono text-xl font-semibold tabular-nums text-[#121316]">
                              {(m.score * 100).toFixed(1)}
                              <span className="text-xs font-normal text-[#868B94]"> / 100</span>
                            </div>
                            <div className="font-mono text-xs text-[#5C6068]">
                              ₹{m.unit_price}/{m.unit} · {m.lead_time_days}d lead
                            </div>
                          </div>
                        </div>

                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                          <div
                            className="h-full rounded-full bg-[#0D7A5F] transition-[width] duration-500 ease-out"
                            style={{ width: `${Math.min(100, m.score * 100)}%` }}
                          />
                        </div>

                        <div className="space-y-1.5 rounded border border-[#ECEAE2] bg-[#FAF9F5] p-3 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[10px] uppercase text-[#868B94]">
                              Supplier Performance Estimates
                            </span>
                            <SimulatedProxyBadge />
                          </div>
                          <div className="grid grid-cols-4 gap-2 text-center">
                            <div>
                              <div className="text-[10px] text-[#5C6068]">Availability</div>
                              <div className="font-mono font-medium text-[#121316]">{m.availability}</div>
                            </div>
                            <div>
                              <div className="text-[10px] text-[#5C6068]">Est. Response</div>
                              <div className="font-mono font-medium text-[#1D4ED8]">
                                {(m.response_probability * 100).toFixed(0)}%
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-[#5C6068]">Quality</div>
                              <div className="font-mono font-medium text-[#121316]">
                                {(m.quality * 100).toFixed(0)}%
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-[#5C6068]">Reliability</div>
                              <div className="font-mono font-medium text-[#0D7A5F]">
                                {(m.reliability * 100).toFixed(0)}%
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {m.reasons.map((r) => (
                            <span
                              key={r}
                              className="rounded border border-[#DFDCD2] bg-white px-2 py-0.5 text-[11px] text-[#5C6068]"
                            >
                              {r}
                            </span>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ECEAE2] pt-3">
                          <div className="flex gap-2">
                            {(["quoted", "accepted", "rejected"] as const).map((action) => (
                              <button
                                key={action}
                                onClick={() => sendFeedback(m.id, action)}
                                className={`rounded px-3 py-1 text-xs font-medium capitalize transition ${
                                  feedbackLog[m.id] === action
                                    ? "bg-[#121316] text-white"
                                    : "border border-[#C9C4B8] bg-white text-[#121316] hover:bg-[#EFECE4]"
                                }`}
                              >
                                {action === "quoted" ? "Request Quote" : action}
                              </button>
                            ))}
                          </div>
                          {feedbackLog[m.id] ? (
                            <span className="font-mono text-[11px] text-[#0D7A5F]">
                              Recorded: {feedbackLog[m.id]}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}

                <p className="rounded border border-[#DFDCD2] bg-[#FAF9F5] p-3 text-[11px] text-[#5C6068]">
                  {result.notice}
                </p>
              </>
            ) : (
              <div className="mf-panel flex h-72 flex-col items-center justify-center p-6 text-center text-sm text-[#5C6068]">
                <p>Submit a buyer requirement or pick a preset to inspect extraction, eligibility filtering, and weighted ranking.</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="mf-panel overflow-x-auto p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#5C6068]">
              Synthetic demonstration catalog ({catalog.length} suppliers). Response, quality, and reliability figures are labelled estimates.
            </p>
            <SimulatedProxyBadge />
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#DFDCD2] font-mono text-[11px] uppercase text-[#5C6068]">
                <th className="py-2 pr-3">ID</th>
                <th className="py-2 pr-3">Supplier</th>
                <th className="py-2 pr-3">Product</th>
                <th className="py-2 pr-3">Specs</th>
                <th className="py-2 pr-3">MOQ–Cap</th>
                <th className="py-2 pr-3">Price</th>
                <th className="py-2 pr-3">Avail</th>
                <th className="py-2 pr-3">Serviceable</th>
                <th className="py-2 pr-3">Resp / Rel</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEAE2]">
              {catalog.map((s) => (
                <tr key={s.id} className="text-[#121316]">
                  <td className="py-2.5 pr-3 font-mono font-medium text-[#1D4ED8]">{s.id}</td>
                  <td className="py-2.5 pr-3 font-medium">{s.name}</td>
                  <td className="py-2.5 pr-3">{s.product_name}</td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-[#5C6068]">
                    {s.specs.join(", ")}
                  </td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums">
                    {s.moq}–{s.capacity} {s.unit}
                  </td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums">₹{s.unit_price}</td>
                  <td className="py-2.5 pr-3">{s.availability}</td>
                  <td className="py-2.5 pr-3 text-[#5C6068]">{s.serviceable.join(", ")}</td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums">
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
