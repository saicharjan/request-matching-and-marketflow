-- MarketFlow PostgreSQL + pgvector initial schema
-- Logically separates Module 1 (Procurement) and Module 2 (Dispatch Simulation)

CREATE EXTENSION IF NOT EXISTS vector;

-- =====================================================================
-- MODULE 1: BUYER & SUPPLIER INTELLIGENCE
-- =====================================================================

CREATE TABLE IF NOT EXISTS suppliers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    headquarters_city TEXT NOT NULL,
    serviceable_cities TEXT[] NOT NULL,
    response_probability DOUBLE PRECISION NOT NULL CHECK (response_probability BETWEEN 0 AND 1),
    quality_score DOUBLE PRECISION NOT NULL CHECK (quality_score BETWEEN 0 AND 1),
    reliability_score DOUBLE PRECISION NOT NULL CHECK (reliability_score BETWEEN 0 AND 1),
    is_synthetic BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS supplier_products (
    id TEXT PRIMARY KEY,
    supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
    product_slug TEXT NOT NULL,
    product_name TEXT NOT NULL,
    specs TEXT[] NOT NULL,
    unit TEXT NOT NULL,
    unit_price DOUBLE PRECISION NOT NULL CHECK (unit_price > 0),
    moq DOUBLE PRECISION NOT NULL CHECK (moq > 0),
    capacity DOUBLE PRECISION NOT NULL CHECK (capacity >= moq),
    lead_time_days INTEGER NOT NULL CHECK (lead_time_days >= 0),
    description_embedding VECTOR(64)
);

CREATE TABLE IF NOT EXISTS inventory_snapshots (
    id BIGSERIAL PRIMARY KEY,
    supplier_product_id TEXT NOT NULL REFERENCES supplier_products(id) ON DELETE CASCADE,
    availability TEXT NOT NULL CHECK (availability IN ('available', 'limited', 'made_to_order', 'unknown')),
    available_capacity DOUBLE PRECISION NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS buyer_sessions (
    session_id TEXT PRIMARY KEY,
    language TEXT NOT NULL DEFAULT 'en',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS buyer_requirements (
    id BIGSERIAL PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES buyer_sessions(session_id) ON DELETE CASCADE,
    raw_message TEXT NOT NULL,
    product_slug TEXT,
    specs TEXT[] NOT NULL DEFAULT '{}',
    quantity DOUBLE PRECISION,
    unit TEXT,
    city TEXT,
    status TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS supplier_match_events (
    id BIGSERIAL PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES buyer_sessions(session_id) ON DELETE CASCADE,
    supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
    rank_position INTEGER NOT NULL,
    score DOUBLE PRECISION NOT NULL,
    weights_json JSONB NOT NULL,
    latency_ms DOUBLE PRECISION NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS supplier_feedback (
    id BIGSERIAL PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES buyer_sessions(session_id) ON DELETE CASCADE,
    supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
    action TEXT NOT NULL CHECK (action IN ('accepted', 'rejected', 'quoted')),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =====================================================================
-- MODULE 2: REAL-TIME SUPPLY-DEMAND SIMULATOR
-- =====================================================================

CREATE TABLE IF NOT EXISTS simulation_scenarios (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    config_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS simulation_runs (
    run_id TEXT PRIMARY KEY,
    scenario_id TEXT NOT NULL REFERENCES simulation_scenarios(id),
    algorithm TEXT NOT NULL CHECK (algorithm IN ('nearest', 'batched')),
    seed INTEGER NOT NULL,
    batch_window_seconds INTEGER NOT NULL DEFAULT 0,
    incentive_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    metrics_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS simulation_zones (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    lat DOUBLE PRECISION NOT NULL,
    lon DOUBLE PRECISION NOT NULL,
    base_speed_kmh DOUBLE PRECISION NOT NULL,
    congestion_factor DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS simulation_partners (
    id BIGSERIAL PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES simulation_runs(run_id) ON DELETE CASCADE,
    partner_id TEXT NOT NULL,
    initial_zone TEXT NOT NULL,
    vehicle_type TEXT NOT NULL,
    acceptance_prob DOUBLE PRECISION NOT NULL,
    cancellation_prob DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS simulation_requests (
    id BIGSERIAL PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES simulation_runs(run_id) ON DELETE CASCADE,
    request_id TEXT NOT NULL,
    arrival_time_s DOUBLE PRECISION NOT NULL,
    pickup_zone TEXT NOT NULL,
    dropoff_zone TEXT NOT NULL,
    vehicle_type TEXT NOT NULL,
    final_status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS simulation_assignments (
    id BIGSERIAL PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES simulation_runs(run_id) ON DELETE CASCADE,
    request_id TEXT NOT NULL,
    partner_id TEXT NOT NULL,
    assigned_time_s DOUBLE PRECISION NOT NULL,
    estimated_pickup_eta_s DOUBLE PRECISION NOT NULL,
    accepted BOOLEAN NOT NULL
);

CREATE TABLE IF NOT EXISTS simulation_events (
    id BIGSERIAL PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES simulation_runs(run_id) ON DELETE CASCADE,
    sim_time_s DOUBLE PRECISION NOT NULL,
    event_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    details_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS simulation_incentives (
    id BIGSERIAL PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES simulation_runs(run_id) ON DELETE CASCADE,
    sim_time_s DOUBLE PRECISION NOT NULL,
    zone_id TEXT NOT NULL,
    partner_id TEXT NOT NULL,
    bonus_amount DOUBLE PRECISION NOT NULL,
    repositioned BOOLEAN NOT NULL
);

-- =====================================================================
-- UNIFIED TELEMETRY EVENT STREAM (Used by Supabase REST bridge)
-- =====================================================================

CREATE TABLE IF NOT EXISTS marketflow_telemetry (
    id BIGSERIAL PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('match_event', 'feedback', 'simulation_run')),
    payload JSONB NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

