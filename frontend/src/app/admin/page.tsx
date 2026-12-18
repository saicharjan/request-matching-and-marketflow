"use client";

import { useEffect, useState } from "react";
import {
  adminFetch,
  clearAdminSession,
  isAdminAuthenticated,
  loginAdmin,
} from "@/lib/admin";

type CustomerRow = {
  id: string;
  email: string;
  full_name: string | null;
  company: string | null;
  role: string;
  created_at: string;
};

type CentralEventRow = {
  id: number;
  kind: string;
  recorded_at: string;
  payload: Record<string, unknown>;
};

type AdminExportPayload = {
  exported_at: string;
  storage_mode: string;
  supabase?: {
    configured: boolean;
    reachable: boolean;
    detail: string;
    telemetry_rows?: number;
    customers?: number;
  };
  counts: {
    active_sessions: number;
    match_events: number;
    feedback: number;
    simulation_runs: number;
    client_events: number;
  };
  central_customers: CustomerRow[];
  central_events: CentralEventRow[];
  central_error: string | null;
  match_events: Record<string, unknown>[];
  feedback: Record<string, unknown>[];
  simulation_runs: Record<string, unknown>[];
};

export default function AdminConsolePage() {
  const [authed, setAuthed] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [data, setData] = useState<AdminExportPayload | null>(null);
  const [activeTab, setActiveTab] = useState<"searches" | "customers" | "feedback">("searches");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const snap = await adminFetch<AdminExportPayload>("/api/v1/telemetry/export");
      setData(snap);
      setAuthed(true);
    } catch (err) {
      setAuthed(false);
      setData(null);
      setError(err instanceof Error ? err.message : "Failed to load admin console.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!isAdminAuthenticated()) return;
    let active = true;
    adminFetch<AdminExportPayload>("/api/v1/telemetry/export")
      .then((snap) => {
        if (!active) return;
        setData(snap);
        setAuthed(true);
      })
      .catch((err) => {
        if (!active) return;
        setAuthed(false);
        setData(null);
        setError(err instanceof Error ? err.message : "Failed to load admin console.");
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await loginAdmin(keyInput);
      setKeyInput("");
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid admin credentials.");
      setLoading(false);
    }
  }

  function handleLogout() {
    clearAdminSession();
    setAuthed(false);
    setData(null);
  }

  async function downloadVerifiedTelemetryJson() {
    setError(null);
    try {
      // Always fetch fresh verified snapshot using signed admin token — never downloads if unauthorized
      const fresh = await adminFetch<AdminExportPayload>("/api/v1/telemetry/export");
      setData(fresh);
      const blob = new Blob([JSON.stringify(fresh, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `marketflow-admin-telemetry-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setAuthed(false);
      setError(err instanceof Error ? err.message : "Unauthorized export blocked.");
    }
  }

  function downloadCustomersCsv() {
    if (!data || !authed) return;
    const header = "id,email,full_name,company,role,created_at\n";
    const rows = data.central_customers
      .map((c) =>
        [c.id, c.email, c.full_name ?? "", c.company ?? "", c.role, c.created_at]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `marketflow-customers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Extract structured feeds from central Supabase telemetry (falling back to local instance events in local dev)
  const searchRows = data
    ? data.central_events.length > 0
      ? data.central_events
          .filter((e) => e.kind === "match_event")
          .map((e) => ({
            time: e.recorded_at,
            actor: String(e.payload.user_email || e.payload.visitor_id || "anonymous"),
            query: String(e.payload.query_text || ""),
            status: String(e.payload.status || ""),
            diagnostic: e.payload.diagnostic ? String(e.payload.diagnostic) : null,
            matches: Array.isArray(e.payload.matched_ids) ? e.payload.matched_ids.join(", ") : "",
          }))
      : data.match_events.map((m) => ({
          time: String(m.created_at || ""),
          actor: String(m.user_email || m.visitor_id || "local"),
          query: String(m.query_text || ""),
          status: String(m.status || ""),
          diagnostic: m.diagnostic ? String(m.diagnostic) : null,
          matches: Array.isArray(m.matched_ids) ? m.matched_ids.join(", ") : "",
        }))
    : [];

  const feedbackRows = data
    ? data.central_events.length > 0
      ? data.central_events
          .filter((e) => e.kind === "feedback")
          .map((e) => ({
            time: e.recorded_at,
            actor: String(e.payload.user_email || e.payload.visitor_id || "anonymous"),
            supplier: String(e.payload.supplier_id || ""),
            action: String(e.payload.action || ""),
          }))
      : data.feedback.map((f) => ({
          time: String(f.created_at || ""),
          actor: String(f.user_email || f.visitor_id || "local"),
          supplier: String(f.supplier_id || ""),
          action: String(f.action || ""),
        }))
    : [];

  if (!authed) {
    return (
      <div className="mx-auto max-w-md py-8 mf-fade-up">
        <div className="mf-panel p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B1120] text-white">
              <svg width="18" height="18" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div>
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#2563EB]">
                Restricted Owner Access
              </div>
              <h1 className="text-xl font-bold text-[#0B1120]">
                MarketFlow Admin Sign-In
              </h1>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-[#475569]">
            Customer directories, raw buyer RFQ logs, diagnostic failure streams, and JSON/CSV telemetry exports are restricted strictly to authenticated administrators.
          </p>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-[#0B1120]">
                Administrator Key
              </label>
              <input
                type="password"
                required
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="Enter MARKETFLOW_ADMIN_KEY"
                className="mt-1.5 w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 font-mono text-sm text-[#0B1120] focus:border-[#2563EB] focus:ring-3 focus:ring-[#2563EB]/15 focus:outline-none"
              />
            </div>

            {error ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="mf-btn-primary w-full py-2.5 text-xs font-semibold disabled:opacity-50"
            >
              {loading ? "Verifying Credentials..." : "Unlock Admin Console"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 mf-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E3E8EF] pb-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
            Admin Session Verified
          </div>
          <h1 className="mt-1 font-display text-3xl font-semibold text-[#0B1120] sm:text-4xl">
            Owner Telemetry &amp; Customer Console
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void downloadVerifiedTelemetryJson()}
            className="mf-btn-accent px-4 py-2 text-xs font-semibold"
          >
            Download Full Telemetry JSON
          </button>
          <button
            type="button"
            onClick={downloadCustomersCsv}
            className="mf-btn-secondary px-3.5 py-2 text-xs font-semibold"
          >
            Export Customers CSV
          </button>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="mf-btn-secondary px-3 py-2 text-xs font-semibold"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            Lock Admin
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-medium text-rose-700">
          {error}
        </div>
      ) : null}

      {/* Admin Health & Storage KPIs */}
      {data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="mf-panel p-4">
            <div className="text-[11px] font-semibold uppercase text-[#64748B]">Database Link</div>
            <div className="mt-2 font-mono text-lg font-bold text-[#059669]">
              {data.supabase?.reachable ? "Supabase Connected ✓" : data.storage_mode}
            </div>
            <div className="mt-1 text-xs text-[#64748B]">
              {data.supabase?.detail ?? "Local JSONL + memory"}
            </div>
          </div>
          <div className="mf-panel p-4">
            <div className="text-[11px] font-semibold uppercase text-[#64748B]">Registered Customers</div>
            <div className="mt-2 font-mono text-2xl font-bold text-[#0B1120]">
              {data.central_customers.length}
            </div>
            <div className="mt-1 text-xs text-[#64748B]">Synced from Supabase Auth</div>
          </div>
          <div className="mf-panel p-4">
            <div className="text-[11px] font-semibold uppercase text-[#64748B]">Captured RFQ Searches</div>
            <div className="mt-2 font-mono text-2xl font-bold text-[#2563EB]">
              {searchRows.length}
            </div>
            <div className="mt-1 text-xs text-[#64748B]">Includes clarifications &amp; blockers</div>
          </div>
          <div className="mf-panel p-4">
            <div className="text-[11px] font-semibold uppercase text-[#64748B]">Supplier Quote Actions</div>
            <div className="mt-2 font-mono text-2xl font-bold text-[#EA580C]">
              {feedbackRows.length}
            </div>
            <div className="mt-1 text-xs text-[#64748B]">Quoted / accepted / rejected</div>
          </div>
        </div>
      ) : null}

      {/* Admin Inspection Tabs */}
      <div className="mf-panel p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E8EF] pb-3">
          <div className="inline-flex rounded-xl border border-[#E3E8EF] bg-[#F1F5F9] p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("searches")}
              className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
                activeTab === "searches" ? "bg-white text-[#0B1120] shadow-xs" : "text-[#64748B]"
              }`}
            >
              RFQ Search &amp; Blocker Log ({searchRows.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("customers")}
              className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
                activeTab === "customers" ? "bg-white text-[#0B1120] shadow-xs" : "text-[#64748B]"
              }`}
            >
              Signed-Up Customers ({data?.central_customers.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("feedback")}
              className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
                activeTab === "feedback" ? "bg-white text-[#0B1120] shadow-xs" : "text-[#64748B]"
              }`}
            >
              Supplier Feedback ({feedbackRows.length})
            </button>
          </div>
        </div>

        {activeTab === "searches" ? (
          searchRows.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#64748B]">
              No buyer RFQ searches recorded yet. Run a search on `/procurement` to see live telemetry appear here.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E3E8EF] font-mono text-[11px] uppercase text-[#64748B]">
                    <th className="py-2 pr-3">Timestamp</th>
                    <th className="py-2 pr-3">Customer / Visitor</th>
                    <th className="py-2 pr-3">Buyer Query</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Matches / Blocker Diagnostic</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {searchRows.map((row, i) => (
                    <tr key={`${row.time}-${i}`} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-[#64748B]">
                        {row.time.slice(0, 19).replace("T", " ")}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-[#0B1120]">{row.actor}</td>
                      <td className="py-2.5 pr-3 font-medium text-[#0B1120]">{row.query}</td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                            row.status === "matches"
                              ? "bg-emerald-50 text-emerald-700"
                              : row.status === "clarify"
                              ? "bg-amber-50 text-amber-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="py-2.5 font-mono text-[11px] text-[#475569]">
                        {row.matches || row.diagnostic || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}

        {activeTab === "customers" ? (
          (data?.central_customers.length ?? 0) === 0 ? (
            <p className="py-8 text-center text-xs text-[#64748B]">
              No registered customer accounts yet. Share `/auth` with testers so their profiles sync here automatically.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E3E8EF] font-mono text-[11px] uppercase text-[#64748B]">
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Email</th>
                    <th className="py-2 pr-3">Company</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {data?.central_customers.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 pr-3 font-semibold text-[#0B1120]">{c.full_name || "—"}</td>
                      <td className="py-2.5 pr-3 font-mono text-[#2563EB]">{c.email}</td>
                      <td className="py-2.5 pr-3 text-[#475569]">{c.company || "—"}</td>
                      <td className="py-2.5 pr-3 font-mono capitalize">{c.role}</td>
                      <td className="py-2.5 font-mono text-[11px] text-[#64748B]">
                        {c.created_at.slice(0, 19).replace("T", " ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}

        {activeTab === "feedback" ? (
          feedbackRows.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#64748B]">
              No supplier feedback actions recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E3E8EF] font-mono text-[11px] uppercase text-[#64748B]">
                    <th className="py-2 pr-3">Timestamp</th>
                    <th className="py-2 pr-3">Customer / Visitor</th>
                    <th className="py-2 pr-3">Supplier ID</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {feedbackRows.map((f, i) => (
                    <tr key={`${f.time}-${i}`} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-[#64748B]">
                        {f.time.slice(0, 19).replace("T", " ")}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[#0B1120]">{f.actor}</td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-[#2563EB]">{f.supplier}</td>
                      <td className="py-2.5 font-mono font-semibold capitalize text-[#0B1120]">{f.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}
