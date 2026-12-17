# MarketFlow — Controlled Experiments & Benchmark Results

## 1. Fair Paired-Seed Experimental Protocol
Comparing Algorithm A (`nearest`) and Algorithm B (`batched`) on different random arrival streams introduces confounding variance. MarketFlow's `generate_scenario_stream(scenario_id, seed)` pre-generates the exact partner fleet, arrival timestamps, coordinates, vehicle types, and patience thresholds once per seed, then clones that exact stream into both algorithms. Offer acceptance/cancellation draws are keyed deterministically by `(seed, request_id, attempt, partner_id)`.

## 2. Observed Paired Results (Seeds 42, 43, 44; Batch Window = 8s)

### Scenario 1: Normal Demand (`normal_demand`)
- **Nearest (mean):** Completion `71.5%`, Avg Pickup ETA `191.6s`, Avg Actual Wait `211.0s`, `p95` Wait `482.2s`, Utilisation `56.7%`.
- **Batched (mean):** Completion `71.1%`, Avg Pickup ETA `174.7s` (`-16.9s`), Avg Actual Wait `195.2s` (`-15.8s`), `p95` Wait `446.8s` (`-35.4s`), Utilisation `55.3%`.
- **Takeaway:** Under balanced supply, both complete ~71% of orders, while batching trims pickup travel and tail wait slightly.

### Scenario 2: Central Demand Spike (`demand_spike`)
- **Nearest (mean):** Completion `47.3%`, Avg Pickup ETA `236.8s`, Avg Actual Wait `368.2s`, `p90` Wait `692.1s`, `p95` Wait `829.5s`, Cancellation `40.1%`.
- **Batched (mean):** Completion `52.9%` (`+5.6 pp`), Avg Pickup ETA `186.5s` (`-50.4s`), Avg Actual Wait `297.6s` (`-70.6s`), `p90` Wait `527.5s` (`-164.6s`), `p95` Wait `614.0s` (`-215.5s`), Cancellation `35.1%` (`-5.0 pp`).
- **Takeaway:** During localized supply-demand contention, greedy nearest matching creates cascading cross-zone deadhead pickups; batched bipartite matching cuts `p95` wait by over 3.5 minutes and lifts completion by 5.6 percentage points.

## 3. All 7 Controlled Dispatch Scenarios (`data/dispatch/scenarios.json`)
1. `normal_demand` — Balanced city baseline.
2. `demand_spike` — Mid-run 2.3x arrival surge in Central (`Z2`).
3. `low_supply` — Reduced fleet (`12` partners) stressing allocation scarcity.
4. `uneven_distribution` — Supply clustered in North (`Z1`) & West (`Z4`) vs. demand in Central (`Z2`) & Airport (`Z6`).
5. `high_cancellation` — Lower partner acceptance (`0.65`) & higher cancellation (`0.14`) forcing retry cascades.
6. `peak_hours` — Elevated city-wide arrival rate (`2.3/min`) + Airport surge.
7. `incentive_experiment` — Deficit-zone bonus (`₹45`) triggering probabilistic repositioning from surplus neighbor zones.

## 4. Module 1 Buyer Benchmark (`data/procurement/evaluation_cases.jsonl`)
Running `scripts/evaluate.py` across all 25 buyer profiles (`E01`–`E25`, covering exact specs, missing grade, incomplete quantity, Hindi, Hinglish, typos, metric-tonne conversions, mid-turn reversals, and 8 deliberate `no_match` diagnostics):
- **Extraction accuracy:** `100.0%` (125/125 fields across 25 cases)
- **Recall@5:** `100.0%`
- **Unsuccessful match rate:** `32.0%` (8/25 deliberate `no_match` cases verified with `diagnose_no_match()`)
- **p95 Latency:** `15.725 ms` (~9–16 ms on deterministic rule + fuzzy typo fallback path)
