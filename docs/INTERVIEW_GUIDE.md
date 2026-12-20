# MarketFlow — Dense Engineering & Product Interview Guide

> **Live Production App:** https://marketflow-platform.vercel.app  
> **Purpose:** Everything you need to present **MarketFlow** end-to-end in a Product, APM, Marketplace, Backend, or Full-Stack interview—covering problem framing, architectural boundaries, algorithm math, empirical benchmarks, live cloud deployment, and deep follow-up Q&A.

---

## 1. Executive Summary: What It Is, What It Does, and How It Does It

- **What it is:** **MarketFlow** is a full-stack web application (**Next.js 16** frontend + **FastAPI** Python backend + **Supabase PostgreSQL 17** database + Auth, hosted on **Vercel**) built as a **Marketplace Intelligence & Matching Platform**.
- **What it does:** It solves two fundamentally different two-sided marketplace matching problems side by side inside one modular monolith:
  1. **Module 1 — B2B Buyer & Supplier Intelligence (`/procurement`):** Takes messy, incomplete buyer requirements in English, Hindi, or Hinglish across **Delhi NCR industrial hubs** (`Bawana`, `Noida`, `Okhla`, `Mayapuri`, `Gurugram`, `Faridabad`, `Ghaziabad`, `Delhi`)—including typos, unit conversions, and mid-conversation mind changes—asks targeted clarification questions, enforces hard operational eligibility (MOQ, capacity, specs, serviceable NCR hub), and ranks suppliers across 7 configurable weights that deliberately decouple *enquiry responsiveness* from *fulfilment reliability*.
  2. **Module 2 — Real-Time Supply-Demand Dispatch Simulator (`/dispatch` & `/experiments`):** Simulates the 6-hub **Delhi NCR Freight & Dispatch Grid** (`Z1 Bawana · Rohini`, `Z2 Connaught Place`, `Z3 Noida · Ghaziabad`, `Z4 Mayapuri · Naraina`, `Z5 Gurugram · Manesar`, `Z6 Okhla · Faridabad`) with incoming orders and moving vehicles to compare **Algorithm A (Greedy Nearest Available)** against **Algorithm B (Batched Minimum-Cost Maximum-Cardinality Bipartite Matching via Kuhn-Munkres)** under identical random seeds—tracking per-hub `p90`/`p95` wait equity, offer rejections, cancellations, and rule-based deficit incentives.
- **Why keep the two matching engines separate?**
  A B2B supplier responds in *hours* and optimizes trust, price competitiveness, and capacity fit. An on-demand delivery partner receives an offer for *seconds* and optimizes spatial-temporal wait time across a moving fleet. Sharing telemetry, schemas, auth, and UI chrome while keeping the matching engines decoupled prevents invalid domain assumptions from leaking across modules.

---

## 2. Live Production Stack & Architecture

| Layer | Technology | Exact Role & Why Chosen |
|---|---|---|
| **Frontend** | Next.js 16.5.1 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4 | Porcelain + obsidian cartographic workbench (`/`, `/procurement`, `/dispatch`, `/experiments`, `/analytics`, `/auth`, `/admin`, `/backend-test`), animated SVG 6-hub Delhi NCR map with Yamuna River, `<animateMotion>` vehicle particles, `<AnimatedNumber />` counters, and RBAC-gated Owner Admin Console |
| **Backend** | Python 3.14, FastAPI, Pydantic, `uvicorn` | Modular monolith exposing `/health`, `/api/v1/procurement/*`, `/api/v1/simulator/*`, `/api/v1/telemetry/*` (including Admin RBAC login & verified session tokens) |
| **Module 1 NLU** | Rule/Regex + negation-aware parser + `difflib` fuzzy alias fallback + unit normalizer + trigram cosine similarity + optional LLM (`shared/llm.py`) | Zero-dependency deterministic baseline (`100%` extraction accuracy, `100%` Recall@5 across 25 adversarial cases, `15.725 ms` p95 latency, `$0` query cost) with optional LM Studio / cloud LLM augmentation |
| **Module 2 Engine** | Python `heapq` discrete-event priority queue + pure-Python Kuhn-Munkres (`hungarian_rectangular`) | Simulates 60 minutes of city dispatch in milliseconds with zero heavy native C/SciPy wheels on Vercel serverless |
| **Database & Auth** | Supabase PostgreSQL 17 + Supabase Auth (`auth.users`, `customer_profiles`, `marketflow_telemetry`, `mf_searches`, `mf_feedback`, `mf_page_views`) | Email/password customer sign-up with auto-synced `customer_profiles` trigger, insert-only RLS for telemetry, and SHA-256 admin-key-gated `SECURITY DEFINER` RPC export |
| **Stateless Sessions** | HMAC-SHA256 signed `session_token` (`shared/store.py`) | Multi-turn buyer clarification survives stateless Vercel container cold starts without Redis and falls back gracefully on missing/tampered tokens |
| **Testing & Scripts** | `pytest` (17 tests) + `TestClient` + `scripts/{evaluate,run_simulation,seed_catalog}.py` | Automated verification across 25 buyer profiles, 7 dispatch scenarios, Hungarian optimality, paired-seed fairness, and admin-key security |
| **Hosting** | Vercel (`vercel.json` Services: Next.js `frontend` + FastAPI `backend`) | Single-origin deployment routing `/health` & `/api/*` to FastAPI and `/*` (including `/_next/static/*`) to Next.js |

---

## 3. Three Signature Engineering Choices (Explain These Out Loud)

### Choice 1: Why pure-Python `hungarian_rectangular` instead of `scipy.optimize.linear_sum_assignment`?
Installing `scipy` pulls in tens of megabytes of native C/Fortran wheels that bloat Python serverless bundles and slow cold starts on Vercel. Because a dispatch batch typically holds $5\text{–}40$ requests and $10\text{–}50$ available partners, an $O(n^3)$ pure-Python shortest-augmenting-path Kuhn-Munkres solver (`hungarian_rectangular` in [batch_matcher.py](file:///c:/Users/SAI/Projects/reqmatch/backend/app/modules/dispatch/batch_matcher.py)) runs in **sub-millisecond time** with zero external dependencies. Padding the $|R| \times (|P| + |R|)$ matrix with per-row dummy fallback columns priced at `100,000.0` (while infeasible edges cost `1e9` and valid edges cost `< 10,000`) guarantees that minimizing total cost **maximizes match cardinality first** and **minimizes collective pickup ETA + wait-age fairness second**.

### Choice 2: Why decouple `response_probability` from `reliability` in Module 1?
In B2B marketplaces, *enquiry responsiveness* and *fulfilment reliability* are distinct behaviors. A trader can reply to 95% of RFQs within minutes (`response_probability = 0.95`) while frequently failing on stock or quality (`reliability = 0.35`), whereas a specialized manufacturer replies slower (`0.55`) but fulfils consistently (`0.90`). Collapsing them into one score lets noisy brokers outrank reliable manufacturers and erodes buyer trust. Keeping them separate in [ranking.py](file:///c:/Users/SAI/Projects/reqmatch/backend/app/modules/procurement/ranking.py) ensures `S1 Apex Polymers` (`₹92/kg`, `available`, `reliability = 0.90`) outranks `S2 CheapPoly Traders` (`₹70/kg`, `limited`, `response = 0.95`, `reliability = 0.35`) under balanced weights.

### Choice 3: Why does Batched Bipartite Matching slightly add wait on low demand, yet crush Greedy Nearest (`-215.5s` `p95` wait) during `demand_spike`?
Batching intentionally holds incoming requests for `batch_window_seconds` (default `8s`) before solving global assignment. On sparse, balanced traffic there is little contention, so the collection window adds a small upfront match delay. During a localized `demand_spike` (3-seed paired benchmark `42–44` in Central `Z2`), Greedy Nearest myopically assigns the closest drivers to early arrivals, stranding subsequent requests into long cross-zone pickups and triggering cancellations. Batched Bipartite Matching optimizes nearby riders and drivers jointly, cutting **`p95` tail wait by `-215.5s`** (`829.5s` $\to$ `614.0s`), cutting **`avg_pickup_eta_s` by `-50.4s`**, and lifting **`match_completion_rate` by `+5.6 pp`** (`-199.2s` `p95` reduction across 5 seeds `42–46`).

---

## 4. Deep-Dive: How Each Component Works

### Module 1 — Procurement Pipeline (`backend/app/modules/procurement/`)
1. **Extraction (`extractor.py`):** Detects `en` / `hi` (Devanagari `\u0900`–`\u097f`) / `hinglish`, resolves product/city/spec aliases longest-match-first while skipping negated spans (`_is_negated_span`, e.g., *"500 kg nahi 2 ton"* or *"Mumbai nahi Pune"*), applies `difflib` fuzzy typo matching (`corugated`, `Banglore`, `granuels`, `Ahemdabad`), normalizes `ton`/`tonne`/`metric tonnes`/`mt` $\to$ `1000 kg`, and optionally augments via `shared/llm.py`.
2. **Clarification & Stateless Sessions (`clarifier.py`, `store.py`):** Merges multi-turn updates, handles product switches and mutually exclusive spec groups (`_EXCLUSIVE_SPEC_GROUPS`), and signs session state into an HMAC-SHA256 `session_token` so follow-up turns survive stateless Vercel container hops.
3. **Stage A Eligibility (`supplier_search.py`):** Enforces exact product, `availability != "unknown"`, `requested_specs <= supplier_specs`, unit match, `MOQ <= quantity <= capacity`, and serviceable city—with `diagnose_no_match()` pinpointing the exact failing constraint.
4. **Stage B Weighted Ranking (`ranking.py`):** Normalizes 7 configurable weights (`product`, `availability`, `price`, `delivery`, `response`, `quality`, `reliability`) and returns transparent `reasons` and `score_breakdown`.

### Module 2 — Dispatch Simulator (`backend/app/modules/dispatch/`)
1. **Discrete-Event `heapq` Engine (`events.py`, `simulator.py`):** Advances simulated time event-by-event (`REQUEST_ARRIVAL`, `BATCH_FLUSH`, `OFFER_RESPONSE`, `PICKUP_REACHED`, `TRIP_COMPLETED`, `REQUEST_TIMEOUT`, `INCENTIVE_CHECK`) across 60 simulated minutes.
2. **Simulated ETA Proxy (`eta.py`):** Haversine distance $\times$ corridor tortuosity (`1.22` same-zone, `1.32` neighbor, `1.48` cross-city) $\div$ congestion-adjusted zone speed. Clearly badged `Simulated Proxy` everywhere.
3. **Rule-Based Deficit Incentives (`incentives.py`):** Triggers bonuses when `available_supply / waiting_demand < 0.75`, repositioning idle partners from adjacent surplus zones probabilistically (`min(0.75, 0.20 + bonus / 120.0)`) and tracking `incentive_cost_per_completion`.
4. **Paired-Seed Fairness (`generate_scenario_stream`):** Clones identical partner fleets and arrival streams per `seed` into both algorithms so comparisons measure algorithm quality, not random luck.

---

## 5. Deep Marketplace, Systems & Product Interview Q&A

1. **"Why might the nearest driver not be the best driver?"**
   - If `R1` is 2 min from `D1` and 3 min from `D2`, while `R2` is 4 min from `D1` and 9 min from `D2`, greedy assignment picks `R1 -> D1` (2 min) and forces `R2 -> D2` (9 min) = **11 min total**. Global bipartite assignment picks `R1 -> D2` (3 min) and `R2 -> D1` (4 min) = **7 min total** (`-36%`), reducing cancellations.
2. **"Why measure `p90`/`p95` by zone instead of city-wide averages?"**
   - City-wide averages hide geographic starvation. A policy can improve mean ETA while pushing `Z2 Central` or `Z6 Airport` past `600s` `p95` wait, causing localized churn.
3. **"How do you persist customer data securely on Vercel and enforce Admin RBAC without exposing secrets?"**
   - Public visitors on `/analytics` only see aggregate benchmarks—no download button, no customer PII, and no raw search logs.
   - A dedicated Owner Admin Console (`/admin`) authenticates via `POST /api/v1/telemetry/admin/login` (constant-time `secrets.compare_digest` against `MARKETFLOW_ADMIN_KEY`), issuing a 12-hour HMAC-SHA256 signed `admin_token`.
   - `GET /api/v1/telemetry/export` and `GET /api/v1/telemetry/admin/session` strictly verify `Authorization: Bearer <admin_token>` (returning `401` otherwise, and the frontend never triggers a download unless `200` is verified), while Supabase enforces insert-only RLS for `anon`/`authenticated` and gates full database export behind a SHA-256 hash in `private.admin_config` via a `SECURITY DEFINER` RPC.
4. **"Why build a deterministic rule + fuzzy NLU baseline instead of calling an LLM on every query?"**
   - LLM-per-turn adds 300–1500 ms tail latency and linear token cost. Our deterministic baseline scores `100%` accuracy and `100%` Recall@5 across 25 adversarial profiles at `15.725 ms` `p95` and `$0.00` cost, while keeping `shared/llm.py` pluggable for unseen long-tail categories.
5. **"How do you prevent an incentive policy from 'cheating' in simulation?"**
   - Bonuses never conjure free drivers; they only offer probabilistic repositioning to already-online idle partners in adjacent surplus zones and charge every payout to `incentive_cost_per_completion`.
6. **"How do you distinguish a bad supplier recommendation from an unresponsive supplier or catalog gap?"**
   - Three separate signals: Stage A `diagnose_no_match()` isolates catalog/MOQ/city gaps; Stage B separates `response_probability` from `reliability`; and `mf_feedback` logs explicit buyer actions (`quoted`, `accepted`, `rejected`) separately from synthetic estimates.
7. **"What are MarketFlow's honest limitations today, and how would you scale it to production?"**
   - **Limitations:** Synthetic supplier records & Haversine ETA proxies (both badged `Simulated Proxy`), rule-based incentives instead of contextual bandits/RL, and bounded per-request simulation rather than an always-on WebSocket dispatch engine.
8. **"How do you prevent buyers and sellers from leaving the platform (disintermediation / platform leakage)?"** *(Critical IndiaMART / Udaan / B2B APM Question)*
   - Showing raw supplier phone numbers/company contacts before transaction lock causes immediate WhatsApp leakage—killing take-rate, payment visibility, and verified fulfilment data.
   - MarketFlow solves this end-to-end across **4 structural lock-in layers** (`/procurement` Buyer Deal Room ↔ `/seller` Seller Hub, persisted in Supabase `marketflow_seller_listings` & `marketflow_deals`):
     1. **Double-Blind Identity Masking Until Escrow Lock (`anti_leakage.py`, `service.py`):** Before Escrow locks, buyers only see `VERIFIED-NCR-S01 · Noida Cluster` (`supplier_real_name: null` enforced server-side) and sellers only see `BUYER-NCR-7F2A`.
     2. **Server-Side Contact-Leakage Redaction Engine (`sanitize_deal_message`):** Every negotiation message and seller quote note is scanned server-side BEFORE persistence—redacting raw/spaced/spelled-out phone numbers (`+91...`, `9876543210`, `nine eight seven...`), emails, UPI handles (`@okhdfcbank`, `@ybl`), WhatsApp/Telegram bypass phrases, and external URLs into `[REDACTED · ON-PLATFORM GUARD]` while preserving real industrial specs (`500 kg`, `SS304`, `2026`), and incrementing `leakage_blocked_count`.
     3. **Economic & Operational Lock-In (Why Both Sides *Want* to Stay):** Locking a binding seller quote under MarketFlow's transparent `1.5%` **Escrow + Verified NCR Dispatch Guarantee** (`MF-ESC-...`) protects the buyer from advance-payment fraud, protects the seller from payment default, and unlocks the **NCR Gate Pass (`NCR-GP-...`)** directly into Module 2's 8-second Kuhn-Munkres fleet pickup.
     4. **Observed Telemetry Flywheel:** Live seller SKUs published on `/seller` enter Module 1 matching immediately; seller quotes update real observed `avg_response_seconds` & `response_probability`, while confirmed Escrow deliveries update real observed `reliability` separately—rewarding honest on-platform fulfilment with higher future rank velocity.
9. **"How is the production deployment hardened against cyberattacks and scraping/abuse?"**
   - **Pure-ASGI Streaming Guard (`backend/app/shared/security.py`):** Enforces a hard **64 KB (`HTTP 413`)** streaming payload ceiling mid-stream before full RAM buffering (preventing chunked-encoding OOM DoS).
   - **Spoof-Resistant Per-IP Rate Limiting (`HTTP 429` + `Retry-After`):** Reads Vercel's trusted edge IP headers in production (and socket peer locally—immune to rotating forged `X-Forwarded-For` headers), enforcing `180 req/min` across `/api/*` and a strict **5-attempt / 5-minute brute-force lockout** across `/admin/login`, `/admin/session`, and `/export` (both Bearer and `x-admin-key`).
   - **Full OWASP Headers & Surface Reduction (`frontend/next.config.ts`, `main.py`):** Strict `Content-Security-Policy`, `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cache-Control: no-store` on telemetry routes, stripped `X-Powered-By`, and disabled `/docs` & `/openapi.json` (`404`) in production.

---

## 6. Two-Sided Architecture Flow (Buyer ↔ Anti-Leakage Escrow ↔ Seller ↔ NCR Dispatch)

```text
[Seller Hub /seller]                          [Buyer Workbench /procurement]
  Publish live SKU / toggle stock  ──────────►  Module 1 Eligibility + 7-Weight Ranker
  (Supabase marketflow_seller_listings)         (Shows VERIFIED-NCR-* masked handle only)
                                                       │
  Incoming RFQ Inbox ◄───── Masked Deal Room ──────────┘  "Request On-Platform Quote"
  (Sees BUYER-NCR-* only)   (Anti-Leakage Regex scrubs
        │                    phones, WhatsApp, UPI, emails)
        ▼
  Submit Binding ₹ Quote ──► Buyer compares quote & clicks "Lock On-Platform Escrow"
  (Updates observed speed)   (Generates MF-ESC-* & NCR-GP-* Gate Pass; unlocks factory ID)
                                                       │
  Mark Ready / Dispatch ◄─── Auto-Handoff to Module 2 ─┘  [3D NCR Dispatch /dispatch]
  Confirm Delivery ────────► Escrow released + observed reliability boosted independently
```
