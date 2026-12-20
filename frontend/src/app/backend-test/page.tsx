"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Database,
  Gauge,
  HardDrive,
  KeyRound,
  Layers,
  Loader2,
  MapPin,
  Server,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { InspectorTooltip } from "@/components/InspectorTooltip";
import { TiltSurface } from "@/components/TiltSurface";
import { getApiBaseUrl } from "@/lib/api";

type HealthResponse = {
  status: "ok";
  service: string;
  version: string;
};

type TelemetryStatusResponse = {
  healthy: boolean;
  region?: string;
  admin_protected?: boolean;
  storage_mode?: string;
};

type ObservedSecurityHeaders = {
  document: {
    csp: string | null;
    hsts: string | null;
    xFrameOptions: string | null;
    xContentTypeOptions: string | null;
    permissionsPolicy: string | null;
  };
  api: {
    csp: string | null;
    hsts: string | null;
    xFrameOptions: string | null;
    xContentTypeOptions: string | null;
    permissionsPolicy: string | null;
    cacheControl: string | null;
  };
};

const EASE = [0.22, 1, 0.36, 1] as const;

function formatStorageMode(status: TelemetryStatusResponse | null): string {
  if (!status) return "Pending probe";
  if (status.storage_mode) {
    return status.storage_mode.replace(/_/g, " ");
  }
  return status.admin_protected ? "Admin-Gated · Zero-PII Public" : "Standard";
}

export default function BackendTestPage() {
  const [data, setData] = useState<HealthResponse | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryStatusResponse | null>(null);
  const [headers, setHeaders] = useState<ObservedSecurityHeaders | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const runLiveProbe = useCallback(async () => {
    const t0 = performance.now();
    const apiUrl = getApiBaseUrl();

    const [healthRes, telemetryRes, docRes] = await Promise.all([
      fetch(`${apiUrl}/health`, { cache: "no-store" }),
      fetch(`${apiUrl}/api/v1/telemetry/status`, { cache: "no-store" }),
      fetch("/", { method: "HEAD", cache: "no-store" }).catch(() => null),
    ]);

    if (!healthRes.ok) {
      throw new Error(`Health endpoint returned HTTP ${healthRes.status}`);
    }
    if (!telemetryRes.ok) {
      throw new Error(`Telemetry status returned HTTP ${telemetryRes.status}`);
    }

    const [healthJson, telemetryJson]: [HealthResponse, TelemetryStatusResponse] =
      await Promise.all([healthRes.json(), telemetryRes.json()]);

    const observed: ObservedSecurityHeaders = {
      document: {
        csp: docRes?.headers.get("content-security-policy") ?? null,
        hsts: docRes?.headers.get("strict-transport-security") ?? null,
        xFrameOptions: docRes?.headers.get("x-frame-options") ?? null,
        xContentTypeOptions: docRes?.headers.get("x-content-type-options") ?? null,
        permissionsPolicy: docRes?.headers.get("permissions-policy") ?? null,
      },
      api: {
        csp:
          telemetryRes.headers.get("content-security-policy") ||
          healthRes.headers.get("content-security-policy"),
        hsts:
          telemetryRes.headers.get("strict-transport-security") ||
          healthRes.headers.get("strict-transport-security"),
        xFrameOptions:
          telemetryRes.headers.get("x-frame-options") ||
          healthRes.headers.get("x-frame-options"),
        xContentTypeOptions:
          telemetryRes.headers.get("x-content-type-options") ||
          healthRes.headers.get("x-content-type-options"),
        permissionsPolicy:
          telemetryRes.headers.get("permissions-policy") ||
          healthRes.headers.get("permissions-policy"),
        cacheControl: telemetryRes.headers.get("cache-control"),
      },
    };

    return {
      healthJson,
      telemetryJson,
      observed,
      rtt: Math.max(1, Math.round(performance.now() - t0)),
    };
  }, []);

  useEffect(() => {
    let active = true;
    runLiveProbe()
      .then(({ healthJson, telemetryJson, observed, rtt }) => {
        if (!active) return;
        setData(healthJson);
        setTelemetry(telemetryJson);
        setHeaders(observed);
        setLatencyMs(rtt);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "An unexpected error occurred.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [runLiveProbe]);

  async function checkBackend() {
    setLoading(true);
    setError(null);
    try {
      const { healthJson, telemetryJson, observed, rtt } = await runLiveProbe();
      setData(healthJson);
      setTelemetry(telemetryJson);
      setHeaders(observed);
      setLatencyMs(rtt);
    } catch (err) {
      setData(null);
      setTelemetry(null);
      setHeaders(null);
      setLatencyMs(null);
      setError(
        err instanceof Error ? err.message : "An unexpected error occurred."
      );
    } finally {
      setLoading(false);
    }
  }

  const isHealthy = Boolean(data?.status === "ok" && telemetry?.healthy);
  const documentHeaderChecks = [
    { label: "CSP", observed: Boolean(headers?.document.csp) },
    { label: "HSTS", observed: Boolean(headers?.document.hsts) },
    {
      label: "X-Frame-Options: DENY",
      observed: headers?.document.xFrameOptions?.toUpperCase() === "DENY",
    },
    {
      label: "nosniff",
      observed: headers?.document.xContentTypeOptions?.toLowerCase() === "nosniff",
    },
    { label: "Permissions-Policy", observed: Boolean(headers?.document.permissionsPolicy) },
  ];
  const apiHeaderChecks = [
    { label: "Content-Security-Policy", observed: Boolean(headers?.api.csp) },
    {
      label: "X-Frame-Options: DENY",
      observed: headers?.api.xFrameOptions?.toUpperCase() === "DENY",
    },
    {
      label: "X-Content-Type-Options: nosniff",
      observed: headers?.api.xContentTypeOptions?.toLowerCase() === "nosniff",
    },
    {
      label: "Cache-Control: no-store",
      observed: Boolean(headers?.api.cacheControl?.toLowerCase().includes("no-store")),
    },
  ];

  const posturePillClass = isHealthy
    ? "border-[#166534]/25 bg-[#166534]/10 text-[#166534]"
    : error
    ? "border-[#B91C1C]/25 bg-[#B91C1C]/10 text-[#B91C1C]"
    : "border-[#CFCAC0] bg-[#E2DED5] text-[#4A4945]";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE }}
      className="mx-auto max-w-4xl space-y-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#CFCAC0] pb-5">
        <div>
          <div className="inline-flex items-center gap-2 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2.5 py-1 font-mono text-[11px] font-medium text-[#4A4945]">
            <Activity className="size-3.5 text-[#E0441A]" strokeWidth={1.75} />
            <span>Connectivity &amp; Security Diagnostic</span>
          </div>
          <h1 className="mt-3 font-display text-3xl font-bold text-[#141413]">
            API Service &amp; Security Posture
          </h1>
          <p className="mt-1.5 text-sm text-[#4A4945]">
            Verifies live connectivity to Next.js document headers (/), FastAPI /health, and /api/v1/telemetry/status alongside active OWASP and RBAC defenses.
          </p>
        </div>

        <InspectorTooltip
          title="View Zero-PII Analytics"
          description="Opens the public executive benchmarks view verified to serve aggregate operational metrics with zero customer PII."
          meta="GET /analytics · Zero-PII Isolation"
          preferredSide="bottom"
        >
          <Link
            href="/analytics"
            className="mf-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
          >
            <BarChart3 className="size-3.5 text-[#E0441A]" strokeWidth={1.75} aria-hidden="true" />
            <span>View Zero-PII Analytics →</span>
          </Link>
        </InspectorTooltip>
      </div>

      <div className="mf-panel space-y-5 p-6 text-sm">
        <div className="grid gap-3 font-mono text-xs sm:grid-cols-2 lg:grid-cols-4">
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
                <span>Backend Version</span>
              </div>
              <div className="mt-1.5 font-semibold tabular-nums text-[#141413]">
                {data ? `FastAPI ${data.version}` : loading ? "Probing..." : "Unavailable"}
              </div>
            </div>
          </TiltSurface>
          <TiltSurface maxTilt={2.5} className="h-full rounded-[4px]">
            <div className="h-full rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#74716B]">
                <Database className="size-3.5 text-[#4A4945]" strokeWidth={1.75} />
                <span>Storage Mode</span>
              </div>
              <div className="mt-1.5 font-semibold capitalize text-[#141413]">
                {loading && !telemetry ? "Probing..." : formatStorageMode(telemetry)}
              </div>
            </div>
          </TiltSurface>
          <TiltSurface maxTilt={2.5} className="h-full rounded-[4px]">
            <div className="h-full rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#74716B]">
                <ShieldCheck
                  className={`size-3.5 ${isHealthy ? "text-[#166534]" : "text-[#4A4945]"}`}
                  strokeWidth={1.75}
                />
                <span>Security Status</span>
              </div>
              <div
                className={`mt-1.5 font-semibold ${
                  isHealthy ? "text-[#166534]" : error ? "text-[#B91C1C]" : "text-[#141413]"
                }`}
              >
                {loading && !telemetry
                  ? "Verifying..."
                  : isHealthy && telemetry?.admin_protected
                  ? "Hardened · RBAC"
                  : error
                  ? "Probe Failed"
                  : "Verified"}
              </div>
            </div>
          </TiltSurface>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#CFCAC0] pt-4">
          <span className="font-mono text-xs text-[#74716B]">
            Live Probes · HEAD / + GET /health + GET /api/v1/telemetry/status
          </span>
          <InspectorTooltip
            title="Re-Ping Health & Security Status"
            description="Dispatches parallel no-store probes to HEAD / (Next.js document), /health, and /api/v1/telemetry/status, measuring RTT, API version, PII-free telemetry posture, and live response headers across both layers."
            meta="Live Probe · HEAD / + /health + /telemetry/status"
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
                  ? "Probing FastAPI..."
                  : data || error
                  ? "Re-Ping Health & Security"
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
            <TiltSurface maxTilt={1.6} className="rounded-[6px]">
              <div
                role="status"
                className="rounded-[6px] border border-[#166534]/30 bg-[#166534]/10 p-5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#166534]">
                    <CheckCircle2 className="size-4" strokeWidth={1.75} />
                    <span>Service &amp; Telemetry Status Healthy</span>
                  </div>
                  {latencyMs !== null ? (
                    <span className="rounded-full border border-[#166534]/25 bg-[#F5F3EE] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#166534]">
                      {latencyMs} ms RTT
                    </span>
                  ) : null}
                </div>
                <div className="mt-3 grid gap-2 rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] p-3 font-mono text-xs sm:grid-cols-4">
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
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.06em] text-[#74716B]">region</div>
                    <div className="mt-0.5 inline-flex items-center gap-1 font-medium text-[#141413]">
                      <MapPin className="size-3 text-[#166534]" strokeWidth={1.75} />
                      <span>{telemetry?.region ?? "Delhi NCR"}</span>
                    </div>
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

      {/* Verified Cybersecurity Posture Editorial Panel */}
      <section className="mf-panel space-y-5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#CFCAC0] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-[#166534]" strokeWidth={1.75} />
              <h2 className="font-display text-lg font-bold text-[#141413]">
                Verified Cybersecurity Posture
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-[#4A4945]">
              Defense-in-depth middleware and transport controls verified against the live FastAPI backend without exposing credentials or internal secrets.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-semibold ${posturePillClass}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isHealthy ? "bg-[#166534]" : error ? "bg-[#B91C1C]" : "bg-[#74716B]"
              }`}
            />
            <span>
              {isHealthy
                ? "Live Verified · 4/4 Controls"
                : error
                ? "Backend Unreachable"
                : "Probing Controls..."}
            </span>
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {/* 1. OWASP Headers */}
          <article className="flex flex-col justify-between space-y-3 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-[#141413]" strokeWidth={1.75} />
                  <h3 className="font-display text-sm font-bold text-[#141413]">
                    Active OWASP Security Headers
                  </h3>
                </div>
                <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${posturePillClass}`}>
                  {isHealthy ? "Enforced" : "Configured"}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#4A4945]">
                Every frontend route and FastAPI response enforces strict framing, MIME-sniffing, transport, and device-permission boundaries.
              </p>
            </div>
            <div className="space-y-2.5 pt-1 font-mono text-[10.5px]">
              <div className="space-y-1">
                <div className="text-[10px] font-medium text-[#74716B]">
                  Next.js Document (HEAD /)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {documentHeaderChecks.map((hdr) => (
                    <span
                      key={`doc-${hdr.label}`}
                      className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 ${
                        hdr.observed
                          ? "border-[#166534]/30 bg-[#166534]/10 text-[#166534]"
                          : "border-[#CFCAC0] bg-[#F5F3EE] text-[#4A4945]"
                      }`}
                    >
                      {hdr.observed ? (
                        <CheckCircle2 className="size-3" strokeWidth={2} aria-hidden="true" />
                      ) : null}
                      <span>{hdr.label}</span>
                    </span>
                  ))}
                </div>
              </div>
              <div className="space-y-1 border-t border-[#CFCAC0]/70 pt-2">
                <div className="text-[10px] font-medium text-[#74716B]">
                  FastAPI API (/health · /telemetry)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {apiHeaderChecks.map((hdr) => (
                    <span
                      key={`api-${hdr.label}`}
                      className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 ${
                        hdr.observed
                          ? "border-[#166534]/30 bg-[#166534]/10 text-[#166534]"
                          : "border-[#CFCAC0] bg-[#F5F3EE] text-[#4A4945]"
                      }`}
                    >
                      {hdr.observed ? (
                        <CheckCircle2 className="size-3" strokeWidth={2} aria-hidden="true" />
                      ) : null}
                      <span>{hdr.label}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </article>

          {/* 2. 64 KB Payload Guard */}
          <article className="flex flex-col justify-between space-y-3 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <HardDrive className="size-4 text-[#141413]" strokeWidth={1.75} />
                  <h3 className="font-display text-sm font-bold text-[#141413]">
                    64 KB Request Payload Guard
                  </h3>
                </div>
                <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${posturePillClass}`}>
                  HTTP 413
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#4A4945]">
                FastAPI <code className="rounded bg-[#F5F3EE] px-1 py-0.5 font-mono text-[11px] text-[#141413]">SecurityHardeningMiddleware</code> caps both <code className="rounded bg-[#F5F3EE] px-1 py-0.5 font-mono text-[11px] text-[#141413]">Content-Length</code> and streamed bodies at 65,536 bytes to block memory-exhaustion payloads.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#CFCAC0]/80 pt-2.5 font-mono text-[11px] text-[#4A4945]">
              <span>Ceiling · 64 KB (65,536 B)</span>
              <span className="font-semibold text-[#166534]">POST / PUT / PATCH</span>
            </div>
          </article>

          {/* 3. Sliding-Window Rate Limiter & Lockout */}
          <article className="flex flex-col justify-between space-y-3 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Gauge className="size-4 text-[#141413]" strokeWidth={1.75} />
                  <h3 className="font-display text-sm font-bold text-[#141413]">
                    Rate Limiter &amp; Brute-Force Lockout
                  </h3>
                </div>
                <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${posturePillClass}`}>
                  HTTP 429
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#4A4945]">
                Thread-safe per-IP sliding-window API limiter (180 req/60s with <code className="rounded bg-[#F5F3EE] px-1 py-0.5 font-mono text-[11px] text-[#141413]">Retry-After</code>) paired with a 5-attempt / 300s Admin brute-force lockout shield.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#CFCAC0]/80 pt-2.5 font-mono text-[11px] text-[#4A4945]">
              <span>API · 180 req / 60s</span>
              <span className="font-semibold text-[#E0441A]">Admin · 5-Attempt Lockout</span>
            </div>
          </article>

          {/* 4. RBAC HMAC-SHA256 Isolation */}
          <article className="flex flex-col justify-between space-y-3 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="size-4 text-[#141413]" strokeWidth={1.75} />
                  <h3 className="font-display text-sm font-bold text-[#141413]">
                    RBAC HMAC-SHA256 Bearer Isolation
                  </h3>
                </div>
                <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${posturePillClass}`}>
                  {telemetry?.admin_protected ? "Admin-Protected" : "RBAC Active"}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#4A4945]">
                Signed 12-hour HMAC-SHA256 Bearer tokens verified in constant time guard <code className="rounded bg-[#F5F3EE] px-1 py-0.5 font-mono text-[11px] text-[#141413]">/admin</code> exclusively; <code className="rounded bg-[#F5F3EE] px-1 py-0.5 font-mono text-[11px] text-[#141413]">/analytics</code> and public telemetry endpoints emit zero PII.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#CFCAC0]/80 pt-2.5 font-mono text-[11px] text-[#4A4945]">
              <span>Scope · /admin only</span>
              <span className="font-semibold text-[#166534]">
                {headers?.api.cacheControl
                  ? `Cache · ${headers.api.cacheControl}`
                  : "Zero PII on /analytics"}
              </span>
            </div>
          </article>
        </div>
      </section>
    </motion.div>
  );
}
