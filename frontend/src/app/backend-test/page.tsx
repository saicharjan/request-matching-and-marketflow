"use client";

import { useState } from "react";
import { getApiBaseUrl } from "@/lib/api";

type HealthResponse = {
  status: "ok";
  service: string;
  version: string;
};

export default function BackendTestPage() {
  const [data, setData] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function checkBackend() {
    setLoading(true);
    setData(null);
    setError(null);

    try {
      const apiUrl = getApiBaseUrl();
      const response = await fetch(`${apiUrl}/health`);

      if (!response.ok) {
        throw new Error(`Backend returned HTTP ${response.status}`);
      }

      const result: HealthResponse = await response.json();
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
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="border-b border-[#DFDCD2] pb-4">
        <div className="font-mono text-[11px] uppercase tracking-wider text-[#5C6068]">
          Infrastructure Diagnostic
        </div>
        <h1 className="mt-1 font-serif text-3xl tracking-tight text-[#121316]">
          FastAPI Backend Connection Check
        </h1>
        <p className="mt-1 text-sm text-[#5C6068]">
          Verifies that the Next.js App Router frontend can reach the FastAPI `/health` endpoint.
        </p>
      </div>

      <div className="mf-panel p-5 space-y-3 text-sm">
        <div className="grid grid-cols-3 gap-2 font-mono text-xs">
          <div className="rounded border border-[#ECEAE2] bg-[#FAF9F5] p-3">
            <div className="text-[#868B94]">FRONTEND</div>
            <div className="mt-1 font-semibold text-[#121316]">Next.js 16</div>
          </div>
          <div className="rounded border border-[#ECEAE2] bg-[#FAF9F5] p-3">
            <div className="text-[#868B94]">BACKEND</div>
            <div className="mt-1 font-semibold text-[#121316]">FastAPI</div>
          </div>
          <div className="rounded border border-[#ECEAE2] bg-[#FAF9F5] p-3">
            <div className="text-[#868B94]">ENDPOINT</div>
            <div className="mt-1 font-semibold text-[#121316]">GET /health</div>
          </div>
        </div>

        <button
          onClick={checkBackend}
          disabled={loading}
          className="rounded-md bg-[#121316] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#272A30] disabled:opacity-50"
        >
          {loading ? "Connecting..." : "Run Health Check"}
        </button>
      </div>

      {data && (
        <div className="mf-panel border-l-4 border-l-[#0D7A5F] p-5 space-y-1.5 text-xs">
          <h2 className="text-sm font-semibold text-[#0D7A5F]">
            Backend connection healthy
          </h2>
          <p className="font-mono text-[#121316]">
            status: {data.status} · service: {data.service} · version: {data.version}
          </p>
        </div>
      )}

      {error && (
        <div className="mf-panel border-l-4 border-l-[#BE123C] p-5 space-y-1.5 text-xs">
          <h2 className="text-sm font-semibold text-[#BE123C]">
            Backend connection failed
          </h2>
          <p className="font-mono text-[#BE123C]">{error}</p>
        </div>
      )}
    </div>
  );
}
