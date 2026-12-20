"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Lock,
  LockOpen,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Store,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { InspectorTooltip } from "@/components/InspectorTooltip";
import { TiltSurface } from "@/components/TiltSurface";
import {
  adminFetch,
  clearAdminSession,
  isAdminAuthenticated,
  loginAdmin,
} from "@/lib/admin";
import type { MarketplaceDeal, MarketplaceSummary } from "@/lib/types";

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
  marketplace_summary?: MarketplaceSummary;
  marketplace_deals?: MarketplaceDeal[];
};

const EASE = [0.22, 1, 0.36, 1] as const;

function formatInr(amount: number): string {
  if (!Number.isFinite(amount)) return "0";
  return Number.isInteger(amount)
    ? amount.toLocaleString("en-IN")
    : amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function dealStatusBadge(status: MarketplaceDeal["status"]): { label: string; className: string } {
  switch (status) {
    case "rfq_sent":
      return {
        label: "RFQ Sent",
        className: "border-[#CFCAC0] bg-[#E2DED5] text-[#4A4945]",
      };
    case "quoted":
      return {
        label: "Quoted",
        className: "border-[#B45309]/30 bg-[#B45309]/10 text-[#B45309]",
      };
    case "escrow_locked":
      return {
        label: "Escrow Locked",
        className: "border-[#166534]/30 bg-[#166534]/10 text-[#166534]",
      };
    case "pickup_dispatched":
      return {
        label: "Dispatched",
        className: "border-[#E0441A]/35 bg-[#E0441A]/10 text-[#E0441A]",
      };
    case "delivered":
      return {
        label: "Delivered",
        className: "border-[#166534] bg-[#166534] text-[#F5F3EE]",
      };
    case "cancelled":
      return {
        label: "Cancelled",
        className: "border-[#B91C1C]/30 bg-[#B91C1C]/10 text-[#B91C1C]",
      };
  }
}

export default function AdminConsolePage() {
  const [authed, setAuthed] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [data, setData] = useState<AdminExportPayload | null>(null);
  const [activeTab, setActiveTab] = useState<
    "searches" | "customers" | "feedback" | "marketplace"
  >("searches");
  const [loading, setLoading] = useState(false);
  const [exportingJson, setExportingJson] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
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
      if (!isAdminAuthenticated()) {
        setAuthed(false);
        setData(null);
      }
      setError(err instanceof Error ? err.message : "Telemetry JSON export failed.");
    } finally {
      setExportingJson(false);
    }
  }

  async function downloadCustomersCsv() {
    if (!authed || exportingCsv) return;
    setError(null);
    setExportingCsv(true);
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
      if (!isAdminAuthenticated()) {
        setAuthed(false);
        setData(null);
      }
      setError(err instanceof Error ? err.message : "Customers CSV export failed.");
    } finally {
      setExportingCsv(false);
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

  const marketplaceSummary = data?.marketplace_summary;
  const marketplaceDeals = data?.marketplace_deals ?? [];
  const escrowFeePct = Number(((marketplaceSummary?.escrow_fee_rate ?? 0.015) * 100).toFixed(2));

  const tabs = [
    {
      id: "searches" as const,
      label: "RFQ Search & Blocker Log",
      count: searchRows.length,
      icon: Search,
      tipTitle: "RFQ Searches & Blocker Stream",
      tipDesc:
        "Inspect every buyer query captured across Delhi NCR, including visitor/email attribution, match status, shortlisted IDs, and MOQ or coverage blocker diagnostics.",
      tipMeta: "Tab 1 · Match & Diagnostic Telemetry",
    },
    {
      id: "customers" as const,
      label: "Signed-Up Customers",
      count: data?.central_customers.length ?? 0,
      icon: Users,
      tipTitle: "Registered Customers Directory",
      tipDesc:
        "Browse verified buyer accounts synced from Supabase Auth with full name, work email, industrial unit, role, and join timestamp.",
      tipMeta: "Tab 2 · Supabase Customer Roster",
    },
    {
      id: "feedback" as const,
      label: "Supplier Feedback",
      count: feedbackRows.length,
      icon: MessageSquare,
      tipTitle: "Buyer Feedback Events",
      tipDesc:
        "Review chronological Request Quote, Accept, and Reject clicks per supplier ID to audit shortlist conversion and ranking quality.",
      tipMeta: "Tab 3 · Conversion & Rejection Log",
    },
    {
      id: "marketplace" as const,
      label: "Two-Sided Escrow & Sellers",
      count: marketplaceDeals.length,
      icon: Store,
      tipTitle: "Two-Sided Escrow & Seller Audit Ledger",
      tipDesc:
        "Monitor registered seller accounts, live published NCR SKUs, Escrow-protected GMV, anti-leakage PII blocks, and unmasked factory names across every Deal Room.",
      tipMeta: "Tab 4 · Owner Escrow & Seller Oversight",
    },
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
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[4px] border border-[#141413] bg-[#141413] text-[#F5F3EE]">
              <Lock className="size-5" strokeWidth={1.75} />
            </div>
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#E0441A]">
                Restricted Owner Access
              </div>
              <h1 className="font-display text-2xl font-bold text-[#141413]">
                MarketFlow Admin Sign-In
              </h1>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-[#4A4945]">
            Customer directories, raw buyer RFQ logs, diagnostic failure streams, and JSON/CSV telemetry exports are restricted strictly to authenticated administrators.
          </p>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="admin-key-input" className="text-xs font-medium text-[#4A4945]">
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
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-[4px] p-1 text-[#74716B] transition-colors hover:text-[#141413]"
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
                className="flex items-center gap-2 rounded-[4px] border border-[#B91C1C]/25 bg-[#B91C1C]/10 p-3 text-xs font-medium text-[#B91C1C]"
              >
                <AlertCircle className="size-4 shrink-0" strokeWidth={1.75} />
                <span>{error}</span>
              </div>
            ) : null}

            <InspectorTooltip
              title="Verify Admin Credentials"
              description="Exchanges MARKETFLOW_ADMIN_KEY with the backend to issue a signed admin session token unlocking restricted telemetry logs and exports."
              meta="POST /api/v1/telemetry/admin/login · Signed Token"
              className="flex w-full"
            >
              <button
                type="submit"
                disabled={loading}
                className="mf-btn-primary inline-flex w-full items-center justify-center gap-2 py-2.5 text-xs disabled:opacity-50"
              >
                {loading ? <Loader2 className="size-3.5 animate-spin" strokeWidth={1.75} /> : null}
                <span>{loading ? "Verifying Credentials..." : "Unlock Admin Console"}</span>
              </button>
            </InspectorTooltip>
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
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#CFCAC0] pb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#166534]/25 bg-[#166534]/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#166534]">
            <ShieldCheck className="size-3.5" strokeWidth={1.75} />
            <span>Admin Session Verified</span>
          </div>
          <h1 className="mt-2 font-display text-3xl font-bold text-[#141413] sm:text-4xl">
            Owner Telemetry &amp; Customer Console
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <InspectorTooltip
            title="Download Verified Telemetry JSON"
            description="Re-validates your signed admin token against FastAPI, pulls a fresh complete telemetry snapshot (customers, RFQs, feedback, runs), and downloads structured JSON."
            meta="Verified Export · GET /api/v1/telemetry/export"
            preferredSide="bottom"
          >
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
          </InspectorTooltip>
          <InspectorTooltip
            title="Export Registered Customers CSV"
            description="Fetches a fresh server-verified customer roster and downloads a spreadsheet-ready CSV with formula-injection neutralization on every cell."
            meta="Formula-Safe CSV · Supabase Customers"
            preferredSide="bottom"
          >
            <button
              type="button"
              onClick={() => void downloadCustomersCsv()}
              disabled={exportingCsv}
              className="mf-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50"
            >
              {exportingCsv ? (
                <Loader2 className="size-3.5 animate-spin" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <FileSpreadsheet className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{exportingCsv ? "Exporting CSV…" : "Export Customers CSV"}</span>
            </button>
          </InspectorTooltip>
          <InspectorTooltip
            title="Refresh Live Telemetry"
            description="Queries the backend for the newest Supabase customers, incoming buyer RFQ searches, and supplier feedback actions without re-entering credentials."
            meta="GET /api/v1/telemetry/export"
            preferredSide="bottom"
          >
            <button
              type="button"
              onClick={() => void loadDashboard()}
              disabled={loading}
              className="mf-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50"
            >
              <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} strokeWidth={1.75} />
              <span>Refresh</span>
            </button>
          </InspectorTooltip>
          <InspectorTooltip
            title="Lock Admin Console"
            description="Immediately clears your signed admin session token from browser storage and hides all restricted telemetry tables and export controls."
            meta="Revoke Local Admin Session"
            preferredSide="bottom"
          >
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#B91C1C]/30 bg-[#B91C1C]/10 px-3.5 py-2 text-xs font-medium text-[#B91C1C] transition-colors hover:border-[#B91C1C] hover:bg-[#B91C1C] hover:text-white"
            >
              <Lock className="size-3.5" strokeWidth={1.75} />
              <span>Lock Admin</span>
            </button>
          </InspectorTooltip>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-[6px] border border-[#B91C1C]/25 bg-[#B91C1C]/10 p-4 text-xs font-medium text-[#B91C1C]"
        >
          <AlertCircle className="size-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Admin Health & Storage KPIs */}
      {data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <TiltSurface maxTilt={2.5} className="h-full rounded-[6px]">
            <div className="mf-panel mf-panel-interactive h-full p-4">
              <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.06em] text-[#74716B]">
                <span>Database Link</span>
                <Database className="size-4 text-[#166534]" strokeWidth={1.75} />
              </div>
              <div className="mt-2 font-mono text-lg font-semibold text-[#166534]">
                {data.supabase?.reachable ? "Supabase Connected" : data.storage_mode}
              </div>
              <div className="mt-1.5 text-xs text-[#4A4945]">
                {data.supabase?.detail ?? "Local JSONL + memory"}
              </div>
            </div>
          </TiltSurface>
          <TiltSurface maxTilt={2.5} className="h-full rounded-[6px]">
            <div className="mf-panel mf-panel-interactive h-full p-4">
              <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#74716B]">
                Registered Customers
              </div>
              <div className="mt-2 font-mono text-[26px] leading-none font-semibold tabular-nums text-[#141413]">
                {data.central_customers.length}
              </div>
              <div className="mt-2 text-xs text-[#4A4945]">Synced from Supabase Auth</div>
            </div>
          </TiltSurface>
          <TiltSurface maxTilt={2.5} className="h-full rounded-[6px]">
            <div className="mf-panel mf-panel-interactive h-full p-4">
              <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#74716B]">
                Captured RFQ Searches
              </div>
              <div className="mt-2 font-mono text-[26px] leading-none font-semibold tabular-nums text-[#E0441A]">
                {searchRows.length}
              </div>
              <div className="mt-2 text-xs text-[#4A4945]">Includes clarifications &amp; blockers</div>
            </div>
          </TiltSurface>
          <TiltSurface maxTilt={2.5} className="h-full rounded-[6px]">
            <div className="mf-panel mf-panel-interactive h-full p-4">
              <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#74716B]">
                Supplier Quote Actions
              </div>
              <div className="mt-2 font-mono text-[26px] leading-none font-semibold tabular-nums text-[#B45309]">
                {feedbackRows.length}
              </div>
              <div className="mt-2 text-xs text-[#4A4945]">Quoted / accepted / rejected</div>
            </div>
          </TiltSurface>
        </div>
      ) : null}

      {/* Admin Inspection Tabs */}
      <div className="mf-panel space-y-5 p-6">
        <div
          role="tablist"
          aria-label="Admin telemetry logs"
          className="flex flex-wrap items-center gap-1 border-b border-[#CFCAC0]"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <InspectorTooltip
                key={tab.id}
                title={tab.tipTitle}
                description={tab.tipDesc}
                meta={tab.tipMeta}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative inline-flex items-center gap-2 px-4 py-3 text-xs font-medium transition-colors ${
                    active ? "font-semibold text-[#141413]" : "text-[#74716B] hover:text-[#141413]"
                  }`}
                >
                  <Icon className="size-3.5" strokeWidth={1.75} />
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-[3px] px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                      active
                        ? "bg-[#E0441A]/12 text-[#E0441A]"
                        : "bg-[#E2DED5] text-[#74716B]"
                    }`}
                  >
                    {tab.count}
                  </span>
                  {active ? (
                    <motion.span
                      layoutId="admin-tab-underline"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-x-2 -bottom-[1px] h-[2px] bg-[#E0441A]"
                    />
                  ) : null}
                </button>
              </InspectorTooltip>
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
                <p className="py-10 text-center text-xs text-[#74716B]">
                  No buyer RFQ searches recorded yet. Run a search on /procurement to see live telemetry appear here.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#CFCAC0] font-mono text-[11px] text-[#74716B]">
                        <th className="py-2.5 pr-4 font-medium">Timestamp</th>
                        <th className="py-2.5 pr-4 font-medium">Customer / Visitor</th>
                        <th className="py-2.5 pr-4 font-medium">Buyer Query</th>
                        <th className="py-2.5 pr-4 font-medium">Status</th>
                        <th className="py-2.5 font-medium">Matches / Blocker Diagnostic</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#CFCAC0]/75">
                      {searchRows.map((row, i) => (
                        <tr key={`${row.time}-${i}`} className="transition-colors hover:bg-[#E2DED5]/55">
                          <td className="py-2.5 pr-4 font-mono text-[11px] tabular-nums text-[#74716B]">
                            {row.time.slice(0, 19).replace("T", " ")}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-[11px] text-[#4A4945]">
                            {row.actor}
                          </td>
                          <td className="py-2.5 pr-4 font-medium text-[#141413]">{row.query}</td>
                          <td className="py-2.5 pr-4">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                                row.status === "matches"
                                  ? "border-[#166534]/25 bg-[#166534]/10 text-[#166534]"
                                  : row.status === "clarify"
                                  ? "border-[#B45309]/25 bg-[#B45309]/10 text-[#B45309]"
                                  : "border-[#B91C1C]/25 bg-[#B91C1C]/10 text-[#B91C1C]"
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="py-2.5 font-mono text-[11px] text-[#4A4945]">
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
                <p className="py-10 text-center text-xs text-[#74716B]">
                  No registered customer accounts yet. Share /auth with testers so their profiles sync here automatically.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#CFCAC0] font-mono text-[11px] text-[#74716B]">
                        <th className="py-2.5 pr-4 font-medium">Name</th>
                        <th className="py-2.5 pr-4 font-medium">Email</th>
                        <th className="py-2.5 pr-4 font-medium">Company</th>
                        <th className="py-2.5 pr-4 font-medium">Role</th>
                        <th className="py-2.5 font-medium">Joined</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#CFCAC0]/75">
                      {data?.central_customers.map((c) => (
                        <tr key={c.id} className="transition-colors hover:bg-[#E2DED5]/55">
                          <td className="py-2.5 pr-4 font-medium text-[#141413]">
                            {c.full_name || "—"}
                          </td>
                          <td className="py-2.5 pr-4 font-mono font-medium text-[#E0441A]">{c.email}</td>
                          <td className="py-2.5 pr-4 text-[#4A4945]">{c.company || "—"}</td>
                          <td className="py-2.5 pr-4">
                            <span className="inline-flex rounded-full border border-[#CFCAC0] bg-[#E2DED5] px-2.5 py-0.5 font-mono text-[10px] font-medium capitalize text-[#4A4945]">
                              {c.role}
                            </span>
                          </td>
                          <td className="py-2.5 font-mono text-[11px] tabular-nums text-[#74716B]">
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
                <p className="py-10 text-center text-xs text-[#74716B]">
                  No supplier feedback actions recorded yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#CFCAC0] font-mono text-[11px] text-[#74716B]">
                        <th className="py-2.5 pr-4 font-medium">Timestamp</th>
                        <th className="py-2.5 pr-4 font-medium">Customer / Visitor</th>
                        <th className="py-2.5 pr-4 font-medium">Supplier ID</th>
                        <th className="py-2.5 font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#CFCAC0]/75">
                      {feedbackRows.map((f, i) => (
                        <tr key={`${f.time}-${i}`} className="transition-colors hover:bg-[#E2DED5]/55">
                          <td className="py-2.5 pr-4 font-mono text-[11px] tabular-nums text-[#74716B]">
                            {f.time.slice(0, 19).replace("T", " ")}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-[#4A4945]">{f.actor}</td>
                          <td className="py-2.5 pr-4 font-mono font-semibold text-[#141413]">
                            {f.supplier}
                          </td>
                          <td className="py-2.5">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold capitalize ${
                                f.action === "accepted" || f.action === "shortlisted"
                                  ? "border-[#166534]/25 bg-[#166534]/10 text-[#166534]"
                                  : f.action === "rejected"
                                  ? "border-[#B91C1C]/25 bg-[#B91C1C]/10 text-[#B91C1C]"
                                  : "border-[#E0441A]/25 bg-[#E0441A]/10 text-[#E0441A]"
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

          {activeTab === "marketplace" ? (
            <motion.div
              key="tab-marketplace"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: EASE }}
              className="space-y-5"
            >
              {/* Two-Sided Marketplace KPI Strip */}
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-[6px] border border-[#CFCAC0] bg-[#EBE8E1] p-4">
                  <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#74716B]">
                    <span>Registered Seller Accounts</span>
                    <Store className="size-3.5 text-[#4A4945]" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="mt-2 font-mono text-2xl leading-none font-semibold tabular-nums text-[#141413]">
                    {marketplaceSummary?.registered_seller_accounts ?? 0}
                  </div>
                  <div className="mt-1.5 text-xs text-[#4A4945]">
                    Verified GSTIN factory sign-ins
                  </div>
                </div>

                <div className="rounded-[6px] border border-[#CFCAC0] bg-[#EBE8E1] p-4">
                  <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#74716B]">
                    <span>Live Published SKUs</span>
                    <Database className="size-3.5 text-[#141413]" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="mt-2 font-mono text-2xl leading-none font-semibold tabular-nums text-[#141413]">
                    {marketplaceSummary?.live_seller_listings ?? 0}
                  </div>
                  <div className="mt-1.5 text-xs text-[#4A4945]">
                    of {marketplaceSummary?.total_listings ?? 0} total NCR catalog SKUs
                  </div>
                </div>

                <div className="rounded-[6px] border border-[#166534]/30 bg-[#166534]/[0.06] p-4">
                  <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#166534]">
                    <span>Escrow-Protected GMV (₹)</span>
                    <ShieldCheck className="size-3.5 text-[#166534]" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="mt-2 font-mono text-2xl leading-none font-semibold tabular-nums text-[#166534]">
                    ₹{formatInr(marketplaceSummary?.escrow_gmv_inr ?? 0)}
                  </div>
                  <div className="mt-1.5 text-xs text-[#4A4945]">
                    {marketplaceSummary?.escrow_protected_orders ?? 0} protected orders · {escrowFeePct}% fee
                  </div>
                </div>

                <div className="rounded-[6px] border border-[#E0441A]/30 bg-[#E0441A]/[0.06] p-4">
                  <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#E0441A]">
                    <span>Contact-Leakage Blocks</span>
                    <ShieldAlert className="size-3.5 text-[#E0441A]" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="mt-2 font-mono text-2xl leading-none font-semibold tabular-nums text-[#E0441A]">
                    {marketplaceSummary?.leakage_attempts_blocked ?? 0}
                  </div>
                  <div className="mt-1.5 text-xs text-[#4A4945]">
                    Server-side PII redactions enforced
                  </div>
                </div>
              </div>

              {/* Owner Unmasked Audit Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2 font-medium text-[#141413]">
                  <LockOpen className="size-3.5 shrink-0 text-[#166534]" strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    Owner Compliance Ledger — Masked handles and real factory names shown simultaneously for Escrow oversight
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] tabular-nums text-[#4A4945]">
                  <span>{marketplaceSummary?.awaiting_seller_quote ?? 0} awaiting quote</span>
                  <span>·</span>
                  <span>{marketplaceSummary?.quoted_awaiting_escrow ?? 0} awaiting Escrow</span>
                </div>
              </div>

              {/* Owner Audit Table */}
              {marketplaceDeals.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#74716B]">
                  No two-sided marketplace Deal Rooms recorded yet. Broadcast or open a masked RFQ on /procurement to monitor Escrow activity here.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[920px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#CFCAC0] font-mono text-[11px] text-[#74716B]">
                        <th className="py-2.5 pr-4 font-medium">Deal ID</th>
                        <th className="py-2.5 pr-4 font-medium">Buyer Alias</th>
                        <th className="py-2.5 pr-4 font-medium">Supplier (Masked + Real Factory)</th>
                        <th className="py-2.5 pr-4 font-medium">Product &amp; Qty</th>
                        <th className="py-2.5 pr-4 font-medium">Status</th>
                        <th className="py-2.5 pr-4 text-right font-medium">Quoted Total (₹)</th>
                        <th className="py-2.5 pr-4 font-medium">Escrow Ref / Gate Pass</th>
                        <th className="py-2.5 text-right font-medium">Leakage Blocks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#CFCAC0]/75">
                      {marketplaceDeals.map((deal) => {
                        const badge = dealStatusBadge(deal.status);
                        return (
                          <tr key={deal.deal_id} className="transition-colors hover:bg-[#E2DED5]/55">
                            <td className="py-3 pr-4 align-top">
                              <div className="font-mono text-[11px] font-semibold text-[#141413]">
                                {deal.deal_id}
                              </div>
                              {deal.rfq_group_id ? (
                                <div className="mt-0.5 font-mono text-[10px] font-medium text-[#E0441A]">
                                  {deal.rfq_group_id}
                                </div>
                              ) : null}
                            </td>

                            <td className="py-3 pr-4 align-top">
                              <div className="font-mono text-[11px] font-medium text-[#141413]">
                                {deal.buyer_alias}
                              </div>
                              <div className="mt-0.5 font-mono text-[10px] text-[#74716B]">
                                {deal.city} · {deal.zone_id}
                              </div>
                            </td>

                            <td className="py-3 pr-4 align-top">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-[#141413]">
                                  {deal.supplier_real_name || "Unresolved Factory"}
                                </span>
                                {deal.identity_unlocked ? (
                                  <span className="inline-flex items-center gap-0.5 rounded-[3px] border border-[#166534]/30 bg-[#166534]/10 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#166534]">
                                    <LockOpen className="size-2.5" strokeWidth={2} aria-hidden="true" />
                                    <span>Buyer Unlocked</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-0.5 rounded-[3px] border border-[#CFCAC0] bg-[#EBE8E1] px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-[#4A4945]">
                                    <Lock className="size-2.5" strokeWidth={2} aria-hidden="true" />
                                    <span>Buyer Masked</span>
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 font-mono text-[10.5px] text-[#74716B]">
                                {deal.supplier_masked_name} · {deal.supplier_id}
                              </div>
                            </td>

                            <td className="py-3 pr-4 align-top">
                              <div className="font-medium text-[#141413]">{deal.product_name}</div>
                              <div className="mt-0.5 font-mono text-[10.5px] tabular-nums text-[#4A4945]">
                                {deal.quantity.toLocaleString("en-IN")} {deal.unit}
                                {deal.specs.length > 0 ? ` · ${deal.specs.slice(0, 2).join(", ")}` : ""}
                              </div>
                            </td>

                            <td className="py-3 pr-4 align-top">
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            </td>

                            <td className="py-3 pr-4 align-top text-right font-mono tabular-nums">
                              {deal.quoted_total_inr !== null ? (
                                <>
                                  <div className="font-semibold text-[#141413]">
                                    ₹{formatInr(deal.quoted_total_inr)}
                                  </div>
                                  <div className="mt-0.5 text-[10px] text-[#74716B]">
                                    ₹{formatInr(deal.quoted_unit_price ?? deal.list_unit_price)}/{deal.unit}
                                    {deal.platform_escrow_fee_inr !== null
                                      ? ` · +₹${formatInr(deal.platform_escrow_fee_inr)} fee`
                                      : ""}
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="text-[#74716B]">Pending</div>
                                  <div className="mt-0.5 text-[10px] text-[#74716B]">
                                    List ₹{formatInr(deal.list_unit_price)}/{deal.unit}
                                  </div>
                                </>
                              )}
                            </td>

                            <td className="py-3 pr-4 align-top font-mono text-[10.5px] tabular-nums">
                              {deal.escrow_ref ? (
                                <div className="font-semibold text-[#166534]">
                                  {deal.escrow_ref}
                                </div>
                              ) : (
                                <div className="text-[#74716B]">—</div>
                              )}
                              {deal.gate_pass_code ? (
                                <div className="mt-0.5 inline-flex items-center gap-1 text-[#141413]">
                                  <KeyRound
                                    className="size-3 text-[#E0441A]"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                  <span>{deal.gate_pass_code}</span>
                                </div>
                              ) : (
                                <div className="mt-0.5 text-[10px] text-[#74716B]">
                                  Gate Pass pending lock
                                </div>
                              )}
                            </td>

                            <td className="py-3 align-top text-right font-mono tabular-nums">
                              <span
                                className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 text-[10.5px] font-semibold ${
                                  deal.leakage_blocked_count > 0
                                    ? "border-[#E0441A]/35 bg-[#E0441A]/10 text-[#E0441A]"
                                    : "border-[#CFCAC0] bg-[#EBE8E1] text-[#74716B]"
                                }`}
                              >
                                <ShieldAlert className="size-3" strokeWidth={1.75} aria-hidden="true" />
                                <span>{deal.leakage_blocked_count}</span>
                              </span>
                            </td>
                          </tr>
                        );
                      })}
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
