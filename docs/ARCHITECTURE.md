# MarketFlow — System Architecture

## 1. High-Level Topology
MarketFlow is structured as a **modular monolith**: a single FastAPI backend paired with a Next.js 16 (App Router) + TypeScript + Tailwind CSS v4 frontend. Heavy infrastructure (Kafka, Redis, Docker, microservices) is intentionally avoided so every algorithm remains transparent, testable, and deployable on Vercel serverless functions.

```
[Next.js 16 Frontend]  (/, /procurement, /dispatch, /experiments, /analytics, /backend-test)
         │
         │  JSON over HTTP (same-origin /api/* on Vercel, or NEXT_PUBLIC_MARKETFLOW_API_URL locally)
         ▼
[FastAPI Modular Monolith]  (backend/app/main.py  <--  api/index.py ASGI bridge)
   ├── /health
   ├── /api/v1/procurement/*  ──►  Module 1 (extractor, clarifier, supplier_search, ranking, metrics)
   └── /api/v1/simulator/*    ──►  Module 2 (zones, eta, eligibility, events, nearest, batch, incentives, simulator)
         │
         ├── data/procurement/  (suppliers.csv, evaluation_cases.jsonl)
         ├── data/dispatch/     (zones.json, scenarios.json)
         └── database/          (PostgreSQL + pgvector DDL in migrations/001_initial_schema.sql)
```

## 2. Backend Module Boundaries
- **`backend/app/shared/`**:
  - `config.py`: Environment-driven `Settings` (`MARKETFLOW_LLM_BASE_URL`, `LM_STUDIO_URL`, `MARKETFLOW_LLM_API_KEY`, `DATABASE_URL`).
  - `llm.py`: Optional OpenAI-compatible JSON completion adapter (for local LM Studio or cloud APIs) with strict 3s timeout and deterministic rule-based fallback.
  - `store.py`: Thread-safe `MarketFlowStore` plus HMAC-SHA256 signed `encode_session_token` / `decode_session_token` so multi-turn `buyer_sessions` survive stateless Vercel container hops with graceful fallback on missing or invalid tokens.
- **`backend/app/modules/procurement/`**:
  - `extractor.py`: Multilingual EN / Hindi / Hinglish rule+regex extractor with unit normalization (`ton`/`tonne`/`mt` -> `1000 kg`) and optional LLM augmentation.
  - `clarifier.py`: Session state merger handling follow-up answers and mid-clarification revisions (`_REVISION_MARKERS`).
  - `supplier_search.py`: Cached CSV loader, character-trigram + token cosine `semantic_relevance()`, hard `eligible()` filter, and `diagnose_no_match()`.
  - `ranking.py`: Weight validator/normalizer (`DEFAULT_WEIGHTS`), `AVAILABILITY_SCORE`, delivery/lead-time decay, and score breakdown.
  - `metrics.py`: Benchmark runner against `evaluation_cases.jsonl` and live session/feedback aggregator.
- **`backend/app/modules/dispatch/`**:
  - `zones.py`: Loads `zones.json` and `scenarios.json`; samples synthetic coordinates inside zone radii.
  - `eta.py`: Haversine great-circle distance × urban route factor (`1.22` same zone, `1.32` neighbor, `1.48` non-neighbor) ÷ congestion-adjusted zone speed.
  - `eligibility.py`: `PartnerState`, `RequestState`, `is_partner_eligible()` (status, vehicle type, max wait, rejection exclusion).
  - `events.py`: `SimEvent` (`heapq` priority item) and `EventLogEntry`.
  - `nearest_matcher.py`: Algorithm A greedy lowest-ETA matcher.
  - `batch_matcher.py`: Algorithm B rectangular Kuhn-Munkres (`hungarian_rectangular`) maximum-cardinality minimum-cost bipartite solver.
  - `incentives.py`: Zone supply-demand deficit detector + probabilistic repositioning & acceptance lift.
  - `simulator.py`: `generate_scenario_stream()`, `run_simulation()`, and `run_paired_experiment()`.
  - `metrics.py`: City-wide and per-zone metrics including `p90` and `p95` pickup wait.

## 3. Database & Deployment Strategy
- **PostgreSQL + pgvector Schema (`database/migrations/001_initial_schema.sql`)**: Separates 7 procurement tables (`suppliers`, `supplier_products` with `VECTOR(64)`, `inventory_snapshots`, `buyer_sessions`, `buyer_requirements`, `supplier_match_events`, `supplier_feedback`) from 8 simulation tables keyed by `run_id` (`simulation_scenarios`, `simulation_runs`, `simulation_zones`, `simulation_partners`, `simulation_requests`, `simulation_assignments`, `simulation_events`, `simulation_incentives`).
- **Vercel Deployment (`vercel.json` + `api/index.py`)**: Serves Next.js static/dynamic pages alongside FastAPI Python serverless endpoints (`/health`, `/api/*`) under one origin, requiring zero external DB provisioning for public demonstration while preserving full local dev ergonomics (`uvicorn` + `next dev`).
