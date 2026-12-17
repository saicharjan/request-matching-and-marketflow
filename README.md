# MarketFlow — Marketplace Intelligence & Matching Platform

**MarketFlow** (`reqmatch`) is a full-stack marketplace engineering platform demonstrating two distinct two-sided matching problems inside one modular monolith:

1. **Module 1 — Buyer & Supplier Intelligence (`/procurement`):** Multilingual (English, Hindi, Hinglish) B2B requirement extraction, multi-turn clarification with mid-flow revision support, hard operational eligibility filtering (MOQ, capacity, specs, serviceable city, unit normalization), and configurable 7-factor weighted supplier ranking.
2. **Module 2 — Real-Time Supply-Demand Simulator (`/dispatch`):** A Python `heapq` discrete-event simulator across a 6-zone synthetic metro comparing **Algorithm A (Greedy Nearest Available)** against **Algorithm B (Batched Minimum-Cost Bipartite Matching via Kuhn-Munkres)**, including offer rejections, rider cancellations, zone-deficit incentives, and per-zone `p90`/`p95` wait equity.
3. **Experiment Lab & Analytics (`/experiments`, `/analytics`):** Paired-seed A/B dispatch comparisons, offline 10-profile procurement benchmarking, and live feedback telemetry.

> **Honesty Notice:** Supplier catalogs, response/quality/reliability scores, city coordinates, and Haversine+congestion ETAs are **synthetic demonstration estimates**, never represented as verified supplier performance or real navigation ETAs.

---

## Project Layout

```
reqmatch/
├── api/index.py                 # Vercel Python ASGI bridge -> backend/app/main.py
├── backend/
│   ├── app/
│   │   ├── api/v1/endpoints/    # procurement.py, simulator.py
│   │   ├── modules/procurement/ # extractor, clarifier, supplier_search, ranking, metrics, schemas
│   │   ├── modules/dispatch/    # zones, eta, eligibility, events, nearest_matcher, batch_matcher, incentives, simulator, metrics
│   │   ├── shared/              # config, llm (optional LM Studio / cloud API), store
│   │   └── main.py
│   └── tests/                   # pytest suites for Module 1 & Module 2
├── frontend/                    # Next.js 16.5 (App Router, Turbopack) + React 19 + Tailwind CSS v4
│   └── src/app/                 # /, /procurement, /dispatch, /experiments, /analytics, /backend-test
├── data/
│   ├── procurement/             # suppliers.csv (22 synthetic rows), evaluation_cases.jsonl (10 profiles)
│   └── dispatch/                # zones.json (6 zones), scenarios.json (7 scenarios)
├── database/                    # PostgreSQL + pgvector DDL migrations & seed SQL
├── scripts/                     # seed_catalog.py, evaluate.py, run_simulation.py
├── docs/                        # PRD, ARCHITECTURE, MATCHING_ALGORITHMS, EXPERIMENTS, METRICS, USER_FEEDBACK, INTERVIEW_GUIDE
├── requirements.txt             # Vercel Python dependencies
└── vercel.json                  # Unified Vercel deployment config (Next.js + FastAPI)
```

---

## Quick Start (Local Development)

### 1. Backend (FastAPI + uv)
```powershell
cd backend
uv run uvicorn app.main:app --reload --port 8000
```
Health check: `http://127.0.0.1:8000/health`

### 2. Frontend (Next.js)
Ensure `frontend/.env.local` has `NEXT_PUBLIC_MARKETFLOW_API_URL=http://127.0.0.1:8000`, then:
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000`.

### 3. Tests & CLI Scripts
```powershell
# Run full pytest suite (11 tests across Module 1 & Module 2)
cd backend
uv run pytest -v

# Run Module 1 offline 10-profile evaluation
uv run --project backend python scripts/evaluate.py

# Run Module 2 paired-seed A/B dispatch experiment
uv run --project backend python scripts/run_simulation.py --scenario demand_spike --seeds 42 43 44
```

---

## Deploying to Vercel

This repository is pre-configured for **single-project Vercel deployment** via [vercel.json](vercel.json) and [api/index.py](api/index.py):
- `/health` and `/api/*` route to the FastAPI Python serverless entrypoint (`api/index.py`), bundling `backend/app/**` and `data/**`.
- All frontend routes (`/`, `/procurement`, `/dispatch`, `/experiments`, `/analytics`, `/backend-test`) build from `frontend/package.json` using `@vercel/next`.
- In production on Vercel, leave `NEXT_PUBLIC_MARKETFLOW_API_URL` **unset** so the browser calls same-origin `/api/v1/*` and `/health` automatically.
- Optional environment variables:
  - `MARKETFLOW_LLM_BASE_URL` & `MARKETFLOW_LLM_API_KEY` & `MARKETFLOW_LLM_MODEL`: enable LLM-augmented extraction (falls back to deterministic rules if unset).

---

## Documentation Index
- [Product Requirements (PRD)](docs/PRD.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Matching Algorithms & Math](docs/MATCHING_ALGORITHMS.md)
- [Controlled Experiments & Results](docs/EXPERIMENTS.md)
- [Metrics Dictionary](docs/METRICS.md)
- [User Feedback & Iteration Plan](docs/USER_FEEDBACK.md)
- [**Dense Interview Walkthrough Guide**](docs/INTERVIEW_GUIDE.md)
