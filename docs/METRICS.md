# MarketFlow — Metrics Dictionary

## Module 1: Buyer & Supplier Intelligence Metrics
| Metric | Formula / Definition | Why It Matters |
|---|---|---|
| **Extraction accuracy** | Correctly extracted slots (`product`, `specs`, `quantity`, `unit`, `city`) / total slots | Measures NLU reliability across EN, Hindi, Hinglish & revisions |
| **Recall@5** | Fraction of matchable queries with $\ge 1$ ground-truth relevant supplier in top 5 | Ensures eligibility filtering & ranking surface right suppliers |
| **Match acceptance rate** | Eligible sessions with $\ge 1$ `accepted` or `quoted` feedback / eligible sessions | Direct signal of recommendation usefulness |
| **Buyer conversion** | Eligible sessions leading to `quoted` action / eligible sessions | Tracks progression toward real transaction |
| **Unsuccessful match rate** | Queries ending in `no_match` / total queries | Surfaces catalog supply or MOQ/city coverage gaps |
| **Price competitiveness** | Min-max normalized price score within eligible shortlist | Ensures buyers see fair market pricing |
| **Supplier response rate** | Estimated (synthetic) or observed enquiry reply probability | Distinguishes responsiveness from fulfilment reliability |
| **Simulated time to first response** | Synthetic estimate inversely proportional to `response_probability` | Labelled simulated until real supplier telemetry exists |
| **p95 latency & Cost per query** | 95th percentile API processing time (ms) and LLM token cost ($) | Tracks serving efficiency & unit economics |

## Module 2: Real-Time Dispatch Simulator Metrics
| Metric | Formula / Definition | Why It Matters |
|---|---|---|
| **Avg time to match** | Mean $(t_{\text{matched}} - t_{\text{arrival}})$ | Captures batching delay vs. retry delay |
| **Avg pickup ETA** | Mean simulated travel time from partner to pickup | Measures spatial efficiency of assignments |
| **Actual pickup wait** | Mean $(t_{\text{pickup\_completed}} - t_{\text{arrival}})$ | True end-to-end rider wait before trip begins |
| **p90 / p95 pickup wait (city & zone)** | 90th & 95th percentile pickup wait overall and per zone | Prevents city-wide means from hiding starved zones |
| **Match completion rate** | `completed_requests / total_requests` | Core marketplace throughput metric |
| **Driver utilisation** | `sum(busy_time) / sum(online_time)` | Measures fleet productivity |
| **Avg idle time** | Mean `(online_time - busy_time)` per partner | Captures wasted supply capacity |
| **Acceptance & cancellation rates** | `offers_accepted / offers_sent` and `(cancelled + expired) / total_requests` | Measures friction from poor ETAs or long waits |
| **Incentive cost & cost/completion** | Total repositioning/acceptance bonuses paid & ratio per completed trip | Evaluates unit economics of supply-balancing incentives |

---

## Latest Verified Benchmark Snapshot (`scripts/evaluate.py` — 25 Adversarial Cases)
Evaluated across `data/procurement/evaluation_cases.jsonl` (`E01`–`E25`, covering English, Hindi, Hinglish, typos, metric-tonne conversions, mid-turn reversals, and 8 deliberate `no_match` scenarios):

| Metric | Measured Value | Notes |
|---|---|---|
| **Cases evaluated** | `25` | 17 matchable profiles + 8 deliberate `no_match` profiles |
| **Extraction accuracy** | `100.0%` (`1.0`) | 125/125 slots (`product`, `specs`, `quantity`, `unit`, `city`) |
| **Recall@5** | `100.0%` (`1.0`) | All 17 matchable profiles include ground-truth relevant suppliers in top 5 |
| **Unsuccessful match rate** | `32.0%` (`0.32`) | Matches the 8 deliberate `no_match` cases (MOQ, capacity, unit mismatch, unserviced city, missing spec in city) with `diagnose_no_match()` explanations |
| **p95 latency** | `15.725 ms` | Deterministic rules + `difflib` fuzzy typo fallback (no LLM calls; ~9–16 ms) |
| **Avg cost per query** | `$0.00` | Deterministic baseline (`use_llm=False`) |

