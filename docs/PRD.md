# MarketFlow — Product Requirements Document (PRD)

## 1. Problem Statement
Two-sided marketplaces fail when they treat matching as simple keyword lookup or greedy proximity. Whether connecting B2B industrial buyers to suppliers or allocating scarce delivery partners to incoming orders, a marketplace must continuously solve five linked problems:
1. **Demand Understanding:** Converting messy, incomplete, multilingual user intent into structured constraints.
2. **Eligibility Enforcement:** Filtering supply against hard operational constraints before ranking so unsuitable matches never waste user trust.
3. **Global vs. Local Optimization:** Avoiding greedy local choices that degrade collective system wait time and completion rate.
4. **Behavioural Realism:** Accounting for partner rejections, buyer cancellations, and non-verified synthetic estimates honestly.
5. **Experimental Rigor:** Evaluating policy changes with paired random seeds and per-segment (zone-level) tail metrics rather than misleading averages.

## 2. Product Architecture: Two Modules, One Platform
MarketFlow intentionally separates its two matching engines inside one modular monolith:

| Dimension | Module 1: Buyer & Supplier Intelligence | Module 2: Real-Time Supply-Demand Simulator |
|---|---|---|
| **Domain** | B2B procurement & supplier discovery | On-demand city dispatch simulation |
| **Time Horizon** | Asynchronous (hours to respond/quote) | Real-time (seconds to offer/accept) |
| **Primary Decision** | Which eligible suppliers best balance price, availability, quality, delivery, response & reliability? | Should requests match greedily on arrival or batch into a minimum-cost bipartite solver? |
| **Dataset** | 22 synthetic Indian B2B suppliers across 6 products | 6-zone synthetic metro (`Meridian Metro`) & 7 controlled scenarios |

## 3. Functional Scope & Acceptance Criteria
- **Module 1 (`/procurement`):**
  - Accepts English, Hindi (Devanagari), and Hinglish buyer queries (`POST /api/v1/procurement/match`).
  - Supports multi-turn clarification (`clarify`) including unit normalization (`ton`/`tonne` -> `kg`) and mid-session buyer revisions/mind-changes.
  - Runs Process A hard eligibility filtering (product, non-`unknown` availability, spec subset, unit match, `MOQ <= quantity <= capacity`, serviceable city) with explicit `no_match` diagnostics.
  - Runs Process B configurable 7-factor weighted scoring (`product`, `availability`, `price`, `delivery`, `response`, `quality`, `reliability`), returning top 5 suppliers with human-readable reasons.
  - Captures buyer feedback (`accepted`, `quoted`, `rejected`) via `POST /api/v1/procurement/feedback`.
- **Module 2 (`/dispatch`):**
  - Discrete-event simulator driven by Python `heapq` across 6 connected city zones (`Z1` North through `Z6` Airport).
  - Implements Algorithm A (`nearest_matcher.py`) and Algorithm B (`batch_matcher.py` using Kuhn-Munkres Hungarian solver).
  - Models offer acceptance/rejection retries, rider cancellation on long waits, and rule-based zone-deficit repositioning incentives (`incentives.py`).
  - Reports city-wide and per-zone `p90`/`p95` pickup wait times alongside an inspectable timestamped event log.
- **Experiment Lab & Analytics (`/experiments`, `/analytics`):**
  - Paired-seed A/B comparison (`POST /api/v1/simulator/compare`) ensuring identical request arrival streams and initial fleets per seed.
  - Offline benchmark evaluation (`POST /api/v1/procurement/evaluate`) across 10 labelled buyer profiles in `data/procurement/evaluation_cases.jsonl`.
