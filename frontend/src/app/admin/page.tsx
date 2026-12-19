"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Loader2,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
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

const EASE = [0.22, 1, 0.36, 1] as const;

export default function AdminConsolePage() {
  const [authed, setAuthed] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [data, setData] = useState<AdminExportPayload | null>(null);
  const [activeTab, setActiveTab] = useState<"searches" | "customers" | "feedback">("searches");
  const [loading, setLoading] = useState(false);
  const [exportingJson, setExportingJson] = useState(false);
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
    setExportingJson(true);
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
    } finally {
      setExportingJson(false);
    }
  }

  async function downloadCustomersCsv() {
    if (!authed) return;
    setError(null);
    try {
      const fresh = await adminFetch<AdminExportPayload>("/api/v1/telemetry/export");
      setData(fresh);
      const safeCsvCell = (raw: unknown) => {
        const str = String(raw ?? "");
        const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
        return `"${neutralized.replace(/"/g, '""')}"`;
      };
      const header = "id,email,full_name,company,role,created_at\n";
      const rows = fresh.central_customers
        .map((c) =>
          [c.id, c.email, c.full_name ?? "", c.company ?? "", c.role, c.created_at]
            .map(safeCsvCell)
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
    } catch (err) {
      setAuthed(false);
      setError(err instanceof Error ? err.message : "Unauthorized CSV export blocked.");
    }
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

  const tabs = [
    { id: "searches" as const, label: "RFQ Search & Blocker Log", count: searchRows.length, icon: Search },
    { id: "customers" as const, label: "Signed-Up Customers", count: data?.central_customers.length ?? 0, icon: Users },
    { id: "feedback" as const, label: "Supplier Feedback", count: feedbackRows.length, icon: MessageSquare },
  ];

  if (!authed) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.36, ease: EASE }}
        className="mx-auto max-w-md py-10"
      >
        <div className="mf-panel space-y-6 p-7">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-blue-400/30 bg-blue-500/15 text-blue-300">
              <Lock className="size-5" strokeWidth={1.75} />
            </div>
            <div>
              <div className="font-mono text-[11px] font-medium text-[#60A5FA]">
                Restricted Owner Access
              </div>
              <h1 className="font-display text-2xl font-semibold text-[#F8FAFC]">
                MarketFlow Admin Sign-In
              </h1>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-[#94A3B8]">
            Customer directories, raw buyer RFQ logs, diagnostic failure streams, and JSON/CSV telemetry exports are restricted strictly to authenticated administrators.
          </p>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="admin-key-input" className="text-xs font-medium text-[#CBD5E1]">
                Administrator Key
              </label>
              <div className="relative mt-1.5">
                <input
                  id="admin-key-input"
                  type={showKey ? "text" : "password"}
                  required
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="Enter MARKETFLOW_ADMIN_KEY"
                  className="mf-input w-full py-2.5 pl-3.5 pr-10 font-mono text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  aria-label={showKey ? "Hide administrator key" : "Show administrator key"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#64748B] transition-colors hover:text-[#CBD5E1]"
                >
                  {showKey ? (
                    <EyeOff className="size-4" strokeWidth={1.75} />
                  ) : (
                    <Eye className="size-4" strokeWidth={1.75} />
                  )}
                </button>
              </div>
            </div>

            {error ? (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-xs font-medium text-rose-300"
              >
                <AlertCircle className="size-4 shrink-0" strokeWidth={1.75} />
                <span>{error}</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="mf-btn-primary inline-flex w-full items-center justify-center gap-2 py-2.5 text-xs disabled:opacity-50"
            >
              {loading ? <Loader2 className="size-3.5 animate-spin" strokeWidth={1.75} /> : null}
              <span>{loading ? "Verifying Credentials..." : "Unlock Admin Console"}</span>
            </button>
          </form>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE }}
      className="space-y-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
            <ShieldCheck className="size-3.5" strokeWidth={1.75} />
            <span>Admin Session Verified</span>
          </div>
          <h1 className="mt-2 font-display text-3xl font-semibold text-[#F8FAFC] sm:text-4xl">
            Owner Telemetry &amp; Customer Console
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void downloadVerifiedTelemetryJson()}
            disabled={exportingJson}
            className="mf-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-50"
          >
            {exportingJson ? (
              <Loader2 className="size-3.5 animate-spin" strokeWidth={1.75} />
            ) : (
              <Download className="size-3.5" strokeWidth={1.75} />
            )}
            <span>Download Full Telemetry JSON</span>
          </button>
          <button
            type="button"
            onClick={downloadCustomersCsv}
            className="mf-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <FileSpreadsheet className="size-3.5" strokeWidth={1.75} />
            <span>Export Customers CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            className="mf-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} strokeWidth={1.75} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/25 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/20"
          >
            <Lock className="size-3.5" strokeWidth={1.75} />
            <span>Lock Admin</span>
          </button>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-rose-500/25 bg-rose-500/10 p-4 text-xs font-medium text-rose-300"
        >
          <AlertCircle className="size-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Admin Health & Storage KPIs */}
      {data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="mf-panel mf-panel-interactive p-4">
            <div className="flex items-center justify-between text-xs font-medium text-[#94A3B8]">
              <span>Database Link</span>
              <Database className="size-4 text-emerald-400" strokeWidth={1.75} />
            </div>
            <div className="mt-2 font-mono text-lg font-semibold text-[#34D399]">
              {data.supabase?.reachable ? "Supabase Connected" : data.storage_mode}
            </div>
            <div className="mt-1.5 text-xs text-[#64748B]">
              {data.supabase?.detail ?? "Local JSONL + memory"}
            </div>
          </div>
          <div className="mf-panel mf-panel-interactive p-4">
            <div className="text-xs font-medium text-[#94A3B8]">Registered Customers</div>
            <div className="mt-2 font-mono text-[26px] leading-none font-semibold tabular-nums text-[#F8FAFC]">
              {data.central_customers.length}
            </div>
            <div className="mt-2 text-xs text-[#64748B]">Synced from Supabase Auth</div>
          </div>
          <div className="mf-panel mf-panel-interactive p-4">
            <div className="text-xs font-medium text-[#94A3B8]">Captured RFQ Searches</div>
            <div className="mt-2 font-mono text-[26px] leading-none font-semibold tabular-nums text-[#60A5FA]">
              {searchRows.length}
            </div>
            <div className="mt-2 text-xs text-[#64748B]">Includes clarifications &amp; blockers</div>
          </div>
          <div className="mf-panel mf-panel-interactive p-4">
            <div className="text-xs font-medium text-[#94A3B8]">Supplier Quote Actions</div>
            <div className="mt-2 font-mono text-[26px] leading-none font-semibold tabular-nums text-[#FBBF24]">
              {feedbackRows.length}
            </div>
            <div className="mt-2 text-xs text-[#64748B]">Quoted / accepted / rejected</div>
          </div>
        </div>
      ) : null}

      {/* Admin Inspection Tabs */}
      <div className="mf-panel space-y-5 p-6">
        <div
          role="tablist"
          aria-label="Admin telemetry logs"
          className="flex flex-wrap items-center gap-1 border-b border-white/[0.08]"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`relative inline-flex items-center gap-2 px-4 py-3 text-xs font-medium transition-colors ${
                  active ? "text-[#F8FAFC]" : "text-[#94A3B8] hover:text-[#E2E8F0]"
                }`}
              >
                <Icon className="size-3.5" strokeWidth={1.75} />
                <span>{tab.label}</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                    active
                      ? "bg-blue-500/15 text-blue-300"
                      : "bg-white/[0.04] text-[#64748B]"
                  }`}
                >
                  {tab.count}
                </span>
                {active ? (
                  <motion.span
                    layoutId="admin-tab-underline"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-x-2 -bottom-[1px] h-[2px] rounded-full bg-[#3B82F6]"
                  />
                ) : null}
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait">
          {activeTab === "searches" ? (
            <motion.div
              key="tab-searches"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: EASE }}
            >
              {searchRows.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#64748B]">
                  No buyer RFQ searches recorded yet. Run a search on /procurement to see live telemetry appear here.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] font-mono text-[11px] text-[#64748B]">
                        <th className="py-2.5 pr-4 font-medium">Timestamp</th>
                        <th className="py-2.5 pr-4 font-medium">Customer / Visitor</th>
                        <th className="py-2.5 pr-4 font-medium">Buyer Query</th>
                        <th className="py-2.5 pr-4 font-medium">Status</th>
                        <th className="py-2.5 font-medium">Matches / Blocker Diagnostic</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {searchRows.map((row, i) => (
                        <tr key={`${row.time}-${i}`} className="transition-colors hover:bg-white/[0.03]">
                          <td className="py-2.5 pr-4 font-mono text-[11px] tabular-nums text-[#64748B]">
                            {row.time.slice(0, 19).replace("T", " ")}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-[11px] text-[#CBD5E1]">
                            {row.actor}
                          </td>
                          <td className="py-2.5 pr-4 font-medium text-[#F8FAFC]">{row.query}</td>
                          <td className="py-2.5 pr-4">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                                row.status === "matches"
                                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                                  : row.status === "clarify"
                                  ? "border-amber-400/30 bg-amber-500/15 text-amber-300"
                                  : "border-rose-500/25 bg-rose-500/10 text-rose-300"
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="py-2.5 font-mono text-[11px] text-[#94A3B8]">
                            {row.matches || row.diagnostic || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </motion.div>
          ) : null}

          {activeTab === "customers" ? (
            <motion.div
              key="tab-customers"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: EASE }}
            >
              {(data?.central_customers.length ?? 0) === 0 ? (
                <p className="py-10 text-center text-xs text-[#64748B]">
                  No registered customer accounts yet. Share /auth with testers so their profiles sync here automatically.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] font-mono text-[11px] text-[#64748B]">
                        <th className="py-2.5 pr-4 font-medium">Name</th>
                        <th className="py-2.5 pr-4 font-medium">Email</th>
                        <th className="py-2.5 pr-4 font-medium">Company</th>
                        <th className="py-2.5 pr-4 font-medium">Role</th>
                        <th className="py-2.5 font-medium">Joined</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {data?.central_customers.map((c) => (
                        <tr key={c.id} className="transition-colors hover:bg-white/[0.03]">
                          <td className="py-2.5 pr-4 font-medium text-[#F8FAFC]">
                            {c.full_name || "—"}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-[#60A5FA]">{c.email}</td>
                          <td className="py-2.5 pr-4 text-[#94A3B8]">{c.company || "—"}</td>
                          <td className="py-2.5 pr-4">
                            <span className="inline-flex rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] capitalize text-[#CBD5E1]">
                              {c.role}
                            </span>
                          </td>
                          <td className="py-2.5 font-mono text-[11px] tabular-nums text-[#64748B]">
                            {c.created_at.slice(0, 19).replace("T", " ")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </motion.div>
          ) : null}

          {activeTab === "feedback" ? (
            <motion.div
              key="tab-feedback"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: EASE }}
            >
              {feedbackRows.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#64748B]">
                  No supplier feedback actions recorded yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] font-mono text-[11px] text-[#64748B]">
                        <th className="py-2.5 pr-4 font-medium">Timestamp</th>
                        <th className="py-2.5 pr-4 font-medium">Customer / Visitor</th>
                        <th className="py-2.5 pr-4 font-medium">Supplier ID</th>
                        <th className="py-2.5 font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {feedbackRows.map((f, i) => (
                        <tr key={`${f.time}-${i}`} className="transition-colors hover:bg-white/[0.03]">
                          <td className="py-2.5 pr-4 font-mono text-[11px] tabular-nums text-[#64748B]">
                            {f.time.slice(0, 19).replace("T", " ")}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-[#CBD5E1]">{f.actor}</td>
                          <td className="py-2.5 pr-4 font-mono font-semibold text-[#60A5FA]">
                            {f.supplier}
                          </td>
                          <td className="py-2.5">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold capitalize ${
                                f.action === "accepted" || f.action === "shortlisted"
                                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                                  : f.action === "rejected"
                                  ? "border-rose-500/25 bg-rose-500/10 text-rose-300"
                                  : "border-blue-400/30 bg-blue-500/15 text-blue-300"
                              }`}
                            >
                              {f.action}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
