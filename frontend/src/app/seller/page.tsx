"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileCheck2,
  Filter,
  Inbox,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Package,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Truck,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { InspectorTooltip } from "@/components/InspectorTooltip";
import { apiFetch } from "@/lib/api";
import {
  clearSellerSession,
  getStoredSeller,
  loginSeller,
  recordLocalOwnedSku,
  registerSeller,
  sellerFetch,
  type SellerProfile,
} from "@/lib/seller-auth";
import type {
  DealMessage,
  MarketplaceDeal,
  MarketplaceSummary,
  SellerListing,
} from "@/lib/types";
import { mapCityToNcrZone, saveProcurementHandoff } from "@/lib/workflow";

type TabId = "inbox" | "catalog" | "architecture";
type AvailabilityStatus = "available" | "limited" | "made_to_order" | "unknown";
type PublishAvailability = "available" | "limited" | "made_to_order";
type ProductSlug =
  | "pp-granules"
  | "hdpe-granules"
  | "corrugated-boxes"
  | "ss304-sheet"
  | "aluminum-sheet"
  | "cotton-fabric";
type UnitOption = "kg" | "piece" | "sheet" | "meter";
type DealStatusFilter = "all" | "action_needed" | "quoted" | "escrow_pipeline";
type CatalogFilter = "all" | "live" | "ready";

type SellerListingsResponse = {
  count: number;
  summary: MarketplaceSummary;
  listings: SellerListing[];
};

type DealsListResponse = {
  role: "buyer" | "seller";
  count: number;
  summary: MarketplaceSummary;
  deals: MarketplaceDeal[];
};

type QuoteSubmitResponse = {
  quoted: boolean;
  leakage_shield_triggered: boolean;
  leakage_reasons: string[];
  deal: MarketplaceDeal;
};

type MessageSendResponse = {
  sent: boolean;
  leakage_shield_triggered: boolean;
  leakage_reasons: string[];
  deal: MarketplaceDeal;
};

type FulfilActionResponse = {
  updated: boolean;
  deal: MarketplaceDeal;
};

type ListingUpsertResponse = {
  saved: boolean;
  listing: SellerListing;
};

type AvailabilityPatchResponse = {
  updated: boolean;
  listing: SellerListing;
};

type QuoteDraft = {
  unitPrice: string;
  leadTimeDays: string;
  stockConfirmed: boolean;
  note: string;
};

type LeakageAlertState = {
  reasons: string[];
  source: "quote" | "message";
};

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
const REDACTED_MARKER = "[REDACTED · ON-PLATFORM GUARD]";
const LEAKAGE_DEMO_SAMPLE = "Stock ready! WhatsApp me at 9876543210";
const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

let cachedSellerKey: string | null | undefined;
let cachedSellerSnapshot: SellerProfile | null = null;

function subscribeSeller(onStoreChange: () => void) {
  window.addEventListener("marketflow-seller-changed", onStoreChange);
  return () => window.removeEventListener("marketflow-seller-changed", onStoreChange);
}

function getSellerSnapshot(): SellerProfile | null {
  const current = getStoredSeller();
  const key = current ? JSON.stringify(current) : null;
  if (key !== cachedSellerKey) {
    cachedSellerKey = key;
    cachedSellerSnapshot = current;
  }
  return cachedSellerSnapshot;
}

function getSellerServerSnapshot(): SellerProfile | null {
  return null;
}

const SELLER_GATE_CAPABILITIES = [
  {
    icon: Package,
    title: "Publish Live NCR SKUs",
    detail:
      "Push factory stock directly into Module 1 Buyer RFQ matching with 1-click Ready, Limited, MTO, or Paused controls.",
  },
  {
    icon: Inbox,
    title: "Quote Masked Buyer RFQs",
    detail:
      "Respond to double-blind inquiries and multi-factory reverse-auction broadcasts with binding INR quotes.",
  },
  {
    icon: Lock,
    title: "Escrow Payment Guarantee",
    detail:
      "Lock 1.5% Escrow protection (MF-ESC-*) and verified NCR Gate Passes (NCR-GP-*) prior to corridor pickup.",
  },
  {
    icon: BadgeCheck,
    title: "Observed Response & Fulfilment Score",
    detail:
      "Quote latency and confirmed deliveries update independent telemetry channels that compound future shortlist rank.",
  },
  {
    icon: ShieldCheck,
    title: "PBKDF2 + HMAC-SHA256 Security & 5-Attempt Brute-Force Shield",
    detail:
      "120,000-iteration salted hashes, 12-hour signed Bearer tokens, and automatic IP lockout after 5 failed logins.",
  },
] as const;

const PRODUCT_CATEGORIES: {
  slug: ProductSlug;
  label: string;
  defaultUnit: UnitOption;
  defaultPrice: string;
  defaultMoq: string;
  defaultCapacity: string;
  recommendedSpecs: string[];
}[] = [
  {
    slug: "pp-granules",
    label: "PP Granules",
    defaultUnit: "kg",
    defaultPrice: "114",
    defaultMoq: "250",
    defaultCapacity: "8000",
    recommendedSpecs: ["food-grade", "virgin"],
  },
  {
    slug: "hdpe-granules",
    label: "HDPE Granules",
    defaultUnit: "kg",
    defaultPrice: "122",
    defaultMoq: "300",
    defaultCapacity: "6500",
    recommendedSpecs: ["blow-molding", "virgin"],
  },
  {
    slug: "corrugated-boxes",
    label: "Corrugated Boxes",
    defaultUnit: "piece",
    defaultPrice: "39",
    defaultMoq: "500",
    defaultCapacity: "15000",
    recommendedSpecs: ["5-ply", "moisture-resistant"],
  },
  {
    slug: "ss304-sheet",
    label: "SS304 Sheet",
    defaultUnit: "sheet",
    defaultPrice: "2650",
    defaultMoq: "20",
    defaultCapacity: "450",
    recommendedSpecs: ["ss304", "2mm", "brushed"],
  },
  {
    slug: "aluminum-sheet",
    label: "Aluminum Sheet",
    defaultUnit: "sheet",
    defaultPrice: "1840",
    defaultMoq: "25",
    defaultCapacity: "500",
    recommendedSpecs: ["6061", "2mm"],
  },
  {
    slug: "cotton-fabric",
    label: "Cotton Fabric",
    defaultUnit: "kg",
    defaultPrice: "165",
    defaultMoq: "300",
    defaultCapacity: "10000",
    recommendedSpecs: ["plain-weave", "organic"],
  },
];

const ALL_SPEC_PRESETS = [
  "food-grade",
  "virgin",
  "injection-grade",
  "blow-molding",
  "5-ply",
  "3-ply",
  "moisture-resistant",
  "ss304",
  "2mm",
  "1.5mm",
  "brushed",
  "6061",
  "plain-weave",
  "twill-weave",
  "organic",
] as const;

const NCR_HUBS = [
  "Noida",
  "Okhla",
  "Gurugram",
  "Faridabad",
  "Mayapuri",
  "Bawana",
  "Ghaziabad",
  "Delhi",
] as const;

const UNIT_OPTIONS: UnitOption[] = ["kg", "piece", "sheet", "meter"];

const AVAILABILITY_META: Record<
  AvailabilityStatus,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    activePillClass: string;
    tipDesc: string;
  }
> = {
  available: {
    label: "Ready Stock",
    shortLabel: "Ready",
    badgeClass: "border-[#166534]/30 bg-[#166534]/10 text-[#166534]",
    activePillClass: "border-[#166534] bg-[#166534] text-[#F5F3EE]",
    tipDesc: "Full floor inventory ready for immediate Delhi NCR pickup and highest eligibility score.",
  },
  limited: {
    label: "Limited Stock",
    shortLabel: "Limited",
    badgeClass: "border-[#B45309]/30 bg-[#B45309]/10 text-[#B45309]",
    activePillClass: "border-[#B45309] bg-[#B45309] text-[#F5F3EE]",
    tipDesc: "Constrained batch stock. Still eligible in Module 1 RFQ ranking with slightly lower stock weight.",
  },
  made_to_order: {
    label: "Made to Order",
    shortLabel: "MTO",
    badgeClass: "border-[#4A4945]/30 bg-[#E2DED5] text-[#4A4945]",
    activePillClass: "border-[#141413] bg-[#141413] text-[#F5F3EE]",
    tipDesc: "Produced against confirmed buyer Escrow orders with factory lead-time commitment.",
  },
  unknown: {
    label: "Paused / Out",
    shortLabel: "Paused",
    badgeClass: "border-[#B91C1C]/30 bg-[#B91C1C]/10 text-[#B91C1C]",
    activePillClass: "border-[#B91C1C] bg-[#B91C1C] text-[#F5F3EE]",
    tipDesc: "Immediately pauses this SKU and excludes it from Module 1 Buyer RFQ eligibility gates.",
  },
};

const DEAL_LIFECYCLE_STEPS = [
  "RFQ Received",
  "Quoted",
  "Escrow Locked",
  "Fleet Dispatched",
  "Delivered",
] as const;

const WORKBENCH_TABS: TabId[] = ["inbox", "catalog", "architecture"];

const DEAL_STATUS_META: Record<
  MarketplaceDeal["status"],
  { label: string; className: string; stepIndex: number }
> = {
  rfq_sent: {
    label: "Awaiting Seller Quote",
    className: "border-[#E0441A]/35 bg-[#E0441A]/10 text-[#C53611]",
    stepIndex: 0,
  },
  quoted: {
    label: "Binding Quote Sent",
    className: "border-[#B45309]/35 bg-[#B45309]/10 text-[#B45309]",
    stepIndex: 1,
  },
  escrow_locked: {
    label: "Escrow Locked · Gate Pass Ready",
    className: "border-[#166534]/35 bg-[#166534]/10 text-[#166534]",
    stepIndex: 2,
  },
  pickup_dispatched: {
    label: "NCR Fleet Dispatched",
    className: "border-[#141413]/30 bg-[#141413] text-[#F5F3EE]",
    stepIndex: 3,
  },
  delivered: {
    label: "Delivered · Escrow Released",
    className: "border-[#166534] bg-[#166534] text-[#F5F3EE]",
    stepIndex: 4,
  },
  cancelled: {
    label: "Cancelled",
    className: "border-[#CFCAC0] bg-[#E2DED5] text-[#74716B]",
    stepIndex: -1,
  },
};

const LEAKAGE_REASON_LABELS: Record<string, string> = {
  phone_number_redacted: "Phone number redacted",
  obfuscated_phone_redacted: "Spelled-out digits blocked",
  email_redacted: "Email address redacted",
  off_platform_upi_blocked: "Direct UPI handle blocked",
  external_url_blocked: "External link / invite blocked",
  off_platform_bypass_blocked: "Off-platform contact phrase blocked",
};

const ANTI_LEAKAGE_PILLARS = [
  {
    index: "01",
    title: "Double-Blind Masked Identity Pre-Escrow",
    tag: "VERIFIED-NCR-S01 / BUYER-NCR-7F2A",
    mechanism: "Identity Gate in TwoSidedMarketplaceService.project_deal_for_role",
    summary:
      "During discovery and price negotiation, buyers only see deterministic masked supplier handles (VERIFIED-NCR-S01 · Noida Cluster) and sellers only see hashed buyer aliases (BUYER-NCR-7F2A). Legal company names and dock pickup credentials remain strictly server-null until Escrow locks.",
    guarantee:
      "Eliminates directory scraping and cold-call circumvention while preserving verified zone, spec, and reliability signals.",
  },
  {
    index: "02",
    title: "Server-Side Regex & Obfuscation Contact Guard",
    tag: "6-Rule Deterministic Sanitizer",
    mechanism: "Pre-persistence Redaction in anti_leakage.sanitize_deal_message",
    summary:
      "Every quote note and negotiation message passes through six server-side detectors before hitting memory or Supabase: 10-digit/international phone spans, English and Hindi spelled-out digit strings, standard or [at]/[dot] emails, Indian UPI handles (@okhdfcbank, @ybl, @paytm), external URLs (wa.me, t.me), and bypass phrases.",
    guarantee:
      "Industrial specs like 500 kg, SS304, 6061, and 2026 pass untouched while contact leaks are overwritten with [REDACTED · ON-PLATFORM GUARD] and tallied.",
  },
  {
    index: "03",
    title: "1.5% Escrow + Verified NCR Fleet Dispatch Gate Pass",
    tag: "MF-ESC-* + NCR-GP-*",
    mechanism: "Two-Sided Economic Wedge Coupled to Module 2 Corridor Dispatch",
    summary:
      "Escrow Lock mints a traceable payment reference (MF-ESC-*) and an industrial gate pass (NCR-GP-Z3/Z6*) wired directly into MarketFlow's Kuhn-Munkres Delhi NCR fleet dispatcher. Buyers gain payment protection and verified pickup; sellers get guaranteed settlement on delivery.",
    guarantee:
      "Staying on-platform is cheaper and safer than carrying uninsured B2B credit default risk or unverified freight brokers offline.",
  },
  {
    index: "04",
    title: "Decoupled Observed Response vs. Fulfilment Telemetry",
    tag: "Independent Ranking Feedback Loops",
    mechanism: "Separate Telemetry Channels in _bump_seller_telemetry",
    summary:
      "Submitting a fast on-platform quote increments observed_quotes and rolling avg_response_seconds to nudge response_probability only. Confirmed Escrow delivery independently increments observed_fulfilments and factory reliability.",
    guarantee:
      "Factories cannot inflate fulfilment reliability by spamming quotes—real on-platform completions compound future Module 1 shortlist ranking velocity.",
  },
] as const;

function formatInr(value: number): string {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

function formatInrExact(value: number): string {
  return `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function formatResponseSpeed(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return "—";
  }
  if (seconds < 60) {
    return `${Math.round(seconds)}s`;
  }
  const mins = seconds / 60;
  if (mins < 60) {
    return `${mins.toFixed(1)}m`;
  }
  return `${(mins / 60).toFixed(1)}h`;
}

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return "";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(parsed);
}

function humanizeLeakageReason(reason: string): string {
  return LEAKAGE_REASON_LABELS[reason] ?? reason.replace(/_/g, " ");
}

function renderMessageWithRedactions(text: string) {
  if (!text.includes(REDACTED_MARKER)) {
    return <span>{text}</span>;
  }
  const parts = text.split(REDACTED_MARKER);
  return (
    <>
      {parts.map((part, idx) => (
        <span key={`${idx}-${part.slice(0, 12)}`}>
          {part}
          {idx < parts.length - 1 ? (
            <span
              translate="no"
              className="mx-0.5 inline-flex items-center gap-1 rounded-[3px] border border-[#B91C1C]/35 bg-[#B91C1C]/10 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[#B91C1C]"
            >
              <ShieldAlert size={11} strokeWidth={1.75} aria-hidden="true" />
              {REDACTED_MARKER}
            </span>
          ) : null}
        </span>
      ))}
    </>
  );
}

export default function SellerPortalPage() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const seller = useSyncExternalStore(
    subscribeSeller,
    getSellerSnapshot,
    getSellerServerSnapshot
  );
  const sellerId = seller?.seller_id ?? null;

  // Unauthenticated Seller Gate state
  const [authTab, setAuthTab] = useState<"signin" | "register">("signin");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [regFactoryName, setRegFactoryName] = useState("");
  const [regGstin, setRegGstin] = useState("");
  const [regHubCity, setRegHubCity] = useState<string>("Okhla");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState<"demo" | "signin" | "register" | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [publicSummary, setPublicSummary] = useState<MarketplaceSummary | null>(null);
  const [publicSummaryLoaded, setPublicSummaryLoaded] = useState(false);

  const [activeTab, setActiveTab] = useState<TabId>("inbox");
  const [listings, setListings] = useState<SellerListing[]>([]);
  const [deals, setDeals] = useState<MarketplaceDeal[]>([]);
  const [summary, setSummary] = useState<MarketplaceSummary | null>(null);

  const [loadedForSellerId, setLoadedForSellerId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const initialLoading = Boolean(sellerId && loadedForSellerId !== sellerId);

  // Tab 1: Inbox filters & per-deal states
  const [supplierFilter, setSupplierFilter] = useState<string>("");
  const [dealStatusFilter, setDealStatusFilter] = useState<DealStatusFilter>("all");
  const [quoteDrafts, setQuoteDrafts] = useState<Record<string, QuoteDraft>>({});
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyDeals, setBusyDeals] = useState<Record<string, string>>({});
  const [dealErrors, setDealErrors] = useState<Record<string, string>>({});
  const [leakageAlerts, setLeakageAlerts] = useState<Record<string, LeakageAlertState>>({});
  const [dealSuccessNote, setDealSuccessNote] = useState<Record<string, string>>({});

  // Tab 2: Publish SKU form & catalog control (auto pre-filled for custom registered sellers)
  const defaultFactoryName =
    seller && !seller.is_demo_account
      ? seller.factory_name
      : "Okhla Precision Polymers Pvt Ltd";
  const defaultPrimaryHub =
    (seller &&
      NCR_HUBS.find(
        (hub) => hub.toLowerCase() === seller.hub_city.trim().toLowerCase()
      )) ||
    "Okhla";
  const defaultServiceableHubs = useMemo(() => {
    const base =
      defaultPrimaryHub === "Okhla"
        ? ["Okhla", "Noida", "Delhi", "Faridabad"]
        : [defaultPrimaryHub, "Delhi", "Noida", "Okhla"];
    return Array.from(new Set(base));
  }, [defaultPrimaryHub]);

  const [factoryNameDraft, setFactoryNameDraft] = useState<{
    sellerId: string;
    value: string;
  } | null>(null);
  const [primaryHubDraft, setPrimaryHubDraft] = useState<{
    sellerId: string;
    value: string;
  } | null>(null);
  const [serviceableHubsDraft, setServiceableHubsDraft] = useState<{
    sellerId: string;
    value: string[];
  } | null>(null);

  const factoryName =
    factoryNameDraft && factoryNameDraft.sellerId === sellerId
      ? factoryNameDraft.value
      : defaultFactoryName;
  const primaryHub =
    primaryHubDraft && primaryHubDraft.sellerId === sellerId
      ? primaryHubDraft.value
      : defaultPrimaryHub;
  const serviceableHubs =
    serviceableHubsDraft && serviceableHubsDraft.sellerId === sellerId
      ? serviceableHubsDraft.value
      : defaultServiceableHubs;

  const [productSlug, setProductSlug] = useState<ProductSlug>("pp-granules");
  const [unit, setUnit] = useState<UnitOption>("kg");
  const [selectedSpecs, setSelectedSpecs] = useState<string[]>(["food-grade", "virgin"]);
  const [unitPrice, setUnitPrice] = useState("114");
  const [moq, setMoq] = useState("250");
  const [capacity, setCapacity] = useState("8000");
  const [leadTimeDays, setLeadTimeDays] = useState("2");
  const [publishAvailability, setPublishAvailability] =
    useState<PublishAvailability>("available");
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishedListing, setPublishedListing] = useState<SellerListing | null>(null);
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>("all");
  const [patchingIds, setPatchingIds] = useState<Record<string, boolean>>({});
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(
    async (supplierIdOverride?: string, isManualRefresh = false) => {
      if (!sellerId) return;
      const targetSupplier =
        supplierIdOverride !== undefined ? supplierIdOverride : supplierFilter;
      if (isManualRefresh) {
        setRefreshing(true);
      }
      setGlobalError(null);

      try {
        const dealsQuery = targetSupplier
          ? `/api/v1/marketplace/deals?role=seller&supplier_id=${encodeURIComponent(targetSupplier)}`
          : "/api/v1/marketplace/deals?role=seller";

        const [listingsRes, dealsRes] = await Promise.all([
          sellerFetch<SellerListingsResponse>("/api/v1/marketplace/seller/listings"),
          sellerFetch<DealsListResponse>(dealsQuery),
        ]);

        setListings(listingsRes.listings);
        setDeals(dealsRes.deals);
        setSummary(dealsRes.summary ?? listingsRes.summary);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Unable to load Seller Hub data from FastAPI backend.";
        setGlobalError(msg);
        if (/unauthorized|expired/i.test(msg)) {
          setAuthError(msg);
        }
      } finally {
        setLoadedForSellerId(sellerId);
        setRefreshing(false);
      }
    },
    [sellerId, supplierFilter]
  );

  // Public summary fetch ONLY when unauthenticated — NEVER fires /deals?role=seller without Bearer token!
  useEffect(() => {
    if (sellerId) return;
    let cancelled = false;
    apiFetch<MarketplaceSummary>("/api/v1/marketplace/summary")
      .then((snap) => {
        if (cancelled) return;
        setPublicSummary(snap);
      })
      .catch(() => {
        // Non-blocking: gate stays fully usable even if public telemetry summary is temporarily unreachable
      })
      .finally(() => {
        if (!cancelled) {
          setPublicSummaryLoaded(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sellerId]);

  // Authenticated Seller workspace sync ONLY when signed in
  useEffect(() => {
    if (!sellerId) return;
    let cancelled = false;
    Promise.all([
      sellerFetch<SellerListingsResponse>("/api/v1/marketplace/seller/listings"),
      sellerFetch<DealsListResponse>("/api/v1/marketplace/deals?role=seller"),
    ])
      .then(([listingsRes, dealsRes]) => {
        if (cancelled) return;
        setListings(listingsRes.listings);
        setDeals(dealsRes.deals);
        setSummary(dealsRes.summary ?? listingsRes.summary);
        setGlobalError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg =
          err instanceof Error
            ? err.message
            : "Unable to load Seller Hub data from FastAPI backend.";
        setGlobalError(msg);
        if (/unauthorized|expired/i.test(msg)) {
          setAuthError(msg);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadedForSellerId(sellerId);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sellerId]);

  async function handleDemoSellerLogin() {
    setAuthBusy("demo");
    setAuthError(null);
    setGlobalError(null);
    try {
      await loginSeller({ demo: true });
      setSupplierFilter("");
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "Unable to enter Verified Demo Factory."
      );
    } finally {
      setAuthBusy(null);
    }
  }

  async function handleSellerSignIn(e: FormEvent) {
    e.preventDefault();
    setAuthBusy("signin");
    setAuthError(null);
    setGlobalError(null);
    try {
      await loginSeller({ email: loginEmail, password: loginPassword });
      setLoginPassword("");
      setSupplierFilter("");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Seller sign-in failed.");
    } finally {
      setAuthBusy(null);
    }
  }

  async function handleSellerRegister(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const cleanedGstin = regGstin.trim().toUpperCase();
    if (!GSTIN_PATTERN.test(cleanedGstin)) {
      setAuthError(
        "Enter a valid 15-character Indian GSTIN (format example: 07AABCO1234F1Z5)."
      );
      return;
    }
    if (regPassword.length < 8) {
      setAuthError("Password must be at least 8 characters for PBKDF2 protection.");
      return;
    }

    setAuthBusy("register");
    setGlobalError(null);
    try {
      await registerSeller({
        factory_name: regFactoryName,
        gstin: cleanedGstin,
        hub_city: regHubCity,
        email: regEmail,
        password: regPassword,
      });
      setRegPassword("");
      setSupplierFilter("");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Factory registration failed.");
    } finally {
      setAuthBusy(null);
    }
  }

  function handleSignOutSeller() {
    clearSellerSession();
    setDeals([]);
    setListings([]);
    setSummary(null);
    setLoadedForSellerId(null);
    setSupplierFilter("");
    setGlobalError(null);
    setAuthError(null);
  }

  async function handleSupplierFilterChange(nextSupplierId: string) {
    setSupplierFilter(nextSupplierId);
    await loadWorkspaceData(nextSupplierId, true);
  }

  function getQuoteDraft(deal: MarketplaceDeal): QuoteDraft {
    const existing = quoteDrafts[deal.deal_id];
    if (existing) return existing;
    return {
      unitPrice: String(deal.quoted_unit_price ?? deal.list_unit_price),
      leadTimeDays: String(deal.quoted_lead_time_days ?? 2),
      stockConfirmed: deal.status === "quoted" ? deal.stock_confirmed : true,
      note: "",
    };
  }

  function updateQuoteDraft(deal: MarketplaceDeal, patch: Partial<QuoteDraft>) {
    setQuoteDrafts((prev) => ({
      ...prev,
      [deal.deal_id]: {
        ...getQuoteDraft(deal),
        ...patch,
      },
    }));
  }

  function mergeUpdatedDeal(updated: MarketplaceDeal) {
    setDeals((prev) => prev.map((d) => (d.deal_id === updated.deal_id ? updated : d)));
  }

  async function handleSubmitQuote(e: FormEvent, deal: MarketplaceDeal) {
    e.preventDefault();
    const draft = getQuoteDraft(deal);
    const parsedPrice = Number(draft.unitPrice);
    const parsedLead = Number.parseInt(draft.leadTimeDays, 10);

    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setDealErrors((prev) => ({
        ...prev,
        [deal.deal_id]: "Enter a valid positive INR unit price before submitting.",
      }));
      return;
    }
    if (!Number.isFinite(parsedLead) || parsedLead < 1 || parsedLead > 60) {
      setDealErrors((prev) => ({
        ...prev,
        [deal.deal_id]: "Lead time must be between 1 and 60 days.",
      }));
      return;
    }

    setBusyDeals((prev) => ({ ...prev, [deal.deal_id]: "quote" }));
    setDealErrors((prev) => {
      const next = { ...prev };
      delete next[deal.deal_id];
      return next;
    });
    setDealSuccessNote((prev) => {
      const next = { ...prev };
      delete next[deal.deal_id];
      return next;
    });

    try {
      const res = await sellerFetch<QuoteSubmitResponse>(
        `/api/v1/marketplace/deals/${encodeURIComponent(deal.deal_id)}/quote`,
        {
          method: "POST",
          body: JSON.stringify({
            quoted_unit_price: parsedPrice,
            lead_time_days: parsedLead,
            stock_confirmed: draft.stockConfirmed,
            note: draft.note.trim() || null,
          }),
        }
      );

      mergeUpdatedDeal(res.deal);
      setQuoteDrafts((prev) => ({
        ...prev,
        [deal.deal_id]: {
          unitPrice: String(res.deal.quoted_unit_price ?? parsedPrice),
          leadTimeDays: String(res.deal.quoted_lead_time_days ?? parsedLead),
          stockConfirmed: res.deal.stock_confirmed,
          note: "",
        },
      }));

      if (res.leakage_shield_triggered) {
        setLeakageAlerts((prev) => ({
          ...prev,
          [deal.deal_id]: {
            reasons: res.leakage_reasons,
            source: "quote",
          },
        }));
      } else {
        setLeakageAlerts((prev) => {
          const next = { ...prev };
          delete next[deal.deal_id];
          return next;
        });
      }

      setDealSuccessNote((prev) => ({
        ...prev,
        [deal.deal_id]: `Binding quote logged at ${formatInrExact(parsedPrice)}/${deal.unit}. Awaiting buyer Escrow Lock.`,
      }));

      void loadWorkspaceData(supplierFilter, false);
    } catch (err) {
      setDealErrors((prev) => ({
        ...prev,
        [deal.deal_id]:
          err instanceof Error ? err.message : "Failed to submit binding quote.",
      }));
    } finally {
      setBusyDeals((prev) => {
        const next = { ...prev };
        delete next[deal.deal_id];
        return next;
      });
    }
  }

  async function handleSendSellerMessage(e: FormEvent, deal: MarketplaceDeal) {
    e.preventDefault();
    if (deal.status === "cancelled" || deal.status === "delivered") return;
    const text = (replyDrafts[deal.deal_id] ?? "").trim();
    if (!text) return;

    setBusyDeals((prev) => ({ ...prev, [deal.deal_id]: "message" }));
    setDealErrors((prev) => {
      const next = { ...prev };
      delete next[deal.deal_id];
      return next;
    });

    try {
      const res = await sellerFetch<MessageSendResponse>(
        `/api/v1/marketplace/deals/${encodeURIComponent(deal.deal_id)}/messages`,
        {
          method: "POST",
          body: JSON.stringify({
            sender_role: "seller",
            text,
          }),
        }
      );

      mergeUpdatedDeal(res.deal);
      setReplyDrafts((prev) => ({ ...prev, [deal.deal_id]: "" }));

      if (res.leakage_shield_triggered) {
        setLeakageAlerts((prev) => ({
          ...prev,
          [deal.deal_id]: {
            reasons: res.leakage_reasons,
            source: "message",
          },
        }));
      }

      void loadWorkspaceData(supplierFilter, false);
    } catch (err) {
      setDealErrors((prev) => ({
        ...prev,
        [deal.deal_id]:
          err instanceof Error ? err.message : "Failed to send negotiation reply.",
      }));
    } finally {
      setBusyDeals((prev) => {
        const next = { ...prev };
        delete next[deal.deal_id];
        return next;
      });
    }
  }

  async function handleFulfilAction(
    deal: MarketplaceDeal,
    action: "dispatch_pickup"
  ) {
    setBusyDeals((prev) => ({ ...prev, [deal.deal_id]: action }));
    setDealErrors((prev) => {
      const next = { ...prev };
      delete next[deal.deal_id];
      return next;
    });

    try {
      const res = await sellerFetch<FulfilActionResponse>(
        `/api/v1/marketplace/deals/${encodeURIComponent(deal.deal_id)}/fulfil`,
        {
          method: "POST",
          body: JSON.stringify({ action }),
        }
      );

      mergeUpdatedDeal(res.deal);
      setDealSuccessNote((prev) => ({
        ...prev,
        [deal.deal_id]: `Dock readiness confirmed. Gate Pass ${res.deal.gate_pass_code ?? deal.gate_pass_code ?? ""} queued for NCR fleet pickup.`,
      }));
      void loadWorkspaceData(supplierFilter, false);
    } catch (err) {
      setDealErrors((prev) => ({
        ...prev,
        [deal.deal_id]:
          err instanceof Error ? err.message : "Unable to advance fulfilment state.",
      }));
    } finally {
      setBusyDeals((prev) => {
        const next = { ...prev };
        delete next[deal.deal_id];
        return next;
      });
    }
  }

  function handleOpenCorridorDispatch(deal: MarketplaceDeal) {
    const city = deal.city || "Delhi";
    const { zoneId, scenarioId } = mapCityToNcrZone(city);
    saveProcurementHandoff({
      supplierId: deal.supplier_id,
      supplierName: deal.supplier_real_name || deal.supplier_masked_name,
      productName: deal.product_name,
      quantity: deal.quantity,
      unit: deal.unit,
      city,
      zoneId: deal.zone_id || zoneId,
      recommendedScenario: scenarioId,
      createdAt: new Date().toISOString(),
    });
    router.push("/dispatch");
  }

  function handleCategoryChange(nextSlug: ProductSlug) {
    setProductSlug(nextSlug);
    const preset = PRODUCT_CATEGORIES.find((c) => c.slug === nextSlug);
    if (!preset) return;
    setUnit(preset.defaultUnit);
    setUnitPrice(preset.defaultPrice);
    setMoq(preset.defaultMoq);
    setCapacity(preset.defaultCapacity);
    setSelectedSpecs(preset.recommendedSpecs);
  }

  function toggleSpec(spec: string) {
    setSelectedSpecs((prev) => {
      if (prev.includes(spec)) {
        return prev.filter((item) => item !== spec);
      }
      if (prev.length >= 12) {
        return prev;
      }
      return [...prev, spec];
    });
  }

  function handlePrimaryHubChange(hub: string) {
    if (!sellerId) return;
    setPrimaryHubDraft({ sellerId, value: hub });
    const nextHubs = serviceableHubs.includes(hub)
      ? serviceableHubs
      : [hub, ...serviceableHubs];
    setServiceableHubsDraft({ sellerId, value: nextHubs });
  }

  function toggleServiceableHub(hub: string) {
    if (!sellerId || hub === primaryHub) return;
    const nextHubs = serviceableHubs.includes(hub)
      ? serviceableHubs.filter((h) => h !== hub)
      : [...serviceableHubs, hub];
    setServiceableHubsDraft({ sellerId, value: nextHubs });
  }

  async function handlePublishListing(e: FormEvent) {
    e.preventDefault();
    setPublishError(null);
    setPublishedListing(null);

    const trimmedName = factoryName.trim();
    const parsedPrice = Number(unitPrice);
    const parsedMoq = Number(moq);
    const parsedCapacity = Number(capacity);
    const parsedLead = Number.parseInt(leadTimeDays, 10);

    if (trimmedName.length < 2) {
      setPublishError("Factory or supplier name must be at least 2 characters.");
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setPublishError("Enter a valid unit price greater than ₹0.");
      return;
    }
    if (!Number.isFinite(parsedMoq) || parsedMoq <= 0) {
      setPublishError("Minimum order quantity (MOQ) must be greater than 0.");
      return;
    }
    if (!Number.isFinite(parsedCapacity) || parsedCapacity < parsedMoq) {
      setPublishError("Available capacity must be greater than or equal to MOQ.");
      return;
    }
    if (!Number.isFinite(parsedLead) || parsedLead < 1 || parsedLead > 60) {
      setPublishError("Lead time must be between 1 and 60 days.");
      return;
    }

    setPublishing(true);
    try {
      const hubsToSave = serviceableHubs.includes(primaryHub)
        ? serviceableHubs
        : [primaryHub, ...serviceableHubs];

      const res = await sellerFetch<ListingUpsertResponse>(
        "/api/v1/marketplace/seller/listings",
        {
          method: "POST",
          body: JSON.stringify({
            name: trimmedName,
            owner_email: seller?.email ?? null,
            product: productSlug,
            specs: selectedSpecs,
            moq: parsedMoq,
            capacity: parsedCapacity,
            availability: publishAvailability,
            unit_price: parsedPrice,
            unit,
            city: primaryHub,
            serviceable: hubsToSave,
            lead_time_days: parsedLead,
          }),
        }
      );

      recordLocalOwnedSku(res.listing.id);
      setPublishedListing(res.listing);
      setListings((prev) => {
        const without = prev.filter((item) => item.id !== res.listing.id);
        return [res.listing, ...without];
      });
      void loadWorkspaceData(supplierFilter, false);
    } catch (err) {
      setPublishError(
        err instanceof Error ? err.message : "Failed to publish live industrial SKU."
      );
    } finally {
      setPublishing(false);
    }
  }

  async function handleAvailabilityChange(
    listingId: string,
    nextAvailability: AvailabilityStatus
  ) {
    setCatalogError(null);
    setPatchingIds((prev) => ({ ...prev, [listingId]: true }));

    try {
      const res = await sellerFetch<AvailabilityPatchResponse>(
        `/api/v1/marketplace/seller/listings/${encodeURIComponent(listingId)}/availability`,
        {
          method: "PATCH",
          body: JSON.stringify({ availability: nextAvailability }),
        }
      );

      setListings((prev) =>
        prev.map((item) => (item.id === listingId ? res.listing : item))
      );
      void loadWorkspaceData(supplierFilter, false);
    } catch (err) {
      setCatalogError(
        err instanceof Error
          ? err.message
          : `Failed to update stock status for ${listingId}.`
      );
    } finally {
      setPatchingIds((prev) => {
        const next = { ...prev };
        delete next[listingId];
        return next;
      });
    }
  }

  const filteredDeals = useMemo(() => {
    return deals.filter((deal) => {
      if (dealStatusFilter === "action_needed") {
        return deal.status === "rfq_sent";
      }
      if (dealStatusFilter === "quoted") {
        return deal.status === "quoted";
      }
      if (dealStatusFilter === "escrow_pipeline") {
        return (
          deal.status === "escrow_locked" ||
          deal.status === "pickup_dispatched" ||
          deal.status === "delivered"
        );
      }
      return true;
    });
  }, [deals, dealStatusFilter]);

  const filteredListings = useMemo(() => {
    return listings.filter((item) => {
      if (catalogFilter === "live") return Boolean(item.is_live_seller);
      if (catalogFilter === "ready") return item.availability === "available";
      return true;
    });
  }, [listings, catalogFilter]);

  const dealCounts = useMemo(() => {
    let awaiting = 0;
    let quoted = 0;
    let escrow = 0;
    for (const d of deals) {
      if (d.status === "rfq_sent") awaiting += 1;
      else if (d.status === "quoted") quoted += 1;
      else if (
        d.status === "escrow_locked" ||
        d.status === "pickup_dispatched" ||
        d.status === "delivered"
      ) {
        escrow += 1;
      }
    }
    return { all: deals.length, awaiting, quoted, escrow };
  }, [deals]);

  const currentProductPreset = useMemo(
    () =>
      PRODUCT_CATEGORIES.find((item) => item.slug === productSlug) ??
      PRODUCT_CATEGORIES[0],
    [productSlug]
  );

  function handleTabListKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const currentIdx = WORKBENCH_TABS.indexOf(activeTab);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setActiveTab(WORKBENCH_TABS[(currentIdx + 1) % WORKBENCH_TABS.length]);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setActiveTab(
        WORKBENCH_TABS[(currentIdx - 1 + WORKBENCH_TABS.length) % WORKBENCH_TABS.length]
      );
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveTab(WORKBENCH_TABS[0]);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveTab(WORKBENCH_TABS[WORKBENCH_TABS.length - 1]);
    }
  }

  const tabMotionProps = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -6 },
        transition: { duration: 0.22, ease: EASE_OUT },
      };

  const regGstinValid = GSTIN_PATTERN.test(regGstin.trim().toUpperCase());

  if (!seller) {
    return (
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.36, ease: EASE_OUT }}
        className="mx-auto max-w-6xl py-4"
      >
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          {/* Left Column: Seller Hub Capabilities & Live Public Marketplace Summary */}
          <div className="space-y-6 lg:col-span-6">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2.5 py-1 font-mono text-[11px] font-medium text-[#4A4945]">
                <span className="h-2 w-2 rounded-full bg-[#E0441A]" aria-hidden="true" />
                <span>Delhi NCR Verified Factory Gate</span>
              </div>
              <h1 className="font-display text-3xl font-bold leading-tight text-[#141413] text-balance sm:text-4xl">
                Seller Factory Hub &amp; Quote Desk Access
              </h1>
              <p className="text-sm leading-relaxed text-[#4A4945]">
                Authenticate your GSTIN-verified Delhi NCR manufacturing unit to publish live
                industrial SKUs, quote masked buyer RFQs, and release Escrow-protected fleet
                dispatches.
              </p>
            </div>

            {/* Seller Hub Capabilities Ledger */}
            <div className="mf-panel divide-y divide-[#CFCAC0] overflow-hidden">
              {SELLER_GATE_CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <div key={cap.title} className="flex items-start gap-3.5 px-4 py-3.5">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] text-[#E0441A]">
                      <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display text-sm font-semibold text-[#141413]">
                        {cap.title}
                      </h2>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#4A4945]">
                        {cap.detail}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live Public Marketplace Telemetry (Zero PII) */}
            <section
              aria-label="Live public marketplace telemetry"
              className="overflow-hidden rounded-[6px] border border-[#CFCAC0] bg-[#F5F3EE]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CFCAC0] bg-[#EBE8E1]/70 px-4 py-2.5">
                <div className="inline-flex items-center gap-2 font-mono text-[11px] font-medium text-[#141413]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#166534]" aria-hidden="true" />
                  <span>Live Delhi NCR Marketplace Counts</span>
                </div>
                <span className="font-mono text-[10px] text-[#74716B]">
                  GET /api/v1/marketplace/summary · Zero PII
                </span>
              </div>

              <div className="grid grid-cols-2 divide-x divide-y divide-[#CFCAC0] sm:grid-cols-4 sm:divide-y-0">
                <div className="p-3.5">
                  <div className="font-mono text-[10px] text-[#74716B]">Active NCR SKUs</div>
                  <div className="mt-1 font-display text-2xl font-semibold text-[#141413] tabular-nums">
                    {!publicSummaryLoaded
                      ? "…"
                      : (publicSummary?.total_listings ?? 0).toLocaleString("en-IN")}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#166534] tabular-nums">
                    {!publicSummaryLoaded
                      ? "Syncing"
                      : `${(publicSummary?.live_seller_listings ?? 0).toLocaleString("en-IN")} live`}
                  </div>
                </div>

                <div className="p-3.5">
                  <div className="font-mono text-[10px] text-[#74716B]">Open RFQs</div>
                  <div className="mt-1 font-display text-2xl font-semibold text-[#E0441A] tabular-nums">
                    {!publicSummaryLoaded
                      ? "…"
                      : (publicSummary?.awaiting_seller_quote ?? 0).toLocaleString("en-IN")}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#4A4945] tabular-nums">
                    {!publicSummaryLoaded
                      ? "Syncing"
                      : `${(publicSummary?.total_deals ?? 0).toLocaleString("en-IN")} total rooms`}
                  </div>
                </div>

                <div className="p-3.5">
                  <div className="font-mono text-[10px] text-[#74716B]">Escrow GMV</div>
                  <div className="mt-1 font-display text-2xl font-semibold text-[#141413] tabular-nums">
                    {!publicSummaryLoaded
                      ? "…"
                      : formatInr(publicSummary?.escrow_gmv_inr ?? 0)}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#166534] tabular-nums">
                    {!publicSummaryLoaded
                      ? "Syncing"
                      : `${(publicSummary?.escrow_protected_orders ?? 0).toLocaleString("en-IN")} protected`}
                  </div>
                </div>

                <div className="p-3.5">
                  <div className="font-mono text-[10px] text-[#74716B]">Leaks Blocked</div>
                  <div className="mt-1 font-display text-2xl font-semibold text-[#141413] tabular-nums">
                    {!publicSummaryLoaded
                      ? "…"
                      : (publicSummary?.leakage_attempts_blocked ?? 0).toLocaleString("en-IN")}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#4A4945] tabular-nums">
                    {!publicSummaryLoaded
                      ? "Syncing"
                      : `${(publicSummary?.registered_seller_accounts ?? 1).toLocaleString("en-IN")} factories`}
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Right Column: 1-Click Demo Factory + Sign In / Register Card */}
          <div className="lg:col-span-6">
            <div className="mf-panel overflow-hidden">
              {/* Prominent 1-Click Verified Demo Factory Entry */}
              <div className="space-y-3 border-b border-[#CFCAC0] bg-[#141413] p-6 text-[#F5F3EE]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 font-mono text-[11px] font-medium text-[#E0441A]">
                    <KeyRound size={14} strokeWidth={1.75} aria-hidden="true" />
                    <span>1-Click Verified Demo Factory</span>
                  </div>
                  <span className="rounded-[3px] border border-white/15 bg-white/10 px-2 py-0.5 font-mono text-[10px] text-[#CFCAC0]">
                    Instant Sandbox Token
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-[#CFCAC0]">
                  Sign straight into the Okhla &amp; Noida consortium sandbox to quote incoming
                  RFQs, test anti-leakage redaction, and publish live NCR stock.
                </p>

                <InspectorTooltip
                  title="Enter as Verified Demo Factory"
                  description="Authenticates immediately as the pre-verified Okhla & Noida Demo Consortium via POST /api/v1/marketplace/seller/login with a signed 12-hour HMAC-SHA256 Bearer token."
                  meta="POST /api/v1/marketplace/seller/login · demo: true"
                  className="flex w-full"
                >
                  <button
                    type="button"
                    disabled={authBusy !== null}
                    onClick={() => void handleDemoSellerLogin()}
                    className="mf-btn-accent inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5F3EE]/60 disabled:opacity-60"
                  >
                    {authBusy === "demo" ? (
                      <>
                        <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />
                        <span>Issuing Signed Factory Token…</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck size={15} strokeWidth={1.75} aria-hidden="true" />
                        <span>Enter as Verified Demo Factory (Okhla &amp; Noida Consortium)</span>
                      </>
                    )}
                  </button>
                </InspectorTooltip>

                <div
                  translate="no"
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-white/12 pt-2.5 font-mono text-[10.5px] text-[#A9A396]"
                >
                  <span>seller@ncr-demo.marketflow.in</span>
                  <span>GSTIN 07AABCM2026F1Z5</span>
                </div>
              </div>

              {/* Factory Sign In / Register Tabs & Forms */}
              <div className="space-y-5 p-6">
                <div
                  role="tablist"
                  aria-label="Seller authentication mode"
                  className="relative grid grid-cols-2 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] p-1 text-xs"
                >
                  {(
                    [
                      {
                        id: "signin",
                        label: "Seller Sign In",
                        tipTitle: "Sign In with Factory Account",
                        tipDesc:
                          "Verify your registered NCR factory email and PBKDF2 password to mint a signed 12-hour Seller Bearer token.",
                        tipMeta: "POST /api/v1/marketplace/seller/login",
                      },
                      {
                        id: "register",
                        label: "Register New NCR Factory",
                        tipTitle: "Onboard New Delhi NCR Factory",
                        tipDesc:
                          "Register a new manufacturing unit with 15-character Indian GSTIN validation and NCR corridor hub assignment.",
                        tipMeta: "POST /api/v1/marketplace/seller/register",
                      },
                    ] as const
                  ).map((tab) => {
                    const active = authTab === tab.id;
                    return (
                      <InspectorTooltip
                        key={tab.id}
                        title={tab.tipTitle}
                        description={tab.tipDesc}
                        meta={tab.tipMeta}
                        className="flex w-full"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => {
                            setAuthTab(tab.id);
                            setAuthError(null);
                          }}
                          className={`relative w-full rounded-[3px] py-2 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 ${
                            active ? "text-[#F5F3EE]" : "text-[#4A4945] hover:text-[#141413]"
                          }`}
                        >
                          {active ? (
                            <motion.span
                              layoutId="seller-gate-mode-pill"
                              transition={
                                prefersReducedMotion
                                  ? { duration: 0 }
                                  : { type: "spring", stiffness: 420, damping: 32 }
                              }
                              className="absolute inset-0 rounded-[3px] bg-[#141413]"
                            />
                          ) : null}
                          <span className="relative z-10">{tab.label}</span>
                        </button>
                      </InspectorTooltip>
                    );
                  })}
                </div>

                {authError ? (
                  <div
                    role="alert"
                    aria-live="polite"
                    className="flex items-start gap-2 rounded-[4px] border border-[#B91C1C]/30 bg-[#B91C1C]/10 p-3 text-xs font-medium text-[#B91C1C]"
                  >
                    <AlertCircle size={15} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{authError}</span>
                  </div>
                ) : null}

                {authTab === "signin" ? (
                  <form onSubmit={(e) => void handleSellerSignIn(e)} className="space-y-4 text-xs">
                    <div>
                      <label htmlFor="seller-login-email" className="font-medium text-[#4A4945]">
                        Factory Work Email
                      </label>
                      <input
                        id="seller-login-email"
                        name="seller_email"
                        type="email"
                        required
                        autoComplete="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="ops@ncrfactory.in"
                        className="mf-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
                      />
                    </div>

                    <div>
                      <label htmlFor="seller-login-password" className="font-medium text-[#4A4945]">
                        Password
                      </label>
                      <div className="relative mt-1.5">
                        <input
                          id="seller-login-password"
                          name="seller_password"
                          type={showLoginPassword ? "text" : "password"}
                          required
                          autoComplete="current-password"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="••••••••"
                          className="mf-input w-full py-2.5 pl-3.5 pr-10 text-sm"
                        />
                        <InspectorTooltip
                          title={showLoginPassword ? "Hide Password" : "Show Password"}
                          description="Toggle plain-text visibility for the seller password input."
                          meta="Field Visibility"
                          className="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2"
                        >
                          <button
                            type="button"
                            onClick={() => setShowLoginPassword((prev) => !prev)}
                            aria-label={showLoginPassword ? "Hide password" : "Show password"}
                            className="rounded-[4px] p-1 text-[#74716B] transition-colors hover:text-[#141413] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                          >
                            {showLoginPassword ? (
                              <EyeOff size={16} strokeWidth={1.75} aria-hidden="true" />
                            ) : (
                              <Eye size={16} strokeWidth={1.75} aria-hidden="true" />
                            )}
                          </button>
                        </InspectorTooltip>
                      </div>
                    </div>

                    <InspectorTooltip
                      title="Sign In to Seller Hub"
                      description="Validates PBKDF2 credentials against the registered factory ledger and issues a 12-hour HMAC-SHA256 Bearer token."
                      meta="POST /api/v1/marketplace/seller/login"
                      className="flex w-full"
                    >
                      <button
                        type="submit"
                        disabled={authBusy !== null}
                        className="mf-btn-primary inline-flex w-full items-center justify-center gap-2 py-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/50 disabled:opacity-60"
                      >
                        {authBusy === "signin" ? (
                          <>
                            <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />
                            <span>Verifying Factory Credentials…</span>
                          </>
                        ) : (
                          <>
                            <Lock size={14} strokeWidth={1.75} aria-hidden="true" />
                            <span>Sign In to Seller Hub</span>
                          </>
                        )}
                      </button>
                    </InspectorTooltip>
                  </form>
                ) : (
                  <form onSubmit={(e) => void handleSellerRegister(e)} className="space-y-4 text-xs">
                    <div>
                      <label htmlFor="seller-reg-factory" className="font-medium text-[#4A4945]">
                        Factory / Manufacturing Unit Name
                      </label>
                      <input
                        id="seller-reg-factory"
                        name="factory_name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={120}
                        autoComplete="organization"
                        value={regFactoryName}
                        onChange={(e) => setRegFactoryName(e.target.value)}
                        placeholder="e.g. Okhla Precision Polymers Pvt Ltd"
                        className="mf-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <label htmlFor="seller-reg-gstin" className="font-medium text-[#4A4945]">
                            15-Char Indian GSTIN
                          </label>
                          <span
                            className={`font-mono text-[10.5px] tabular-nums ${
                              regGstinValid ? "text-[#166534]" : "text-[#74716B]"
                            }`}
                          >
                            {regGstin.length}/15
                          </span>
                        </div>
                        <input
                          id="seller-reg-gstin"
                          name="gstin"
                          type="text"
                          required
                          minLength={15}
                          maxLength={15}
                          autoComplete="off"
                          value={regGstin}
                          onChange={(e) =>
                            setRegGstin(
                              e.target.value
                                .toUpperCase()
                                .replace(/[^0-9A-Z]/g, "")
                                .slice(0, 15)
                            )
                          }
                          placeholder="07AABCO1234F1Z5"
                          className="mf-input mt-1.5 w-full px-3.5 py-2.5 font-mono text-sm uppercase tracking-wide"
                        />
                      </div>

                      <div>
                        <label htmlFor="seller-reg-hub" className="font-medium text-[#4A4945]">
                          Primary Delhi NCR Hub
                        </label>
                        <select
                          id="seller-reg-hub"
                          name="hub_city"
                          value={regHubCity}
                          onChange={(e) => setRegHubCity(e.target.value)}
                          className="mf-input mt-1.5 w-full px-3 py-2.5 text-sm"
                        >
                          {NCR_HUBS.map((hub) => (
                            <option key={hub} value={hub}>
                              {hub} ({mapCityToNcrZone(hub).zoneId})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="seller-reg-email" className="font-medium text-[#4A4945]">
                        Factory Work Email
                      </label>
                      <input
                        id="seller-reg-email"
                        name="reg_email"
                        type="email"
                        required
                        autoComplete="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="dispatch@yourfactory.in"
                        className="mf-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
                      />
                    </div>

                    <div>
                      <label htmlFor="seller-reg-password" className="font-medium text-[#4A4945]">
                        Password (min 8 characters)
                      </label>
                      <div className="relative mt-1.5">
                        <input
                          id="seller-reg-password"
                          name="reg_password"
                          type={showRegPassword ? "text" : "password"}
                          required
                          minLength={8}
                          maxLength={128}
                          autoComplete="new-password"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder="Minimum 8 characters"
                          className="mf-input w-full py-2.5 pl-3.5 pr-10 text-sm"
                        />
                        <InspectorTooltip
                          title={showRegPassword ? "Hide Password" : "Show Password"}
                          description="Toggle plain-text visibility while setting your factory account password."
                          meta="Field Visibility"
                          className="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2"
                        >
                          <button
                            type="button"
                            onClick={() => setShowRegPassword((prev) => !prev)}
                            aria-label={showRegPassword ? "Hide password" : "Show password"}
                            className="rounded-[4px] p-1 text-[#74716B] transition-colors hover:text-[#141413] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                          >
                            {showRegPassword ? (
                              <EyeOff size={16} strokeWidth={1.75} aria-hidden="true" />
                            ) : (
                              <Eye size={16} strokeWidth={1.75} aria-hidden="true" />
                            )}
                          </button>
                        </InspectorTooltip>
                      </div>
                    </div>

                    <InspectorTooltip
                      title="Register New NCR Factory"
                      description="Creates a PBKDF2-secured factory profile with GSTIN validation, persists to Supabase / local store, and unlocks Seller Hub immediately."
                      meta="POST /api/v1/marketplace/seller/register"
                      className="flex w-full"
                    >
                      <button
                        type="submit"
                        disabled={authBusy !== null}
                        className="mf-btn-primary inline-flex w-full items-center justify-center gap-2 py-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/50 disabled:opacity-60"
                      >
                        {authBusy === "register" ? (
                          <>
                            <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />
                            <span>Verifying GSTIN &amp; Creating Account…</span>
                          </>
                        ) : (
                          <>
                            <UserPlus size={14} strokeWidth={1.75} aria-hidden="true" />
                            <span>Register Factory &amp; Open Seller Hub</span>
                          </>
                        )}
                      </button>
                    </InspectorTooltip>
                  </form>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#CFCAC0] pt-4 text-xs text-[#74716B]">
                  <InspectorTooltip
                    title="Open Unified 3-Role Access Portal"
                    description="Switch between Buyer Account, Seller Factory Account, and Owner Admin access in one portal."
                    meta="Route · /auth"
                  >
                    <Link
                      href="/auth"
                      className="font-medium text-[#4A4945] transition-colors hover:text-[#141413]"
                    >
                      Buyer &amp; Multi-Role Portal →
                    </Link>
                  </InspectorTooltip>

                  <InspectorTooltip
                    title="Switch to Buyer RFQ Matcher"
                    description="Test Module 1 on the buyer side without signing in as a factory."
                    meta="Route · /procurement"
                  >
                    <Link
                      href="/procurement"
                      className="font-semibold text-[#E0441A] transition-colors hover:text-[#C53611]"
                    >
                      Test Buyer Side →
                    </Link>
                  </InspectorTooltip>
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Top Editorial Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#CFCAC0] pb-5">
        <div className="max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#74716B]">
            <span className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#141413]/20 bg-[#F5F3EE] px-2 py-0.5 font-medium text-[#141413]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#E0441A]" aria-hidden="true" />
              Two-Sided NCR Marketplace
            </span>
            <span aria-hidden="true">·</span>
            <span>Masked Quote Desk &amp; Escrow Dispatch</span>
          </div>
          <h1 className="mt-2 font-display text-3xl font-bold text-[#141413] text-balance sm:text-4xl">
            Delhi NCR Seller Hub &amp; Quote Desk
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#4A4945]">
            List live industrial stock, quote incoming masked buyer RFQs on-platform, lock
            Escrow-protected orders, and hand off directly to Delhi NCR fleet dispatch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <InspectorTooltip
            title="Refresh Live Seller State"
            description="Re-sync active Delhi NCR listings, incoming buyer RFQs, escrow totals, and anti-leakage counters directly from the FastAPI backend using your Bearer token."
            meta="GET /api/v1/marketplace/deals?role=seller · Bearer"
            preferredSide="bottom"
          >
            <button
              type="button"
              onClick={() => void loadWorkspaceData(supplierFilter, true)}
              disabled={refreshing}
              className="mf-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 disabled:opacity-60"
            >
              <RefreshCw
                size={14}
                strokeWidth={1.75}
                className={refreshing ? "motion-safe:animate-spin" : ""}
                aria-hidden="true"
              />
              <span>{refreshing ? "Syncing…" : "Sync Desk"}</span>
            </button>
          </InspectorTooltip>

          <InspectorTooltip
            title="Switch to Buyer RFQ Matcher"
            description="Open Module 1 on the buyer side to search your live-published SKUs, submit masked RFQs, and lock Escrow on quotes you send here."
            meta="Route: /procurement · Buyer Flow"
            preferredSide="bottom"
          >
            <Link
              href="/procurement"
              className="mf-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/50"
            >
              <span>Test Buyer Side</span>
              <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </InspectorTooltip>
        </div>
      </header>

      {/* Verified Seller Identity Banner */}
      <section
        aria-label="Authenticated seller factory identity"
        className={`flex flex-wrap items-center justify-between gap-4 rounded-[6px] border border-[#CFCAC0] border-l-[3px] bg-[#F5F3EE] px-4 py-3.5 ${
          seller.is_demo_account ? "border-l-[#E0441A]" : "border-l-[#166534]"
        }`}
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
                seller.is_demo_account
                  ? "border-[#E0441A]/35 bg-[#E0441A]/10 text-[#C53611]"
                  : "border-[#166534]/35 bg-[#166534]/10 text-[#166534]"
              }`}
            >
              <BadgeCheck size={12} strokeWidth={1.75} aria-hidden="true" />
              {seller.is_demo_account ? "DEMO CONSORTIUM" : "VERIFIED FACTORY"}
            </span>
            <span className="font-display text-sm font-semibold text-[#141413] sm:text-base">
              {seller.factory_name}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#4A4945]">
            <span
              translate="no"
              className="rounded-[3px] border border-[#CFCAC0] bg-[#EBE8E1] px-2 py-0.5 text-[#141413]"
            >
              GSTIN: {seller.gstin}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin size={12} strokeWidth={1.75} className="text-[#74716B]" aria-hidden="true" />
              <span>
                Hub: <strong className="font-semibold text-[#141413]">{seller.hub_city}</strong> (
                {mapCityToNcrZone(seller.hub_city).zoneId})
              </span>
            </span>
            <span className="text-[#74716B]">{seller.email}</span>
          </div>
        </div>

        <InspectorTooltip
          title="Sign Out Seller Session"
          description="Clears your signed Seller Bearer token from sessionStorage and returns to the Seller Factory Authentication Gate."
          meta="Clear Seller Token"
          preferredSide="bottom"
        >
          <button
            type="button"
            onClick={handleSignOutSeller}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#B91C1C]/35 bg-[#B91C1C]/8 px-3.5 py-1.5 text-xs font-medium text-[#B91C1C] transition-colors hover:border-[#B91C1C] hover:bg-[#B91C1C] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]/45"
          >
            <LogOut size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Sign Out Seller</span>
          </button>
        </InspectorTooltip>
      </section>

      {/* Global Error Banner */}
      {globalError ? (
        <div
          role="alert"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#B91C1C]/35 bg-[#B91C1C]/8 px-4 py-3 text-sm text-[#B91C1C]"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            <span>{globalError}</span>
          </div>
          <InspectorTooltip
            title="Retry Marketplace Sync"
            description="Retry loading live seller listings and incoming buyer RFQ rooms from the backend API."
            meta="Retry Fetch"
          >
            <button
              type="button"
              onClick={() => void loadWorkspaceData(supplierFilter, true)}
              className="rounded-[4px] border border-[#B91C1C]/40 bg-[#F5F3EE] px-3 py-1 text-xs font-semibold text-[#B91C1C] transition-colors hover:bg-[#B91C1C] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]/40"
            >
              Retry
            </button>
          </InspectorTooltip>
        </div>
      ) : null}

      {/* Live Two-Sided KPI Strip */}
      <section
        aria-label="Live two-sided marketplace telemetry"
        className="grid grid-cols-1 divide-y divide-[#CFCAC0] overflow-hidden rounded-[6px] border border-[#CFCAC0] bg-[#F5F3EE] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x"
      >
        {/* KPI 1: Active NCR Listings */}
        <div className="p-4 sm:border-b sm:border-r sm:border-[#CFCAC0] lg:border-b-0 lg:border-r-0">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#4A4945]">
            <span>Active NCR Listings</span>
            <Building2 size={15} strokeWidth={1.75} className="text-[#74716B]" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            {initialLoading ? (
              <div className="h-8 w-16 rounded-[4px] bg-[#E2DED5]" />
            ) : (
              <span className="font-display text-3xl font-semibold text-[#141413] tabular-nums">
                {(summary?.total_listings ?? listings.length).toLocaleString("en-IN")}
              </span>
            )}
            <span className="font-mono text-[11px] text-[#166534] tabular-nums">
              {initialLoading
                ? "Loading…"
                : `${(summary?.live_seller_listings ?? 0).toLocaleString("en-IN")} live-published`}
            </span>
          </div>
          <p className="mt-1.5 text-[11.5px] text-[#74716B]">
            Merged seed catalog + seller-published stock
          </p>
        </div>

        {/* KPI 2: Incoming RFQs Awaiting Quote */}
        <div className="p-4 sm:border-b sm:border-[#CFCAC0] lg:border-b-0">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#4A4945]">
            <span>Incoming RFQs Awaiting Quote</span>
            <Inbox size={15} strokeWidth={1.75} className="text-[#E0441A]" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            {initialLoading ? (
              <div className="h-8 w-14 rounded-[4px] bg-[#E2DED5]" />
            ) : (
              <span className="font-display text-3xl font-semibold text-[#E0441A] tabular-nums">
                {(summary?.awaiting_seller_quote ?? 0).toLocaleString("en-IN")}
              </span>
            )}
            <span className="font-mono text-[11px] text-[#4A4945] tabular-nums">
              {initialLoading
                ? "Loading…"
                : `${(summary?.quoted_awaiting_escrow ?? 0).toLocaleString("en-IN")} quoted · ${(summary?.total_deals ?? deals.length).toLocaleString("en-IN")} total`}
            </span>
          </div>
          <p className="mt-1.5 text-[11.5px] text-[#74716B]">
            Masked buyer inquiries ready for binding quotes
          </p>
        </div>

        {/* KPI 3: Escrow-Protected GMV */}
        <div className="p-4 sm:border-r sm:border-[#CFCAC0] lg:border-r-0">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#4A4945]">
            <span>Escrow-Protected GMV</span>
            <Lock size={15} strokeWidth={1.75} className="text-[#166534]" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            {initialLoading ? (
              <div className="h-8 w-28 rounded-[4px] bg-[#E2DED5]" />
            ) : (
              <span className="font-display text-3xl font-semibold text-[#141413] tabular-nums">
                ₹{(summary?.escrow_gmv_inr ?? 0).toLocaleString("en-IN")}
              </span>
            )}
          </div>
          <p className="mt-1.5 font-mono text-[11px] text-[#166534] tabular-nums">
            {initialLoading
              ? "Calculating…"
              : `${(summary?.escrow_protected_orders ?? 0).toLocaleString("en-IN")} locked/fulfilled · ${((summary?.escrow_fee_rate ?? 0.015) * 100).toFixed(1)}% escrow fee`}
          </p>
        </div>

        {/* KPI 4: Leakage Attempts Blocked */}
        <div className="p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#4A4945]">
            <span>Leakage Attempts Blocked</span>
            <span className="inline-flex items-center gap-1 rounded-[3px] border border-[#141413]/20 bg-[#141413] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#F5F3EE]">
              <ShieldCheck size={11} strokeWidth={1.75} aria-hidden="true" />
              Guard On
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            {initialLoading ? (
              <div className="h-8 w-14 rounded-[4px] bg-[#E2DED5]" />
            ) : (
              <span className="font-display text-3xl font-semibold text-[#141413] tabular-nums">
                {(summary?.leakage_attempts_blocked ?? 0).toLocaleString("en-IN")}
              </span>
            )}
            <span className="font-mono text-[11px] text-[#B45309]">
              Redacted pre-DB
            </span>
          </div>
          <p className="mt-1.5 text-[11.5px] text-[#74716B]">
            Phones, emails, UPI &amp; WhatsApp links stripped
          </p>
        </div>
      </section>

      {/* 2. Workbench Tabs Bar */}
      <nav
        aria-label="Seller Hub workbench tabs"
        className="flex flex-wrap items-center justify-between gap-3 border-b border-[#CFCAC0] pb-3"
      >
        <div
          role="tablist"
          aria-label="Seller workflows"
          onKeyDown={handleTabListKeyDown}
          className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-[8px] border border-[#CFCAC0] bg-[#E2DED5] p-1"
        >
          <InspectorTooltip
            title="Incoming Buyer RFQs & Quote Desk"
            description="Review masked buyer inquiries, submit binding INR quotes, test the live anti-leakage filter, and dispatch Escrow-locked loads to NCR corridors."
            meta={`Tab 1 of 3 · ${deals.length} Active Deal Rooms`}
            preferredSide="bottom"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "inbox"}
              onClick={() => setActiveTab("inbox")}
              className={`inline-flex items-center gap-2 rounded-[6px] px-3.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 ${
                activeTab === "inbox"
                  ? "bg-[#141413] text-[#F5F3EE]"
                  : "text-[#4A4945] hover:bg-[#F5F3EE]/60 hover:text-[#141413]"
              }`}
            >
              <Inbox size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>Incoming Buyer RFQs &amp; Quote Desk</span>
              <span
                className={`rounded-[3px] px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums ${
                  activeTab === "inbox"
                    ? "bg-[#E0441A] text-white"
                    : "border border-[#CFCAC0] bg-[#F5F3EE] text-[#141413]"
                }`}
              >
                {deals.length}
              </span>
            </button>
          </InspectorTooltip>

          <InspectorTooltip
            title="Publish & Manage Live SKUs"
            description="Publish brand-new Delhi NCR factory inventory directly into Module 1 Buyer matching and toggle 1-click stock availability."
            meta={`Tab 2 of 3 · ${listings.length} Indexed SKUs`}
            preferredSide="bottom"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "catalog"}
              onClick={() => setActiveTab("catalog")}
              className={`inline-flex items-center gap-2 rounded-[6px] px-3.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 ${
                activeTab === "catalog"
                  ? "bg-[#141413] text-[#F5F3EE]"
                  : "text-[#4A4945] hover:bg-[#F5F3EE]/60 hover:text-[#141413]"
              }`}
            >
              <Package size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>Publish &amp; Manage Live SKUs</span>
              <span
                className={`rounded-[3px] px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums ${
                  activeTab === "catalog"
                    ? "bg-[#F5F3EE]/15 text-[#F5F3EE]"
                    : "border border-[#CFCAC0] bg-[#F5F3EE] text-[#4A4945]"
                }`}
              >
                {listings.length}
              </span>
            </button>
          </InspectorTooltip>

          <InspectorTooltip
            title="On-Platform Retention Architecture"
            description="Inspect the four technical and economic lock-in mechanisms that prevent off-platform circumvention across Delhi NCR B2B trade."
            meta="Tab 3 of 3 · Anti-Disintermediation Spec"
            preferredSide="bottom"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "architecture"}
              onClick={() => setActiveTab("architecture")}
              className={`inline-flex items-center gap-2 rounded-[6px] px-3.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 ${
                activeTab === "architecture"
                  ? "bg-[#141413] text-[#F5F3EE]"
                  : "text-[#4A4945] hover:bg-[#F5F3EE]/60 hover:text-[#141413]"
              }`}
            >
              <ShieldCheck size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>Why Transactions Stay On-Platform (Anti-Leakage Architecture)</span>
            </button>
          </InspectorTooltip>
        </div>
      </nav>

      {/* Tab Content Area */}
      <AnimatePresence mode="wait">
        {/* ======================== TAB 1: INBOX & QUOTE DESK ======================== */}
        {activeTab === "inbox" ? (
          <motion.section
            key="tab-inbox"
            role="tabpanel"
            aria-label="Incoming Buyer RFQs and Quote Desk"
            {...tabMotionProps}
            className="space-y-5"
          >
            {/* Filter Controls Bar */}
            <div className="mf-panel flex flex-wrap items-center justify-between gap-4 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 text-xs font-medium text-[#4A4945]">
                  <Filter size={14} strokeWidth={1.75} aria-hidden="true" />
                  <label htmlFor="seller-supplier-filter" className="whitespace-nowrap">
                    Factory Inbox
                  </label>
                </div>

                <InspectorTooltip
                  title="Filter Inbox by Delhi NCR Factory"
                  description="Scope the live RFQ inbox to all registered Delhi NCR manufacturers or drill into a specific factory ID (S01 or LIVE-*)."
                  meta="GET /api/v1/marketplace/deals?role=seller&supplier_id=…"
                >
                  <select
                    id="seller-supplier-filter"
                    name="supplier_filter"
                    value={supplierFilter}
                    onChange={(e) => void handleSupplierFilterChange(e.target.value)}
                    className="mf-input min-w-[230px] max-w-full px-3 py-1.5 text-xs font-medium text-[#141413]"
                  >
                    <option value="">All Delhi NCR Factories</option>
                    {listings.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.id} · {item.name} ({item.city})
                      </option>
                    ))}
                  </select>
                </InspectorTooltip>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    {
                      id: "all" as const,
                      label: "All RFQs",
                      count: dealCounts.all,
                      tip: "Show every deal room across quote, escrow, and delivery stages.",
                    },
                    {
                      id: "action_needed" as const,
                      label: "Awaiting Quote",
                      count: dealCounts.awaiting,
                      tip: "Filter to newly arrived masked RFQs that require an initial binding seller quote.",
                    },
                    {
                      id: "quoted" as const,
                      label: "Quoted",
                      count: dealCounts.quoted,
                      tip: "Filter to quoted deals where the buyer is reviewing terms before locking Escrow.",
                    },
                    {
                      id: "escrow_pipeline" as const,
                      label: "Escrow & Dispatch",
                      count: dealCounts.escrow,
                      tip: "Filter to Escrow-locked orders ready for NCR fleet gate pass dispatch or delivery confirmation.",
                    },
                  ] as const
                ).map((pill) => {
                  const selected = dealStatusFilter === pill.id;
                  return (
                    <InspectorTooltip
                      key={pill.id}
                      title={`Filter · ${pill.label}`}
                      description={pill.tip}
                      meta={`${pill.count} matching deal${pill.count === 1 ? "" : "s"}`}
                    >
                      <button
                        type="button"
                        onClick={() => setDealStatusFilter(pill.id)}
                        className={`inline-flex items-center gap-1.5 rounded-[5px] border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 ${
                          selected
                            ? "border-[#141413] bg-[#141413] text-[#F5F3EE]"
                            : "border-[#CFCAC0] bg-[#EBE8E1] text-[#4A4945] hover:border-[#141413] hover:text-[#141413]"
                        }`}
                      >
                        <span>{pill.label}</span>
                        <span
                          className={`font-mono text-[10.5px] tabular-nums ${
                            selected ? "text-[#E0441A]" : "text-[#74716B]"
                          }`}
                        >
                          {pill.count}
                        </span>
                      </button>
                    </InspectorTooltip>
                  );
                })}
              </div>
            </div>

            {/* Loading Skeleton */}
            {initialLoading ? (
              <div className="space-y-4">
                {[0, 1].map((idx) => (
                  <div
                    key={idx}
                    className="mf-panel space-y-4 p-5"
                    aria-busy="true"
                    aria-label="Loading incoming RFQs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="h-5 w-48 rounded-[4px] bg-[#E2DED5]" />
                      <div className="h-5 w-32 rounded-[4px] bg-[#E2DED5]" />
                    </div>
                    <div className="grid gap-4 lg:grid-cols-12">
                      <div className="h-44 rounded-[4px] bg-[#EBE8E1] lg:col-span-6" />
                      <div className="h-44 rounded-[4px] bg-[#EBE8E1] lg:col-span-6" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredDeals.length === 0 ? (
              /* Empty State */
              <div className="mf-panel flex flex-col items-start justify-between gap-4 p-8 sm:flex-row sm:items-center">
                <div className="max-w-xl space-y-1.5">
                  <h2 className="font-display text-lg font-semibold text-[#141413]">
                    No RFQs match the current inbox filter
                  </h2>
                  <p className="text-sm text-[#4A4945]">
                    {supplierFilter
                      ? `No deal rooms are currently routed to ${supplierFilter}. Clear the factory filter or open the Buyer RFQ Matcher to send a fresh live inquiry.`
                      : "Switch your status filter back to All RFQs or open the Buyer side to submit a live Delhi NCR enquiry."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {supplierFilter || dealStatusFilter !== "all" ? (
                    <InspectorTooltip
                      title="Reset Inbox Filters"
                      description="Clear factory and status filters to view all live Delhi NCR buyer RFQs."
                      meta="Show All Deals"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setDealStatusFilter("all");
                          if (supplierFilter) {
                            void handleSupplierFilterChange("");
                          }
                        }}
                        className="mf-btn-secondary px-4 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45"
                      >
                        Reset Filters
                      </button>
                    </InspectorTooltip>
                  ) : null}
                  <InspectorTooltip
                    title="Create RFQ on Buyer Side"
                    description="Jump to /procurement to submit an industrial requirement and open a masked Deal Room."
                    meta="Route: /procurement"
                  >
                    <Link
                      href="/procurement"
                      className="mf-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/50"
                    >
                      <span>Open Buyer RFQ Matcher</span>
                      <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                  </InspectorTooltip>
                </div>
              </div>
            ) : (
              /* Deal Room Cards */
              <div className="space-y-5">
                {filteredDeals.map((deal) => {
                  const statusMeta = DEAL_STATUS_META[deal.status];
                  const draft = getQuoteDraft(deal);
                  const draftPriceNum = Number(draft.unitPrice);
                  const previewTotal =
                    Number.isFinite(draftPriceNum) && draftPriceNum > 0
                      ? draftPriceNum * deal.quantity
                      : null;
                  const previewFee =
                    previewTotal !== null
                      ? previewTotal * (summary?.escrow_fee_rate ?? 0.015)
                      : null;

                  const busyAction = busyDeals[deal.deal_id];
                  const cardError = dealErrors[deal.deal_id];
                  const leakageAlert = leakageAlerts[deal.deal_id];
                  const successNote = dealSuccessNote[deal.deal_id];
                  const canQuote = deal.status === "rfq_sent" || deal.status === "quoted";
                  const isEscrowStage =
                    deal.status === "escrow_locked" ||
                    deal.status === "pickup_dispatched" ||
                    deal.status === "delivered";

                  return (
                    <article
                      key={deal.deal_id}
                      className="overflow-hidden rounded-[6px] border border-[#CFCAC0] bg-[#F5F3EE]"
                    >
                      {/* Deal Header Strip */}
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#CFCAC0] bg-[#EBE8E1]/65 px-5 py-4">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              translate="no"
                              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#141413] bg-[#141413] px-2 py-0.5 font-mono text-[11px] font-medium text-[#F5F3EE]"
                            >
                              <Lock size={11} strokeWidth={1.75} aria-hidden="true" />
                              {deal.buyer_alias}
                            </span>

                            <span
                              translate="no"
                              className="font-mono text-xs font-medium text-[#4A4945]"
                            >
                              {deal.deal_id}
                            </span>

                            <span
                              className={`inline-flex items-center rounded-[4px] border px-2 py-0.5 text-[11px] font-medium ${statusMeta.className}`}
                            >
                              {statusMeta.label}
                            </span>

                            {deal.rfq_group_id ? (
                              <span
                                translate="no"
                                className="inline-flex items-center gap-1 rounded-[4px] border border-[#141413]/25 bg-[#F5F3EE] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#141413]"
                              >
                                <Layers
                                  size={11}
                                  strokeWidth={1.75}
                                  className="text-[#E0441A]"
                                  aria-hidden="true"
                                />
                                Reverse Auction Group · {deal.rfq_group_id}
                              </span>
                            ) : null}

                            {deal.leakage_blocked_count > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#B45309]/40 bg-[#B45309]/12 px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#B45309] tabular-nums">
                                <ShieldAlert size={12} strokeWidth={1.75} aria-hidden="true" />
                                {deal.leakage_blocked_count} Leakage Attempt
                                {deal.leakage_blocked_count === 1 ? "" : "s"} Blocked
                              </span>
                            ) : null}

                            {deal.is_demo_seed ? (
                              <span className="rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] px-1.5 py-0.5 font-mono text-[10px] text-[#74716B]">
                                Demo Seed
                              </span>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <h2 className="font-display text-lg font-semibold text-[#141413]">
                              {deal.quantity.toLocaleString("en-IN")} {deal.unit} ·{" "}
                              {deal.product_name}
                            </h2>
                            <span className="inline-flex items-center gap-1 text-xs text-[#4A4945]">
                              <MapPin size={13} strokeWidth={1.75} aria-hidden="true" />
                              <span>
                                {deal.city} ·{" "}
                                <span translate="no" className="font-mono font-medium text-[#141413]">
                                  {deal.zone_id}
                                </span>
                              </span>
                            </span>
                            <span className="text-xs text-[#74716B]">
                              Factory:{" "}
                              <span className="font-medium text-[#4A4945]">
                                {deal.supplier_real_name ?? deal.supplier_masked_name}
                              </span>{" "}
                              <span translate="no" className="font-mono text-[11px]">
                                ({deal.supplier_id})
                              </span>
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {deal.specs.length > 0 ? (
                              deal.specs.map((spec) => (
                                <span
                                  key={spec}
                                  className="rounded-[3px] border border-[#CFCAC0] bg-[#F5F3EE] px-2 py-0.5 font-mono text-[10.5px] text-[#4A4945]"
                                >
                                  {spec}
                                </span>
                              ))
                            ) : (
                              <span className="text-[11px] text-[#74716B]">Standard grade</span>
                            )}
                          </div>
                        </div>

                        {/* Right Pricing / Timestamp Block */}
                        <div className="flex flex-col items-start gap-1 text-left sm:items-end sm:text-right">
                          <div className="font-mono text-[11px] text-[#74716B] tabular-nums">
                            Catalog List: {formatInrExact(deal.list_unit_price)}/{deal.unit}
                          </div>
                          {deal.quoted_unit_price !== null && deal.quoted_total_inr !== null ? (
                            <div className="space-y-0.5">
                              <div className="font-display text-xl font-semibold text-[#141413] tabular-nums">
                                {formatInr(deal.quoted_total_inr)}
                              </div>
                              <div className="font-mono text-[11px] text-[#166534] tabular-nums">
                                {formatInrExact(deal.quoted_unit_price)}/{deal.unit} ·{" "}
                                {deal.quoted_lead_time_days ?? 2}d lead · Escrow fee{" "}
                                {formatInrExact(deal.platform_escrow_fee_inr ?? 0)}
                              </div>
                            </div>
                          ) : (
                            <div className="font-mono text-xs font-medium text-[#E0441A]">
                              Awaiting binding quote
                            </div>
                          )}
                          {deal.updated_at ? (
                            <div className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[#74716B]">
                              <Clock size={11} strokeWidth={1.75} aria-hidden="true" />
                              <span>Updated {formatTimestamp(deal.updated_at)}</span>
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {/* Hairline 5-Step Deal Lifecycle Rail */}
                      {statusMeta.stepIndex >= 0 ? (
                        <div
                          aria-label={`Deal progress: ${statusMeta.label}`}
                          className="grid grid-cols-5 divide-x divide-[#CFCAC0]/80 border-b border-[#CFCAC0] bg-[#F5F3EE] font-mono text-[10px]"
                        >
                          {DEAL_LIFECYCLE_STEPS.map((stepLabel, idx) => {
                            const reached = idx <= statusMeta.stepIndex;
                            const isCurrent = idx === statusMeta.stepIndex;
                            return (
                              <div
                                key={`${deal.deal_id}-step-${stepLabel}`}
                                className={`flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3.5 ${
                                  isCurrent
                                    ? "bg-[#141413] font-semibold text-[#F5F3EE]"
                                    : reached
                                    ? "bg-[#166534]/[0.07] text-[#166534]"
                                    : "text-[#74716B]"
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                    isCurrent
                                      ? "bg-[#E0441A]"
                                      : reached
                                      ? "bg-[#166534]"
                                      : "bg-[#CFCAC0]"
                                  }`}
                                  aria-hidden="true"
                                />
                                <span className="truncate">
                                  <span className="hidden sm:inline">{`0${idx + 1} `}</span>
                                  {stepLabel}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}

                      {/* Anti-Leakage Shield Alert Banner (triggered live on quote or reply) */}
                      {leakageAlert ? (
                        <div
                          role="alert"
                          aria-live="polite"
                          className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E0441A]/35 bg-[#E0441A]/10 px-5 py-3 text-xs text-[#141413]"
                        >
                          <div className="flex items-start gap-2.5">
                            <ShieldAlert
                              size={16}
                              strokeWidth={1.75}
                              className="mt-0.5 shrink-0 text-[#E0441A]"
                              aria-hidden="true"
                            />
                            <div className="space-y-1">
                              <div className="font-display text-xs font-semibold text-[#C53611]">
                                Anti-Leakage Shield Triggered — Off-Platform Contact Redacted
                              </div>
                              <p className="text-[#4A4945]">
                                Your {leakageAlert.source === "quote" ? "quote note" : "reply"} was
                                sanitized server-side before storage. Buyer and seller stay protected
                                on-platform until Escrow Lock.
                              </p>
                              <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {leakageAlert.reasons.map((reason) => (
                                  <span
                                    key={reason}
                                    className="rounded-[3px] border border-[#E0441A]/35 bg-[#F5F3EE] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#C53611]"
                                  >
                                    {humanizeLeakageReason(reason)}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                          <InspectorTooltip
                            title="Dismiss Alert"
                            description="Hide this leakage interception notice. The redaction remains permanently recorded in the thread."
                            meta="Local Notice"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setLeakageAlerts((prev) => {
                                  const next = { ...prev };
                                  delete next[deal.deal_id];
                                  return next;
                                })
                              }
                              className="rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] px-2.5 py-1 text-[11px] font-medium text-[#4A4945] transition-colors hover:border-[#141413] hover:text-[#141413] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                            >
                              Dismiss
                            </button>
                          </InspectorTooltip>
                        </div>
                      ) : null}

                      {/* Inline Success / Error Feedback */}
                      {successNote ? (
                        <div
                          role="status"
                          aria-live="polite"
                          className="flex items-center gap-2 border-b border-[#166534]/25 bg-[#166534]/8 px-5 py-2.5 text-xs font-medium text-[#166534]"
                        >
                          <CheckCircle2 size={15} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                          <span>{successNote}</span>
                        </div>
                      ) : null}

                      {cardError ? (
                        <div
                          role="alert"
                          aria-live="polite"
                          className="flex items-center gap-2 border-b border-[#B91C1C]/30 bg-[#B91C1C]/8 px-5 py-2.5 text-xs font-medium text-[#B91C1C]"
                        >
                          <AlertTriangle size={15} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                          <span>{cardError}</span>
                        </div>
                      ) : null}

                      {/* Main 2-Column Operational Body */}
                      <div className="grid divide-y divide-[#CFCAC0] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                        {/* Left Column: Binding Quote Desk OR Escrow & Gate Pass Fulfilment Manifest */}
                        <div className="p-5 lg:col-span-6">
                          {canQuote ? (
                            <form
                              onSubmit={(e) => void handleSubmitQuote(e, deal)}
                              className="space-y-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <h3 className="font-display text-sm font-semibold text-[#141413]">
                                    {deal.status === "quoted"
                                      ? "Update Binding On-Platform Quote"
                                      : "Submit Binding On-Platform Quote"}
                                  </h3>
                                  <p className="text-xs text-[#74716B]">
                                    Lock unit price and lead time so {deal.buyer_alias} can fund
                                    Escrow
                                  </p>
                                </div>

                                <InspectorTooltip
                                  title="Test Anti-Leakage Contact Filter"
                                  description="Populates the quote note with a live WhatsApp + 10-digit phone bypass attempt so you can observe server-side redaction on submit."
                                  meta="Demo · Triggers anti_leakage.py"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateQuoteDraft(deal, { note: LEAKAGE_DEMO_SAMPLE })
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#E0441A]/40 bg-[#E0441A]/8 px-2.5 py-1 text-[11px] font-medium text-[#C53611] transition-colors hover:bg-[#E0441A] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/45"
                                  >
                                    <ShieldAlert size={13} strokeWidth={1.75} aria-hidden="true" />
                                    <span>Test Leakage Filter</span>
                                  </button>
                                </InspectorTooltip>
                              </div>

                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                  <label
                                    htmlFor={`quote-price-${deal.deal_id}`}
                                    className="block text-xs font-medium text-[#4A4945]"
                                  >
                                    Unit Price (₹ / {deal.unit})
                                  </label>
                                  <input
                                    id={`quote-price-${deal.deal_id}`}
                                    name={`unit_price_${deal.deal_id}`}
                                    type="number"
                                    inputMode="decimal"
                                    step="0.01"
                                    min="0.01"
                                    max="1000000"
                                    autoComplete="off"
                                    required
                                    value={draft.unitPrice}
                                    onChange={(e) =>
                                      updateQuoteDraft(deal, { unitPrice: e.target.value })
                                    }
                                    className="mf-input mt-1 w-full px-3 py-2 font-mono text-sm tabular-nums"
                                    placeholder="116…"
                                  />
                                </div>

                                <div>
                                  <label
                                    htmlFor={`quote-lead-${deal.deal_id}`}
                                    className="block text-xs font-medium text-[#4A4945]"
                                  >
                                    Lead Time (Days)
                                  </label>
                                  <input
                                    id={`quote-lead-${deal.deal_id}`}
                                    name={`lead_time_${deal.deal_id}`}
                                    type="number"
                                    inputMode="numeric"
                                    step="1"
                                    min="1"
                                    max="60"
                                    autoComplete="off"
                                    required
                                    value={draft.leadTimeDays}
                                    onChange={(e) =>
                                      updateQuoteDraft(deal, { leadTimeDays: e.target.value })
                                    }
                                    className="mf-input mt-1 w-full px-3 py-2 font-mono text-sm tabular-nums"
                                    placeholder="2…"
                                  />
                                </div>
                              </div>

                              {/* Live Escrow Quote Math Strip */}
                              {previewTotal !== null && previewFee !== null ? (
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 px-3 py-2 font-mono text-[11.5px] tabular-nums">
                                  <span className="text-[#4A4945]">
                                    Order Value:{" "}
                                    <strong className="font-semibold text-[#141413]">
                                      {formatInr(previewTotal)}
                                    </strong>
                                  </span>
                                  <span className="text-[#166534]">
                                    1.5% Escrow Shield: {formatInrExact(previewFee)}
                                  </span>
                                </div>
                              ) : null}

                              <InspectorTooltip
                                title="Confirm Ready Floor Stock"
                                description="Certifies this batch is physically available at your NCR facility for immediate dispatch once buyer Escrow locks."
                                meta="Field · stock_confirmed"
                                className="flex"
                              >
                                <label
                                  htmlFor={`quote-stock-${deal.deal_id}`}
                                  className="inline-flex cursor-pointer items-center gap-2.5 rounded-[4px] border border-[#CFCAC0] bg-[#FBFAF7] px-3 py-2 text-xs font-medium text-[#141413] transition-colors hover:border-[#141413]"
                                >
                                  <input
                                    id={`quote-stock-${deal.deal_id}`}
                                    name={`stock_confirmed_${deal.deal_id}`}
                                    type="checkbox"
                                    checked={draft.stockConfirmed}
                                    onChange={(e) =>
                                      updateQuoteDraft(deal, {
                                        stockConfirmed: e.target.checked,
                                      })
                                    }
                                    className="h-4 w-4 accent-[#141413]"
                                  />
                                  <span>
                                    Stock confirmed ready at NCR bay (COA &amp; batch specs verified)
                                  </span>
                                </label>
                              </InspectorTooltip>

                              <div>
                                <label
                                  htmlFor={`quote-note-${deal.deal_id}`}
                                  className="block text-xs font-medium text-[#4A4945]"
                                >
                                  Quote Note (Protected by Anti-Leakage Sanitizer)
                                </label>
                                <textarea
                                  id={`quote-note-${deal.deal_id}`}
                                  name={`quote_note_${deal.deal_id}`}
                                  rows={2}
                                  maxLength={800}
                                  value={draft.note}
                                  onChange={(e) =>
                                    updateQuoteDraft(deal, { note: e.target.value })
                                  }
                                  placeholder="Optional dispatch notes, palletization terms, or test certificate info…"
                                  className="mf-input mt-1 w-full resize-y px-3 py-2 text-xs leading-relaxed"
                                />
                              </div>

                              <InspectorTooltip
                                title="Submit Binding On-Platform Quote"
                                description="Sends your verified INR unit price, lead time, and sanitized note to the buyer deal room and updates your observed response speed telemetry."
                                meta={`POST /api/v1/marketplace/deals/${deal.deal_id}/quote`}
                                className="flex w-full"
                              >
                                <button
                                  type="submit"
                                  disabled={busyAction !== undefined}
                                  className="mf-btn-accent inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 disabled:opacity-60"
                                >
                                  {busyAction === "quote" ? (
                                    <>
                                      <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />
                                      <span>Submitting Quote…</span>
                                    </>
                                  ) : (
                                    <>
                                      <FileCheck2 size={14} strokeWidth={1.75} aria-hidden="true" />
                                      <span>
                                        {deal.status === "quoted"
                                          ? "Update Binding On-Platform Quote"
                                          : "Submit Binding On-Platform Quote"}
                                      </span>
                                    </>
                                  )}
                                </button>
                              </InspectorTooltip>
                            </form>
                          ) : isEscrowStage ? (
                            /* Escrow-Locked / Dispatched / Delivered Operational Manifest */
                            <div className="space-y-4">
                              <div className="mf-carbon space-y-3.5 p-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="inline-flex items-center gap-2 font-mono text-[11px] font-medium text-[#E0441A]">
                                    <ShieldCheck size={14} strokeWidth={1.75} aria-hidden="true" />
                                    <span>
                                      {deal.status === "delivered"
                                        ? "Escrow Settled & Fulfilment Recorded"
                                        : "Escrow Locked · Dock Gate Pass Active"}
                                    </span>
                                  </div>
                                  <span
                                    translate="no"
                                    className="rounded-[3px] border border-white/15 bg-white/10 px-2 py-0.5 font-mono text-[10.5px] text-[#F5F3EE]"
                                  >
                                    {deal.zone_id} · {deal.city}
                                  </span>
                                </div>

                                <div className="grid grid-cols-1 gap-3 border-t border-white/12 pt-3 sm:grid-cols-2">
                                  <div>
                                    <div className="font-mono text-[10.5px] text-[#A9A396]">
                                      Escrow Reference
                                    </div>
                                    <div
                                      translate="no"
                                      className="mt-0.5 font-mono text-sm font-semibold text-[#F5F3EE]"
                                    >
                                      {deal.escrow_ref ?? "Pending"}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="font-mono text-[10.5px] text-[#A9A396]">
                                      NCR Gate Pass
                                    </div>
                                    <div
                                      translate="no"
                                      className="mt-0.5 font-mono text-sm font-semibold text-[#E0441A]"
                                    >
                                      {deal.gate_pass_code ?? "Locked"}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="font-mono text-[10.5px] text-[#A9A396]">
                                      Protected Order Value
                                    </div>
                                    <div className="mt-0.5 font-mono text-sm font-semibold text-[#F5F3EE] tabular-nums">
                                      {deal.quoted_total_inr !== null
                                        ? formatInr(deal.quoted_total_inr)
                                        : "—"}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="font-mono text-[10.5px] text-[#A9A396]">
                                      Unlocked Factory Identity
                                    </div>
                                    <div className="mt-0.5 truncate text-xs font-medium text-[#F5F3EE]">
                                      {deal.supplier_real_name ?? deal.supplier_masked_name}
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Fulfilment Stage Actions */}
                              <div className="space-y-2.5">
                                {deal.status === "escrow_locked" ? (
                                  <InspectorTooltip
                                    title="Mark Dock Ready & Dispatch NCR Fleet"
                                    description="Confirms goods are packed and assigns this Escrow-protected shipment to the Delhi NCR corridor fleet using its verified Gate Pass."
                                    meta={`POST /api/v1/marketplace/deals/${deal.deal_id}/fulfil · dispatch_pickup`}
                                    className="flex w-full"
                                  >
                                    <button
                                      type="button"
                                      disabled={busyAction !== undefined}
                                      onClick={() =>
                                        void handleFulfilAction(deal, "dispatch_pickup")
                                      }
                                      className="mf-btn-accent inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 disabled:opacity-60"
                                    >
                                      {busyAction === "dispatch_pickup" ? (
                                        <>
                                          <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />
                                          <span>Dispatching Pickup…</span>
                                        </>
                                      ) : (
                                        <>
                                          <Truck size={15} strokeWidth={1.75} aria-hidden="true" />
                                          <span>Mark Ready &amp; Dispatch via NCR Fleet</span>
                                        </>
                                      )}
                                    </button>
                                  </InspectorTooltip>
                                ) : null}

                                {deal.status === "pickup_dispatched" ? (
                                  <div className="inline-flex w-full items-center justify-center gap-2 rounded-[5px] border border-[#B45309]/35 bg-[#B45309]/10 px-3.5 py-2.5 text-center text-xs font-semibold text-[#92400E]">
                                    <Clock size={14} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                                    <span>
                                      In Transit · Awaiting Buyer Delivery Confirmation to Release
                                      Escrow
                                    </span>
                                  </div>
                                ) : null}

                                <div
                                  className={`grid grid-cols-1 gap-2.5 ${
                                    deal.status === "delivered" ? "sm:grid-cols-2" : ""
                                  }`}
                                >
                                  <InspectorTooltip
                                    title="Open Corridor in 3D Dispatch"
                                    description="Saves this order into the live workflow handoff and launches Module 2's 3D Delhi NCR fleet simulator pinned to this factory corridor."
                                    meta={`Handoff → /dispatch (${deal.zone_id})`}
                                    className="flex w-full"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleOpenCorridorDispatch(deal)}
                                      className="mf-btn-primary inline-flex w-full items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/50"
                                    >
                                      <span>Open Corridor in 3D Dispatch</span>
                                      <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
                                    </button>
                                  </InspectorTooltip>

                                  {deal.status === "delivered" ? (
                                    <div className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#166534]/35 bg-[#166534]/10 px-3.5 py-2.5 text-xs font-semibold text-[#166534]">
                                      <Check size={14} strokeWidth={2} aria-hidden="true" />
                                      <span>Escrow Released</span>
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs text-[#74716B]">
                              This deal room is closed. Negotiation history remains archived.
                            </p>
                          )}
                        </div>

                        {/* Right Column: Live Anti-Leakage Negotiation Thread */}
                        <div className="flex flex-col justify-between gap-4 p-5 lg:col-span-6">
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <ShieldCheck
                                  size={15}
                                  strokeWidth={1.75}
                                  className="text-[#166534]"
                                  aria-hidden="true"
                                />
                                <h3 className="font-display text-sm font-semibold text-[#141413]">
                                  Live Anti-Leakage Negotiation Thread
                                </h3>
                              </div>
                              <span className="font-mono text-[11px] text-[#74716B] tabular-nums">
                                {deal.messages.length} message
                                {deal.messages.length === 1 ? "" : "s"}
                              </span>
                            </div>

                            {deal.messages.length === 0 ? (
                              <div className="rounded-[4px] border border-dashed border-[#CFCAC0] bg-[#EBE8E1]/50 px-3.5 py-5 text-xs text-[#74716B]">
                                No negotiation messages yet. Submit a binding quote or send a
                                masked clarification below.
                              </div>
                            ) : (
                              <div className="max-h-[290px] space-y-2.5 overflow-y-auto pr-1">
                                {deal.messages.map((msg: DealMessage) => {
                                  const isSystem = msg.sender_role === "system";
                                  const isSeller = msg.sender_role === "seller";
                                  return (
                                    <div
                                      key={msg.id}
                                      className={`rounded-[5px] border px-3.5 py-2.5 text-xs leading-relaxed ${
                                        msg.redacted
                                          ? "border-[#B91C1C]/35 bg-[#B91C1C]/[0.04]"
                                          : isSystem
                                          ? "border-[#166534]/30 bg-[#166534]/[0.06]"
                                          : isSeller
                                          ? "border-[#141413]/20 bg-[#EBE8E1]/85"
                                          : "border-[#CFCAC0] bg-[#FBFAF7]"
                                      }`}
                                    >
                                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span
                                            translate="no"
                                            className={`font-mono text-[10.5px] font-semibold ${
                                              isSystem
                                                ? "text-[#166534]"
                                                : isSeller
                                                ? "text-[#141413]"
                                                : "text-[#4A4945]"
                                            }`}
                                          >
                                            {msg.sender_label}
                                          </span>
                                          <span className="font-mono text-[10px] text-[#74716B]">
                                            {isSystem
                                              ? "System"
                                              : isSeller
                                              ? "Seller"
                                              : "Buyer"}
                                          </span>
                                          {msg.redacted ? (
                                            <span className="inline-flex items-center gap-1 rounded-[3px] border border-[#B91C1C]/35 bg-[#B91C1C]/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#B91C1C]">
                                              <ShieldAlert
                                                size={11}
                                                strokeWidth={1.75}
                                                aria-hidden="true"
                                              />
                                              Contact Leakage Blocked
                                            </span>
                                          ) : null}
                                        </div>
                                        <span className="font-mono text-[10px] text-[#74716B]">
                                          {formatTimestamp(msg.created_at)}
                                        </span>
                                      </div>

                                      <p className="break-words text-[#141413]">
                                        {renderMessageWithRedactions(msg.text)}
                                      </p>

                                      {msg.redacted && msg.reasons.length > 0 ? (
                                        <div className="mt-1.5 flex flex-wrap gap-1">
                                          {msg.reasons.map((r) => (
                                            <span
                                              key={`${msg.id}-${r}`}
                                              className="rounded-[3px] border border-[#B45309]/30 bg-[#B45309]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#B45309]"
                                            >
                                              {humanizeLeakageReason(r)}
                                            </span>
                                          ))}
                                        </div>
                                      ) : null}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {/* Inline Seller Reply Form */}
                          {deal.status === "cancelled" || deal.status === "delivered" ? (
                            <div className="flex items-center gap-2 border-t border-[#CFCAC0] pt-3 text-xs text-[#74716B]">
                              <Lock size={13} strokeWidth={1.75} aria-hidden="true" />
                              <span>Deal room closed — messaging disabled.</span>
                            </div>
                          ) : (
                            <form
                              onSubmit={(e) => void handleSendSellerMessage(e, deal)}
                              className="space-y-2 border-t border-[#CFCAC0] pt-3"
                            >
                              <label
                                htmlFor={`reply-${deal.deal_id}`}
                                className="block text-[11.5px] font-medium text-[#4A4945]"
                              >
                                Reply as Masked Factory ({deal.supplier_masked_name})
                              </label>
                              <div className="flex flex-col gap-2 sm:flex-row">
                                <input
                                  id={`reply-${deal.deal_id}`}
                                  name={`seller_reply_${deal.deal_id}`}
                                  type="text"
                                  autoComplete="off"
                                  maxLength={800}
                                  value={replyDrafts[deal.deal_id] ?? ""}
                                  onChange={(e) =>
                                    setReplyDrafts((prev) => ({
                                      ...prev,
                                      [deal.deal_id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Confirm packaging spec, pallet weight, or test a phone/email leak…"
                                  className="mf-input min-w-0 flex-1 px-3 py-2 text-xs"
                                />
                                <InspectorTooltip
                                  title="Send Protected Seller Reply"
                                  description="Posts your message to the masked deal thread after running the 6-pattern server-side contact-leakage filter."
                                  meta={`POST /api/v1/marketplace/deals/${deal.deal_id}/messages · seller`}
                                >
                                  <button
                                    type="submit"
                                    disabled={
                                      busyAction !== undefined ||
                                      !(replyDrafts[deal.deal_id] ?? "").trim()
                                    }
                                    className="mf-btn-primary inline-flex shrink-0 items-center justify-center gap-1.5 px-4 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/50 disabled:opacity-50"
                                  >
                                    {busyAction === "message" ? (
                                      <Loader2 size={13} className="motion-safe:animate-spin" aria-hidden="true" />
                                    ) : (
                                      <Send size={13} strokeWidth={1.75} aria-hidden="true" />
                                    )}
                                    <span>Send Reply</span>
                                  </button>
                                </InspectorTooltip>
                              </div>
                            </form>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </motion.section>
        ) : null}

        {/* ======================== TAB 2: PUBLISH & MANAGE LIVE SKUs ======================== */}
        {activeTab === "catalog" ? (
          <motion.section
            key="tab-catalog"
            role="tabpanel"
            aria-label="Publish and Manage Live SKUs"
            {...tabMotionProps}
            className="grid gap-6 lg:grid-cols-12"
          >
            {/* Left Column: Publish New Delhi NCR Industrial SKU */}
            <div className="lg:col-span-5">
              <div className="mf-panel space-y-5 p-5">
                <div className="border-b border-[#CFCAC0] pb-4">
                  <div className="flex items-center gap-2">
                    <Plus size={16} strokeWidth={1.75} className="text-[#E0441A]" aria-hidden="true" />
                    <h2 className="font-display text-lg font-semibold text-[#141413]">
                      Publish New Delhi NCR Industrial SKU
                    </h2>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#4A4945]">
                    Persists immediately to Supabase + active catalog memory and enters Module 1
                    Buyer RFQ ranking on the very next search.
                  </p>
                </div>

                {/* Published Confirmation Banner */}
                {publishedListing ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="space-y-2.5 rounded-[5px] border border-[#166534]/35 bg-[#166534]/10 p-3.5 text-xs text-[#166534]"
                  >
                    <div className="flex items-start gap-2">
                      <CheckCircle2
                        size={16}
                        strokeWidth={1.75}
                        className="mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                      <div className="space-y-1">
                        <div className="font-display text-xs font-semibold">
                          SKU Published Live — Immediately Searchable in Buyer RFQ Matcher
                        </div>
                        <p className="font-mono text-[11px] text-[#14532D]">
                          <span translate="no">{publishedListing.id}</span> ·{" "}
                          <span translate="no">{publishedListing.masked_code}</span> ·{" "}
                          {formatInrExact(publishedListing.unit_price)}/{publishedListing.unit}
                        </p>
                      </div>
                    </div>
                    <InspectorTooltip
                      title="Verify Live SKU on Buyer Side"
                      description="Open Module 1 Buyer RFQ Matcher and query this product and NCR hub to verify immediate live ranking."
                      meta="Route: /procurement"
                    >
                      <Link
                        href="/procurement"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#166534] px-3.5 py-1.5 text-xs font-semibold text-[#F5F3EE] transition-colors hover:bg-[#14532D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#166534]/50"
                      >
                        <span>Test Live Match on /procurement</span>
                        <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
                      </Link>
                    </InspectorTooltip>
                  </div>
                ) : null}

                {publishError ? (
                  <div
                    role="alert"
                    aria-live="polite"
                    className="flex items-start gap-2 rounded-[5px] border border-[#B91C1C]/35 bg-[#B91C1C]/8 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]"
                  >
                    <AlertCircle size={15} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{publishError}</span>
                  </div>
                ) : null}

                <form onSubmit={(e) => void handlePublishListing(e)} className="space-y-4">
                  {/* Factory Name */}
                  <div>
                    <label
                      htmlFor="sku-factory-name"
                      className="block text-xs font-medium text-[#4A4945]"
                    >
                      Factory / Supplier Name
                    </label>
                    <input
                      id="sku-factory-name"
                      name="factory_name"
                      type="text"
                      autoComplete="off"
                      required
                      minLength={2}
                      maxLength={120}
                      value={factoryName}
                      onChange={(e) => {
                        if (sellerId) {
                          setFactoryNameDraft({ sellerId, value: e.target.value });
                        }
                      }}
                      placeholder="Okhla Precision Polymers Pvt Ltd…"
                      className="mf-input mt-1 w-full px-3 py-2 text-sm"
                    />
                  </div>

                  {/* Product Category & Unit */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="sku-product-category"
                        className="block text-xs font-medium text-[#4A4945]"
                      >
                        Product Category
                      </label>
                      <select
                        id="sku-product-category"
                        name="product_category"
                        value={productSlug}
                        onChange={(e) => handleCategoryChange(e.target.value as ProductSlug)}
                        className="mf-input mt-1 w-full px-3 py-2 text-sm"
                      >
                        {PRODUCT_CATEGORIES.map((cat) => (
                          <option key={cat.slug} value={cat.slug}>
                            {cat.label} ({cat.slug})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="sku-unit"
                        className="block text-xs font-medium text-[#4A4945]"
                      >
                        Unit
                      </label>
                      <select
                        id="sku-unit"
                        name="sku_unit"
                        value={unit}
                        onChange={(e) => setUnit(e.target.value as UnitOption)}
                        className="mf-input mt-1 w-full px-3 py-2 font-mono text-sm"
                      >
                        {UNIT_OPTIONS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Spec Preset Chips */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#4A4945]">
                        Material &amp; Grade Specs
                      </span>
                      <span className="font-mono text-[10.5px] text-[#74716B] tabular-nums">
                        {selectedSpecs.length}/12 selected
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ALL_SPEC_PRESETS.map((spec) => {
                        const active = selectedSpecs.includes(spec);
                        const isRecommended =
                          currentProductPreset.recommendedSpecs.includes(spec);
                        return (
                          <InspectorTooltip
                            key={spec}
                            title={`Spec · ${spec}`}
                            description={
                              active
                                ? `Remove ${spec} from this SKU's searchable specification tags.`
                                : `Attach ${spec} so Buyer RFQs requiring ${spec} match this factory.`
                            }
                            meta={isRecommended ? "Recommended for selected category" : "Optional spec tag"}
                          >
                            <button
                              type="button"
                              aria-pressed={active}
                              onClick={() => toggleSpec(spec)}
                              className={`rounded-[4px] border px-2 py-1 font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 ${
                                active
                                  ? "border-[#141413] bg-[#141413] text-[#F5F3EE]"
                                  : isRecommended
                                  ? "border-[#E0441A]/45 bg-[#E0441A]/8 text-[#141413] hover:border-[#141413]"
                                  : "border-[#CFCAC0] bg-[#EBE8E1] text-[#4A4945] hover:border-[#141413] hover:text-[#141413]"
                              }`}
                            >
                              {spec}
                            </button>
                          </InspectorTooltip>
                        );
                      })}
                    </div>
                  </div>

                  {/* Numeric Specs Grid */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="sku-unit-price"
                        className="block text-xs font-medium text-[#4A4945]"
                      >
                        Unit Price (₹ / {unit})
                      </label>
                      <input
                        id="sku-unit-price"
                        name="unit_price"
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0.01"
                        max="1000000"
                        autoComplete="off"
                        required
                        value={unitPrice}
                        onChange={(e) => setUnitPrice(e.target.value)}
                        placeholder="114…"
                        className="mf-input mt-1 w-full px-3 py-2 font-mono text-sm tabular-nums"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="sku-lead-time"
                        className="block text-xs font-medium text-[#4A4945]"
                      >
                        Lead Time (Days)
                      </label>
                      <input
                        id="sku-lead-time"
                        name="lead_time_days"
                        type="number"
                        inputMode="numeric"
                        step="1"
                        min="1"
                        max="60"
                        autoComplete="off"
                        required
                        value={leadTimeDays}
                        onChange={(e) => setLeadTimeDays(e.target.value)}
                        placeholder="2…"
                        className="mf-input mt-1 w-full px-3 py-2 font-mono text-sm tabular-nums"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="sku-moq"
                        className="block text-xs font-medium text-[#4A4945]"
                      >
                        MOQ ({unit})
                      </label>
                      <input
                        id="sku-moq"
                        name="moq"
                        type="number"
                        inputMode="decimal"
                        step="1"
                        min="1"
                        autoComplete="off"
                        required
                        value={moq}
                        onChange={(e) => setMoq(e.target.value)}
                        placeholder="250…"
                        className="mf-input mt-1 w-full px-3 py-2 font-mono text-sm tabular-nums"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="sku-capacity"
                        className="block text-xs font-medium text-[#4A4945]"
                      >
                        Available Capacity ({unit})
                      </label>
                      <input
                        id="sku-capacity"
                        name="capacity"
                        type="number"
                        inputMode="decimal"
                        step="1"
                        min="1"
                        autoComplete="off"
                        required
                        value={capacity}
                        onChange={(e) => setCapacity(e.target.value)}
                        placeholder="8000…"
                        className="mf-input mt-1 w-full px-3 py-2 font-mono text-sm tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Stock Availability Status */}
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-[#4A4945]">
                      Initial Stock Availability
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(["available", "limited", "made_to_order"] as const).map((status) => {
                        const meta = AVAILABILITY_META[status];
                        const active = publishAvailability === status;
                        return (
                          <InspectorTooltip
                            key={status}
                            title={`Availability · ${meta.label}`}
                            description={meta.tipDesc}
                            meta={`Status: ${status}`}
                            className="flex w-full"
                          >
                            <button
                              type="button"
                              aria-pressed={active}
                              onClick={() => setPublishAvailability(status)}
                              className={`w-full rounded-[4px] border px-2.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 ${
                                active
                                  ? meta.activePillClass
                                  : "border-[#CFCAC0] bg-[#EBE8E1] text-[#4A4945] hover:border-[#141413] hover:text-[#141413]"
                              }`}
                            >
                              {meta.label}
                            </button>
                          </InspectorTooltip>
                        );
                      })}
                    </div>
                  </div>

                  {/* Primary Hub & Serviceable NCR Hubs */}
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="sku-primary-hub"
                        className="block text-xs font-medium text-[#4A4945]"
                      >
                        Primary NCR Manufacturing Hub
                      </label>
                      <select
                        id="sku-primary-hub"
                        name="primary_hub"
                        value={primaryHub}
                        onChange={(e) => handlePrimaryHubChange(e.target.value)}
                        className="mf-input mt-1 w-full px-3 py-2 text-sm"
                      >
                        {NCR_HUBS.map((hub) => (
                          <option key={hub} value={hub}>
                            {hub} ({mapCityToNcrZone(hub).zoneId})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#4A4945]">
                          Serviceable NCR Hubs
                        </span>
                        <span className="font-mono text-[10.5px] text-[#74716B] tabular-nums">
                          {serviceableHubs.length} hub
                          {serviceableHubs.length === 1 ? "" : "s"} covered
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {NCR_HUBS.map((hub) => {
                          const isPrimary = hub === primaryHub;
                          const active = serviceableHubs.includes(hub);
                          return (
                            <InspectorTooltip
                              key={hub}
                              title={`Corridor · ${hub}`}
                              description={
                                isPrimary
                                  ? `${hub} is your primary manufacturing hub and is always included in serviceable corridors.`
                                  : active
                                  ? `Remove ${hub} from your factory's serviceable NCR delivery zones.`
                                  : `Add ${hub} so buyers requesting delivery to ${hub} pass the NCR corridor gate.`
                              }
                              meta={`Zone ${mapCityToNcrZone(hub).zoneId}`}
                            >
                              <button
                                type="button"
                                aria-pressed={active}
                                disabled={isPrimary}
                                onClick={() => toggleServiceableHub(hub)}
                                className={`rounded-[4px] border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 ${
                                  isPrimary
                                    ? "border-[#E0441A] bg-[#E0441A] text-white"
                                    : active
                                    ? "border-[#141413] bg-[#141413] text-[#F5F3EE]"
                                    : "border-[#CFCAC0] bg-[#EBE8E1] text-[#4A4945] hover:border-[#141413] hover:text-[#141413]"
                                }`}
                              >
                                {hub}
                                {isPrimary ? " (HQ)" : ""}
                              </button>
                            </InspectorTooltip>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <InspectorTooltip
                    title="Publish Live SKU to MarketFlow"
                    description="Writes this Delhi NCR industrial listing to Supabase + active catalog so it ranks immediately in Module 1 Buyer RFQ matching."
                    meta="POST /api/v1/marketplace/seller/listings"
                    className="flex w-full"
                  >
                    <button
                      type="submit"
                      disabled={publishing}
                      className="mf-btn-accent inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 disabled:opacity-60"
                    >
                      {publishing ? (
                        <>
                          <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />
                          <span>Publishing Live SKU…</span>
                        </>
                      ) : (
                        <>
                          <Layers size={14} strokeWidth={1.75} aria-hidden="true" />
                          <span>Publish Live SKU to NCR Matcher</span>
                        </>
                      )}
                    </button>
                  </InspectorTooltip>
                </form>
              </div>
            </div>

            {/* Right Column: Live NCR Catalog & 1-Click Stock Control */}
            <div className="space-y-4 lg:col-span-7">
              <div className="mf-panel overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#CFCAC0] bg-[#EBE8E1]/65 px-5 py-4">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[#141413]">
                      Live NCR Catalog &amp; 1-Click Stock Control
                    </h2>
                    <p className="text-xs text-[#4A4945]">
                      Toggle any factory SKU to <span className="font-mono font-medium text-[#B91C1C]">Paused</span> to
                      exclude it immediately from Module 1 Buyer eligibility.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        {
                          id: "all" as const,
                          label: "All SKUs",
                          count: listings.length,
                          tip: "Display both newly published live seller SKUs and baseline NCR catalog seeds.",
                        },
                        {
                          id: "live" as const,
                          label: "Live Seller",
                          count: listings.filter((l) => l.is_live_seller).length,
                          tip: "Show only SKUs published or stock-updated live by sellers.",
                        },
                        {
                          id: "ready" as const,
                          label: "Ready Stock",
                          count: listings.filter((l) => l.availability === "available").length,
                          tip: "Filter to factories currently marked ready-stock available.",
                        },
                      ] as const
                    ).map((f) => {
                      const selected = catalogFilter === f.id;
                      return (
                        <InspectorTooltip
                          key={f.id}
                          title={`Catalog Filter · ${f.label}`}
                          description={f.tip}
                          meta={`${f.count} SKU${f.count === 1 ? "" : "s"}`}
                        >
                          <button
                            type="button"
                            onClick={() => setCatalogFilter(f.id)}
                            className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 ${
                              selected
                                ? "border-[#141413] bg-[#141413] text-[#F5F3EE]"
                                : "border-[#CFCAC0] bg-[#F5F3EE] text-[#4A4945] hover:border-[#141413] hover:text-[#141413]"
                            }`}
                          >
                            <span>{f.label}</span>
                            <span className="font-mono text-[10.5px] tabular-nums opacity-80">
                              {f.count}
                            </span>
                          </button>
                        </InspectorTooltip>
                      );
                    })}
                  </div>
                </div>

                {catalogError ? (
                  <div
                    role="alert"
                    aria-live="polite"
                    className="flex items-center gap-2 border-b border-[#B91C1C]/30 bg-[#B91C1C]/8 px-5 py-2.5 text-xs font-medium text-[#B91C1C]"
                  >
                    <AlertCircle size={14} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                    <span>{catalogError}</span>
                  </div>
                ) : null}

                {initialLoading ? (
                  <div className="divide-y divide-[#CFCAC0] p-5">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="space-y-2 py-4">
                        <div className="h-4 w-56 rounded-[4px] bg-[#E2DED5]" />
                        <div className="h-3 w-80 rounded-[4px] bg-[#EBE8E1]" />
                      </div>
                    ))}
                  </div>
                ) : filteredListings.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#74716B]">
                    No SKUs match this catalog filter. Switch back to All SKUs or publish a new
                    listing on the left.
                  </div>
                ) : (
                  <div className="divide-y divide-[#CFCAC0]">
                    {filteredListings.map((item) => {
                      const availKey = (
                        item.availability in AVAILABILITY_META ? item.availability : "unknown"
                      ) as AvailabilityStatus;
                      const availMeta = AVAILABILITY_META[availKey];
                      const isPatching = Boolean(patchingIds[item.id]);
                      const canManage =
                        seller.is_demo_account ||
                        seller.owned_supplier_ids.includes(item.id) ||
                        (item as { owned?: boolean }).owned === true;

                      return (
                        <div
                          key={item.id}
                          className="space-y-3 px-5 py-4 transition-colors hover:bg-[#EBE8E1]/35"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded-[3px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                    item.is_live_seller
                                      ? "border-[#E0441A]/40 bg-[#E0441A]/12 text-[#C53611]"
                                      : "border-[#CFCAC0] bg-[#EBE8E1] text-[#4A4945]"
                                  }`}
                                >
                                  {item.is_live_seller ? "LIVE SELLER" : "DEMO SEED"}
                                </span>
                                <span
                                  translate="no"
                                  className="font-mono text-[11px] font-medium text-[#74716B]"
                                >
                                  {item.id}
                                </span>
                                <span
                                  translate="no"
                                  className="rounded-[3px] border border-[#CFCAC0] bg-[#FBFAF7] px-1.5 py-0.5 font-mono text-[10.5px] text-[#4A4945]"
                                >
                                  {item.masked_code}
                                </span>
                              </div>

                              <h3 className="font-display text-sm font-semibold text-[#141413]">
                                {item.name}
                              </h3>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4A4945]">
                                <span className="font-medium text-[#141413]">
                                  {item.product_name}
                                </span>
                                <span className="font-mono text-[11px] tabular-nums">
                                  MOQ {item.moq.toLocaleString("en-IN")} –{" "}
                                  {item.capacity.toLocaleString("en-IN")} {item.unit}
                                </span>
                                <span className="font-mono text-[11px] tabular-nums">
                                  {item.lead_time_days}d lead
                                </span>
                                <span>
                                  {item.city} (+{Math.max(0, item.serviceable.length - 1)} hubs)
                                </span>
                              </div>
                            </div>

                            <div className="text-left sm:text-right">
                              <div className="font-display text-lg font-semibold text-[#141413] tabular-nums">
                                {formatInrExact(item.unit_price)}
                                <span className="ml-0.5 font-mono text-[11px] font-normal text-[#74716B]">
                                  /{item.unit}
                                </span>
                              </div>
                              <span
                                className={`mt-1 inline-flex rounded-[3px] border px-2 py-0.5 font-mono text-[10.5px] font-medium ${availMeta.badgeClass}`}
                              >
                                {availMeta.label}
                              </span>
                            </div>
                          </div>

                          {/* Observed Telemetry + 1-Click Availability Controls */}
                          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#CFCAC0]/70 pt-2.5">
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#4A4945] tabular-nums">
                              <span>
                                Quotes:{" "}
                                <strong className="font-semibold text-[#141413]">
                                  {item.observed_quotes ?? 0}
                                </strong>
                              </span>
                              <span>
                                Fulfilments:{" "}
                                <strong className="font-semibold text-[#166534]">
                                  {item.observed_fulfilments ?? 0}
                                </strong>
                              </span>
                              <span>
                                Avg Reply:{" "}
                                <strong className="font-semibold text-[#141413]">
                                  {formatResponseSpeed(item.avg_response_seconds)}
                                </strong>
                              </span>
                              <span className="text-[#74716B]">
                                Rel {(item.reliability * 100).toFixed(0)}% · Resp{" "}
                                {(item.response_probability * 100).toFixed(0)}%
                              </span>
                            </div>

                            {canManage ? (
                              <div
                                role="group"
                                aria-label={`Stock availability for ${item.name}`}
                                className="inline-flex flex-wrap items-center gap-1"
                              >
                                {isPatching ? (
                                  <Loader2
                                    size={13}
                                    className="mr-1 text-[#4A4945] motion-safe:animate-spin"
                                    aria-hidden="true"
                                  />
                                ) : null}
                                {(
                                  ["available", "limited", "made_to_order", "unknown"] as const
                                ).map((statusOption) => {
                                  const meta = AVAILABILITY_META[statusOption];
                                  const isCurrent = availKey === statusOption;
                                  return (
                                    <InspectorTooltip
                                      key={`${item.id}-${statusOption}`}
                                      title={`Set ${item.id} → ${meta.label}`}
                                      description={meta.tipDesc}
                                      meta={`PATCH /api/v1/marketplace/seller/listings/${item.id}/availability`}
                                    >
                                      <button
                                        type="button"
                                        disabled={isPatching || isCurrent}
                                        onClick={() =>
                                          void handleAvailabilityChange(item.id, statusOption)
                                        }
                                        className={`rounded-[4px] border px-2 py-1 font-mono text-[10.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/45 disabled:cursor-default ${
                                          isCurrent
                                            ? meta.activePillClass
                                            : "border-[#CFCAC0] bg-[#F5F3EE] text-[#4A4945] hover:border-[#141413] hover:text-[#141413] disabled:opacity-50"
                                        }`}
                                      >
                                        {meta.shortLabel}
                                      </button>
                                    </InspectorTooltip>
                                  );
                                })}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] px-2.5 py-1 font-mono text-[10.5px] font-medium text-[#74716B]">
                                <Lock size={11} strokeWidth={1.75} aria-hidden="true" />
                                <span>Other Factory · View Only</span>
                              </span>
                            )}
                          </div>

                          {availKey === "unknown" ? (
                            <p className="font-mono text-[11px] text-[#B91C1C]">
                              Stock paused — this SKU is excluded from Module 1 Buyer RFQ
                              eligibility until re-enabled.
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </motion.section>
        ) : null}

        {/* ======================== TAB 3: ANTI-LEAKAGE ARCHITECTURE ======================== */}
        {activeTab === "architecture" ? (
          <motion.section
            key="tab-architecture"
            role="tabpanel"
            aria-label="Why Transactions Stay On-Platform Architecture"
            {...tabMotionProps}
            className="space-y-6"
          >
            {/* Architectural Ledger — Sharp Editorial Hairline Rows */}
            <div className="overflow-hidden rounded-[6px] border border-[#CFCAC0] bg-[#F5F3EE]">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#CFCAC0] bg-[#EBE8E1]/70 px-6 py-5">
                <div className="max-w-3xl">
                  <div className="font-mono text-[11px] text-[#E0441A]">
                    Anti-Disintermediation System Specification
                  </div>
                  <h2 className="mt-1 font-display text-2xl font-semibold text-[#141413]">
                    Four Structural Pillars Keeping B2B Trade Inside MarketFlow
                  </h2>
                  <p className="mt-1 text-sm text-[#4A4945]">
                    Industrial B2B marketplaces fail when buyers extract phone numbers after
                    discovery and transact offline. MarketFlow couples cryptographic masking,
                    pre-DB sanitization, Escrow-backed logistics, and telemetry ranking into one
                    enforceable loop.
                  </p>
                </div>

                <InspectorTooltip
                  title="Test Anti-Leakage Live in Inbox"
                  description="Switch back to Tab 1 and click 'Test Leakage Filter' on any open RFQ to watch server-side redaction happen live."
                  meta="Interactive Verification"
                >
                  <button
                    type="button"
                    onClick={() => setActiveTab("inbox")}
                    className="mf-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A]/50"
                  >
                    <span>Test Filter Live in Quote Desk</span>
                    <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </InspectorTooltip>
              </div>

              <div className="divide-y divide-[#CFCAC0]">
                {ANTI_LEAKAGE_PILLARS.map((pillar) => (
                  <div
                    key={pillar.index}
                    className="grid gap-4 px-6 py-6 md:grid-cols-12 md:items-start"
                  >
                    <div className="md:col-span-4">
                      <div className="flex items-baseline gap-3">
                        <span className="font-mono text-sm font-semibold text-[#E0441A] tabular-nums">
                          {pillar.index}
                        </span>
                        <h3 className="font-display text-base font-semibold text-[#141413]">
                          {pillar.title}
                        </h3>
                      </div>
                      <div
                        translate="no"
                        className="mt-2 inline-flex rounded-[3px] border border-[#CFCAC0] bg-[#EBE8E1] px-2 py-0.5 font-mono text-[11px] text-[#4A4945]"
                      >
                        {pillar.tag}
                      </div>
                    </div>

                    <div className="space-y-2 md:col-span-5">
                      <p className="text-sm leading-relaxed text-[#141413]">{pillar.summary}</p>
                      <div className="font-mono text-[11px] text-[#74716B]">
                        Enforcement: {pillar.mechanism}
                      </div>
                    </div>

                    <div className="border-t border-[#CFCAC0] pt-3 md:col-span-3 md:border-l md:border-t-0 md:pl-5 md:pt-0">
                      <div className="font-mono text-[10.5px] text-[#166534]">
                        Lock-in Guarantee
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#4A4945]">
                        {pillar.guarantee}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Guardrail Enforcement Summary Band (Matte Carbon) */}
            <div className="mf-carbon flex flex-wrap items-center justify-between gap-6 px-6 py-5">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 font-mono text-[11px] text-[#E0441A]">
                  <ShieldCheck size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>Live Workspace Enforcement Telemetry</span>
                </div>
                <p className="text-sm text-[#CFCAC0]">
                  Every metric below updates deterministically from live Deal Room mutations.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-6 font-mono tabular-nums">
                <div>
                  <div className="text-[10.5px] text-[#A9A396]">Escrow Rate</div>
                  <div className="text-lg font-semibold text-[#F5F3EE]">
                    {((summary?.escrow_fee_rate ?? 0.015) * 100).toFixed(1)}%
                  </div>
                </div>
                <div className="h-8 w-px bg-white/15" aria-hidden="true" />
                <div>
                  <div className="text-[10.5px] text-[#A9A396]">Blocked Leaks</div>
                  <div className="text-lg font-semibold text-[#E0441A]">
                    {(summary?.leakage_attempts_blocked ?? 0).toLocaleString("en-IN")}
                  </div>
                </div>
                <div className="h-8 w-px bg-white/15" aria-hidden="true" />
                <div>
                  <div className="text-[10.5px] text-[#A9A396]">Protected GMV</div>
                  <div className="text-lg font-semibold text-[#F5F3EE]">
                    ₹{(summary?.escrow_gmv_inr ?? 0).toLocaleString("en-IN")}
                  </div>
                </div>
                <InspectorTooltip
                  title="Run End-to-End Buyer & Seller Test"
                  description="Open the Buyer RFQ Matcher to discover live listings, attempt an off-platform leak, and lock Escrow end-to-end."
                  meta="Route: /procurement"
                >
                  <Link
                    href="/procurement"
                    className="mf-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5F3EE]/60"
                  >
                    <span>Test Buyer Side</span>
                    <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                </InspectorTooltip>
              </div>
            </div>
          </motion.section>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
