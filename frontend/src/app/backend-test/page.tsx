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
    <div className="mx-auto max-w-2xl space-y-6 mf-fade-up">
      <div className="border-b border-[#E3E8EF] pb-4">
        <h1 className="font-display text-3xl font-semibold text-[#0B1120]">
          API Service Status
        </h1>
        <p className="mt-1 text-sm text-[#475569]">
          Verifies live connectivity between Next.js 16 and the FastAPI `/health` service.
        </p>
      </div>

      <div className="mf-panel p-6 space-y-4 text-sm">
        <div className="grid grid-cols-3 gap-3 font-mono text-xs">
          <div className="rounded-xl border border-[#E3E8EF] bg-[#F8FAFC] p-3">
            <div className="text-[10px] font-semibold text-[#64748B]">FRONTEND</div>
            <div className="mt-1 font-bold text-[#0B1120]">Next.js 16.5</div>
          </div>
          <div className="rounded-xl border border-[#E3E8EF] bg-[#F8FAFC] p-3">
            <div className="text-[10px] font-semibold text-[#64748B]">BACKEND</div>
            <div className="mt-1 font-bold text-[#0B1120]">FastAPI 0.2</div>
          </div>
          <div className="rounded-xl border border-[#E3E8EF] bg-[#F8FAFC] p-3">
            <div className="text-[10px] font-semibold text-[#64748B]">REGION</div>
            <div className="mt-1 font-bold text-[#059669]">Delhi NCR</div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void checkBackend()}
          disabled={loading}
          className="mf-btn-accent px-4 py-2.5 text-xs font-semibold disabled:opacity-50"
        >
          {loading ? "Pinging /health..." : "Verify API Health"}
        </button>
      </div>

      {data ? (
        <div className="mf-panel mf-fade-up border-l-4 border-l-[#059669] p-5 text-xs">
          <div className="text-sm font-bold text-[#059669]">
            Service Healthy ✓
          </div>
          <p className="mt-1 font-mono text-[#0B1120]">
            status: {data.status} · service: {data.service} · version: {data.version}
          </p>
        </div>
      ) : null}

      {error ? (
        <div className="mf-panel mf-fade-up border-l-4 border-l-[#E11D48] p-5 text-xs">
          <div className="text-sm font-bold text-[#E11D48]">
            Connection Error
          </div>
          <p className="mt-1 font-mono text-[#E11D48]">{error}</p>
        </div>
      ) : null}
    </div>
  );
}
