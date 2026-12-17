# MarketFlow — Hosting, Operations, Data Collection & Iteration Guide

## 1. Where Data Is Stored & How Persistence Works

| Environment | Where Data Lives | Persistence & Access |
|---|---|---|
| **Local Development** | 1. `.marketflow_state/telemetry.jsonl` (auto-appended by `store.py`)<br>2. Browser `localStorage` (`marketflow_local_telemetry`) & `sessionStorage` (`marketflow_live_runs`) | Survives backend restarts locally. Open `.marketflow_state/telemetry.jsonl` directly or click **Download Telemetry JSON** on `/analytics`. |
| **Vercel (Default, No DB)** | 1. Ephemeral in-memory `STORE` per Python serverless instance<br>2. Tester browser `localStorage` + `sessionStorage` | Multi-turn buyer state survives via HMAC-signed `session_token`, and each tester's browser logs searches/feedback/runs. Export anytime via **Download Telemetry JSON** on `/analytics` (or `GET /api/v1/telemetry/export` (needs header `x-admin-key`)). |
| **Vercel + Supabase (Recommended for Public Multi-User Feedback)** | Central Postgres table `marketflow_telemetry` in Supabase (`database/migrations/001_initial_schema.sql`) | Every public user's `match_event`, `feedback`, and `simulation_run` persists centrally via Supabase REST API (`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`). View or export as CSV/JSON anytime in Supabase Table Editor. |

---

## 2. Step-by-Step: Hosting on Vercel + Connecting Persistent Data

1. **Push to GitHub:**
   ```powershell
   cd C:\Users\SAI\Projects\reqmatch
   git add .
   git commit -m "MarketFlow: editorial UI, telemetry export, and Vercel config"
   git push -u origin main
   ```
2. **Deploy on Vercel:**
   - Import the repo in Vercel with **Root Directory = `.`** (do not set `frontend`, because `vercel.json` builds both `api/index.py` and `frontend/package.json`).
   - Add `MARKETFLOW_SESSION_SECRET` (any long random string) in Vercel **Environment Variables**.
   - Leave `NEXT_PUBLIC_MARKETFLOW_API_URL` **unset** so the browser uses same-origin `/api/v1/*` and `/health`.
3. **(Recommended) Enable Persistent Public Data via Free Supabase:**
   - Create a free project on Supabase → open **SQL Editor** → run the SQL in `database/migrations/001_initial_schema.sql` (which creates `marketflow_telemetry` and all module tables).
   - Copy **Project URL** (`SUPABASE_URL`) and **service_role key** (`SUPABASE_SERVICE_ROLE_KEY`) from Supabase **Project Settings → API**.
   - Add both to Vercel **Environment Variables** and click **Redeploy**.

---

## 3. How to Operate, Collect Feedback, and Diagnose Shortcomings

1. **Run Real Tester Sessions:**
   - Share your Vercel URL and ask testers to test `/procurement` (natural English/Hindi/Hinglish queries + clicking `Request Quote` / `Accepted` / `Rejected`) and `/dispatch` / `/experiments`.
2. **Spot What Is Wrong vs. Right:**
   - **Extraction Failures (`status = clarify` when info was actually provided):** Look at `match_events` where `query_text` contained a product/city/quantity that the parser missed (new product alias, regional spelling, or unit).
   - **Catalog / Supply Gaps (`status = no_match`):** Inspect `diagnostic` in `match_events` (e.g., `"below minimum MOQ"` or `"services Jaipur"`).
   - **Bad Ranking (`action = rejected`):** Inspect which supplier was ranked #1 (`matched_ids[0]`) vs. which one the user clicked `quoted` on—this tells us whether `DEFAULT_WEIGHTS` over-weighted price or delivery vs. reliability.
   - **Dispatch Anomalies:** Check `simulation_runs` where `p95_pickup_wait_s` spikes in a specific zone (`Z2`/`Z6`) or where `incentive_cost_per_completion` is high without lifting `match_completion_rate`.
3. **Bring the Data Back to Improve MarketFlow:**
   - Download the JSON from **Analytics & Data → Download Telemetry JSON** (or export `marketflow_telemetry` CSV/JSON from Supabase).
   - Paste or attach that exported JSON/CSV back into our chat and ask to diagnose & fix the shortcomings—we can turn every failed real-world query into a new test case in `data/procurement/evaluation_cases.jsonl`, tune `extractor.py` / `DEFAULT_WEIGHTS` / `suppliers.csv` / `batch_matcher.py`, and re-verify with `pytest` and `scripts/evaluate.py`.


> Setup SQL: run database/supabase_setup.sql in Supabase SQL Editor. Env var names: see .env.example. Page views are tracked anonymously per browser (random visitor id); there is no login system.
