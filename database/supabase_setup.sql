-- MarketFlow: ONE-FILE Supabase setup (paste into Supabase -> SQL Editor -> Run).
-- Creates the table that stores every tester's searches, feedback, simulation runs and page views.
-- Safe to run more than once.

CREATE TABLE IF NOT EXISTS public.marketflow_telemetry (
    id BIGSERIAL PRIMARY KEY,
    kind TEXT NOT NULL,                 -- match_event | feedback | simulation_run | client_event
    payload JSONB NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- If an older version of this table had a restrictive CHECK on `kind`, drop it.
ALTER TABLE public.marketflow_telemetry DROP CONSTRAINT IF EXISTS marketflow_telemetry_kind_check;

CREATE INDEX IF NOT EXISTS idx_mf_telemetry_kind_time ON public.marketflow_telemetry (kind, recorded_at DESC);

-- Lock the table: the public "anon" key can NOT read or write it.
-- Only the backend (which holds the secret service_role key) can, because service_role bypasses RLS.
ALTER TABLE public.marketflow_telemetry ENABLE ROW LEVEL SECURITY;

-- Handy views for reading the data in the Supabase Table Editor / SQL Editor.
CREATE OR REPLACE VIEW public.mf_searches AS
SELECT recorded_at,
       payload->>'visitor_id'  AS visitor_id,
       payload->>'session_id'  AS session_id,
       payload->>'query_text'  AS query_text,
       payload->>'status'      AS status,
       payload->>'diagnostic'  AS diagnostic,
       payload->'matched_ids'  AS matched_ids
FROM public.marketflow_telemetry WHERE kind = 'match_event';

CREATE OR REPLACE VIEW public.mf_feedback AS
SELECT recorded_at,
       payload->>'visitor_id'  AS visitor_id,
       payload->>'session_id'  AS session_id,
       payload->>'supplier_id' AS supplier_id,
       payload->>'action'      AS action
FROM public.marketflow_telemetry WHERE kind = 'feedback';

CREATE OR REPLACE VIEW public.mf_page_views AS
SELECT recorded_at,
       payload->>'visitor_id'  AS visitor_id,
       payload->>'path'        AS path
FROM public.marketflow_telemetry WHERE kind = 'client_event';
