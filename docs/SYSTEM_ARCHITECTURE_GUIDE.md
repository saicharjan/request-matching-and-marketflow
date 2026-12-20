# MarketFlow — Complete Scratch-to-Production System Architecture & Component Guide

> **Live Production URL:** `https://marketflow-platform.vercel.app`  
> **Repository:** `https://github.com/saicharjan/request-matching-and-marketflow`  
> **Supabase Project:** `ocghzdkxgrzvugkxppun`  
> **Domain Focus:** Delhi NCR Two-Sided Industrial B2B Procurement + Real-Time Fleet Dispatch Matching

This document explains **every single layer, file, algorithm, database table, security defense, 3D visual engine, and operational flow** in MarketFlow—starting from why the product is structured as two separate matching engines inside a modular monolith, down to the exact line-level mechanics of each frontend page and backend service.

---

## 1. Product Philosophy & Core Architectural Thesis

A marketplace does not simply connect two people; it continuously decides **how to parse noisy demand, filter eligible supply, optimize allocations under scarcity, prevent platform leakage, and verify whether individual greedy wins harm overall system health.**

MarketFlow intentionally unites **two contrasting marketplace problems** under one shared platform (`Next.js 16` + `FastAPI` + `Supabase Postgres`) while keeping their matching engines strictly separated:

| Dimension | Module 1: B2B Procurement & Two-Sided Escrow | Module 2: Real-Time NCR Fleet Dispatch |
|---|---|---|
| **Marketplace Type** | High-consideration, asymmetric B2B sourcing | High-frequency, perishable on-demand allocation |
| **Time Horizon** | Minutes to hours (clarification → quote → Escrow lock) | Milliseconds to seconds (8s batch window) |
| **Core Failure Mode** | Unqualified inquiries, MOQ/spec mismatches, **off-platform WhatsApp/phone leakage**, conflating fast talkers with reliable factories | Greedy nearest-driver allocation stranding peripheral zones during demand spikes |
| **Core Algorithm** | Multilingual Hinglish NLU + Hard Eligibility Gate + 7-Factor Weighted Ranker + Double-Blind Escrow Deal Rooms | Discrete-Event `heapq` Simulator comparing Greedy Nearest vs. Pure-Python Rectangular **Kuhn-Munkres (Hungarian)** Bipartite Assignment |
| **Primary Metric** | Slot Extraction Accuracy (`100%` on 25 adversarial cases), Recall@5 (`100%`), Leakage Blocks, Escrow GMV | `p95` Pickup Wait by Zone (`-247.9s` saved on Connaught Surge), Completion Rate, Driver Utilisation, Incentive Cost/Completion |

**Why a Modular Monolith instead of Microservices?**  
At portfolio & early-product scale, a single FastAPI ASGI app (`backend/app/main.py`) mounted inside Vercel Services alongside Next.js 16 (`vercel.json`) gives zero network-hop overhead, shared OWASP security middleware, shared telemetry & Supabase client, and sub-20ms cold latency—while keeping `backend/app/modules/procurement/`, `backend/app/modules/marketplace/`, and `backend/app/modules/dispatch/` completely isolated in business logic.

---

## 2. End-to-End Request Lifecycle

Every click in the browser follows one deterministic path from Vercel's edge down to Postgres and back:

```mermaid
flowchart LR
    B["Browser (Next.js 16 + React 19 + Three.js + MapLibre)"]
    V["Vercel Services Router (vercel.json)"]
    FE["Next.js App Router (frontend/)"]
    MW["FastAPI SecurityHardeningMiddleware (backend/app/shared/security.py)"]
    API["FastAPI v1 Routers (procurement / marketplace / simulator / telemetry)"]
    ENG["Isolated Domain Engines (NLU, Anti-Leakage, Seller RBAC, heapq Dispatch)"]
    DB["Supabase Postgres + RLS + SECURITY DEFINER RPCs"]

    B --> V
    V -->|"/* (Pages & Assets)"| FE
    V -->|"/api/* & /health"| MW
    MW -->|"64KB Stream Guard + Rate Limiter + OWASP Headers"| API
    API --> ENG
    ENG -->|"REST / RPC (fail-safe memory fallback)"| DB
```

### Routing Contract (`vercel.json`)
- `/health` → Python FastAPI serverless entrypoint (`api/index.py` → `backend/app/main.py`)
- `/api/(.*)` → Python FastAPI serverless entrypoint (`api/index.py`)
- `/(.*)` → Next.js 16 frontend (`frontend/`)
- **Stateless Serverless Resilience:** Vercel Python containers can cold-start at any time. MarketFlow handles this cleanly:
  1. Multi-turn Module 1 buyer sessions serialize and sign session state (HMAC-validated client-carried state) so clarifying turns never 404/500 across serverless instances.
  2. Seller accounts, live SKU listings, and masked deal rooms persist to Supabase Postgres via `SECURITY DEFINER` RPCs (and re-hydrate seed demo deals safely inside `_get_or_seed_deal_locked()` if a cold container receives a mutation).
  3. Analytics and Experiment Lab pre-populate deterministic baseline benchmarks on cold start while dynamically appending live runs during active sessions.

---

## 3. Complete Repository Map

| Path | Responsibility |
|---|---|
| `vercel.json` & `api/index.py` | Vercel Services config binding Next.js frontend and FastAPI Python serverless entrypoint |
| `frontend/src/app/page.tsx` | Flagship `/` Overview: 4-Act Continuous 3D Cinema, 3D NCR Maquette, Interactive Bipartite Solver, Editorial Corridor Reel, 3D Satellite Map |
| `frontend/src/app/procurement/page.tsx` | Module 1 Buyer RFQ Matcher, 7-Weight Tuning Panel, NCR Catalog, Masked Deal Rooms, 1-Click Reverse-Auction Broadcast & Quote Matrix, Printable Escrow Certificate & Gate-Pass Modal |
| `frontend/src/app/seller/page.tsx` | Dedicated Seller Factory Hub: PBKDF2 + GSTIN Auth Gate + 1-Click Verified Demo Consortium, Live SKU Publisher & Availability Switcher, Incoming Masked RFQ Quote Desk, Anti-Leakage Thread, Fleet Dispatch Handoff |
| `frontend/src/app/dispatch/page.tsx` | Module 2 Real-Time NCR Dispatch Simulator: 6-Zone 3D MapLibre Satellite Corridor Map + Event Replay + Greedy vs. Batched comparison + Incentives |
| `frontend/src/app/experiments/page.tsx` | Paired-Seed Multi-Run A/B Experiment Lab + 25-Case Adversarial Multilingual NLU Evaluation Runner |
| `frontend/src/app/analytics/page.tsx` | Public Read-Only Aggregate Performance Benchmarks (zero PII, zero export buttons) |
| `frontend/src/app/auth/page.tsx` | Unified 3-Role Access Portal (Buyer Supabase Account, Seller Factory Account, Owner Admin link + cross-tab state sync) |
| `frontend/src/app/admin/page.tsx` | Owner-Only RBAC Telemetry & Two-Sided Escrow Compliance Console (HMAC-SHA256 Bearer auth, JSON/CSV exports, Seller & Deal Room audit ledger) |
| `frontend/src/components/AppShell.tsx` | Global sticky header with `--mf-header-h` `ResizeObserver`, 3-role status pills, Hover Guide toggle, Framer Motion route transitions, and `print:hidden` print safety |
| `frontend/src/components/MarketFlowCinemaStage.tsx` | Single continuous Three.js WebGL + GLSL 4-Act scrollytelling stage (`PP · 500 KG` hero pod unbroken from Act I optical gantry → Act II Escrow Vault → Act III Electric Van Flatbed → Act IV Delhi NCR Ring-Road Shader) |
| `frontend/src/components/NcrDiorama3D.tsx` | Interactive 3D PBR architectural maquette of Delhi NCR industrial corridors |
| `frontend/src/components/BipartiteSandbox.tsx` | Interactive 2D drag-and-drop bipartite matching playground comparing Greedy vs. Optimal Hungarian edges live |
| `frontend/src/components/CityZoneMap.tsx` | MapLibre GL 3D Esri World Imagery satellite corridor map of Delhi NCR (Connaught Place, Bawana, Noida, Udyog Vihar, Faridabad, Okhla) |
| `frontend/src/components/InspectorTooltip.tsx` | Toggleable site-wide Hover Guide inspector explaining what every button, API endpoint, and metric does before clicking |
| `frontend/src/lib/` | Typed API client (`api.ts`), Buyer Supabase Auth (`auth.ts`), Seller RBAC client (`seller-auth.ts`), Admin Bearer client (`admin.ts`), Lenis single-rAF scroll engine (`scroll-engine.ts`), Telemetry beacon (`telemetry.ts`), Cross-page workflow handoff (`workflow.ts`) |
| `backend/app/main.py` | FastAPI app factory, CORS allowlist, production OpenAPI lock (`docs_url=None` on Vercel), middleware mounting |
| `backend/app/shared/security.py` | ASGI `SecurityHardeningMiddleware`: OWASP response headers, streaming 64 KB body-size `413` guard, spoof-resistant IP extraction, sliding-window rate limiters (`GLOBAL`, `ADMIN_LOGIN`, `SELLER_LOGIN`, `SELLER_REGISTER`), `Cache-Control: no-store` on sensitive prefixes |
| `backend/app/shared/store.py` | Supabase REST/RPC adapter + local memory/JSONL persistence fallback + deterministic cold-start benchmarks |
| `backend/app/modules/procurement/` | Multilingual NLU (`extractor.py`), Multi-turn Clarifier (`clarifier.py`), Catalog Loader (`catalog.py`), Eligibility Filter + No-Match Diagnostics (`supplier_search.py`), 7-Factor Weighted Ranker (`ranking.py`), Metrics (`metrics.py`) |
| `backend/app/modules/marketplace/` | Double-Blind Deal Rooms + Reverse-Auction Broadcast + Escrow Lock/Refund + Live SKU Catalog (`service.py`), 6-Rule NFKC Contact Redaction Guard (`anti_leakage.py`), PBKDF2 + GSTIN + HMAC-SHA256 Seller Auth & Ownership RBAC (`seller_auth.py`) |
| `backend/app/modules/dispatch/` | Discrete-Event `heapq` Engine (`simulator.py`, `events.py`), Delhi NCR Zones (`zones.py`), Calibrated Haversine Corridor ETA Proxy (`eta.py`), Vehicle Eligibility (`eligibility.py`), Greedy Nearest (`nearest_matcher.py`), Pure-Python Rectangular Kuhn-Munkres Solver (`batch_matcher.py`), Rule-Based Deficit Incentives (`incentives.py`), Zone-Level `p90`/`p95` Metrics (`metrics.py`) |
| `database/migrations/` | Versioned Postgres SQL migrations (`001_initial_schema.sql`, `002_two_sided_marketplace.sql`, `003_seller_accounts_and_auth.sql`) applied live to Supabase |
| `data/` | Synthetic Delhi NCR supplier catalog (`suppliers.csv`), 25 adversarial evaluation cases (`evaluation_cases.jsonl`), NCR zones (`zones.json`), and 7 dispatch scenarios (`scenarios.json`) |
| `backend/tests/` | Automated `pytest` suites covering Module 1 NLU/ranking, Module 2 dispatch/Hungarian math, and Two-Sided Marketplace RBAC/IDOR/Anti-Leakage/Escrow |

---

## 4. Visual Identity, Frontend Engineering & 3D Cinema Engine

### 4.1 Industrial Editorial Design Language
MarketFlow deliberately rejects generic dark-navy/neon AI templates in favor of a tactile **Industrial Editorial** visual system rooted in Indian industrial dispatch manifests and architectural drafting tables:
- **Surfaces:** Warm Stone Paper (`#EBE8E1` / `#F4F3EE`), Carbon Slate (`#0B0C0E` / `#141413`), Hairline Rules (`#CFCAC0`)
- **Semantic Accents:** Signal Vermilion (`#E0441A` for active industrial CTAs, surge alerts, and Escrow actions) and Verified Emerald (`#166534` for confirmed stock, verified GSTINs, and locked Escrow)
- **Typography:** `Space Grotesk` (display headings), `Plus Jakarta Sans` (interface legibility), and `IBM Plex Mono` (tabular INR figures, GSTINs, Gate-Pass codes, and timestamps—zero cursive/italic gimmicks)

### 4.2 Scroll Choreography & Single-rAF Engine (`scroll-engine.ts`)
- **Lenis Smooth Scrolling:** `startScroll()` initializes a single requestAnimationFrame loop driving Lenis smooth wheel physics (`lerp: 0.1`), emitting normalized progress `p ∈ [0, 1]` to all subscribed scroll animations.
- **Boundary Precision:** Fast scroll flicks explicitly emit exact `0` and `1` edges so pinned animations never stick at `p = 0.03` or `p = 0.97`.
- **Dynamic Header Sync:** `AppShell.tsx` attaches a `ResizeObserver` to `<header>` and writes its live height to CSS variable `--mf-header-h`, guaranteeing sticky cinema viewports (`height: calc(100dvh - var(--mf-header-h, 52px))`) align pixel-perfectly on both `1440px` desktop and `390px` mobile without gaps or clipping.
- **Route Transitions:** Non-landing routes animate cleanly via Framer Motion (`220ms`, cubic-bezier `[0.22, 1, 0.36, 1]`), and `resetScrollForRoute()` resets Lenis cleanly on route change.

### 4.3 Continuous 4-Act Three.js + GLSL Cinema (`MarketFlowCinemaStage.tsx`)
Instead of disjoint scenes that hard-cut or pop between scroll sections, **one continuous physical 3D hero object** (`heroPod`, a procedural CanvasTexture aluminum/slate shipping module labeled `PP · 500 KG · MASKED RFQ · OKHLA · MOQ ✓`) travels uninterrupted through all four Acts:

1. **Act I (`p = 0.00–0.22`) — Optical Requirement Extraction:**  
   Noisy floating Hinglish tokens glide through a precision overhead optical laser gantry onto an architectural paper plinth; an ineligible red block (failing MOQ) is physically deflected off-belt while the verified `heroPod` locks onto the right rail.
2. **Act II (`p = 0.22–0.50`) — Two-Sided Bidding & Anti-Leakage Escrow Vault:**  
   The gantry lifts smoothly off-frame (`m12` blend), `heroPod` glides smoothly to the left vault bay (`x = -1.42`), competing masked Seller Quote Pods (`NCR-S01`, `NCR-S04`, `NCR-S07`) glide in from the right, and an interlocking Vermilion/Carbon **Escrow Vault Arch** descends to seal `heroPod` and the winning quote together while non-winning pods glide off-right.
3. **Act III (`p = 0.50–0.76`) — 90° Overhead Spherical Pivot & Electric Van Flatbed Docking:**  
   The camera executes a continuous spherical orbit to a pure top-down 90° aerial angle as the paper shadow catcher cross-blends into a 3-lane NCR asphalt corridor (`m23`). `heroPod` rotates `-90°`, scales cleanly onto the exact cargo flatbed of the center Electric Freight Van (`hy = 0.754 * (1 - vanExit)`, Z-locked to `centerVanZ - 0.35 * vanScale`), and travels down non-crossing parallel fleet corridors flanked by warm-paper editorial curtains.
4. **Act IV (`p = 0.76–1.00`) — Aerial Pull-Out & Custom GLSL Delhi NCR Topographic Shader:**  
   The asphalt mesh cross-dissolves (`depthWrite: false`, ordered `renderOrder`) into a custom WebGL fragment shader (`act4Rig`) rendering concentric Delhi NCR Ring Roads, Connaught Place radial core pulses, and six rising 3D hub towers (`Connaught`, `Bawana`, `Noida`, `Gurugram`, `Faridabad`, `Okhla`) with direct portal links to all four live workspaces.

**Performance & Accessibility Guarantees:**
- Frame-rate-independent exponential damping (`k = 1 - Math.exp(-10 * dt)`) keeps camera motion identical on 60 Hz, 120 Hz, and 144 Hz monitors.
- `IntersectionObserver` pauses WebGL rendering automatically the moment the hero scrolls off-screen (zero idle GPU burn).
- `prefers-reduced-motion` switches to on-demand rendering with zero idle animation loops.

---

## 5. Module 1: B2B Buyer & Supplier Intelligence (`backend/app/modules/procurement/`)

### 5.1 Multilingual Hinglish NLU Extractor (`extractor.py`)
Industrial buyers in Delhi NCR rarely type clean English forms—they write mixed Hinglish with typos, Indian units, and mid-sentence corrections (e.g., `"500 kg nahi 2.5 metric tonnes PP granules food-grade Noida urgent"`).

The deterministic extraction pipeline runs in **~9–16 ms (`p95 = 15.7 ms`, `$0.00` API cost)** with an optional LLM provider hook (`shared/llm.py`):
1. **Unicode & Case Normalization + Negation Handling:** Detects Hinglish reversal phrases (`"nahi"`, `"not"`, `"instead of"`, `"change to"`) so corrected quantities or cities overwrite earlier clauses rather than producing ambiguity.
2. **Product & Spec Resolution:** Matches canonical industrial catalog items (`PP granules`, `Corrugated boxes`, `HDPE drums`, `LDPE film`, `Kraft paper rolls`, `Stretch wrap`, `PVC pipes`, `BOPP tape`, etc.) using keyword dictionaries + `difflib.get_close_matches` fuzzy typo recovery.
3. **Unit Normalization & Conversion:** Converts `"metric tonnes"`, `"MT"`, `"ton"`, `"tons"` → `kg` (`× 1000`), and canonicalizes plural units (`pieces` → `piece`, `sheets` → `sheet`, `meters`/`metres` → `meter`, `rolls` → `roll`, `drums` → `drum`) so buyer RFQs always align with Seller Hub listings.
4. **Delhi NCR Hub Normalization:** Maps industrial area aliases (e.g., `"Okhla Phase 2"`, `"Patparganj"`, `"Manesar"`, `"Udyog Vihar"`, `"Sector 63"`) onto MarketFlow's canonical Delhi NCR hubs (`Okhla`, `Noida`, `Gurugram`, `Faridabad`, `Bawana`, `Mayapuri`, `Delhi`, `Ghaziabad`).

### 5.2 Multi-Turn Clarification Engine (`clarifier.py`)
- Evaluates whether required slots (`product`, `quantity`, `unit`, `city`) are complete.
- If missing, generates targeted, non-repetitive clarifying questions and merges subsequent turns while honoring **mid-turn constraint reversals** (e.g., buyer switching from `500 kg` to `2000 kg` or from `Bawana` to `Noida` on turn 2).
- Works identically on stateless Vercel containers by carrying validated session state in the API exchange.

### 5.3 Two-Stage Matching Architecture (`supplier_search.py` & `ranking.py`)

MarketFlow deliberately separates **Hard Eligibility Filtering (Process A)** from **Weighted Soft Ranking (Process B)**:

- **Process A — Hard Eligibility Gate (`supplier_search.py`):**  
  Eliminates unsuitable suppliers BEFORE scoring:
  1. Product category match + required technical specs present (e.g., `food-grade`, `5-ply`, `moisture-resistant`).
  2. Valid stock availability (`available`, `limited`, or `made_to_order` — excludes `paused` / `unavailable`).
  3. Quantity fits supplier's `moq <= qty <= max_capacity` AND canonical units match.
  4. Supplier services the buyer's requested NCR delivery hub.
  - **Transparent Failure Diagnosis (`diagnose_no_match()`):** Whenever zero suppliers pass Process A, MarketFlow computes and returns the *exact* elimination breakdown (e.g., `"3 factories match PP granules in Noida, but minimum MOQ is 500 kg vs. your requested 50 kg"`), turning dead ends into actionable feedback.

- **Process B — 7-Factor Tunable Weighted Ranker (`ranking.py`):**  
  Eligible suppliers receive a normalized composite score:
  $$\text{Score} = \sum_{k=1}^{7} w_k \cdot s_k$$
  where the 7 signals are:
  1. `product_relevance` (exact spec & keyword overlap)
  2. `availability` (`available` > `limited` > `made_to_order`)
  3. `price` (min-max normalized price competitiveness across eligible quotes)
  4. `delivery` (same-hub proximity + lead time)
  5. `response` (**Response Probability** — how quickly/reliably the factory replies)
  6. `quality` (certifications & industrial quality grade)
  7. `reliability` (**Fulfilment Reliability** — independent historical on-time order completion)

  **Key Marketplace Principle:** `response` and `reliability` are **strictly decoupled**. A factory that replies in 2 minutes but misses deliveries cannot artificially outrank a slower-replying factory with a 98% fulfilment track record. Buyers can tune all 7 weights live via sliders on `/procurement` and watch the shortlist re-rank immediately.

---

## 6. Two-Sided Seller Hub & Anti-Disintermediation Engine (`backend/app/modules/marketplace/`)

A classic flaw in B2B lead marketplaces (like traditional directory platforms) is **platform leakage**: a buyer discovers a factory's name and phone number, moves the deal onto WhatsApp, and the platform loses monetization, trust data, and fulfilment visibility.

MarketFlow solves this with a **5-Layer Closed-Loop Anti-Disintermediation System**:

1. **Layer 1 — Double-Blind Identity Masking (`service.py`):**  
   - Every public catalog route (`GET /api/v1/procurement/catalog`) and match result (`POST /api/v1/procurement/match`) strips real factory names and replaces them with verified opaque handles (`VERIFIED-S01 · Noida Cluster`).
   - Buyers appear to factories strictly as masked aliases (`BUYER-NCR-7F2A`).
   - Real factory identities are revealed **only inside a deal room after Escrow Lock (`status ∈ {escrow_locked, dispatched, delivered}`)**, or inside the Owner Admin Compliance Ledger.
2. **Layer 2 — Server-Side 6-Rule NFKC Contact-Leakage Guard (`anti_leakage.py`):**  
   Before any buyer or seller message is persisted to memory or Supabase, `redact_contact_leakage()` normalizes Unicode compatibility characters (`unicodedata.normalize("NFKC", text)` — defeating full-width digits like `９８１１` or obfuscated symbols) and applies 6 redaction patterns:
   - Indian mobile & landline numbers (`+91`, `0`, spaces, hyphens, or dots between digits)
   - Spelled-out digit evasion sequences (e.g., `"nine eight one one..."`)
   - Email addresses (`user@domain.tld` and `"at ... dot ..."`)
   - WhatsApp / Telegram / social handles (`wa.me`, `t.me`, `@handle`, `"ping me on whatsapp"`)
   - UPI IDs (`name@okhdfcbank`, `name@ybl`, `name@paytm`, etc.)
   - External URLs & raw domains
   - Every intercepted message is scrubbed (`[REDACTED-OFF-PLATFORM-CONTACT]`), logged (`leakage_blocks_count += 1`), and surfaced in both Buyer/Seller Deal Rooms and the Owner Admin Compliance Ledger.
3. **Layer 3 — 1-Click Reverse-Auction Multi-Supplier Broadcast (`POST /api/v1/marketplace/deals/broadcast`):**  
   - On `/procurement`, a buyer can broadcast one RFQ simultaneously to the **Top 3 Masked Eligible Suppliers** under a shared `rfq_group_id` (e.g., `RFQ-GRP-FD0B87`).
   - Validation runs **atomically upfront** for all targets before creating a single deal—guaranteeing zero partial/orphan deals if one supplier ID is invalid.
   - Competing quotes appear in a **Side-by-Side Quote Comparison Matrix** automatically highlighting `BEST RATE` (lowest landed INR including 1.5% Escrow) and `FASTEST` (shortest lead days).
4. **Layer 4 — 1.5% Escrow Lock, Printable Gate-Pass Certificate & Safe Pre-Pickup Refund:**  
   - Locking Escrow generates a unique Escrow Reference (`MF-ESC-*`) and Verified NCR Dispatch Gate-Pass (`NCR-GP-*`), unlocks the verified factory's real identity, and opens the **Verified Escrow Certificate & NCR Dispatch Gate Pass Modal** complete with a deterministic inline SVG barcode, 18% GST + 1.5% Escrow tabular INR ledger, clipboard copy, and clean `@media print` styling (`AppShell` chrome auto-hidden via `print:hidden`).
   - **Pre-Pickup Cancellation (`POST /api/v1/marketplace/deals/{id}/cancel`):** Buyers can cancel an unquoted RFQ (`Cancel RFQ`) or cancel an Escrow-locked order **before fleet pickup** (`Cancel & Refund Escrow`), issuing an instant simulated Escrow refund audit trail while blocking post-dispatch cancellation (`422`).
   - **Strict Escrow Release Separation:** Only the **Buyer** can confirm final delivery and release Escrow funds—sellers cannot self-release their own Escrow (`dispatched` is the final seller transition). Closed deals (`delivered`, `cancelled`) reject further messages (`422`).
5. **Layer 5 — Closed-Loop Observed Telemetry (`service.py`):**  
   - Sending a binding quote on `/seller` records observed response speed (feeding `response_probability`).
   - Confirming delivery on `/procurement` records observed fulfilment success (feeding `reliability`).
   - Live SKUs published on `/seller` immediately merge into `catalog.py` (with canonical unit normalization), making new factory stock instantly matchable in Module 1 without restarting the server.

---

## 7. Three-Role Authentication & RBAC Isolation

MarketFlow implements three cleanly separated user roles so Buyer, Seller Factory, and Platform Owner boundaries never bleed into one another:

| Role | Portal Route | Auth Mechanism | Permissions & Data Scope |
|---|---|---|---|
| **Buyer** | `/auth` (Buyer tab) | Supabase Auth (`supabase.auth.signUp` / `signInWithPassword`) + anonymous exploration supported | Submit RFQs, tune weights, broadcast to Top 3 masked suppliers, negotiate inside Deal Rooms, lock/refund/release Escrow, submit match feedback |
| **Seller Factory** | `/seller` or `/auth` (Seller Factory tab) | Dedicated backend auth (`backend/app/modules/marketplace/seller_auth.py`): **120,000-iteration `PBKDF2-HMAC-SHA256`** salted password hashing, **15-character Indian GSTIN regex validation**, 12-hour **HMAC-SHA256 signed `Bearer` tokens**, plus a 1-click **Verified Demo Consortium** (`seller@ncr-demo.marketflow.in`, GSTIN `07AABCM2026F1Z5`) | Must authenticate to list/publish SKUs, toggle availability, read incoming Seller RFQs, quote deals, or dispatch pickups. **Strict IDOR Ownership Guard (`assert_seller_owns`):** Newly registered factories can ONLY manage SKUs they published (`403 Forbidden` if attempting to modify or quote another factory's SKU/deal). Competitor factories' real names are masked on `GET /seller/listings` (`owned: false`). |
| **Owner Admin** | `/admin` | `POST /api/v1/telemetry/admin/login` validates `MARKETFLOW_ADMIN_KEY` via constant-time `hmac.compare_digest` and issues a signed `HMAC-SHA256` Admin `Bearer` token | Exclusive access to `GET /api/v1/telemetry/export`, registered customer directory, raw RFQ blocker logs, Two-Sided Escrow & Sellers Compliance Ledger (displaying masked + real factory identities side-by-side), and JSON/CSV downloads. |

**Security Edge Cases Verified in Automated Tests:**
- Unauthenticated `GET /api/v1/marketplace/seller/listings` and `GET /api/v1/marketplace/deals?role=seller` return **`401 Unauthorized`**.
- Demo seller login (`demo: true`) does **not** clear the IP brute-force failure counter (`if not body.demo: SELLER_LOGIN_LIMITER.clear(ip)`), preventing lockout-reset bypasses.
- Malformed or non-ASCII `Authorization: Bearer` headers return clean **`401 Unauthorized`** (never `500 UnicodeEncodeError`).
- Seller registration writes to Supabase **atomically before updating local memory cache**, preventing cache poisoning if DB persistence fails.

---

## 8. Module 2: Real-Time NCR Fleet Dispatch Simulator & A/B Lab (`backend/app/modules/dispatch/`)

### 8.1 Discrete-Event Priority Queue Architecture (`simulator.py` & `events.py`)
Rather than running a slow wall-clock loop, Module 2 uses Python's standard-library **`heapq` min-heap priority queue**. Each event tuple `(timestamp_sec, seq_id, event_type, payload)` advances simulated time instantaneously across a 60-minute horizon (`3600s`), allowing paired multi-seed experiments to finish in milliseconds while logging every single state transition:

`REQUEST_ARRIVED` → `BATCH_WINDOW_TICK` → `OFFER_SENT` → `PARTNER_ACCEPTED` / `PARTNER_REJECTED` (re-queued!) → `PICKUP_COMPLETED` → `TRIP_COMPLETED` → `PARTNER_IDLE` (or `REQUEST_EXPIRED` / `TRIP_CANCELLED`).

### 8.2 Delhi NCR Spatial Model & Calibrated Corridor ETA Proxy (`zones.py` & `eta.py`)
Six real Delhi NCR industrial & commercial corridors are modeled (`Connaught Place Z1`, `Bawana Z2`, `Noida Sector 63 Z3`, `Gurugram Udyog Vihar Z4`, `Faridabad NIT Z5`, `Okhla Industrial Area Z6`):
- Distance uses the **Haversine great-circle formula** multiplied by a road-circuity factor, converted into travel time using zone-pair congestion multipliers and vehicle speeds (`bike`, `three_wheeler`, `mini_truck`).
- Explicitly labeled **`Simulated Proxy`** across every UI card and API payload to uphold strict data integrity.

### 8.3 Greedy Nearest vs. Pure-Python Rectangular Kuhn-Munkres (`nearest_matcher.py` & `batch_matcher.py`)
- **Algorithm A — Greedy Nearest Partner (`nearest_matcher.py`):**  
  Matches each incoming request immediately on arrival to the single closest eligible idle partner. Fast initial match (`0s` batching delay), but myopic: assigning a centrally located driver to a request that had a close alternative can strand a peripheral request with a 6+ minute wait.
- **Algorithm B — Batched Global Bipartite Matching (`batch_matcher.py`):**  
  Accumulates unmatched requests over a configurable batch window (default **`8s`**), constructs an $N \times M$ cost matrix (pickup ETA + fairness/wait-age bonus + ineligible infinity sentinels), and solves global minimum-cost maximum-cardinality matching using a **zero-dependency pure-Python rectangular Kuhn-Munkres (Hungarian) solver (`hungarian_rectangular`)**.
  - **Why pure Python instead of `scipy.optimize.linear_sum_assignment`?** Keeps the Vercel serverless bundle tiny (zero 100 MB+ NumPy/SciPy C-extension bloat) and cold starts fast, while solving realistic batch matrices in sub-millisecond time.
  - **Honest Trade-Off Measured:** On calm/balanced demand, the 8-second collection window slightly adds to initial wait time. During **`demand_spike`** (Connaught Place surge), global assignment prevents myopic stranding and cuts **`p95` pickup wait by `-247.9s`** on paired seeds!

### 8.4 Rule-Based Supply Incentives (`incentives.py`)
- Monitors per-zone supply-to-demand ratio; when a zone falls below threshold, offers a simulated repositioning/acceptance bonus.
- Explicitly models partner behavioral response probability (incentives never magically spawn drivers out of thin air) and tracks **Total Incentive Cost** and **Incentive Cost per Completed Trip** so product managers can evaluate unit economics.

### 8.5 Fair Paired-Seed Experimentation (`/experiments`)
Both Greedy and Batched algorithms execute against **identical deterministic random seeds** (exact same request arrival timestamps, pickup/dropoff coordinates, vehicle requirements, and driver starting positions), reporting means AND variance across multi-seed runs alongside per-zone `p90`/`p95` tail metrics.

---

## 9. Database Schema & Supabase RLS Architecture (`database/migrations/`)

All three SQL migrations are version-controlled in `database/migrations/` and applied live to Supabase Postgres (`ocghzdkxgrzvugkxppun`):

| Migration | Tables & Security Primitives | Purpose |
|---|---|---|
| `001_initial_schema.sql` & `supabase_setup.sql` | `marketflow_users`, `marketflow_events`, `marketflow_rfqs`, `marketflow_feedback` + RLS | Captures buyer account sign-ups, RFQ search/clarification logs, no-match blockers, and match feedback |
| `002_two_sided_marketplace.sql` | `marketflow_seller_listings`, `marketflow_deals` + RLS + `SECURITY DEFINER` RPCs (`mf_list_seller_listings`, `mf_upsert_seller_listing`, `mf_list_deals`, `mf_upsert_deal`) | Persists Seller Hub live SKU stock, masked Deal Rooms, negotiation threads, leakage redaction counts, Escrow references, and Gate Passes |
| `003_seller_accounts_and_auth.sql` | `marketflow_seller_accounts` + `rfq_group_id` column/index on `marketflow_deals` + RLS + `SECURITY DEFINER` RPCs (`mf_register_seller_account`, `mf_lookup_seller_by_email`, `mf_add_seller_owned_sku`) | Stores PBKDF2-salted Seller Factory credentials, validated GSTINs, owned SKU arrays, and links Reverse-Auction broadcast groups |

**Why `SECURITY DEFINER` RPCs + Strict RLS?**  
Row-Level Security (`ENABLE ROW LEVEL SECURITY`) blocks anonymous direct `SELECT`/`UPDATE` queries against sensitive tables (`marketflow_seller_accounts`, `marketflow_deals`) via the public Supabase anon key, while the FastAPI backend calls narrow, parameterized `SECURITY DEFINER` Postgres functions cleanly over HTTPS.

---

## 10. OWASP Cybersecurity & Anti-Abuse Hardening (`backend/app/shared/security.py`)

MarketFlow enforces defense-in-depth at the ASGI middleware layer (`SecurityHardeningMiddleware`):

| Control | Implementation | Verification |
|---|---|---|
| **Strict Security Headers** | Sets `Content-Security-Policy`, `Strict-Transport-Security` (`max-age=31536000; includeSubDomains; preload`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` on every response | Verified on live Vercel responses |
| **Sensitive Cache Isolation** | Automatically appends `Cache-Control: no-store, max-age=0` on all `/api/v1/telemetry` and `/api/v1/marketplace` responses so shared proxies/browsers never cache private quotes, deals, or admin exports | Verified via live header check |
| **Streaming Payload Cap (`413`)** | Wraps ASGI `receive()` to enforce a strict **64 KB** maximum request body across both `Content-Length` AND chunked transfer encoding—blocking memory-exhaustion / JSON bomb DoS before FastAPI parses JSON | Verified (`>64KB` POST → `413`) |
| **Spoof-Resistant Rate Limiting (`429`)** | Extracts real client IP prioritizing Vercel's trusted `x-vercel-forwarded-for` / `x-real-ip` headers (preventing trivial `X-Forwarded-For` header spoofing), enforcing sliding-window limits globally (`120 req/min`) plus strict brute-force lockouts on Admin Login, Seller Login (`5 failures → 15 min lockout`), and Seller Registration (`5 / 10 min`) | Verified by unit tests + live `429` assertions |
| **Zero Production Surface Enumeration** | Disables `/docs`, `/redoc`, and `/openapi.json` whenever `VERCEL` env var is set (`docs_url=None`), returning `404` | Verified on live production URL |
| **Timing-Safe Cryptography** | Constant-time `hmac.compare_digest` on all password hashes, HMAC Bearer tokens, and Admin Key checks | Audited across `security.py`, `seller_auth.py`, `telemetry.py` |

---

## 11. Local Development, Testing & Production Operations

### 11.1 Running Locally (PowerShell on Windows)
```powershell
# 1. Start FastAPI Backend (port 8000)
cd c:\Users\SAI\Projects\reqmatch\backend
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000

# 2. Start Next.js 16 Frontend (port 3000, proxying /api/* to localhost:8000)
cd c:\Users\SAI\Projects\reqmatch\frontend
npm run dev
```

### 11.2 Automated Verification Commands
```powershell
# Backend unit & security/RBAC/anti-leakage test suite
cd c:\Users\SAI\Projects\reqmatch\backend
uv run pytest -v

# 25-Case Multilingual Adversarial Procurement Evaluation Benchmark
cd c:\Users\SAI\Projects\reqmatch
backend\.venv\Scripts\python.exe scripts/evaluate.py

# Frontend strict TypeScript + ESLint + Next.js production build
cd c:\Users\SAI\Projects\reqmatch\frontend
npx eslint --max-warnings=0
npm run build
```

### 11.3 Production Deployment & Data Operations
- **Always-On Hosting:** MarketFlow is permanently hosted on **Vercel** (`https://marketflow-platform.vercel.app`) backed by **Supabase Postgres** (`ocghzdkxgrzvugkxppun`). Pushing to `origin/main` triggers automatic zero-downtime Vercel builds—it stays live 24/7 without needing your local machine or Antigravity running.
- **Required Vercel Environment Variables:** `SUPABASE_URL`, `SUPABASE_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `MARKETFLOW_ADMIN_KEY`, `MARKETFLOW_SIGNING_SECRET`.
- **Inspecting Real Users & Improving the Product:**
  1. Share `https://marketflow-platform.vercel.app` (buyers can sign up on `/auth`, factories can register/demo on `/seller`).
  2. Sign in to `https://marketflow-platform.vercel.app/admin` with your Owner Admin Key to inspect live signed-up users, failed RFQ blocker searches (`diagnose_no_match`), seller accounts, Escrow GMV, and blocked leakage attempts.
  3. Click **Download Full Telemetry JSON** or **Export Customers CSV** on `/admin` and share the file whenever you want new Hinglish phrasing patterns, supplier hubs, or ranking weight calibrations folded back into the next release.
