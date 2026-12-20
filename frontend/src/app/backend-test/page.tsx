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
import { InspectorTooltip } from "@/components/InspectorTooltip";
import { TiltSurface } from "@/components/TiltSurface";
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
      <div className="border-b border-[#CFCAC0] pb-5">
        <div className="inline-flex items-center gap-2 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2.5 py-1 font-mono text-[11px] font-medium text-[#4A4945]">
          <Activity className="size-3.5 text-[#E0441A]" strokeWidth={1.75} />
          <span>Connectivity Diagnostic</span>
        </div>
        <h1 className="mt-3 font-display text-3xl font-bold text-[#141413]">
          API Service Status
        </h1>
        <p className="mt-1.5 text-sm text-[#4A4945]">
          Verifies live connectivity between Next.js 16 and the FastAPI /health service.
        </p>
      </div>

      <div className="mf-panel space-y-5 p-6 text-sm">
        <div className="grid gap-3 font-mono text-xs sm:grid-cols-3">
          <TiltSurface maxTilt={2.5} className="h-full rounded-[4px]">
            <div className="h-full rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#74716B]">
                <Layers className="size-3.5 text-[#4A4945]" strokeWidth={1.75} />
                <span>Frontend</span>
              </div>
              <div className="mt-1.5 font-semibold text-[#141413]">Next.js 16.5</div>
            </div>
          </TiltSurface>
          <TiltSurface maxTilt={2.5} className="h-full rounded-[4px]">
            <div className="h-full rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#74716B]">
                <Server className="size-3.5 text-[#4A4945]" strokeWidth={1.75} />
                <span>Backend</span>
              </div>
              <div className="mt-1.5 font-semibold text-[#141413]">FastAPI 0.2</div>
            </div>
          </TiltSurface>
          <TiltSurface maxTilt={2.5} className="h-full rounded-[4px]">
            <div className="h-full rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#74716B]">
                <MapPin className="size-3.5 text-[#166534]" strokeWidth={1.75} />
                <span>Region</span>
              </div>
              <div className="mt-1.5 font-semibold text-[#166534]">Delhi NCR</div>
            </div>
          </TiltSurface>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#CFCAC0] pt-4">
          <span className="font-mono text-xs text-[#74716B]">Endpoint · GET /health</span>
          <InspectorTooltip
            title="Re-Ping FastAPI Health"
            description="Dispatches a fresh GET /health probe to the configured FastAPI backend URL and measures exact browser round-trip latency (RTT), service name, and API version."
            meta="Live Probe · GET /health"
          >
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
              <span>
                {loading
                  ? "Pinging /health..."
                  : data || error
                  ? "Re-Ping FastAPI Health"
                  : "Verify API Health"}
              </span>
            </button>
          </InspectorTooltip>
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
          >
            <TiltSurface maxTilt={1.8} className="rounded-[6px]">
              <div
                role="status"
                className="rounded-[6px] border border-[#166534]/30 bg-[#166534]/10 p-5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#166534]">
                    <CheckCircle2 className="size-4" strokeWidth={1.75} />
                    <span>Service Healthy</span>
                  </div>
                  {latencyMs !== null ? (
                    <span className="rounded-full border border-[#166534]/25 bg-[#F5F3EE] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#166534]">
                      {latencyMs} ms RTT
                    </span>
                  ) : null}
                </div>
                <div className="mt-3 grid gap-2 rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] p-3 font-mono text-xs sm:grid-cols-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.06em] text-[#74716B]">status</div>
                    <div className="mt-0.5 font-semibold text-[#166534]">{data.status}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.06em] text-[#74716B]">service</div>
                    <div className="mt-0.5 font-medium text-[#141413]">{data.service}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.06em] text-[#74716B]">version</div>
                    <div className="mt-0.5 tabular-nums text-[#4A4945]">{data.version}</div>
                  </div>
                </div>
              </div>
            </TiltSurface>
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
            className="rounded-[6px] border border-[#B91C1C]/30 bg-[#B91C1C]/10 p-5 text-xs"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-[#B91C1C]">
              <AlertCircle className="size-4" strokeWidth={1.75} />
              <span>Connection Error</span>
            </div>
            <p className="mt-2 font-mono text-[#B91C1C]">{error}</p>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.div>
  );
}
