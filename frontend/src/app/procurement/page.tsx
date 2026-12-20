"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Award,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FileCheck2,
  KeyRound,
  Loader2,
  Lock,
  LockOpen,
  MapPin,
  MessageSquare,
  Package,
  Printer,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Store,
  Truck,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { InspectorTooltip } from "@/components/InspectorTooltip";
import { TiltSurface } from "@/components/TiltSurface";
import { apiFetch } from "@/lib/api";
import { getStoredUser } from "@/lib/auth";
import { getVisitorId } from "@/lib/telemetry";
import type {
  CatalogSupplier,
  MarketplaceDeal,
  MarketplaceSummary,
  MatchResponse,
  SupplierMatch,
} from "@/lib/types";
import { mapCityToNcrZone, saveProcurementHandoff } from "@/lib/workflow";

const PRESET_PROMPTS = [
  {
    label: "500 kg Food-Grade PP · Noida",
    text: "Need 500 kg food-grade PP granules in Noida",
    tipTitle: "Baseline English RFQ",
    tipDesc:
      "Happy-path industrial query with explicit product, food-grade spec, quantity, and Noida hub to demonstrate full 3-stage extraction and 7-factor supplier ranking.",
    tipMeta: "Tests · Standard English Extraction",
  },
  {
    label: "Clarify NCR Hub",
    text: "Need 25 sheets 6061 2mm aluminum sheet",
    tipTitle: "Missing NCR Hub Clarification",
    tipDesc:
      "Intentionally omits delivery city so Engine 01 pauses before ranking and asks a targeted follow-up question instead of guessing a corridor.",
    tipMeta: "Tests · Multi-Turn Slot Clarification",
  },
  {
    label: "Hindi Buyer · नोएडा",
    text: "नोएडा में 400 किलो फूड ग्रेड पीपी ग्रैन्यूल चाहिए",
    tipTitle: "Devanagari Hindi NLU",
    tipDesc:
      "Extracts 400 kg quantity, food-grade PP specification, and Noida hub directly from native Hindi script without relying on English keywords.",
    tipMeta: "Tests · Hindi Script Parsing",
  },
  {
    label: "Hinglish + Typo · Gurgoan",
    text: "Need 500 pcs corugated boxes in Gurgoan urgent",
    tipTitle: "Typo & Hinglish Normalization",
    tipDesc:
      "Resolves misspelled 'corugated' and 'Gurgoan' into corrugated boxes for Gurugram while preserving urgent delivery intent.",
    tipMeta: "Tests · Fuzzy Spelling + Urgency",
  },
  {
    label: "1.5 Ton → Kg · Okhla",
    text: "Need 1.5 ton food-grade PP granules in Okhla",
    tipTitle: "Metric Tonne → Kg Conversion",
    tipDesc:
      "Normalizes '1.5 ton' into 1,500 kg before running supplier MOQ and production capacity gates across Okhla-serviceable manufacturers.",
    tipMeta: "Tests · Unit Normalization Gate",
  },
  {
    label: "Below MOQ (Blocker)",
    text: "Need 20 kg food-grade PP granules in Delhi",
    tipTitle: "Hard MOQ Eligibility Blocker",
    tipDesc:
      "Requests 20 kg—below every polymer manufacturer's minimum order quantity—triggering an explicit diagnostic blocker instead of returning unqualified suppliers.",
    tipMeta: "Tests · Hard MOQ Rejection",
  },
];

const WEIGHT_TOOLTIPS: Record<string, { title: string; description: string; meta: string }> = {
  product: {
    title: "Product & Spec Match Weight",
    description:
      "Controls how strongly exact grade, alloy, or spec alignment boosts a supplier in the final score.",
    meta: "Factor 1 of 7 · Spec Fidelity",
  },
  availability: {
    title: "Stock Availability Weight",
    description:
      "Prioritizes manufacturers with verified ready stock over limited or made-to-order inventory.",
    meta: "Factor 2 of 7 · Inventory Certainty",
  },
  price: {
    title: "Unit Price Competitiveness Weight",
    description:
      "Rewards lower per-unit INR quotes normalized against the other eligible NCR suppliers in this shortlist.",
    meta: "Factor 3 of 7 · Normalized Cost",
  },
  delivery: {
    title: "NCR Delivery Speed Weight",
    description:
      "Favors shorter dispatch lead times across Bawana, Okhla, Noida, Mayapuri, Gurugram, and Faridabad.",
    meta: "Factor 4 of 7 · Lead-Time Velocity",
  },
  response: {
    title: "Supplier Reply Probability Weight",
    description:
      "Weights historical quote responsiveness so fast-replying factories rank higher for urgent RFQs.",
    meta: "Factor 5 of 7 · Response Likelihood",
  },
  quality: {
    title: "Material Grade Quality Weight",
    description:
      "Emphasizes batch QA consistency and verified material certification scores across past NCR orders.",
    meta: "Factor 6 of 7 · QA Track Record",
  },
  reliability: {
    title: "Fulfilment Reliability Weight",
    description:
      "Weights on-time, in-full delivery completion history to penalize flaky traders on bulk orders.",
    meta: "Factor 7 of 7 · Fulfilment Trust",
  },
};

const FEEDBACK_TOOLTIPS: Record<
  "quoted" | "accepted" | "rejected",
  { title: string; description: string; meta: string }
> = {
  quoted: {
    title: "Request Supplier Quote",
    description:
      "Logs high-intent quote interest for this manufacturer in buyer telemetry and updates marketplace conversion metrics.",
    meta: "POST /api/v1/procurement/feedback · quoted",
  },
  accepted: {
    title: "Accept Ranked Match",
    description:
      "Confirms this supplier meets your RFQ requirements, recording positive match acceptance in procurement telemetry.",
    meta: "POST /api/v1/procurement/feedback · accepted",
  },
  rejected: {
    title: "Reject Ranked Match",
    description:
      "Flags this supplier as a poor fit for the current enquiry so offline analytics can calibrate future ranking weights.",
    meta: "POST /api/v1/procurement/feedback · rejected",
  },
};

const DEFAULT_WEIGHTS: Record<string, number> = {
  product: 0.15,
  availability: 0.25,
  price: 0.15,
  delivery: 0.15,
  response: 0.08,
  quality: 0.10,
  reliability: 0.12,
};

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
const LEAKAGE_TEST_MESSAGE = "WhatsApp me at 9876543210 for cash discount";
const REDACTION_TOKEN = "[REDACTED · ON-PLATFORM GUARD]";

type DealsListResponse = {
  role: string;
  count: number;
  summary: MarketplaceSummary;
  deals: MarketplaceDeal[];
};

type DealMutationResponse = {
  deal: MarketplaceDeal;
  leakage_shield_triggered?: boolean;
  leakage_reasons?: string[];
};

type BroadcastDealsResponse = {
  broadcast: boolean;
  rfq_group_id: string;
  count: number;
  leakage_shield_triggered?: boolean;
  leakage_reasons?: string[];
  deals: MarketplaceDeal[];
};

type BroadcastBannerState = {
  rfqGroupId: string;
  count: number;
  productName: string;
  quantity: number;
  unit: string;
  city: string;
  supplierHandles: string[];
};

type ComparisonGroup = {
  id: string;
  isRfqGroup: boolean;
  title: string;
  subtitle: string;
  deals: MarketplaceDeal[];
};

type BarcodeBar = {
  x: number;
  width: number;
  tall?: boolean;
};

function buildGatePassBarcode(code: string): { bars: BarcodeBar[]; totalWidth: number } {
  const normalized = (code || "NCR-GP-VERIFIED").toUpperCase();
  const bars: BarcodeBar[] = [];
  let cursor = 6;

  // Start guard bars
  bars.push({ x: cursor, width: 2, tall: true });
  cursor += 4;
  bars.push({ x: cursor, width: 1, tall: true });
  cursor += 3;
  bars.push({ x: cursor, width: 2, tall: true });
  cursor += 4;

  // Deterministic character-to-bar pattern (zero randomness)
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized.charCodeAt(i);
    const seed = (ch * 31 + i * 17) & 0xff;
    const w1 = (seed % 3) + 1;
    const s1 = ((seed >> 2) % 2) + 1;
    const w2 = ((seed >> 3) % 2) + 1;
    const s2 = ((seed >> 4) % 3) + 1;
    const w3 = ((seed >> 6) % 3) + 1;
    const s3 = 2;

    bars.push({ x: cursor, width: w1 });
    cursor += w1 + s1;
    bars.push({ x: cursor, width: w2 });
    cursor += w2 + s2;
    bars.push({ x: cursor, width: w3 });
    cursor += w3 + s3;
  }

  // Stop guard bars
  bars.push({ x: cursor, width: 2, tall: true });
  cursor += 4;
  bars.push({ x: cursor, width: 1, tall: true });
  cursor += 3;
  bars.push({ x: cursor, width: 2, tall: true });
  cursor += 8;

  return { bars, totalWidth: cursor };
}

function formatCertificateTimestamp(iso: string | null): string {
  if (!iso) return "Issued Live · Delhi NCR";
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return "Issued Live · Delhi NCR";
    return `${new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(dt)} IST`;
  } catch {
    return "Issued Live · Delhi NCR";
  }
}

function formatInr(amount: number): string {
  if (!Number.isFinite(amount)) return "0";
  return Number.isInteger(amount)
    ? amount.toLocaleString("en-IN")
    : amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatMessageTime(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return "";
    return `${new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(dt)} IST`;
  } catch {
    return "";
  }
}

function dealStatusMeta(status: MarketplaceDeal["status"]): { label: string; className: string } {
  switch (status) {
    case "rfq_sent":
      return {
        label: "Awaiting Seller Quote",
        className: "border-[#CFCAC0] bg-[#E2DED5] text-[#4A4945]",
      };
    case "quoted":
      return {
        label: "Seller Quoted · Lock Escrow",
        className: "border-[#B45309]/30 bg-[#B45309]/10 text-[#B45309]",
      };
    case "escrow_locked":
      return {
        label: "Escrow Locked · Identity Unlocked",
        className: "border-[#166534]/30 bg-[#166534]/10 text-[#166534]",
      };
    case "pickup_dispatched":
      return {
        label: "Pickup Dispatched",
        className: "border-[#E0441A]/35 bg-[#E0441A]/10 text-[#E0441A]",
      };
    case "delivered":
      return {
        label: "Delivered · Escrow Released",
        className: "border-[#166534] bg-[#166534] text-[#F5F3EE]",
      };
    case "cancelled":
      return {
        label: "Cancelled",
        className: "border-[#B91C1C]/30 bg-[#B91C1C]/10 text-[#B91C1C]",
      };
  }
}

function getMilestoneSteps(status: MarketplaceDeal["status"]) {
  const rankMap: Record<MarketplaceDeal["status"], number> = {
    rfq_sent: 1,
    quoted: 2,
    escrow_locked: 3,
    pickup_dispatched: 4,
    delivered: 5,
    cancelled: 0,
  };
  const rank = rankMap[status];
  return [
    {
      step: "01",
      label: "RFQ Sent",
      state: rank >= 1 ? "done" : "upcoming",
    },
    {
      step: "02",
      label: "Seller Quoted",
      state: rank >= 2 ? "done" : rank === 1 ? "active" : "upcoming",
    },
    {
      step: "03",
      label: "Escrow Locked",
      state: rank >= 3 ? "done" : rank === 2 ? "active" : "upcoming",
    },
    {
      step: "04",
      label:
        status === "delivered"
          ? "Delivered"
          : status === "pickup_dispatched"
          ? "Dispatched"
          : "Dispatched / Delivered",
      state: rank >= 5 ? "done" : rank >= 3 ? "active" : "upcoming",
    },
  ] as const;
}

function renderGuardedMessageText(text: string) {
  if (!text.includes(REDACTION_TOKEN)) {
    return text;
  }
  const parts = text.split(REDACTION_TOKEN);
  return parts.map((part, idx) => (
    <span key={`${idx}-${part.slice(0, 12)}`}>
      {part}
      {idx < parts.length - 1 ? (
        <span className="mx-0.5 inline-flex items-center rounded-[3px] border border-[#B91C1C]/30 bg-[#B91C1C]/10 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#B91C1C]">
          {REDACTION_TOKEN}
        </span>
      ) : null}
    </span>
  ));
}

function stockBadgeClass(availability: string): string {
  const norm = availability.toLowerCase();
  if (norm.includes("in_stock") || norm === "available" || norm === "ready") {
    return "border-[#166534]/25 bg-[#166534]/10 text-[#166534]";
  }
  if (norm.includes("limited") || norm.includes("low") || norm.includes("made")) {
    return "border-[#B45309]/25 bg-[#B45309]/10 text-[#B45309]";
  }
  return "border-[#CFCAC0] bg-[#E2DED5] text-[#4A4945]";
}

export default function ProcurementPage() {
  const router = useRouter();
  const [input, setInput] = useState("Need 500 kg food-grade PP granules in Noida");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [turns, setTurns] = useState<string[]>([]);
  const [weights, setWeights] = useState<Record<string, number>>(DEFAULT_WEIGHTS);
  const [result, setResult] = useState<MatchResponse | null>(null);
  const [catalog, setCatalog] = useState<CatalogSupplier[]>([]);
  const [tab, setTab] = useState<"assistant" | "catalog" | "deals">("assistant");
  const [expandedBreakdownId, setExpandedBreakdownId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedbackLog, setFeedbackLog] = useState<Record<string, string>>({});

  // Two-Sided Masked Deal Rooms & Escrow state
  const [deals, setDeals] = useState<MarketplaceDeal[]>([]);
  const [dealsLoaded, setDealsLoaded] = useState(false);
  const [dealsRefreshing, setDealsRefreshing] = useState(false);
  const [dealError, setDealError] = useState<string | null>(null);
  const [creatingDealForId, setCreatingDealForId] = useState<string | null>(null);
  const [broadcasting, setBroadcasting] = useState(false);
  const [dealCreatedBanner, setDealCreatedBanner] = useState<MarketplaceDeal | null>(null);
  const [broadcastBanner, setBroadcastBanner] = useState<BroadcastBannerState | null>(null);
  const [lockingDealId, setLockingDealId] = useState<string | null>(null);
  const [fulfillingDealId, setFulfillingDealId] = useState<string | null>(null);
  const [cancellingDealId, setCancellingDealId] = useState<string | null>(null);
  const [certificateDealId, setCertificateDealId] = useState<string | null>(null);
  const [copiedGatePass, setCopiedGatePass] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const certificateTriggerRef = useRef<HTMLElement | null>(null);
  const certificateCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const wasCertificateOpenRef = useRef(false);
  const [messageDrafts, setMessageDrafts] = useState<Record<string, string>>({});
  const [sendingMsgDealId, setSendingMsgDealId] = useState<string | null>(null);
  const [testingShieldDealId, setTestingShieldDealId] = useState<string | null>(null);
  const [leakageNoticeByDeal, setLeakageNoticeByDeal] = useState<Record<string, string[]>>({});
  const [escrowFeeRate, setEscrowFeeRate] = useState<number>(0.015);

  useEffect(() => {
    let active = true;
    apiFetch<{ suppliers: CatalogSupplier[] }>("/api/v1/procurement/catalog")
      .then((res) => {
        if (active) setCatalog(res.suppliers);
      })
      .catch(() => {});

    apiFetch<DealsListResponse>("/api/v1/marketplace/deals?role=buyer")
      .then((res) => {
        if (!active) return;
        setDeals(res.deals);
        if (typeof res.summary?.escrow_fee_rate === "number") {
          setEscrowFeeRate(res.summary.escrow_fee_rate);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setDealsLoaded(true);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  function openCertificateModal(dealId: string) {
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      certificateTriggerRef.current = document.activeElement;
    }
    setCopiedGatePass(false);
    setCertificateDealId(dealId);
  }

  useEffect(() => {
    if (!certificateDealId) {
      if (wasCertificateOpenRef.current) {
        wasCertificateOpenRef.current = false;
        const prevEl = certificateTriggerRef.current;
        certificateTriggerRef.current = null;
        if (prevEl && prevEl.isConnected) {
          window.requestAnimationFrame(() => {
            prevEl.focus();
          });
        }
      }
      return;
    }

    wasCertificateOpenRef.current = true;
    const rafId = window.requestAnimationFrame(() => {
      certificateCloseBtnRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setCertificateDealId(null);
        setCopiedGatePass(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [certificateDealId]);

  async function refreshDeals() {
    setDealsRefreshing(true);
    setDealError(null);
    try {
      const res = await apiFetch<DealsListResponse>("/api/v1/marketplace/deals?role=buyer");
      setDeals(res.deals);
      if (typeof res.summary?.escrow_fee_rate === "number") {
        setEscrowFeeRate(res.summary.escrow_fee_rate);
      }
      setDealsLoaded(true);
    } catch (err) {
      setDealError(err instanceof Error ? err.message : "Failed to load Deal Rooms.");
    } finally {
      setDealsRefreshing(false);
    }
  }

  function upsertDealInState(updated: MarketplaceDeal) {
    setDeals((prev) => {
      const exists = prev.some((d) => d.deal_id === updated.deal_id);
      if (exists) {
        return prev.map((d) => (d.deal_id === updated.deal_id ? updated : d));
      }
      return [updated, ...prev];
    });
  }

  async function handleCreateMaskedDeal(supplier: SupplierMatch) {
    if (!result || creatingDealForId) return;
    setCreatingDealForId(supplier.id);
    setError(null);
    setDealError(null);
    try {
      const catalogMatch = catalog.find((c) => c.id === supplier.id);
      const productSlug =
        result.extracted.product ||
        catalogMatch?.product ||
        supplier.product_name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
      const quantity =
        result.extracted.quantity !== null && result.extracted.quantity > 0
          ? result.extracted.quantity
          : supplier.moq;

      const res = await apiFetch<DealMutationResponse>("/api/v1/marketplace/deals", {
        method: "POST",
        body: JSON.stringify({
          supplier_id: supplier.id,
          product: productSlug,
          product_name: result.extracted.product_name || supplier.product_name,
          specs: result.extracted.specs.length > 0 ? result.extracted.specs : supplier.specs,
          quantity,
          unit: result.extracted.unit || supplier.unit,
          city: result.extracted.city || supplier.city || "Delhi",
          session_id: result.session_id,
          buyer_visitor_id: getVisitorId(),
        }),
      });
      upsertDealInState(res.deal);
      setDealsLoaded(true);
      setBroadcastBanner(null);
      setDealCreatedBanner(res.deal);
      setTab("deals");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to open masked Deal Room.");
    } finally {
      setCreatingDealForId(null);
    }
  }

  async function handleBroadcastReverseAuction() {
    if (!result || result.matches.length < 2 || broadcasting || creatingDealForId !== null) return;
    setBroadcasting(true);
    setError(null);
    setDealError(null);
    try {
      const topMatches = result.matches.slice(0, 3);
      const leadSupplier = topMatches[0];
      const catalogMatch = catalog.find((c) => c.id === leadSupplier.id);
      const productSlug =
        result.extracted.product ||
        catalogMatch?.product ||
        leadSupplier.product_name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
      const quantity =
        result.extracted.quantity !== null && result.extracted.quantity > 0
          ? result.extracted.quantity
          : Math.max(...topMatches.map((m) => m.moq));
      const productName = result.extracted.product_name || leadSupplier.product_name;
      const unit = result.extracted.unit || leadSupplier.unit;
      const city = result.extracted.city || leadSupplier.city || "Delhi";

      const res = await apiFetch<BroadcastDealsResponse>("/api/v1/marketplace/deals/broadcast", {
        method: "POST",
        body: JSON.stringify({
          supplier_ids: topMatches.map((m) => m.id),
          product: productSlug,
          product_name: productName,
          specs: result.extracted.specs.length > 0 ? result.extracted.specs : leadSupplier.specs,
          quantity,
          unit,
          city,
          session_id: result.session_id,
          buyer_visitor_id: getVisitorId(),
        }),
      });

      setDealCreatedBanner(null);
      setBroadcastBanner({
        rfqGroupId: res.rfq_group_id,
        count: res.count,
        productName,
        quantity,
        unit,
        city,
        supplierHandles: res.deals.map((d) => d.supplier_masked_name),
      });
      await refreshDeals();
      setTab("deals");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to broadcast masked RFQ to top suppliers."
      );
    } finally {
      setBroadcasting(false);
    }
  }

  async function handleSendDealMessage(
    dealId: string,
    textOverride?: string,
    isLeakageTest = false
  ) {
    const targetDeal = deals.find((d) => d.deal_id === dealId);
    if (targetDeal && (targetDeal.status === "cancelled" || targetDeal.status === "delivered")) {
      return;
    }
    const raw = (textOverride ?? messageDrafts[dealId] ?? "").trim();
    if (!raw) return;
    if (sendingMsgDealId === dealId || testingShieldDealId === dealId) return;

    if (isLeakageTest) {
      setTestingShieldDealId(dealId);
    } else {
      setSendingMsgDealId(dealId);
    }
    setDealError(null);
    try {
      const res = await apiFetch<DealMutationResponse>(
        `/api/v1/marketplace/deals/${encodeURIComponent(dealId)}/messages`,
        {
          method: "POST",
          body: JSON.stringify({
            sender_role: "buyer",
            text: raw,
          }),
        }
      );
      upsertDealInState(res.deal);
      if (!isLeakageTest) {
        setMessageDrafts((prev) => ({ ...prev, [dealId]: "" }));
      }
      if (res.leakage_shield_triggered) {
        setLeakageNoticeByDeal((prev) => ({
          ...prev,
          [dealId]: res.leakage_reasons?.length
            ? res.leakage_reasons
            : ["off_platform_contact_redacted"],
        }));
      }
    } catch (err) {
      setDealError(err instanceof Error ? err.message : "Failed to send Deal Room message.");
    } finally {
      setSendingMsgDealId(null);
      setTestingShieldDealId(null);
    }
  }

  async function handleLockEscrow(dealId: string) {
    if (lockingDealId) return;
    setLockingDealId(dealId);
    setDealError(null);
    try {
      const res = await apiFetch<DealMutationResponse>(
        `/api/v1/marketplace/deals/${encodeURIComponent(dealId)}/escrow`,
        { method: "POST" }
      );
      upsertDealInState(res.deal);
    } catch (err) {
      setDealError(err instanceof Error ? err.message : "Failed to lock On-Platform Escrow.");
    } finally {
      setLockingDealId(null);
    }
  }

  async function handleConfirmDelivery(dealId: string) {
    if (fulfillingDealId) return;
    setFulfillingDealId(dealId);
    setDealError(null);
    try {
      const res = await apiFetch<DealMutationResponse>(
        `/api/v1/marketplace/deals/${encodeURIComponent(dealId)}/fulfil`,
        {
          method: "POST",
          body: JSON.stringify({ action: "confirm_delivery" }),
        }
      );
      upsertDealInState(res.deal);
    } catch (err) {
      setDealError(err instanceof Error ? err.message : "Failed to release Escrow.");
    } finally {
      setFulfillingDealId(null);
    }
  }

  async function handleCancelDeal(deal: MarketplaceDeal) {
    if (cancellingDealId) return;
    setCancellingDealId(deal.deal_id);
    setDealError(null);
    try {
      const res = await apiFetch<DealMutationResponse>(
        `/api/v1/marketplace/deals/${encodeURIComponent(deal.deal_id)}/cancel`,
        {
          method: "POST",
          body: JSON.stringify({
            reason:
              deal.status === "escrow_locked"
                ? "Buyer cancelled order before fleet pickup and requested instant Escrow refund."
                : "Buyer closed RFQ Deal Room prior to Escrow Lock.",
          }),
        }
      );
      upsertDealInState(res.deal);
      if (certificateDealId === deal.deal_id) {
        setCertificateDealId(null);
        setCopiedGatePass(false);
      }
    } catch (err) {
      setDealError(err instanceof Error ? err.message : "Failed to cancel deal room.");
    } finally {
      setCancellingDealId(null);
    }
  }

  async function handleCopyGatePass(deal: MarketplaceDeal) {
    const subtotal =
      deal.quoted_total_inr ??
      Math.round((deal.quoted_unit_price ?? deal.list_unit_price) * deal.quantity * 100) / 100;
    const gstAmount = Math.round(subtotal * 0.18 * 100) / 100;
    const feeAmount =
      deal.platform_escrow_fee_inr ?? Math.round(subtotal * escrowFeeRate * 100) / 100;
    const totalProtected = Math.round((subtotal + gstAmount + feeAmount) * 100) / 100;

    const manifestText = [
      "MARKETFLOW VERIFIED ESCROW CERTIFICATE & NCR DISPATCH GATE PASS",
      `Deal ID: ${deal.deal_id}`,
      `Escrow Ref: ${deal.escrow_ref ?? "MF-ESC-LOCKED"}`,
      `NCR Gate Pass: ${deal.gate_pass_code ?? "ISSUED"}`,
      `Verified Factory: ${deal.supplier_real_name ?? deal.supplier_masked_name}`,
      `Buyer Alias: ${deal.buyer_alias}`,
      `Consignment: ${deal.quantity.toLocaleString("en-IN")} ${deal.unit} ${deal.product_name}${deal.specs.length > 0 ? ` (${deal.specs.join(", ")})` : ""}`,
      `NCR Hub: ${deal.city} · ${deal.zone_id}`,
      `Subtotal: INR ${formatInr(subtotal)} | Est. GST 18%: INR ${formatInr(gstAmount)} | Escrow Guarantee: INR ${formatInr(feeAmount)}`,
      `Total Protected Settlement: INR ${formatInr(totalProtected)}`,
      `Anti-Leakage Compliance: ${deal.leakage_blocked_count} contact attempts blocked pre-Escrow`,
    ].join("\n");

    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(manifestText);
      }
      setCopiedGatePass(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedGatePass(false);
      }, 2400);
    } catch {
      setDealError("Clipboard access was blocked by the browser. Use Print / Save PDF instead.");
    }
  }

  function handleDispatchDeal(deal: MarketplaceDeal) {
    const city = deal.city || "Delhi";
    const mapped = mapCityToNcrZone(city);
    saveProcurementHandoff({
      supplierId: deal.supplier_id,
      supplierName: deal.supplier_real_name || deal.supplier_masked_name,
      productName: deal.product_name,
      quantity: deal.quantity,
      unit: deal.unit,
      city,
      zoneId: deal.zone_id || mapped.zoneId,
      recommendedScenario: mapped.scenarioId,
      createdAt: new Date().toISOString(),
    });
    router.push("/dispatch");
  }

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

  function handleDispatchPickup(supplier: SupplierMatch) {
    if (!result) return;
    const city = supplier.city || result.extracted.city || "Delhi";
    const { zoneId, scenarioId } = mapCityToNcrZone(city);
    const maskedHandle = supplier.masked_name || `VERIFIED-${supplier.id}`;
    saveProcurementHandoff({
      supplierId: supplier.id,
      supplierName: maskedHandle,
      productName: result.extracted.product_name || supplier.product_name || "Industrial Cargo",
      quantity: result.extracted.quantity ?? null,
      unit: result.extracted.unit ?? null,
      city: supplier.city || "Delhi NCR",
      zoneId,
      recommendedScenario: scenarioId,
      createdAt: new Date().toISOString(),
    });
    router.push("/dispatch");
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
  const awaitingQuoteCount = deals.filter((d) => d.status === "rfq_sent").length;
  const quotedCount = deals.filter((d) => d.status === "quoted").length;
  const escrowGmvInr = deals
    .filter((d) =>
      d.status === "escrow_locked" ||
      d.status === "pickup_dispatched" ||
      d.status === "delivered"
    )
    .reduce((acc, d) => acc + (d.quoted_total_inr ?? 0), 0);
  const totalLeakageBlocked = deals.reduce((acc, d) => acc + (d.leakage_blocked_count || 0), 0);
  const escrowFeePct = Number((escrowFeeRate * 100).toFixed(2));
  const certificateDeal = useMemo(
    () => deals.find((d) => d.deal_id === certificateDealId) ?? null,
    [deals, certificateDealId]
  );

  const comparisonGroups = useMemo<ComparisonGroup[]>(() => {
    const activeDeals = deals.filter((d) => d.status !== "cancelled");
    const groupsByRfq = new Map<string, MarketplaceDeal[]>();

    for (const deal of activeDeals) {
      const gid = deal.rfq_group_id?.trim();
      if (!gid) continue;
      const list = groupsByRfq.get(gid) ?? [];
      list.push(deal);
      groupsByRfq.set(gid, list);
    }

    const resultGroups: ComparisonGroup[] = [];
    const coveredDealIds = new Set<string>();

    for (const [gid, groupDeals] of groupsByRfq.entries()) {
      if (groupDeals.length >= 2) {
        for (const d of groupDeals) {
          coveredDealIds.add(d.deal_id);
        }
        const lead = groupDeals[0];
        resultGroups.push({
          id: gid,
          isRfqGroup: true,
          title: `Reverse-Auction Broadcast · ${gid}`,
          subtitle: `${lead.quantity.toLocaleString("en-IN")} ${lead.unit} ${lead.product_name} · ${lead.city} (${lead.zone_id})`,
          deals: groupDeals,
        });
      }
    }

    const ungroupedQuoted = activeDeals.filter(
      (d) =>
        !coveredDealIds.has(d.deal_id) &&
        d.status !== "rfq_sent" &&
        d.quoted_unit_price !== null &&
        d.quoted_total_inr !== null
    );

    if (ungroupedQuoted.length >= 2) {
      resultGroups.push({
        id: "QUOTED-OFFERS-COMPARE",
        isRfqGroup: false,
        title: "Side-by-Side Quoted Offers Matrix",
        subtitle: `${ungroupedQuoted.length} active binding quotes compared by landed cost, list savings & NCR lead time`,
        deals: ungroupedQuoted,
      });
    }

    return resultGroups;
  }, [deals]);

  return (
    <>
      <div className={certificateDeal ? "space-y-6 print:hidden" : "space-y-6"}>
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#CFCAC0] pb-5">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl font-bold text-[#141413] sm:text-4xl">
            Delhi NCR B2B RFQ Matcher
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#4A4945]">
            Qualify English, Hindi &amp; Hinglish buyer enquiries and rank eligible manufacturers across Bawana, Okhla, Noida, Mayapuri, Gurugram &amp; Faridabad.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Procurement workspace views"
          className="inline-flex flex-wrap items-center gap-0.5 rounded-[18px] border border-[#CFCAC0] bg-[#E2DED5] p-1 text-xs sm:rounded-full"
        >
          <InspectorTooltip
            title="RFQ Assistant Workspace"
            description="Submit English, Hindi, or Hinglish enquiries, answer slot clarifications, tune 7-factor weights, and score ranked Delhi NCR suppliers."
            meta="View · Live Qualification Engine"
            preferredSide="bottom"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "assistant"}
              onClick={() => setTab("assistant")}
              className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40 ${
                tab === "assistant" ? "text-[#F5F3EE]" : "text-[#4A4945] hover:text-[#141413]"
              }`}
            >
              {tab === "assistant" ? (
                <motion.span
                  layoutId="procurement-tab-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-[#141413]"
                />
              ) : null}
              <MessageSquare size={15} strokeWidth={1.75} className="relative z-10" />
              <span className="relative z-10">RFQ Assistant</span>
            </button>
          </InspectorTooltip>

          <InspectorTooltip
            title="NCR Supplier Directory"
            description="Inspect all verified Delhi NCR manufacturers in the catalog—comparing MOQ bands, unit pricing, ready stock, and corridor serviceability."
            meta={`Catalog · ${catalog.length} NCR Suppliers`}
            preferredSide="bottom"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "catalog"}
              onClick={() => setTab("catalog")}
              className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40 ${
                tab === "catalog" ? "text-[#F5F3EE]" : "text-[#4A4945] hover:text-[#141413]"
              }`}
            >
              {tab === "catalog" ? (
                <motion.span
                  layoutId="procurement-tab-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-[#141413]"
                />
              ) : null}
              <Building2 size={15} strokeWidth={1.75} className="relative z-10" />
              <span className="relative z-10">NCR Supplier Directory</span>
              <span
                className={`relative z-10 rounded-full border px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                  tab === "catalog"
                    ? "border-[#F5F3EE]/25 bg-[#F5F3EE]/15 text-[#F5F3EE]"
                    : "border-[#CFCAC0] bg-[#F5F3EE] text-[#4A4945]"
                }`}
              >
                {catalog.length}
              </span>
            </button>
          </InspectorTooltip>

          <InspectorTooltip
            title="On-Platform Deal Rooms & Escrow"
            description="Track masked RFQs, compare binding Seller quotes, test the live Anti-Leakage PII redaction shield, lock 1.5% Escrow to unlock factory identity, and dispatch into Module 2."
            meta="GET /api/v1/marketplace/deals?role=buyer"
            preferredSide="bottom"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "deals"}
              onClick={() => {
                setTab("deals");
                void refreshDeals();
              }}
              className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40 ${
                tab === "deals" ? "text-[#F5F3EE]" : "text-[#4A4945] hover:text-[#141413]"
              }`}
            >
              {tab === "deals" ? (
                <motion.span
                  layoutId="procurement-tab-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-[#141413]"
                />
              ) : null}
              <ShieldCheck size={15} strokeWidth={1.75} className="relative z-10" />
              <span className="relative z-10">Deal Rooms (Escrow)</span>
              <span
                className={`relative z-10 rounded-full border px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                  tab === "deals"
                    ? "border-[#E0441A]/60 bg-[#E0441A] text-white"
                    : quotedCount > 0
                    ? "border-[#E0441A]/35 bg-[#E0441A]/10 text-[#E0441A]"
                    : "border-[#CFCAC0] bg-[#F5F3EE] text-[#4A4945]"
                }`}
              >
                {deals.length}
              </span>
            </button>
          </InspectorTooltip>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {tab === "assistant" ? (
          <motion.div
            key="assistant"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: EASE_OUT }}
            className="grid gap-6 lg:grid-cols-12"
          >
            {/* Left Pane */}
            <div className="space-y-5 lg:col-span-5">
              <div className="mf-panel space-y-4 p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Search size={15} strokeWidth={1.75} className="text-[#4A4945]" />
                    <h2 className="font-display text-sm font-bold text-[#141413]">
                      Buyer Requirement
                    </h2>
                  </div>
                  {sessionId ? (
                    <InspectorTooltip
                      title="Clear Multi-Turn Thread"
                      description="Resets the active RFQ session, clears previous clarification turns, and wipes temporary quote feedback state."
                      meta="Reset Local Thread"
                    >
                      <button
                        type="button"
                        onClick={resetConversation}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E0441A] transition-colors hover:text-[#C53611] focus-visible:outline-none focus-visible:underline"
                      >
                        <RotateCcw size={14} strokeWidth={1.75} />
                        <span>New enquiry</span>
                      </button>
                    </InspectorTooltip>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {PRESET_PROMPTS.map((preset) => {
                    const isSelected = input.trim() === preset.text;
                    return (
                      <InspectorTooltip
                        key={preset.label}
                        title={preset.tipTitle}
                        description={preset.tipDesc}
                        meta={preset.tipMeta}
                      >
                        <motion.button
                          type="button"
                          whileHover={{ y: -1 }}
                          whileTap={{ scale: 0.98 }}
                          transition={{ type: "spring", stiffness: 450, damping: 30 }}
                          onClick={() => {
                            setInput(preset.text);
                            void runMatch(preset.text, true);
                          }}
                          className={`rounded-[4px] border px-2.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40 ${
                            isSelected
                              ? "border-[#141413] bg-[#141413] text-[#F5F3EE]"
                              : "border-[#CFCAC0] bg-[#EBE8E1] text-[#4A4945] hover:border-[#141413] hover:bg-[#E2DED5] hover:text-[#141413]"
                          }`}
                        >
                          {preset.label}
                        </motion.button>
                      </InspectorTooltip>
                    );
                  })}
                </div>

                <div>
                  <label htmlFor="rfq-query-input" className="sr-only">
                    Buyer requirement text
                  </label>
                  <textarea
                    id="rfq-query-input"
                    rows={3}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !loading) {
                        e.preventDefault();
                        void runMatch();
                      }
                    }}
                    placeholder="Describe product, grade/specs, quantity, and Delhi NCR hub (e.g. 'Need 500 kg food-grade PP granules in Noida')..."
                    className="mf-input w-full resize-none p-3.5 text-sm leading-relaxed"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <InspectorTooltip
                    title={sessionId ? "Send Multi-Turn Follow-Up" : "Find Eligible NCR Suppliers"}
                    description={
                      sessionId
                        ? "Merges this reply into the active RFQ thread to fill missing slots, adjust quantity or hub, and re-run hard eligibility and 7-factor ranking."
                        : "Runs deterministic English/Hindi/Hinglish NLU slot extraction, enforces MOQ and NCR corridor serviceability, and ranks eligible manufacturers."
                    }
                    meta="POST /api/v1/procurement/match · Ctrl+Enter"
                  >
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      onClick={() => void runMatch()}
                      disabled={loading}
                      className="mf-btn-accent inline-flex items-center gap-2 px-4 py-2.5 text-xs disabled:opacity-50"
                    >
                      {loading ? (
                        <Loader2 size={15} strokeWidth={1.75} className="animate-spin" />
                      ) : (
                        <Send size={15} strokeWidth={1.75} />
                      )}
                      <span>
                        {loading
                          ? "Analyzing RFQ..."
                          : sessionId
                          ? "Send Follow-Up Reply"
                          : "Find NCR Suppliers"}
                      </span>
                    </motion.button>
                  </InspectorTooltip>

                  {sessionId ? (
                    <InspectorTooltip
                      title="Run as Brand-New Session"
                      description="Submits the current requirement text as Turn #1 in a fresh session instead of merging slots from prior clarification turns."
                      meta="reset_session=true"
                    >
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        onClick={() => void runMatch(undefined, true)}
                        disabled={loading}
                        className="mf-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs disabled:opacity-50"
                      >
                        <RotateCcw size={14} strokeWidth={1.75} />
                        <span>Start Fresh</span>
                      </motion.button>
                    </InspectorTooltip>
                  ) : null}
                </div>

                <AnimatePresence initial={false}>
                  {turns.length > 0 ? (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.22, ease: EASE_OUT }}
                      className="overflow-hidden"
                    >
                      <div className="space-y-2 border-t border-[#CFCAC0] pt-3.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#74716B]">
                          <span className="font-medium">Multi-turn thread</span>
                          <span className="rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2 py-0.5 font-mono text-[10px] text-[#4A4945]">
                            {sessionId}
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {turns.map((t, i) => (
                            <motion.div
                              key={`${i}-${t}`}
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.2, ease: EASE_OUT }}
                              className="rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] px-3 py-2 text-xs text-[#141413]"
                            >
                              <span className="mr-2 font-mono font-semibold text-[#E0441A]">
                                #{i + 1}
                              </span>
                              <span>{t}</span>
                            </motion.div>
                          ))}
                        </div>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>

              {/* Ranking Priority Sliders */}
              <div className="mf-panel space-y-4 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal size={15} strokeWidth={1.75} className="text-[#4A4945]" />
                      <h2 className="font-display text-sm font-bold text-[#141413]">
                        Supplier Ranking Priorities
                      </h2>
                    </div>
                    <p className="mt-1 text-xs text-[#74716B]">
                      Tune trade-offs between unit price, stock certainty &amp; fulfilment history.
                    </p>
                  </div>
                  <InspectorTooltip
                    title="Reset Ranking Weights"
                    description="Restores all 7 scoring sliders to balanced NCR defaults (availability 25%, product/price/delivery 15%, reliability 12%, quality 10%, response 8%) and re-ranks active results."
                    meta="Restore Production Defaults"
                    className="inline-flex shrink-0"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setWeights(DEFAULT_WEIGHTS);
                        if (result && turns.length > 0) {
                          void runMatch(turns[turns.length - 1], false, DEFAULT_WEIGHTS);
                        }
                      }}
                      className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#E0441A] transition-colors hover:text-[#C53611] focus-visible:outline-none focus-visible:underline"
                    >
                      <RotateCcw size={13} strokeWidth={1.75} />
                      <span>Reset</span>
                    </button>
                  </InspectorTooltip>
                </div>

                <div className="space-y-3 pt-1">
                  {Object.entries(weights).map(([key, val]) => {
                    const pct = Math.round((val / totalWeight) * 100);
                    const tip = WEIGHT_TOOLTIPS[key] ?? {
                      title: `${key} weight`,
                      description: "Adjusts this factor's normalized share in the 7-factor supplier ranking score.",
                      meta: "Normalized Weight",
                    };
                    return (
                      <InspectorTooltip
                        key={key}
                        title={tip.title}
                        description={tip.description}
                        meta={`${tip.meta} · ${pct}%`}
                        className="block w-full"
                      >
                        <div className="grid grid-cols-12 items-center gap-2.5 text-xs">
                          <label
                            htmlFor={`weight-${key}`}
                            className="col-span-4 font-medium capitalize text-[#4A4945]"
                          >
                            {key}
                          </label>
                          <input
                            id={`weight-${key}`}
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
                          <span
                            className={`col-span-2 text-right font-mono text-[11px] font-semibold tabular-nums ${
                              pct > 0 ? "text-[#141413]" : "text-[#74716B]"
                            }`}
                          >
                            {pct}%
                          </span>
                        </div>
                      </InspectorTooltip>
                    );
                  })}
                </div>

                {result ? (
                  <InspectorTooltip
                    title="Re-Rank Active Shortlist"
                    description="Applies your customized 7-factor priority weights immediately to the current eligible supplier pool without resetting your RFQ session."
                    meta="Live Weighted Re-Score"
                    className="flex w-full"
                  >
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.985 }}
                      onClick={() => void runMatch("apply updated weights", false, weights)}
                      disabled={loading}
                      className="mf-btn-secondary inline-flex w-full items-center justify-center gap-2 py-2.5 text-xs font-medium disabled:opacity-50"
                    >
                      <SlidersHorizontal size={14} strokeWidth={1.75} />
                      <span>Re-Rank Suppliers With New Priorities</span>
                    </motion.button>
                  </InspectorTooltip>
                ) : null}
              </div>
            </div>

            {/* Right Pane */}
            <div className="space-y-5 lg:col-span-7">
              <AnimatePresence>
                {error ? (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    role="alert"
                    className="flex items-start gap-2.5 rounded-[6px] border border-[#B91C1C]/25 bg-[#B91C1C]/10 p-4 text-xs font-medium text-[#B91C1C]"
                  >
                    <AlertCircle size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" />
                    <span>{error}</span>
                  </motion.div>
                ) : null}
              </AnimatePresence>

              {loading ? (
                <div className="space-y-4" aria-busy="true" aria-label="Analyzing RFQ">
                  <div className="mf-panel space-y-4 p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex gap-2">
                        <div className="h-6 w-24 animate-pulse rounded-full bg-[#E2DED5]" />
                        <div className="h-6 w-28 animate-pulse rounded-full bg-[#E2DED5]" />
                        <div className="h-6 w-28 animate-pulse rounded-full bg-[#E2DED5]" />
                      </div>
                      <div className="h-6 w-24 animate-pulse rounded-full bg-[#E2DED5]" />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {[0, 1, 2, 3].map((idx) => (
                        <div
                          key={idx}
                          className="h-16 animate-pulse rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]"
                        />
                      ))}
                    </div>
                  </div>
                  {[0, 1].map((cardIdx) => (
                    <div key={cardIdx} className="mf-panel space-y-4 p-5">
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-2">
                          <div className="h-5 w-48 animate-pulse rounded-[4px] bg-[#E2DED5]" />
                          <div className="h-3.5 w-64 animate-pulse rounded-[4px] bg-[#EBE8E1]" />
                        </div>
                        <div className="space-y-2 text-right">
                          <div className="ml-auto h-6 w-20 animate-pulse rounded-[4px] bg-[#E2DED5]" />
                          <div className="ml-auto h-3.5 w-28 animate-pulse rounded-[4px] bg-[#EBE8E1]" />
                        </div>
                      </div>
                      <div className="h-2 w-full animate-pulse rounded-[2px] bg-[#E2DED5]" />
                      <div className="grid grid-cols-2 gap-2.5 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] p-3 sm:grid-cols-4">
                        {[0, 1, 2, 3].map((sigIdx) => (
                          <div
                            key={sigIdx}
                            className="mx-auto h-8 w-16 animate-pulse rounded-[4px] bg-[#E2DED5]"
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : result ? (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, ease: EASE_OUT }}
                  className="space-y-5"
                >
                  {/* 3-Stage Pipeline Indicator + Extracted Slots */}
                  <TiltSurface maxTilt={1.6} className="rounded-[6px]">
                    <div className="mf-panel space-y-4 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
                        {[
                          { label: "1. NLU Parse", done: true },
                          { label: "2. NCR & MOQ Gate", done: result.status !== "clarify" },
                          { label: "3. 7-Factor Rank", done: result.status === "matches" },
                        ].map((st) => (
                          <span
                            key={st.label}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                              st.done
                                ? "border-[#141413] bg-[#141413] text-[#F5F3EE]"
                                : "border-[#CFCAC0] bg-[#EBE8E1] text-[#74716B]"
                            }`}
                          >
                            {st.done ? <Check size={12} strokeWidth={2} /> : null}
                            <span>{st.label}</span>
                          </span>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#4A4945]">
                        <span className="rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2 py-0.5 font-semibold text-[#141413]">
                          {result.extracted.language.toUpperCase()}
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums text-[#74716B]">
                          <Clock size={12} strokeWidth={1.75} />
                          <span>{result.latency_ms} ms</span>
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-medium ${
                            result.status === "matches"
                              ? "border-[#166534]/25 bg-[#166534]/10 text-[#166534]"
                              : result.status === "clarify"
                              ? "border-[#B45309]/25 bg-[#B45309]/10 text-[#B45309]"
                              : "border-[#B91C1C]/25 bg-[#B91C1C]/10 text-[#B91C1C]"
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
                        {
                          label: "Product",
                          value: result.extracted.product_name ?? "Missing",
                          missing: !result.extracted.product_name,
                        },
                        {
                          label: "Specifications",
                          value: result.extracted.specs.length
                            ? result.extracted.specs.join(", ")
                            : "Standard",
                          missing: false,
                        },
                        {
                          label: "Normalized qty",
                          value:
                            result.extracted.quantity !== null
                              ? `${result.extracted.quantity.toLocaleString()} ${result.extracted.unit ?? ""}`.trim()
                              : "Missing",
                          missing: result.extracted.quantity === null,
                        },
                        {
                          label: "NCR hub",
                          value: result.extracted.city ?? "Missing",
                          missing: !result.extracted.city,
                        },
                      ].map((slot) => (
                        <div
                          key={slot.label}
                          className={`rounded-[4px] border p-3 ${
                            slot.missing
                              ? "border-[#E0441A]/25 bg-[#E0441A]/10"
                              : "border-[#CFCAC0] bg-[#EBE8E1]"
                          }`}
                        >
                          <div className="text-[11px] font-medium text-[#74716B]">
                            {slot.label}
                          </div>
                          <div
                            className={`mt-1 font-mono text-xs font-semibold ${
                              slot.missing ? "text-[#E0441A]" : "text-[#141413]"
                            }`}
                          >
                            {slot.value}
                          </div>
                        </div>
                      ))}
                    </div>

                    <AnimatePresence initial={false}>
                      {result.question ? (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          className="flex items-start gap-2.5 rounded-[4px] border border-[#B45309]/25 bg-[#B45309]/10 px-4 py-3 text-sm text-[#141413]"
                        >
                          <AlertTriangle
                            size={16}
                            strokeWidth={1.75}
                            className="mt-0.5 shrink-0 text-[#B45309]"
                          />
                          <div>
                            <span className="font-semibold text-[#B45309]">
                              Follow-up required:{" "}
                            </span>
                            <span>{result.question}</span>
                          </div>
                        </motion.div>
                      ) : null}

                      {result.diagnostic ? (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          className="flex items-start gap-2.5 rounded-[4px] border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-4 py-3 text-sm text-[#141413]"
                        >
                          <AlertCircle
                            size={16}
                            strokeWidth={1.75}
                            className="mt-0.5 shrink-0 text-[#B91C1C]"
                          />
                          <div>
                            <span className="font-semibold text-[#B91C1C]">
                              Eligibility blocker:{" "}
                            </span>
                            <span>{result.diagnostic}</span>
                          </div>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                    </div>
                  </TiltSurface>

                  {/* Ranked Supplier Shortlist */}
                  {result.matches.length > 0 ? (
                    <div className="space-y-4">
                      {result.matches.length >= 2 ? (
                        <div className="mf-carbon flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
                              <span className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#E0441A]/50 bg-[#E0441A]/15 px-2 py-0.5 font-semibold tracking-[0.04em] text-[#E0441A]">
                                <Radio size={12} strokeWidth={1.75} aria-hidden="true" />
                                <span>
                                  REVERSE AUCTION · TOP {Math.min(3, result.matches.length)} NCR FACTORIES
                                </span>
                              </span>
                              <span className="text-[#A9A396]">
                                Masked identities · Side-by-side quote matrix
                              </span>
                            </div>
                            <h3 className="font-display text-base font-bold text-[#F5F3EE]">
                              Run a 1-Click Competitive Reverse Auction
                            </h3>
                            <p className="text-xs leading-relaxed text-[#CFCAC0]">
                              Send one masked RFQ simultaneously to the top {Math.min(3, result.matches.length)} ranked factories so competing INR quotes land side-by-side in Escrow Deal Rooms.
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {result.matches.slice(0, 3).map((m, i) => (
                                <span
                                  key={m.id}
                                  className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#2B2B28] bg-[#1E1E1C] px-2 py-0.5 font-mono text-[10.5px] text-[#EBE8E1]"
                                >
                                  <span className="font-semibold text-[#E0441A]">#{i + 1}</span>
                                  <span>{m.masked_name || `VERIFIED-${m.id}`}</span>
                                  <span className="text-[#A9A396]">
                                    ₹{formatInr(m.unit_price)}/{m.unit}
                                  </span>
                                </span>
                              ))}
                            </div>
                          </div>

                          <div className="shrink-0">
                            <InspectorTooltip
                              title="Broadcast Masked Reverse-Auction RFQ"
                              description={`Opens ${Math.min(3, result.matches.length)} linked identity-masked Deal Rooms under one shared rfq_group_id so factories compete on INR price and NCR delivery speed.`}
                              meta="POST /api/v1/marketplace/deals/broadcast"
                            >
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.98 }}
                                disabled={broadcasting || creatingDealForId !== null}
                                onClick={() => void handleBroadcastReverseAuction()}
                                className="mf-btn-accent inline-flex items-center gap-2 px-4 py-2.5 text-xs disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#141413]"
                              >
                                {broadcasting ? (
                                  <Loader2 size={14} strokeWidth={1.75} className="animate-spin" />
                                ) : (
                                  <Radio size={14} strokeWidth={1.75} aria-hidden="true" />
                                )}
                                <span>
                                  {broadcasting
                                    ? "Broadcasting Masked RFQ…"
                                    : `Broadcast Masked RFQ to Top ${Math.min(
                                        3,
                                        result.matches.length
                                      )} Suppliers (Reverse Auction)`}
                                </span>
                              </motion.button>
                            </InspectorTooltip>
                          </div>
                        </div>
                      ) : null}

                      {result.matches.map((m, idx) => {
                        const showBreakdown = expandedBreakdownId === m.id;
                        const currentFeedback = feedbackLog[m.id];
                        const maskedHandle = m.masked_name || `VERIFIED-${m.id}`;
                        const isCreatingDeal = creatingDealForId === m.id;
                        const handoffTarget = mapCityToNcrZone(
                          m.city || result.extracted.city || "Delhi"
                        );
                        return (
                          <motion.article
                            key={m.id}
                            layout
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              layout: { type: "spring", stiffness: 360, damping: 32 },
                              opacity: { duration: 0.28, delay: Math.min(idx, 5) * 0.04 },
                              y: {
                                duration: 0.34,
                                delay: Math.min(idx, 5) * 0.04,
                                ease: EASE_OUT,
                              },
                            }}
                            className="mf-panel mf-panel-interactive space-y-4 p-5"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border font-mono text-xs font-semibold tabular-nums ${
                                      idx === 0
                                        ? "border-[#E0441A] bg-[#E0441A] text-white"
                                        : "border-[#CFCAC0] bg-[#E2DED5] text-[#4A4945]"
                                    }`}
                                  >
                                    {idx + 1}
                                  </span>
                                  <h3 className="font-display text-base font-bold text-[#141413]">
                                    {maskedHandle}
                                  </h3>
                                  <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] px-2 py-0.5 font-mono text-[11px] text-[#4A4945]">
                                    <MapPin size={11} strokeWidth={1.75} className="text-[#74716B]" />
                                    <span>{m.city}</span>
                                  </span>
                                  <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#141413]/20 bg-[#E2DED5] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#141413]">
                                    <Lock size={11} strokeWidth={1.75} className="text-[#4A4945]" />
                                    <span>Identity Masked Until Escrow</span>
                                  </span>
                                  {m.is_live_seller === true ? (
                                    <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#166534]/30 bg-[#166534]/10 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#166534]">
                                      <span className="h-1.5 w-1.5 rounded-full bg-[#166534]" />
                                      <span>LIVE SELLER SKU</span>
                                    </span>
                                  ) : null}
                                </div>
                                <p className="mt-1.5 text-xs text-[#74716B]">
                                  {m.product_name} · {m.specs.join(", ")} · MOQ{" "}
                                  {m.moq.toLocaleString()}–{m.capacity.toLocaleString()} {m.unit}
                                </p>
                                <p className="mt-1 inline-flex items-center gap-1.5 text-[11px] text-[#4A4945]">
                                  <ShieldCheck
                                    size={12}
                                    strokeWidth={1.75}
                                    className="shrink-0 text-[#166534]"
                                  />
                                  <span>
                                    Real factory identity &amp; NCR gate pass unlock automatically on Escrow Lock to prevent off-platform leakage.
                                  </span>
                                </p>
                              </div>

                              <div className="text-right">
                                <div className="font-mono text-2xl font-semibold tabular-nums text-[#141413]">
                                  <AnimatedNumber value={m.score * 100} decimals={1} />
                                  <span className="text-xs font-normal text-[#74716B]"> / 100</span>
                                </div>
                                <div className="mt-0.5 font-mono text-xs font-medium tabular-nums text-[#4A4945]">
                                  ₹{m.unit_price.toLocaleString()}/{m.unit} · {m.lead_time_days}d NCR delivery
                                </div>
                              </div>
                            </div>

                            {/* Precision Industrial Composite Score Bar */}
                            <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#E2DED5]">
                              <motion.div
                                initial={{ scaleX: 0 }}
                                animate={{ scaleX: Math.min(1, Math.max(0, m.score)) }}
                                transition={{ duration: 0.72, ease: EASE_OUT }}
                                style={{ transformOrigin: "left" }}
                                className={`h-full w-full rounded-[2px] ${
                                  idx === 0 ? "bg-[#E0441A]" : "bg-[#141413]"
                                }`}
                              />
                            </div>

                            {/* 4 Key Operational Signals */}
                            <div className="grid grid-cols-2 gap-2.5 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] p-3 text-center text-xs sm:grid-cols-4">
                              <div>
                                <div className="text-[11px] font-medium text-[#74716B]">
                                  Stock Status
                                </div>
                                <div className="mt-1 font-mono font-semibold capitalize text-[#141413]">
                                  {m.availability.replace(/_/g, " ")}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] font-medium text-[#74716B]">
                                  Reply Est.
                                </div>
                                <div className="mt-1 font-mono font-semibold tabular-nums text-[#141413]">
                                  {(m.response_probability * 100).toFixed(0)}%
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] font-medium text-[#74716B]">
                                  Grade Quality
                                </div>
                                <div className="mt-1 font-mono font-semibold tabular-nums text-[#141413]">
                                  {(m.quality * 100).toFixed(0)}%
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] font-medium text-[#74716B]">
                                  Fulfilment Rel.
                                </div>
                                <div className="mt-1 font-mono font-semibold tabular-nums text-[#166534]">
                                  {(m.reliability * 100).toFixed(0)}%
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap gap-1.5">
                                {m.reasons.map((r) => (
                                  <span
                                    key={r}
                                    className="rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2.5 py-0.5 text-[11px] font-medium text-[#4A4945]"
                                  >
                                    {r}
                                  </span>
                                ))}
                              </div>
                              <InspectorTooltip
                                title={showBreakdown ? "Hide Factor Breakdown" : "Inspect 7-Factor Score Math"}
                                description="Reveals the exact weighted point contribution from product, availability, price, delivery, response, quality, and reliability summing to this supplier's /100 rank."
                                meta="Explainable Composite Score"
                              >
                                <button
                                  type="button"
                                  aria-expanded={showBreakdown}
                                  onClick={() => setExpandedBreakdownId(showBreakdown ? null : m.id)}
                                  className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#E0441A] transition-colors hover:text-[#C53611] focus-visible:outline-none focus-visible:underline"
                                >
                                  <span>{showBreakdown ? "Hide math" : "Score breakdown"}</span>
                                  {showBreakdown ? (
                                    <ChevronUp size={15} strokeWidth={1.75} />
                                  ) : (
                                    <ChevronDown size={15} strokeWidth={1.75} />
                                  )}
                                </button>
                              </InspectorTooltip>
                            </div>

                            <AnimatePresence initial={false}>
                              {showBreakdown ? (
                                <motion.div
                                  initial={{ opacity: 0, height: 0 }}
                                  animate={{ opacity: 1, height: "auto" }}
                                  exit={{ opacity: 0, height: 0 }}
                                  transition={{ duration: 0.22, ease: EASE_OUT }}
                                  className="overflow-hidden"
                                >
                                  <div className="grid grid-cols-2 gap-2 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] p-3 font-mono text-[11px] sm:grid-cols-4">
                                    {Object.entries(m.score_breakdown).map(([k, pts]) => (
                                      <div
                                        key={k}
                                        className="flex items-center justify-between rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] px-2.5 py-1.5"
                                      >
                                        <span className="capitalize text-[#4A4945]">{k}</span>
                                        <span className="font-semibold tabular-nums text-[#E0441A]">
                                          +{(pts * 100).toFixed(1)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </motion.div>
                              ) : null}
                            </AnimatePresence>

                            <div className="space-y-3 border-t border-[#CFCAC0] pt-3.5">
                              <div className="flex flex-wrap items-center justify-between gap-2.5">
                                <InspectorTooltip
                                  title="Request On-Platform Quote (Masked)"
                                  description={`Opens an identity-masked Deal Room with ${maskedHandle} and routes your extracted RFQ into the live Seller Hub quote inbox with Anti-Leakage PII redaction.`}
                                  meta="POST /api/v1/marketplace/deals"
                                >
                                  <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.97 }}
                                    disabled={creatingDealForId !== null || broadcasting}
                                    onClick={() => void handleCreateMaskedDeal(m)}
                                    className="mf-btn-accent inline-flex items-center gap-2 px-4 py-2 text-xs disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/50"
                                  >
                                    {isCreatingDeal ? (
                                      <Loader2 size={14} strokeWidth={1.75} className="animate-spin" />
                                    ) : (
                                      <ShieldCheck size={14} strokeWidth={1.75} />
                                    )}
                                    <span>
                                      {isCreatingDeal
                                        ? "Opening Deal Room..."
                                        : "Request On-Platform Quote (Masked)"}
                                    </span>
                                  </motion.button>
                                </InspectorTooltip>

                                <InspectorTooltip
                                  title="Dispatch Pickup in NCR Sim"
                                  description={`Hands off ${maskedHandle} (${m.city || "Delhi NCR"}) and your extracted RFQ cargo specs directly to Module 2 Dispatch Simulator, auto-selecting the ${handoffTarget.scenarioId.replace(/_/g, " ")} corridor scenario.`}
                                  meta={`Module 1 → Module 2 · Hub ${handoffTarget.zoneId}`}
                                >
                                  <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.97 }}
                                    onClick={() => handleDispatchPickup(m)}
                                    className="group mf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                                  >
                                    <Truck
                                      size={14}
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                      className="text-[#E0441A] transition-colors group-hover:text-white"
                                    />
                                    <span>Dispatch Pickup in NCR Sim →</span>
                                  </motion.button>
                                </InspectorTooltip>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap gap-2">
                                  {(["quoted", "accepted", "rejected"] as const).map((action) => {
                                    const isSelected = currentFeedback === action;
                                    const fbTip = FEEDBACK_TOOLTIPS[action];
                                    const activeStyle =
                                      action === "quoted"
                                        ? "border-[#141413] bg-[#141413] text-[#F5F3EE]"
                                        : action === "accepted"
                                        ? "border-[#166534]/35 bg-[#166534]/10 text-[#166534]"
                                        : "border-[#B91C1C]/35 bg-[#B91C1C]/10 text-[#B91C1C]";
                                    return (
                                      <InspectorTooltip
                                        key={action}
                                        title={fbTip.title}
                                        description={fbTip.description}
                                        meta={fbTip.meta}
                                      >
                                        <motion.button
                                          type="button"
                                          whileTap={{ scale: 0.97 }}
                                          aria-pressed={isSelected}
                                          onClick={() => void sendFeedback(m.id, action)}
                                          className={`rounded-full px-3 py-1 text-[11px] font-medium capitalize transition-colors ${
                                            isSelected ? `border ${activeStyle}` : "mf-btn-secondary"
                                          }`}
                                        >
                                          {action === "quoted" ? "Log Quote Signal" : action}
                                        </motion.button>
                                      </InspectorTooltip>
                                    );
                                  })}
                                </div>

                                <AnimatePresence>
                                  {currentFeedback ? (
                                    <motion.span
                                      initial={{ opacity: 0, x: 6 }}
                                      animate={{ opacity: 1, x: 0 }}
                                      exit={{ opacity: 0, x: 6 }}
                                      className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#166534]"
                                    >
                                      <CheckCircle2 size={15} strokeWidth={1.75} />
                                      <span>Saved ({currentFeedback})</span>
                                    </motion.span>
                                  ) : null}
                                </AnimatePresence>
                              </div>
                            </div>
                          </motion.article>
                        );
                      })}
                    </div>
                  ) : null}
                </motion.div>
              ) : (
                <TiltSurface maxTilt={1.8} className="rounded-[6px]">
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, ease: EASE_OUT }}
                    className="mf-panel flex min-h-80 flex-col items-center justify-center p-8 text-center"
                  >
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E0441A]/25 bg-[#E0441A]/10 px-3 py-1 font-mono text-xs font-medium text-[#E0441A]">
                      <Package size={14} strokeWidth={1.75} />
                      <span>Ready for RFQ</span>
                    </div>
                    <h3 className="mt-4 font-display text-lg font-bold text-[#141413]">
                      Test a Delhi NCR Industrial Requirement
                    </h3>
                    <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#4A4945]">
                      Select any preset chip on the left or write your own requirement in English, Hindi, or Hinglish to inspect multi-turn clarification, hard eligibility filtering, and weighted ranking.
                    </p>
                  </motion.div>
                </TiltSurface>
              )}
            </div>
          </motion.div>
        ) : tab === "catalog" ? (
          <motion.div
            key="catalog"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: EASE_OUT }}
            className="mf-panel overflow-hidden"
          >
            <div className="overflow-x-auto p-5">
              {catalog.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#74716B]">
                  Loading Delhi NCR supplier directory...
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#CFCAC0] font-mono text-[11px] font-medium text-[#74716B]">
                      <th className="py-3 pr-4">ID</th>
                      <th className="py-3 pr-4">Manufacturer / Trader</th>
                      <th className="py-3 pr-4">Product</th>
                      <th className="py-3 pr-4">Specs</th>
                      <th className="py-3 pr-4">MOQ–Capacity</th>
                      <th className="py-3 pr-4">Unit Price</th>
                      <th className="py-3 pr-4">Stock</th>
                      <th className="py-3 pr-4">NCR Coverage</th>
                      <th className="py-3 text-right">Reply / Rel.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#CFCAC0]/70">
                    {catalog.map((s) => (
                      <tr key={s.id} className="transition-colors hover:bg-[#EBE8E1]/70">
                        <td className="py-3 pr-4 font-mono font-semibold text-[#E0441A]">
                          <div className="flex items-center gap-1.5">
                            <span>{s.id}</span>
                            {s.is_live_seller === true ? (
                              <span className="inline-flex items-center rounded-[3px] border border-[#166534]/30 bg-[#166534]/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#166534]">
                                LIVE
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="py-3 pr-4 font-medium text-[#141413]">
                          <span>{s.masked_name || s.name}</span>
                          <span className="ml-1.5 font-mono text-[10px] font-normal text-[#74716B]">
                            · Masked until Escrow
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-[#141413]">{s.product_name}</td>
                        <td className="py-3 pr-4 font-mono text-[11px] text-[#4A4945]">
                          {s.specs.join(", ")}
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-[#141413]">
                          {s.moq.toLocaleString()}–{s.capacity.toLocaleString()} {s.unit}
                        </td>
                        <td className="py-3 pr-4 font-mono font-medium tabular-nums text-[#141413]">
                          ₹{s.unit_price.toLocaleString()}
                        </td>
                        <td className="py-3 pr-4">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${stockBadgeClass(
                              s.availability
                            )}`}
                          >
                            {s.availability.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-[#4A4945]">{s.serviceable.join(", ")}</td>
                        <td className="py-3 text-right font-mono tabular-nums">
                          <span className="font-semibold text-[#141413]">
                            {(s.response_probability * 100).toFixed(0)}%
                          </span>
                          <span className="mx-1 text-[#74716B]">/</span>
                          <span className="font-semibold text-[#166534]">
                            {(s.reliability * 100).toFixed(0)}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="deals"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: EASE_OUT }}
            className="space-y-5"
          >
            {/* Deal Rooms Header + Controls */}
            <div className="mf-panel flex flex-wrap items-center justify-between gap-4 p-5">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <ShieldCheck size={16} strokeWidth={1.75} className="text-[#166534]" />
                  <h2 className="font-display text-lg font-bold text-[#141413]">
                    Masked On-Platform Deal Rooms &amp; Escrow
                  </h2>
                </div>
                <p className="text-xs leading-relaxed text-[#4A4945]">
                  Supplier factory names remain masked until Escrow Lock. All phone numbers, WhatsApp handles, emails, and UPI references are automatically redacted in-thread.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <InspectorTooltip
                  title="Refresh Buyer Deal Rooms"
                  description="Fetches the latest seller binding quotes, Escrow statuses, gate pass codes, and guarded messages from the backend."
                  meta="GET /api/v1/marketplace/deals?role=buyer"
                >
                  <button
                    type="button"
                    disabled={dealsRefreshing}
                    onClick={() => void refreshDeals()}
                    className="mf-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                  >
                    <RefreshCw
                      size={14}
                      strokeWidth={1.75}
                      className={dealsRefreshing ? "animate-spin" : ""}
                    />
                    <span>{dealsRefreshing ? "Refreshing..." : "Refresh"}</span>
                  </button>
                </InspectorTooltip>

                <InspectorTooltip
                  title="Open Seller Hub Workbench"
                  description="Switch to the Seller portal to quote open buyer RFQs, toggle live NCR factory stock, and test both sides of the marketplace loop."
                  meta="Two-Sided Loop · /seller"
                >
                  <Link
                    href="/seller"
                    className="mf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                  >
                    <Store size={14} strokeWidth={1.75} />
                    <span>Open Seller Hub</span>
                    <ArrowRight size={13} strokeWidth={1.75} />
                  </Link>
                </InspectorTooltip>
              </div>
            </div>

            {/* 4 Clean Escrow & Anti-Leakage KPI Cards */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="mf-panel p-4">
                <div className="text-xs font-medium text-[#74716B]">Active Deal Rooms</div>
                <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#141413]">
                  {deals.length}
                </div>
                <div className="mt-1 font-mono text-[11px] text-[#4A4945]">
                  {awaitingQuoteCount} awaiting seller quote
                </div>
              </div>
              <div className="mf-panel p-4">
                <div className="text-xs font-medium text-[#74716B]">Quotes Ready for Escrow</div>
                <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#E0441A]">
                  {quotedCount}
                </div>
                <div className="mt-1 font-mono text-[11px] text-[#4A4945]">
                  Binding INR offers awaiting lock
                </div>
              </div>
              <div className="mf-panel p-4">
                <div className="text-xs font-medium text-[#74716B]">Escrow Protected GMV</div>
                <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#166534]">
                  ₹{formatInr(escrowGmvInr)}
                </div>
                <div className="mt-1 font-mono text-[11px] text-[#4A4945]">
                  {escrowFeePct}% transparent guarantee
                </div>
              </div>
              <div className="mf-panel p-4">
                <div className="text-xs font-medium text-[#74716B]">Leakage Attempts Blocked</div>
                <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#141413]">
                  {totalLeakageBlocked}
                </div>
                <div className="mt-1 font-mono text-[11px] text-[#4A4945]">
                  Off-platform PII auto-redacted
                </div>
              </div>
            </div>

            {/* Confirmation Banner after Reverse-Auction Broadcast */}
            <AnimatePresence>
              {broadcastBanner ? (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  role="status"
                  aria-live="polite"
                  className="mf-carbon flex flex-wrap items-center justify-between gap-4 p-4 text-xs"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <Radio
                      size={16}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0 text-[#E0441A]"
                    />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-[#F5F3EE]">
                          Reverse-Auction Broadcast Sent to {broadcastBanner.count} Masked Factories
                        </span>
                        <span className="rounded-[3px] border border-[#E0441A]/50 bg-[#E0441A]/15 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#E0441A]">
                          {broadcastBanner.rfqGroupId}
                        </span>
                      </div>
                      <p className="text-[#CFCAC0]">
                        {broadcastBanner.quantity.toLocaleString("en-IN")} {broadcastBanner.unit}{" "}
                        {broadcastBanner.productName} ({broadcastBanner.city}) dispatched to{" "}
                        <span className="font-mono text-[#F5F3EE]">
                          {broadcastBanner.supplierHandles.join(", ")}
                        </span>
                        . Submit competing factory bids on Seller Hub to compare them side-by-side below.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <InspectorTooltip
                      title="Quote Broadcast RFQs on Seller Hub"
                      description={`Open /seller to submit competing binding quotes for broadcast group ${broadcastBanner.rfqGroupId} and trigger live BEST RATE & FASTEST scoring.`}
                      meta={`Group ${broadcastBanner.rfqGroupId} · /seller`}
                    >
                      <Link
                        href="/seller"
                        className="mf-btn-accent inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/60"
                      >
                        <Store size={13} strokeWidth={1.75} aria-hidden="true" />
                        <span>Quote Broadcast RFQs on /seller</span>
                        <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
                      </Link>
                    </InspectorTooltip>
                    <InspectorTooltip
                      title="Dismiss Broadcast Banner"
                      description="Closes this reverse-auction broadcast confirmation strip."
                      meta="UI Control"
                    >
                      <button
                        type="button"
                        onClick={() => setBroadcastBanner(null)}
                        aria-label="Dismiss broadcast confirmation banner"
                        className="rounded-full p-1 text-[#CFCAC0] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                      >
                        <X size={14} strokeWidth={1.75} />
                      </button>
                    </InspectorTooltip>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>

            {/* Confirmation Banner after opening a Deal Room from RFQ Assistant */}
            <AnimatePresence>
              {dealCreatedBanner ? (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#166534]/35 bg-[#166534]/10 p-4 text-xs text-[#141413]"
                >
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2
                      size={16}
                      strokeWidth={1.75}
                      className="mt-0.5 shrink-0 text-[#166534]"
                    />
                    <div className="space-y-0.5">
                      <div className="font-semibold text-[#166534]">
                        Masked Deal Room {dealCreatedBanner.deal_id} opened with{" "}
                        {dealCreatedBanner.supplier_masked_name}
                      </div>
                      <p className="text-[#4A4945]">
                        {dealCreatedBanner.quantity.toLocaleString("en-IN")}{" "}
                        {dealCreatedBanner.unit} {dealCreatedBanner.product_name} ({dealCreatedBanner.city}) routed to Seller Inbox. Factory identity unlocks automatically once you lock Escrow.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <InspectorTooltip
                      title="Quote This RFQ from Seller Hub"
                      description="Flip directly to the Seller portal to respond to this brand-new masked buyer RFQ with a binding unit price and lead time."
                      meta="Two-Sided Loop · /seller"
                    >
                      <Link
                        href="/seller"
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#166534] bg-[#166534] px-3.5 py-1.5 font-semibold text-[#F5F3EE] transition-colors hover:bg-[#141413] hover:border-[#141413]"
                      >
                        <Store size={13} strokeWidth={1.75} />
                        <span>Answer as Seller on /seller →</span>
                      </Link>
                    </InspectorTooltip>
                    <InspectorTooltip
                      title="Dismiss Confirmation"
                      description="Closes this Deal Room creation banner."
                      meta="UI Control"
                    >
                      <button
                        type="button"
                        onClick={() => setDealCreatedBanner(null)}
                        aria-label="Dismiss deal created banner"
                        className="rounded-full p-1 text-[#4A4945] transition-colors hover:bg-[#141413]/10 hover:text-[#141413]"
                      >
                        <X size={14} strokeWidth={1.75} />
                      </button>
                    </InspectorTooltip>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>

            {/* Deal Room Action Error Alert */}
            <AnimatePresence>
              {dealError ? (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  role="alert"
                  className="flex items-center justify-between gap-3 rounded-[6px] border border-[#B91C1C]/30 bg-[#B91C1C]/10 p-4 text-xs font-medium text-[#B91C1C]"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle size={15} strokeWidth={1.75} className="mt-0.5 shrink-0" />
                    <span>{dealError}</span>
                  </div>
                  <InspectorTooltip
                    title="Dismiss Error"
                    description="Clears this error banner."
                    meta="UI Control"
                  >
                    <button
                      type="button"
                      onClick={() => setDealError(null)}
                      aria-label="Dismiss error"
                      className="rounded-full p-1 text-[#B91C1C] transition-colors hover:bg-[#B91C1C]/15"
                    >
                      <X size={14} strokeWidth={1.75} />
                    </button>
                  </InspectorTooltip>
                </motion.div>
              ) : null}
            </AnimatePresence>

            {/* Deal Rooms List */}
            {!dealsLoaded ? (
              <div className="space-y-4" aria-busy="true" aria-label="Loading Deal Rooms">
                {[0, 1].map((idx) => (
                  <div key={idx} className="mf-panel space-y-4 p-5">
                    <div className="h-5 w-64 animate-pulse rounded-[4px] bg-[#E2DED5]" />
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {[0, 1, 2, 3].map((s) => (
                        <div
                          key={s}
                          className="h-10 animate-pulse rounded-[4px] bg-[#EBE8E1]"
                        />
                      ))}
                    </div>
                    <div className="h-24 animate-pulse rounded-[4px] bg-[#EBE8E1]" />
                  </div>
                ))}
              </div>
            ) : deals.length === 0 ? (
              <div className="mf-panel flex min-h-72 flex-col items-center justify-center p-8 text-center">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#141413]/20 bg-[#E2DED5] px-3 py-1 font-mono text-xs font-medium text-[#141413]">
                  <Lock size={13} strokeWidth={1.75} />
                  <span>No Active Buyer Deal Rooms</span>
                </div>
                <h3 className="mt-4 font-display text-lg font-bold text-[#141413]">
                  Start an Identity-Masked RFQ Deal Room
                </h3>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#4A4945]">
                  Run an industrial RFQ in the Assistant tab and click Request On-Platform Quote (Masked) on any eligible supplier to open an Escrow-protected room.
                </p>
                <div className="mt-4">
                  <InspectorTooltip
                    title="Return to RFQ Assistant"
                    description="Switch to the Buyer RFQ Matcher to parse a requirement and open a masked Deal Room."
                    meta="View · RFQ Assistant"
                  >
                    <button
                      type="button"
                      onClick={() => setTab("assistant")}
                      className="mf-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                    >
                      <MessageSquare size={14} strokeWidth={1.75} />
                      <span>Go to RFQ Assistant</span>
                    </button>
                  </InspectorTooltip>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Side-by-Side Reverse-Auction Quote Comparison Matrices */}
                {comparisonGroups.map((group) => {
                  const quotedCandidates = group.deals.filter(
                    (d) =>
                      d.status !== "rfq_sent" &&
                      d.quoted_unit_price !== null &&
                      d.quoted_total_inr !== null
                  );
                  const minQuotedTotal =
                    quotedCandidates.length > 0
                      ? Math.min(...quotedCandidates.map((d) => d.quoted_total_inr ?? Infinity))
                      : null;
                  const leadTimeCandidates = quotedCandidates.filter(
                    (d) => d.quoted_lead_time_days !== null
                  );
                  const minLeadTimeDays =
                    leadTimeCandidates.length > 0
                      ? Math.min(
                          ...leadTimeCandidates.map((d) => d.quoted_lead_time_days ?? Infinity)
                        )
                      : null;
                  const pendingQuotesCount = group.deals.filter(
                    (d) => d.status === "rfq_sent"
                  ).length;

                  return (
                    <section
                      key={group.id}
                      aria-label={group.title}
                      className="mf-panel overflow-hidden border-[#141413]/30"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#CFCAC0] bg-[#EBE8E1] px-5 py-4">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#141413] bg-[#141413] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#F5F3EE]">
                              <Radio size={11} strokeWidth={1.75} aria-hidden="true" />
                              <span>{group.isRfqGroup ? group.id : "QUOTE MATRIX"}</span>
                            </span>
                            <h3 className="font-display text-base font-bold text-[#141413]">
                              {group.title}
                            </h3>
                          </div>
                          <p className="font-mono text-[11px] text-[#4A4945]">{group.subtitle}</p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums text-[#141413]">
                            {quotedCandidates.length}/{group.deals.length} quoted
                          </span>
                          {pendingQuotesCount > 0 ? (
                            <InspectorTooltip
                              title="Submit Competing Seller Quotes"
                              description={`${pendingQuotesCount} supplier ${
                                pendingQuotesCount === 1 ? "room is" : "rooms are"
                              } still awaiting binding INR bids. Open Seller Hub to submit competing quotes and populate the full matrix.`}
                              meta="Two-Sided Reverse Auction · /seller"
                            >
                              <Link
                                href="/seller"
                                className="mf-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                              >
                                <Store size={12} strokeWidth={1.75} aria-hidden="true" />
                                <span>Quote Pending ({pendingQuotesCount}) on /seller</span>
                              </Link>
                            </InspectorTooltip>
                          ) : null}
                        </div>
                      </div>

                      <div className="overflow-x-auto p-4 sm:p-5">
                        <table className="w-full min-w-[760px] text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#CFCAC0] font-mono text-[10.5px] font-medium text-[#74716B]">
                              <th className="py-2.5 pr-4">Masked Supplier Handle</th>
                              <th className="py-2.5 pr-4">Status</th>
                              <th className="py-2.5 pr-4 text-right">Quoted Unit Price (₹)</th>
                              <th className="py-2.5 pr-4 text-right">
                                Total Landed Cost (+ {escrowFeePct}% Escrow)
                              </th>
                              <th className="py-2.5 pr-4 text-right">Lead Time (Days)</th>
                              <th className="py-2.5 pr-4">Stock Confirmed</th>
                              <th className="py-2.5 text-right">Escrow Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#CFCAC0]/75">
                            {group.deals.map((d) => {
                              const st = dealStatusMeta(d.status);
                              const hasQuote =
                                d.status !== "rfq_sent" &&
                                d.quoted_unit_price !== null &&
                                d.quoted_total_inr !== null;
                              const isBestRate =
                                hasQuote &&
                                minQuotedTotal !== null &&
                                d.quoted_total_inr === minQuotedTotal;
                              const isFastest =
                                hasQuote &&
                                minLeadTimeDays !== null &&
                                d.quoted_lead_time_days === minLeadTimeDays;
                              const listTotal = d.list_unit_price * d.quantity;
                              const quotedTotal = d.quoted_total_inr;
                              const feeInr =
                                d.platform_escrow_fee_inr ??
                                (quotedTotal !== null
                                  ? Math.round(quotedTotal * escrowFeeRate * 100) / 100
                                  : null);
                              const landedTotal =
                                quotedTotal !== null && feeInr !== null
                                  ? Math.round((quotedTotal + feeInr) * 100) / 100
                                  : null;
                              const savingsInr =
                                quotedTotal !== null
                                  ? Math.round((listTotal - quotedTotal) * 100) / 100
                                  : null;
                              const savingsPct =
                                savingsInr !== null && listTotal > 0
                                  ? (savingsInr / listTotal) * 100
                                  : null;
                              const isLockingRow = lockingDealId === d.deal_id;

                              return (
                                <tr
                                  key={d.deal_id}
                                  className={`transition-colors ${
                                    isBestRate
                                      ? "bg-[#166534]/[0.055] hover:bg-[#166534]/[0.09]"
                                      : "hover:bg-[#EBE8E1]/65"
                                  }`}
                                >
                                  <td className="py-3 pr-4">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-display text-xs font-bold text-[#141413]">
                                        {d.identity_unlocked && d.supplier_real_name
                                          ? d.supplier_real_name
                                          : d.supplier_masked_name}
                                      </span>
                                      {isBestRate ? (
                                        <span className="inline-flex items-center gap-1 rounded-[3px] border border-[#166534] bg-[#166534] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-[0.04em] text-[#F5F3EE]">
                                          <Award size={10} strokeWidth={2} aria-hidden="true" />
                                          <span>BEST RATE</span>
                                        </span>
                                      ) : null}
                                      {isFastest ? (
                                        <span className="inline-flex items-center gap-1 rounded-[3px] border border-[#E0441A] bg-[#E0441A]/12 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-[0.04em] text-[#E0441A]">
                                          <Zap size={10} strokeWidth={2} aria-hidden="true" />
                                          <span>FASTEST</span>
                                        </span>
                                      ) : null}
                                    </div>
                                    <div className="mt-0.5 font-mono text-[10.5px] text-[#74716B]">
                                      {d.deal_id} · {d.city}
                                      {d.identity_unlocked && d.supplier_real_name
                                        ? ` · ${d.supplier_masked_name}`
                                        : ""}
                                      {!group.isRfqGroup
                                        ? ` · ${d.quantity.toLocaleString("en-IN")} ${d.unit} ${d.product_name}`
                                        : ""}
                                    </div>
                                  </td>

                                  <td className="py-3 pr-4">
                                    <span
                                      className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${st.className}`}
                                    >
                                      {st.label}
                                    </span>
                                  </td>

                                  <td className="py-3 pr-4 text-right font-mono tabular-nums">
                                    {hasQuote && d.quoted_unit_price !== null ? (
                                      <>
                                        <div className="font-semibold text-[#141413]">
                                          ₹{formatInr(d.quoted_unit_price)}/{d.unit}
                                        </div>
                                        <div className="text-[10.5px] text-[#74716B]">
                                          List ₹{formatInr(d.list_unit_price)}/{d.unit}
                                        </div>
                                      </>
                                    ) : (
                                      <>
                                        <div className="text-[#74716B]">Pending</div>
                                        <div className="text-[10.5px] text-[#74716B]">
                                          List ₹{formatInr(d.list_unit_price)}/{d.unit}
                                        </div>
                                      </>
                                    )}
                                  </td>

                                  <td className="py-3 pr-4 text-right font-mono tabular-nums">
                                    {hasQuote && landedTotal !== null && quotedTotal !== null ? (
                                      <>
                                        <div className="font-semibold text-[#141413]">
                                          ₹{formatInr(landedTotal)}
                                        </div>
                                        <div className="text-[10.5px] text-[#74716B]">
                                          ₹{formatInr(quotedTotal)} + ₹{formatInr(feeInr ?? 0)} fee
                                        </div>
                                        {savingsInr !== null && savingsPct !== null ? (
                                          <div
                                            className={`mt-0.5 text-[10.5px] font-semibold ${
                                              savingsInr > 0
                                                ? "text-[#166534]"
                                                : savingsInr < 0
                                                ? "text-[#B45309]"
                                                : "text-[#74716B]"
                                            }`}
                                          >
                                            {savingsInr > 0
                                              ? `Save ₹${formatInr(savingsInr)} (${savingsPct.toFixed(1)}% vs list)`
                                              : savingsInr < 0
                                              ? `+₹${formatInr(Math.abs(savingsInr))} vs list`
                                              : "At list benchmark"}
                                          </div>
                                        ) : null}
                                      </>
                                    ) : (
                                      <span className="text-[#74716B]">—</span>
                                    )}
                                  </td>

                                  <td className="py-3 pr-4 text-right font-mono tabular-nums">
                                    {hasQuote && d.quoted_lead_time_days !== null ? (
                                      <span
                                        className={`font-semibold ${
                                          isFastest ? "text-[#E0441A]" : "text-[#141413]"
                                        }`}
                                      >
                                        {d.quoted_lead_time_days}{" "}
                                        {d.quoted_lead_time_days === 1 ? "day" : "days"}
                                      </span>
                                    ) : (
                                      <span className="text-[#74716B]">—</span>
                                    )}
                                  </td>

                                  <td className="py-3 pr-4">
                                    {hasQuote ? (
                                      <span
                                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                                          d.stock_confirmed
                                            ? "border-[#166534]/30 bg-[#166534]/10 text-[#166534]"
                                            : "border-[#B45309]/30 bg-[#B45309]/10 text-[#B45309]"
                                        }`}
                                      >
                                        <CheckCircle2
                                          size={11}
                                          strokeWidth={1.75}
                                          aria-hidden="true"
                                        />
                                        <span>
                                          {d.stock_confirmed ? "Confirmed Ready" : "Made-to-Order"}
                                        </span>
                                      </span>
                                    ) : (
                                      <span className="font-mono text-[10.5px] text-[#74716B]">
                                        Awaiting quote
                                      </span>
                                    )}
                                  </td>

                                  <td className="py-3 text-right">
                                    {d.status === "quoted" ? (
                                      <InspectorTooltip
                                        title="Lock Winning Bid in Escrow"
                                        description={`Accepts ${d.supplier_masked_name}'s binding bid of ₹${formatInr(
                                          landedTotal ?? 0
                                        )} landed (incl. ${escrowFeePct}% Escrow), unlocking verified factory identity and NCR Gate Pass.`}
                                        meta={`POST /api/v1/marketplace/deals/${d.deal_id}/escrow`}
                                      >
                                        <motion.button
                                          type="button"
                                          whileTap={{ scale: 0.97 }}
                                          disabled={lockingDealId !== null}
                                          onClick={() => void handleLockEscrow(d.deal_id)}
                                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2 ${
                                            isBestRate
                                              ? "mf-btn-accent focus-visible:ring-[#E0441A]/50"
                                              : "mf-btn-primary focus-visible:ring-[#141413]/40"
                                          }`}
                                        >
                                          {isLockingRow ? (
                                            <Loader2
                                              size={12}
                                              strokeWidth={1.75}
                                              className="animate-spin"
                                            />
                                          ) : (
                                            <ShieldCheck
                                              size={12}
                                              strokeWidth={1.75}
                                              aria-hidden="true"
                                            />
                                          )}
                                          <span>
                                            {isLockingRow
                                              ? "Locking…"
                                              : "Lock Winning Bid in Escrow"}
                                          </span>
                                        </motion.button>
                                      </InspectorTooltip>
                                    ) : d.status === "rfq_sent" ? (
                                      <InspectorTooltip
                                        title="Submit Quote on Seller Hub"
                                        description={`Switch to /seller to quote deal ${d.deal_id} for ${d.supplier_masked_name}.`}
                                        meta="Two-Sided Loop · /seller"
                                      >
                                        <Link
                                          href="/seller"
                                          className="mf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                                        >
                                          <Store size={11} strokeWidth={1.75} aria-hidden="true" />
                                          <span>Quote on /seller</span>
                                        </Link>
                                      </InspectorTooltip>
                                    ) : (
                                      <InspectorTooltip
                                        title="Open Escrow Certificate & Gate Pass"
                                        description={`Inspect printable Escrow certificate, GST breakdown, and NCR Gate Pass barcode for ${d.deal_id}.`}
                                        meta={`Gate Pass · ${d.gate_pass_code ?? "Issued"}`}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => openCertificateModal(d.deal_id)}
                                          className="mf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                                        >
                                          <FileCheck2
                                            size={12}
                                            strokeWidth={1.75}
                                            aria-hidden="true"
                                          />
                                          <span>Gate Pass</span>
                                        </button>
                                      </InspectorTooltip>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  );
                })}

                {deals.map((deal) => {
                  const statusMeta = dealStatusMeta(deal.status);
                  const milestones = getMilestoneSteps(deal.status);
                  const isNewlyCreated =
                    dealCreatedBanner?.deal_id === deal.deal_id ||
                    (broadcastBanner !== null && deal.rfq_group_id === broadcastBanner.rfqGroupId);
                  const isLocking = lockingDealId === deal.deal_id;
                  const isFulfilling = fulfillingDealId === deal.deal_id;
                  const isCancelling = cancellingDealId === deal.deal_id;
                  const isSendingMsg = sendingMsgDealId === deal.deal_id;
                  const isTestingShield = testingShieldDealId === deal.deal_id;
                  const canCancelPrePickup =
                    deal.status === "rfq_sent" ||
                    deal.status === "quoted" ||
                    deal.status === "escrow_locked";
                  const canViewCertificate =
                    deal.status === "escrow_locked" ||
                    deal.status === "pickup_dispatched" ||
                    deal.status === "delivered";
                  const isDealClosed =
                    deal.status === "cancelled" || deal.status === "delivered";
                  const draft = messageDrafts[deal.deal_id] ?? "";
                  const recentRedactionReasons = leakageNoticeByDeal[deal.deal_id];

                  return (
                    <article
                      key={deal.deal_id}
                      className={`mf-panel space-y-4 p-5 ${
                        isNewlyCreated ? "border-[#E0441A] ring-1 ring-[#E0441A]/20" : ""
                      }`}
                    >
                      {/* Top Header: Masked vs Unlocked Identity + Status */}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                            <span className="rounded-[4px] border border-[#141413] bg-[#141413] px-2 py-0.5 font-semibold text-[#F5F3EE]">
                              {deal.deal_id}
                            </span>
                            {deal.rfq_group_id ? (
                              <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#E0441A]/35 bg-[#E0441A]/10 px-2 py-0.5 font-semibold text-[#E0441A]">
                                <Radio size={10} strokeWidth={1.75} aria-hidden="true" />
                                <span>{deal.rfq_group_id}</span>
                              </span>
                            ) : null}
                            <span className="rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] px-2 py-0.5 text-[#4A4945]">
                              {deal.buyer_alias}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] px-2 py-0.5 text-[#4A4945]">
                              <MapPin size={11} strokeWidth={1.75} className="text-[#74716B]" />
                              <span>
                                {deal.city} · {deal.zone_id}
                              </span>
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-lg font-bold text-[#141413]">
                              {deal.identity_unlocked && deal.supplier_real_name
                                ? deal.supplier_real_name
                                : deal.supplier_masked_name}
                            </h3>
                            {deal.identity_unlocked ? (
                              <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#166534]/30 bg-[#166534]/10 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#166534]">
                                <LockOpen size={11} strokeWidth={1.75} />
                                <span>Verified Factory Unlocked</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#141413]/20 bg-[#E2DED5] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#141413]">
                                <Lock size={11} strokeWidth={1.75} />
                                <span>Identity Masked Until Escrow</span>
                              </span>
                            )}
                            {deal.identity_unlocked ? (
                              <span className="font-mono text-[11px] text-[#74716B]">
                                Handle: {deal.supplier_masked_name}
                              </span>
                            ) : null}
                          </div>

                          <p className="text-xs text-[#4A4945]">
                            <span className="font-semibold text-[#141413]">
                              {deal.quantity.toLocaleString("en-IN")} {deal.unit}
                            </span>{" "}
                            {deal.product_name}
                            {deal.specs.length > 0 ? ` · ${deal.specs.join(", ")}` : ""}
                            {" · "}List benchmark ₹{formatInr(deal.list_unit_price)}/{deal.unit}
                          </p>
                        </div>

                        <div className="flex flex-col items-start gap-2 sm:items-end">
                          <span
                            className={`inline-flex items-center rounded-full border px-3 py-1 font-mono text-[11px] font-semibold ${statusMeta.className}`}
                          >
                            {statusMeta.label}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono text-[10.5px] tabular-nums ${
                              deal.leakage_blocked_count > 0
                                ? "border-[#E0441A]/35 bg-[#E0441A]/10 font-semibold text-[#E0441A]"
                                : "border-[#CFCAC0] bg-[#EBE8E1] text-[#74716B]"
                            }`}
                          >
                            <ShieldAlert size={12} strokeWidth={1.75} />
                            <span>
                              {deal.leakage_blocked_count} leakage{" "}
                              {deal.leakage_blocked_count === 1 ? "attempt" : "attempts"} blocked
                            </span>
                          </span>
                        </div>
                      </div>

                      {/* 4-Step Milestone Progress Rail */}
                      <div
                        aria-label={`Deal ${deal.deal_id} progress milestones`}
                        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
                      >
                        {milestones.map((ms) => {
                          const isDone = ms.state === "done";
                          const isActive = ms.state === "active";
                          return (
                            <div
                              key={ms.step}
                              className={`flex items-center gap-2 rounded-[4px] border px-3 py-2 font-mono text-[11px] ${
                                isDone
                                  ? "border-[#141413] bg-[#141413] text-[#F5F3EE]"
                                  : isActive
                                  ? "border-[#E0441A]/45 bg-[#E0441A]/10 text-[#141413]"
                                  : "border-[#CFCAC0] bg-[#EBE8E1] text-[#74716B]"
                              }`}
                            >
                              <span
                                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                                  isDone
                                    ? "bg-[#166534] text-white"
                                    : isActive
                                    ? "bg-[#E0441A] text-white"
                                    : "bg-[#CFCAC0] text-[#4A4945]"
                                }`}
                              >
                                {isDone ? <Check size={10} strokeWidth={2.25} /> : ms.step}
                              </span>
                              <span className="truncate font-medium">{ms.label}</span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Escrow Unlocked Verification Ledger */}
                      {deal.identity_unlocked ? (
                        <div className="grid gap-2.5 rounded-[4px] border border-[#166534]/30 bg-[#166534]/[0.06] p-3.5 sm:grid-cols-3">
                          <div>
                            <div className="font-mono text-[10.5px] text-[#4A4945]">
                              Verified Factory Identity
                            </div>
                            <div className="mt-1 flex items-center gap-1.5 font-display text-sm font-bold text-[#141413]">
                              <LockOpen size={13} strokeWidth={1.75} className="text-[#166534]" />
                              <span>{deal.supplier_real_name || deal.supplier_masked_name}</span>
                            </div>
                          </div>
                          <div>
                            <div className="font-mono text-[10.5px] text-[#4A4945]">
                              On-Platform Escrow Ref
                            </div>
                            <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#166534]">
                              {deal.escrow_ref || "MF-ESC-LOCKED"}
                            </div>
                          </div>
                          <div>
                            <div className="font-mono text-[10.5px] text-[#4A4945]">
                              NCR Gate Pass Code
                            </div>
                            <div className="mt-1 flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums text-[#141413]">
                              <KeyRound size={13} strokeWidth={1.75} className="text-[#E0441A]" />
                              <span>{deal.gate_pass_code || "ISSUED"}</span>
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {/* Stage-Specific Commercial Box & Actions */}
                      {deal.status === "rfq_sent" ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] p-3.5 text-xs">
                          <div className="space-y-0.5 text-[#4A4945]">
                            <div className="font-semibold text-[#141413]">
                              Awaiting Binding Seller Quote
                            </div>
                            <p>
                              Evaluating end-to-end? Switch to the Seller Workbench to quote this masked buyer RFQ and unlock Escrow checkout.
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <InspectorTooltip
                              title="Respond as Seller on /seller"
                              description="Opens the Seller Hub live quote inbox so you can submit a binding INR price and lead time for this RFQ."
                              meta="Two-Sided Loop · /seller"
                            >
                              <Link
                                href="/seller"
                                className="mf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                              >
                                <Store size={14} strokeWidth={1.75} />
                                <span>Respond as Seller on /seller →</span>
                              </Link>
                            </InspectorTooltip>
                            {canCancelPrePickup ? (
                              <InspectorTooltip
                                title="Cancel Open Masked RFQ"
                                description="Safely closes this pre-quote Deal Room before Escrow Lock. No funds have been debited."
                                meta={`POST /api/v1/marketplace/deals/${deal.deal_id}/cancel`}
                              >
                                <button
                                  type="button"
                                  disabled={cancellingDealId !== null}
                                  onClick={() => void handleCancelDeal(deal)}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-[#B91C1C]/30 bg-[#F5F3EE] px-3 py-2 text-xs font-medium text-[#B91C1C] transition-colors hover:border-[#B91C1C] hover:bg-[#B91C1C] hover:text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]/40"
                                >
                                  {isCancelling ? (
                                    <Loader2 size={13} strokeWidth={1.75} className="animate-spin" />
                                  ) : (
                                    <XCircle size={13} strokeWidth={1.75} aria-hidden="true" />
                                  )}
                                  <span>
                                    {isCancelling ? "Cancelling…" : "Cancel RFQ"}
                                  </span>
                                </button>
                              </InspectorTooltip>
                            ) : null}
                          </div>
                        </div>
                      ) : null}

                      {deal.status === "quoted" ? (
                        <div className="space-y-3.5 rounded-[4px] border border-[#141413]/25 bg-[#EBE8E1] p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="font-display text-sm font-bold text-[#141413]">
                              Seller Binding Quote Received
                            </div>
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                                deal.stock_confirmed
                                  ? "border-[#166534]/30 bg-[#166534]/10 text-[#166534]"
                                  : "border-[#B45309]/30 bg-[#B45309]/10 text-[#B45309]"
                              }`}
                            >
                              <CheckCircle2 size={12} strokeWidth={1.75} />
                              <span>
                                {deal.stock_confirmed
                                  ? "Stock Confirmed Ready"
                                  : "Made-to-Order Schedule"}
                              </span>
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                            <div className="rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] p-3">
                              <div className="text-[11px] font-medium text-[#74716B]">
                                Binding Unit Rate
                              </div>
                              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#141413]">
                                ₹{formatInr(deal.quoted_unit_price ?? deal.list_unit_price)}/
                                {deal.unit}
                              </div>
                            </div>
                            <div className="rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] p-3">
                              <div className="text-[11px] font-medium text-[#74716B]">
                                Order Subtotal
                              </div>
                              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#141413]">
                                ₹{formatInr(deal.quoted_total_inr ?? 0)}
                              </div>
                            </div>
                            <div className="rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] p-3">
                              <div className="text-[11px] font-medium text-[#74716B]">
                                {escrowFeePct}% Escrow &amp; Dispatch
                              </div>
                              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#E0441A]">
                                ₹{formatInr(deal.platform_escrow_fee_inr ?? 0)}
                              </div>
                            </div>
                            <div className="rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] p-3">
                              <div className="text-[11px] font-medium text-[#74716B]">
                                Lead Time
                              </div>
                              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#141413]">
                                {deal.quoted_lead_time_days ?? 2}d NCR delivery
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <p className="text-xs text-[#4A4945]">
                              Locking Escrow reveals the verified factory name and issues an NCR Gate Pass for Module 2 Dispatch.
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              {canCancelPrePickup ? (
                                <InspectorTooltip
                                  title="Decline Quote & Cancel Deal Room"
                                  description="Closes this quoted Deal Room without locking Escrow funds. Your masked identity stays protected."
                                  meta={`POST /api/v1/marketplace/deals/${deal.deal_id}/cancel`}
                                >
                                  <button
                                    type="button"
                                    disabled={cancellingDealId !== null}
                                    onClick={() => void handleCancelDeal(deal)}
                                    className="inline-flex items-center gap-1.5 rounded-full border border-[#B91C1C]/30 bg-[#F5F3EE] px-3 py-2 text-xs font-medium text-[#B91C1C] transition-colors hover:border-[#B91C1C] hover:bg-[#B91C1C] hover:text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]/40"
                                  >
                                    {isCancelling ? (
                                      <Loader2
                                        size={13}
                                        strokeWidth={1.75}
                                        className="animate-spin"
                                      />
                                    ) : (
                                      <XCircle size={13} strokeWidth={1.75} aria-hidden="true" />
                                    )}
                                    <span>
                                      {isCancelling ? "Cancelling…" : "Cancel RFQ"}
                                    </span>
                                  </button>
                                </InspectorTooltip>
                              ) : null}
                              <InspectorTooltip
                                title="Accept Binding Quote & Lock On-Platform Escrow"
                                description={`Locks ₹${formatInr(deal.quoted_total_inr ?? 0)} plus ${escrowFeePct}% Escrow & Dispatch Guarantee (₹${formatInr(deal.platform_escrow_fee_inr ?? 0)}), automatically unlocking verified factory identity and NCR Gate Pass.`}
                                meta={`POST /api/v1/marketplace/deals/${deal.deal_id}/escrow`}
                              >
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.98 }}
                                  disabled={lockingDealId !== null}
                                  onClick={() => void handleLockEscrow(deal.deal_id)}
                                  className="mf-btn-accent inline-flex items-center gap-2 px-4 py-2.5 text-xs disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/50"
                                >
                                  {isLocking ? (
                                    <Loader2 size={14} strokeWidth={1.75} className="animate-spin" />
                                  ) : (
                                    <ShieldCheck size={14} strokeWidth={1.75} />
                                  )}
                                  <span>
                                    {isLocking
                                      ? "Locking Escrow..."
                                      : "Accept Quote & Lock On-Platform Escrow"}
                                  </span>
                                </motion.button>
                              </InspectorTooltip>
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {deal.status === "escrow_locked" || deal.status === "pickup_dispatched" ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] p-3.5">
                          <div className="font-mono text-xs text-[#4A4945] tabular-nums">
                            Locked Total{" "}
                            <span className="font-semibold text-[#141413]">
                              ₹{formatInr(deal.quoted_total_inr ?? 0)}
                            </span>{" "}
                            + ₹{formatInr(deal.platform_escrow_fee_inr ?? 0)} guarantee
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5">
                            {canViewCertificate ? (
                              <InspectorTooltip
                                title="Open Escrow Certificate & NCR Gate Pass"
                                description={`View and print the official Escrow settlement certificate, 18% GST breakdown, and deterministic dispatch barcode for Gate Pass ${deal.gate_pass_code ?? "issued"}.`}
                                meta={`Manifest · ${deal.escrow_ref ?? deal.deal_id}`}
                              >
                                <button
                                  type="button"
                                  onClick={() => openCertificateModal(deal.deal_id)}
                                  className="mf-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                                >
                                  <FileCheck2 size={14} strokeWidth={1.75} aria-hidden="true" />
                                  <span>Escrow Certificate &amp; Gate Pass</span>
                                </button>
                              </InspectorTooltip>
                            ) : null}

                            <InspectorTooltip
                              title="Dispatch Verified Order in 3D NCR Sim"
                              description={`Hands off unlocked factory ${deal.supplier_real_name || deal.supplier_masked_name} (${deal.city} · ${deal.zone_id}) with Gate Pass ${deal.gate_pass_code ?? "issued"} directly to Module 2 Dispatch Simulator.`}
                              meta={`Module 1 → Module 2 · Hub ${deal.zone_id}`}
                            >
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.97 }}
                                onClick={() => handleDispatchDeal(deal)}
                                className="group mf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                              >
                                <Truck
                                  size={14}
                                  strokeWidth={1.75}
                                  className="text-[#E0441A] transition-colors group-hover:text-white"
                                />
                                <span>Dispatch Verified Order in 3D NCR Sim →</span>
                              </motion.button>
                            </InspectorTooltip>

                            <InspectorTooltip
                              title="Confirm Delivery & Release Escrow"
                              description="Marks the consignment as delivered, releases Escrow funds to the verified factory, and increments observed fulfilment reliability telemetry."
                              meta={`POST /api/v1/marketplace/deals/${deal.deal_id}/fulfil`}
                            >
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.97 }}
                                disabled={fulfillingDealId !== null}
                                onClick={() => void handleConfirmDelivery(deal.deal_id)}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[#166534] bg-[#166534] px-3.5 py-2 text-xs font-semibold text-[#F5F3EE] transition-colors hover:bg-[#14532D] disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#166534]/50"
                              >
                                {isFulfilling ? (
                                  <Loader2 size={14} strokeWidth={1.75} className="animate-spin" />
                                ) : (
                                  <CheckCircle2 size={14} strokeWidth={1.75} />
                                )}
                                <span>
                                  {isFulfilling
                                    ? "Releasing Escrow..."
                                    : "Confirm Delivery & Release Escrow"}
                                </span>
                              </motion.button>
                            </InspectorTooltip>

                            {canCancelPrePickup ? (
                              <InspectorTooltip
                                title="Cancel Pre-Pickup & Refund Escrow"
                                description={`Safely cancels ${deal.deal_id} prior to NCR fleet pickup and triggers an instant simulated Escrow refund for ${deal.escrow_ref ?? "locked funds"}.`}
                                meta={`POST /api/v1/marketplace/deals/${deal.deal_id}/cancel`}
                              >
                                <button
                                  type="button"
                                  disabled={cancellingDealId !== null}
                                  onClick={() => void handleCancelDeal(deal)}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-[#B91C1C]/30 bg-[#F5F3EE] px-3 py-2 text-xs font-medium text-[#B91C1C] transition-colors hover:border-[#B91C1C] hover:bg-[#B91C1C] hover:text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]/40"
                                >
                                  {isCancelling ? (
                                    <Loader2 size={13} strokeWidth={1.75} className="animate-spin" />
                                  ) : (
                                    <XCircle size={13} strokeWidth={1.75} aria-hidden="true" />
                                  )}
                                  <span>
                                    {isCancelling ? "Refunding…" : "Cancel & Refund Escrow"}
                                  </span>
                                </button>
                              </InspectorTooltip>
                            ) : null}
                          </div>
                        </div>
                      ) : null}

                      {deal.status === "delivered" ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-[#166534]/30 bg-[#166534]/10 p-3.5 text-xs">
                          <div className="flex items-center gap-2 font-medium text-[#166534]">
                            <CheckCircle2 size={15} strokeWidth={1.75} />
                            <span>
                              Delivery confirmed · Escrow {deal.escrow_ref ?? ""} (₹
                              {formatInr(deal.quoted_total_inr ?? 0)}) released to{" "}
                              {deal.supplier_real_name || deal.supplier_masked_name}.
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {canViewCertificate ? (
                              <InspectorTooltip
                                title="Open Escrow Certificate & NCR Gate Pass"
                                description={`Inspect or print the settled Escrow receipt, 18% GST tax summary, and Gate Pass ${deal.gate_pass_code ?? "record"} for ${deal.deal_id}.`}
                                meta={`Settled Receipt · ${deal.escrow_ref ?? deal.deal_id}`}
                              >
                                <button
                                  type="button"
                                  onClick={() => openCertificateModal(deal.deal_id)}
                                  className="mf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                                >
                                  <FileCheck2 size={13} strokeWidth={1.75} aria-hidden="true" />
                                  <span>Escrow Certificate &amp; Gate Pass</span>
                                </button>
                              </InspectorTooltip>
                            ) : null}
                            <InspectorTooltip
                              title="Replay Corridor in 3D NCR Sim"
                              description="Inspect the completed factory corridor in Module 2 3D NCR Dispatch Simulator."
                              meta={`Route · /dispatch (${deal.zone_id})`}
                            >
                              <button
                                type="button"
                                onClick={() => handleDispatchDeal(deal)}
                                className="mf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                              >
                                <Truck size={13} strokeWidth={1.75} />
                                <span>Inspect Route in 3D NCR Sim →</span>
                              </button>
                            </InspectorTooltip>
                          </div>
                        </div>
                      ) : null}

                      {deal.status === "cancelled" ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-[#B91C1C]/30 bg-[#B91C1C]/[0.08] p-3.5 text-xs">
                          <div className="flex items-center gap-2 font-medium text-[#B91C1C]">
                            <XCircle size={15} strokeWidth={1.75} aria-hidden="true" />
                            <span>
                              {deal.escrow_ref
                                ? `Cancelled pre-pickup · Simulated Escrow ${deal.escrow_ref} refunded in full to buyer.`
                                : "RFQ Deal Room cancelled by buyer prior to Escrow Lock."}
                            </span>
                          </div>
                          <span className="font-mono text-[10.5px] text-[#74716B]">
                            Audit trail retained
                          </span>
                        </div>
                      ) : null}

                      {/* Anti-Leakage Guarded Negotiation Thread */}
                      <div className="space-y-3 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CFCAC0] pb-2.5">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
                            <ShieldCheck size={14} strokeWidth={1.75} className="text-[#166534]" />
                            <span>Anti-Leakage Guarded Negotiation Thread</span>
                          </div>
                          <span className="font-mono text-[10.5px] text-[#74716B]">
                            Phone · WhatsApp · Email · UPI auto-redacted server-side
                          </span>
                        </div>

                        {deal.messages.length === 0 ? (
                          <p className="py-2 text-xs text-[#74716B]">
                            {isDealClosed
                              ? "No messages recorded in this closed deal room."
                              : "No messages yet. Ask about batch certificates, GST invoicing, or test the redaction shield below."}
                          </p>
                        ) : (
                          <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                            {deal.messages.map((msg) => {
                              const isBuyer = msg.sender_role === "buyer";
                              const isSystem = msg.sender_role === "system";
                              const ts = formatMessageTime(msg.created_at);
                              return (
                                <div
                                  key={msg.id}
                                  className={`rounded-[4px] border p-2.5 text-xs ${
                                    isSystem
                                      ? "border-[#166534]/30 bg-[#166534]/[0.07]"
                                      : isBuyer
                                      ? "border-[#CFCAC0] bg-[#F5F3EE]"
                                      : "border-[#141413]/20 bg-[#F5F3EE]"
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
                                      <span
                                        className={`font-semibold ${
                                          isSystem
                                            ? "text-[#166534]"
                                            : isBuyer
                                            ? "text-[#141413]"
                                            : "text-[#E0441A]"
                                        }`}
                                      >
                                        {msg.sender_label}
                                      </span>
                                      <span className="text-[#74716B]">·</span>
                                      <span className="capitalize text-[#74716B]">
                                        {msg.sender_role}
                                      </span>
                                      {msg.redacted ? (
                                        <span className="inline-flex items-center gap-1 rounded-[3px] border border-[#B91C1C]/30 bg-[#B91C1C]/10 px-1.5 py-0.5 font-semibold text-[#B91C1C]">
                                          <ShieldAlert size={10} strokeWidth={2} />
                                          <span>
                                            Shield Redacted
                                            {msg.reasons.length > 0
                                              ? ` · ${msg.reasons
                                                  .map((r) => r.replace(/_/g, " "))
                                                  .join(", ")}`
                                              : ""}
                                          </span>
                                        </span>
                                      ) : null}
                                    </div>
                                    {ts ? (
                                      <span className="font-mono text-[10px] tabular-nums text-[#74716B]">
                                        {ts}
                                      </span>
                                    ) : null}
                                  </div>
                                  <p className="mt-1.5 leading-relaxed text-[#141413]">
                                    {renderGuardedMessageText(msg.text)}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {recentRedactionReasons ? (
                          <div className="flex items-center gap-2 rounded-[4px] border border-[#E0441A]/35 bg-[#E0441A]/10 px-3 py-2 font-mono text-[11px] text-[#141413]">
                            <ShieldAlert
                              size={14}
                              strokeWidth={1.75}
                              className="shrink-0 text-[#E0441A]"
                            />
                            <span>
                              Anti-Leakage Shield intercepted off-platform contact (
                              {recentRedactionReasons.map((r) => r.replace(/_/g, " ")).join(", ")})
                              and incremented block count.
                            </span>
                          </div>
                        ) : null}

                        {isDealClosed ? (
                          <div className="flex items-center gap-2 border-t border-[#CFCAC0] pt-2.5 text-xs text-[#74716B]">
                            <Lock size={13} strokeWidth={1.75} aria-hidden="true" />
                            <span>Deal room closed — messaging disabled.</span>
                          </div>
                        ) : (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleSendDealMessage(deal.deal_id);
                            }}
                            className="flex flex-wrap items-center gap-2 pt-1"
                          >
                            <label htmlFor={`deal-msg-${deal.deal_id}`} className="sr-only">
                              Message supplier in deal room {deal.deal_id}
                            </label>
                            <input
                              id={`deal-msg-${deal.deal_id}`}
                              type="text"
                              maxLength={800}
                              value={draft}
                              onChange={(e) =>
                                setMessageDrafts((prev) => ({
                                  ...prev,
                                  [deal.deal_id]: e.target.value,
                                }))
                              }
                              placeholder="Ask about COA sheet, pallet packaging, or GST billing..."
                              className="mf-input min-w-[220px] flex-1 px-3 py-2 text-xs"
                            />
                            <InspectorTooltip
                              title="Send Guarded Buyer Message"
                              description="Posts your message into the on-platform negotiation thread after running server-side PII and off-platform contact redaction."
                              meta={`POST /api/v1/marketplace/deals/${deal.deal_id}/messages`}
                            >
                              <button
                                type="submit"
                                disabled={isSendingMsg || !draft.trim()}
                                className="mf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                              >
                                {isSendingMsg ? (
                                  <Loader2 size={13} strokeWidth={1.75} className="animate-spin" />
                                ) : (
                                  <Send size={13} strokeWidth={1.75} />
                                )}
                                <span>Send</span>
                              </button>
                            </InspectorTooltip>

                            <InspectorTooltip
                              title="Test Leakage Shield"
                              description={`Sends "${LEAKAGE_TEST_MESSAGE}" to verify live server-side redaction of phone numbers and WhatsApp cash-discount solicitation.`}
                              meta="Live Anti-Leakage Proof"
                            >
                              <button
                                type="button"
                                disabled={isTestingShield || isSendingMsg}
                                onClick={() =>
                                  void handleSendDealMessage(
                                    deal.deal_id,
                                    LEAKAGE_TEST_MESSAGE,
                                    true
                                  )
                                }
                                className="inline-flex items-center gap-1.5 rounded-full border border-[#E0441A]/45 bg-[#E0441A]/10 px-3 py-2 font-mono text-[11px] font-semibold text-[#E0441A] transition-colors hover:bg-[#E0441A] hover:text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/50"
                              >
                                {isTestingShield ? (
                                  <Loader2 size={13} strokeWidth={1.75} className="animate-spin" />
                                ) : (
                                  <ShieldAlert size={13} strokeWidth={1.75} />
                                )}
                                <span>
                                  {isTestingShield ? "Redacting..." : "Test Leakage Shield"}
                                </span>
                              </button>
                            </InspectorTooltip>
                          </form>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      </div>

      {/* Printable / Copyable Verified Escrow Certificate & NCR Gate-Pass Modal */}
      <AnimatePresence>
        {certificateDeal
          ? (() => {
              const subtotal =
                certificateDeal.quoted_total_inr ??
                Math.round(
                  (certificateDeal.quoted_unit_price ?? certificateDeal.list_unit_price) *
                    certificateDeal.quantity *
                    100
                ) / 100;
              const estimatedGst = Math.round(subtotal * 0.18 * 100) / 100;
              const escrowFee =
                certificateDeal.platform_escrow_fee_inr ??
                Math.round(subtotal * escrowFeeRate * 100) / 100;
              const totalProtectedSettlement =
                Math.round((subtotal + estimatedGst + escrowFee) * 100) / 100;
              const gatePassCode = certificateDeal.gate_pass_code ?? `NCR-GP-${certificateDeal.zone_id}`;
              const barcode = buildGatePassBarcode(gatePassCode);
              const certStatus = dealStatusMeta(certificateDeal.status);

              return (
                <motion.div
                  key="escrow-certificate-modal"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  onClick={() => {
                    setCertificateDealId(null);
                    setCopiedGatePass(false);
                  }}
                  className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/65 p-4 backdrop-blur-[2px] print:static print:inset-auto print:block print:bg-white print:p-0 print:backdrop-blur-none"
                >
                  <motion.div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="escrow-certificate-title"
                    initial={{ opacity: 0, y: 12, scale: 0.985 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.985 }}
                    transition={{ duration: 0.22, ease: EASE_OUT }}
                    onClick={(e) => e.stopPropagation()}
                    className="max-h-[90vh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-[6px] border border-[#141413] bg-[#F5F3EE] text-[#141413] shadow-[0_24px_60px_-24px_rgba(20,20,19,0.65)] print:max-h-none print:max-w-none print:overflow-visible print:border-[#141413] print:shadow-none"
                  >
                    {/* Official Matte Carbon Masthead */}
                    <div className="border-b-2 border-[#E0441A] bg-[#141413] px-5 py-4 text-[#F5F3EE] sm:px-6 print:border-b print:border-[#141413] print:bg-white print:text-[#141413] [print-color-adjust:exact]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] tracking-[0.06em] text-[#CFCAC0] print:text-[#4A4945]">
                            <span className="inline-flex items-center gap-1 rounded-[3px] bg-[#E0441A] px-1.5 py-0.5 font-semibold text-white print:border print:border-[#E0441A] print:bg-white print:text-[#E0441A]">
                              VERIFIED MANIFEST
                            </span>
                            <span>DELHI NCR INDUSTRIAL ESCROW &amp; FLEET DISPATCH</span>
                          </div>
                          <h2
                            id="escrow-certificate-title"
                            className="font-display text-base font-bold tracking-tight text-[#F5F3EE] sm:text-lg print:text-[#141413]"
                          >
                            MARKETFLOW VERIFIED ESCROW CERTIFICATE &amp; NCR DISPATCH GATE PASS
                          </h2>
                          <div className="font-mono text-[11px] text-[#A9A396] print:text-[#4A4945]">
                            Issued{" "}
                            {formatCertificateTimestamp(
                              certificateDeal.escrow_locked_at ?? certificateDeal.updated_at
                            )}
                          </div>
                        </div>

                        <InspectorTooltip
                          title="Close Certificate Modal"
                          description="Dismisses the Escrow Certificate & NCR Gate-Pass manifest (Esc)."
                          meta="Keyboard · Esc"
                        >
                          <button
                            ref={certificateCloseBtnRef}
                            type="button"
                            onClick={() => {
                              setCertificateDealId(null);
                              setCopiedGatePass(false);
                            }}
                            aria-label="Close Escrow Certificate and Gate Pass modal"
                            className="rounded-[4px] border border-[#2B2B28] bg-[#1E1E1C] p-1.5 text-[#CFCAC0] transition-colors hover:border-[#E0441A] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A] print:hidden"
                          >
                            <X size={15} strokeWidth={1.75} />
                          </button>
                        </InspectorTooltip>
                      </div>
                    </div>

                    <div className="space-y-5 p-5 sm:p-6">
                      {/* Official Identifiers + Deterministic SVG Barcode */}
                      <div className="grid gap-4 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] p-4 sm:grid-cols-12 sm:items-center">
                        <div className="grid grid-cols-1 gap-3 sm:col-span-7 sm:grid-cols-2">
                          <div>
                            <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#74716B]">
                              Deal ID
                            </div>
                            <div className="mt-0.5 font-mono text-xs font-semibold text-[#141413]">
                              {certificateDeal.deal_id}
                            </div>
                            {certificateDeal.rfq_group_id ? (
                              <div className="mt-0.5 font-mono text-[10px] text-[#E0441A]">
                                Group {certificateDeal.rfq_group_id}
                              </div>
                            ) : null}
                          </div>
                          <div>
                            <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#74716B]">
                              Escrow Reference
                            </div>
                            <div className="mt-0.5 font-mono text-xs font-semibold text-[#166534]">
                              {certificateDeal.escrow_ref ?? "MF-ESC-LOCKED"}
                            </div>
                          </div>
                          <div>
                            <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#74716B]">
                              NCR Gate Pass Code
                            </div>
                            <div className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#141413]">
                              <KeyRound
                                size={12}
                                strokeWidth={1.75}
                                aria-hidden="true"
                                className="text-[#E0441A]"
                              />
                              <span>{gatePassCode}</span>
                            </div>
                          </div>
                          <div>
                            <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#74716B]">
                              Settlement State
                            </div>
                            <div className="mt-1">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${certStatus.className}`}
                              >
                                {certStatus.label}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] p-3 text-center sm:col-span-5">
                          <svg
                            role="img"
                            aria-label={`Deterministic NCR dispatch gate-pass barcode for ${gatePassCode}`}
                            viewBox={`0 0 ${barcode.totalWidth} 52`}
                            className="mx-auto h-12 w-full max-w-[230px]"
                            preserveAspectRatio="none"
                          >
                            <rect
                              x={0}
                              y={0}
                              width={barcode.totalWidth}
                              height={52}
                              fill="#F5F3EE"
                            />
                            {barcode.bars.map((bar, idx) => (
                              <rect
                                key={`${bar.x}-${idx}`}
                                x={bar.x}
                                y={3}
                                width={bar.width}
                                height={bar.tall ? 46 : 39}
                                fill="#141413"
                              />
                            ))}
                          </svg>
                          <div className="mt-1.5 font-mono text-[10.5px] font-semibold tracking-[0.14em] text-[#141413] tabular-nums">
                            {gatePassCode}
                          </div>
                        </div>
                      </div>

                      {/* Counterparty & Consignment Specification Grid */}
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="rounded-[4px] border border-[#166534]/30 bg-[#166534]/[0.06] p-3.5">
                          <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.06em] text-[#166534]">
                            <span>Unlocked Verified Factory</span>
                            <LockOpen size={12} strokeWidth={1.75} aria-hidden="true" />
                          </div>
                          <div className="mt-1.5 font-display text-sm font-bold text-[#141413]">
                            {certificateDeal.supplier_real_name ??
                              certificateDeal.supplier_masked_name}
                          </div>
                          <div className="mt-0.5 font-mono text-[10.5px] text-[#4A4945]">
                            Pre-Escrow Handle: {certificateDeal.supplier_masked_name}
                          </div>
                        </div>

                        <div className="rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] p-3.5">
                          <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#74716B]">
                            Buyer Alias &amp; NCR Dispatch Hub
                          </div>
                          <div className="mt-1.5 font-mono text-sm font-semibold text-[#141413]">
                            {certificateDeal.buyer_alias}
                          </div>
                          <div className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-[#4A4945]">
                            <MapPin
                              size={11}
                              strokeWidth={1.75}
                              aria-hidden="true"
                              className="text-[#E0441A]"
                            />
                            <span>
                              {certificateDeal.city} · {certificateDeal.zone_id}
                            </span>
                          </div>
                        </div>

                        <div className="rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] p-3.5 sm:col-span-2">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <div>
                              <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#74716B]">
                                Consignment Product, Quantity &amp; Specifications
                              </div>
                              <div className="mt-1 font-display text-sm font-bold text-[#141413]">
                                {certificateDeal.quantity.toLocaleString("en-IN")}{" "}
                                {certificateDeal.unit} · {certificateDeal.product_name}
                              </div>
                            </div>
                            <div className="font-mono text-xs font-semibold tabular-nums text-[#4A4945]">
                              Rate ₹
                              {formatInr(
                                certificateDeal.quoted_unit_price ?? certificateDeal.list_unit_price
                              )}
                              /{certificateDeal.unit}
                            </div>
                          </div>
                          {certificateDeal.specs.length > 0 ? (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {certificateDeal.specs.map((spec) => (
                                <span
                                  key={spec}
                                  className="rounded-[3px] border border-[#CFCAC0] bg-[#EBE8E1] px-2 py-0.5 font-mono text-[10.5px] text-[#4A4945]"
                                >
                                  {spec}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {/* Financial & Tax Breakdown (Tabular-Nums) */}
                      <div className="rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE]">
                        <div className="border-b border-[#CFCAC0] bg-[#EBE8E1] px-4 py-2.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#4A4945]">
                          Financial &amp; Tax Breakdown (INR · Tabular Settlement Ledger)
                        </div>
                        <div className="divide-y divide-[#CFCAC0]/70 px-4 text-xs">
                          <div className="flex items-center justify-between gap-4 py-2.5">
                            <span className="text-[#4A4945]">
                              Order Subtotal ({certificateDeal.quantity.toLocaleString("en-IN")}{" "}
                              {certificateDeal.unit} × ₹
                              {formatInr(
                                certificateDeal.quoted_unit_price ?? certificateDeal.list_unit_price
                              )}
                              )
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-[#141413]">
                              ₹{formatInr(subtotal)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4 py-2.5">
                            <span className="text-[#4A4945]">
                              Estimated GST (18% Industrial Goods Supply)
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-[#141413]">
                              ₹{formatInr(estimatedGst)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4 py-2.5">
                            <span className="text-[#4A4945]">
                              {escrowFeePct}% MarketFlow Escrow &amp; Verified Dispatch Guarantee
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-[#E0441A]">
                              ₹{formatInr(escrowFee)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4 py-3">
                            <span className="font-display text-sm font-bold text-[#141413]">
                              Total Protected Settlement
                            </span>
                            <span className="font-mono text-base font-bold tabular-nums text-[#166534]">
                              ₹{formatInr(totalProtectedSettlement)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Anti-Leakage Compliance Stamp */}
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border-2 border-dashed border-[#166534]/50 bg-[#166534]/[0.06] px-4 py-3">
                        <div className="flex items-start gap-2.5">
                          <ShieldCheck
                            size={17}
                            strokeWidth={1.75}
                            aria-hidden="true"
                            className="mt-0.5 shrink-0 text-[#166534]"
                          />
                          <div>
                            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#166534]">
                              Anti-Leakage Compliance Verified
                            </div>
                            <p className="mt-0.5 text-xs text-[#4A4945]">
                              <span className="font-mono font-semibold tabular-nums text-[#141413]">
                                {certificateDeal.leakage_blocked_count}
                              </span>{" "}
                              off-platform contact{" "}
                              {certificateDeal.leakage_blocked_count === 1 ? "attempt" : "attempts"}{" "}
                              blocked pre-Escrow · Verified factory identity released strictly after Escrow Lock.
                            </p>
                          </div>
                        </div>
                        <span className="rounded-[3px] border border-[#166534] bg-[#F5F3EE] px-2.5 py-1 font-mono text-[10px] font-semibold tracking-[0.08em] text-[#166534]">
                          AUDIT SEALED
                        </span>
                      </div>

                      {/* Modal Action Footer */}
                      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#CFCAC0] pt-4 print:hidden">
                        <div className="flex flex-wrap items-center gap-2">
                          <InspectorTooltip
                            title="Print or Save Manifest as PDF"
                            description="Opens your browser print dialog formatted specifically for this Verified Escrow Certificate & NCR Gate-Pass sheet."
                            meta="window.print() · PDF Ready"
                          >
                            <button
                              type="button"
                              onClick={() => window.print()}
                              className="mf-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                            >
                              <Printer size={14} strokeWidth={1.75} aria-hidden="true" />
                              <span>Print / Save PDF</span>
                            </button>
                          </InspectorTooltip>

                          <InspectorTooltip
                            title="Copy Gate Pass & Escrow Summary"
                            description="Copies the Gate Pass code, Escrow reference, verified factory name, NCR hub, and protected settlement ledger to your clipboard."
                            meta="Clipboard · Dispatch Slip"
                          >
                            <button
                              type="button"
                              onClick={() => void handleCopyGatePass(certificateDeal)}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 ${
                                copiedGatePass
                                  ? "border-[#166534] bg-[#166534] text-[#F5F3EE] focus-visible:ring-[#166534]/50"
                                  : "mf-btn-accent focus-visible:ring-[#E0441A]/50"
                              }`}
                            >
                              {copiedGatePass ? (
                                <Check size={14} strokeWidth={2} aria-hidden="true" />
                              ) : (
                                <Copy size={14} strokeWidth={1.75} aria-hidden="true" />
                              )}
                              <span aria-live="polite">
                                {copiedGatePass ? "Gate Pass Copied" : "Copy Gate Pass"}
                              </span>
                            </button>
                          </InspectorTooltip>
                        </div>

                        <InspectorTooltip
                          title="Close Manifest"
                          description="Returns to the Buyer Deal Rooms workspace."
                          meta="Keyboard · Esc"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setCertificateDealId(null);
                              setCopiedGatePass(false);
                            }}
                            className="mf-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                          >
                            <span>Close</span>
                          </button>
                        </InspectorTooltip>
                      </div>
                    </div>
                  </motion.div>
                </motion.div>
              );
            })()
          : null}
      </AnimatePresence>
    </>
  );
}
