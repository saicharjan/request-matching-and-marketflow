"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Layers,
  Loader2,
  MapPin,
  Server,
} from "lucide-react";
import { useState } from "react";
import { getApiBaseUrl } from "@/lib/api";

type HealthResponse = {
  status: "ok";
  service: string;
  version: string;
};

const EASE = [0.22, 1, 0.36, 1] as const;

export default function BackendTestPage() {
  const [data, setData] = useState<HealthResponse | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function checkBackend() {
    setLoading(true);
    setData(null);
    setLatencyMs(null);
    setError(null);
    const t0 = performance.now();

    try {
      const apiUrl = getApiBaseUrl();
      const response = await fetch(`${apiUrl}/health`);

      if (!response.ok) {
        throw new Error(`Backend returned HTTP ${response.status}`);
      }

      const result: HealthResponse = await response.json();
      setLatencyMs(Math.max(1, Math.round(performance.now() - t0)));
      setData(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "An unexpected error occurred."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE }}
      className="mx-auto max-w-2xl space-y-6"
    >
      <div className="border-b border-white/[0.08] pb-5">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-xs font-medium text-[#94A3B8]">
          <Activity className="size-3.5 text-[#60A5FA]" strokeWidth={1.75} />
          <span>Connectivity Diagnostic</span>
        </div>
        <h1 className="mt-3 font-display text-3xl font-semibold text-[#F8FAFC]">
          API Service Status
        </h1>
        <p className="mt-1.5 text-sm text-[#94A3B8]">
          Verifies live connectivity between Next.js 16 and the FastAPI /health service.
        </p>
      </div>

      <div className="mf-panel space-y-5 p-6 text-sm">
        <div className="grid gap-3 font-mono text-xs sm:grid-cols-3">
          <div className="rounded-xl border border-white/[0.08] bg-[#0B101C]/80 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
              <Layers className="size-3.5 text-[#94A3B8]" strokeWidth={1.75} />
              <span>Frontend</span>
            </div>
            <div className="mt-1.5 font-semibold text-[#F8FAFC]">Next.js 16.5</div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#0B101C]/80 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
              <Server className="size-3.5 text-[#94A3B8]" strokeWidth={1.75} />
              <span>Backend</span>
            </div>
            <div className="mt-1.5 font-semibold text-[#F8FAFC]">FastAPI 0.2</div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#0B101C]/80 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
              <MapPin className="size-3.5 text-emerald-400" strokeWidth={1.75} />
              <span>Region</span>
            </div>
            <div className="mt-1.5 font-semibold text-[#34D399]">Delhi NCR</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
          <span className="font-mono text-xs text-[#64748B]">Endpoint · GET /health</span>
          <button
            type="button"
            onClick={() => void checkBackend()}
            disabled={loading}
            className="mf-btn-accent inline-flex items-center gap-2 px-4 py-2.5 text-xs disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="size-3.5 animate-spin" strokeWidth={1.75} />
            ) : (
              <Activity className="size-3.5" strokeWidth={1.75} />
            )}
            <span>{loading ? "Pinging /health..." : "Verify API Health"}</span>
          </button>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {data ? (
          <motion.div
            key="health-ok"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: EASE }}
            role="status"
            className="mf-panel border-emerald-500/25 bg-emerald-500/[0.06] p-5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                <CheckCircle2 className="size-4" strokeWidth={1.75} />
                <span>Service Healthy</span>
              </div>
              {latencyMs !== null ? (
                <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-emerald-300">
                  {latencyMs} ms RTT
                </span>
              ) : null}
            </div>
            <div className="mt-3 grid gap-2 rounded-xl border border-white/[0.06] bg-[#05070C]/60 p-3 font-mono text-xs sm:grid-cols-3">
              <div>
                <div className="text-[10px] text-[#64748B]">status</div>
                <div className="mt-0.5 text-emerald-300">{data.status}</div>
              </div>
              <div>
                <div className="text-[10px] text-[#64748B]">service</div>
                <div className="mt-0.5 text-[#F8FAFC]">{data.service}</div>
              </div>
              <div>
                <div className="text-[10px] text-[#64748B]">version</div>
                <div className="mt-0.5 tabular-nums text-[#CBD5E1]">{data.version}</div>
              </div>
            </div>
          </motion.div>
        ) : null}

        {error ? (
          <motion.div
            key="health-error"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: EASE }}
            role="alert"
            className="mf-panel border-rose-500/25 bg-rose-500/[0.06] p-5 text-xs"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-rose-300">
              <AlertCircle className="size-4" strokeWidth={1.75} />
              <span>Connection Error</span>
            </div>
            <p className="mt-2 font-mono text-rose-300/90">{error}</p>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.div>
  );
}
