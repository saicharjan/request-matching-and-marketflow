-- MarketFlow Migration 002: Two-Sided Seller Listings & Anti-Disintermediation Deal Rooms
-- Applied live via Supabase MCP on project ocghzdkxgrzvugkxppun.
-- Tables:
--   1. public.marketflow_seller_listings (live seller catalog & observed response/fulfilment telemetry)
--   2. public.marketflow_deals (masked buyer<->seller RFQ, binding quote, escrow lock, anti-leakage thread)

CREATE TABLE IF NOT EXISTS public.marketflow_seller_listings (
    id TEXT PRIMARY KEY,
    masked_code TEXT NOT NULL,
    name TEXT NOT NULL,
    owner_email TEXT,
    product TEXT NOT NULL,
    product_name TEXT NOT NULL,
    specs JSONB NOT NULL DEFAULT '[]'::jsonb,
    moq DOUBLE PRECISION NOT NULL CHECK (moq > 0),
    capacity DOUBLE PRECISION NOT NULL CHECK (capacity >= moq),
    availability TEXT NOT NULL CHECK (availability IN ('available', 'limited', 'made_to_order', 'unknown')),
    unit_price DOUBLE PRECISION NOT NULL CHECK (unit_price > 0),
    unit TEXT NOT NULL,
    city TEXT NOT NULL,
    serviceable JSONB NOT NULL DEFAULT '[]'::jsonb,
    lead_time_days INTEGER NOT NULL CHECK (lead_time_days >= 1 AND lead_time_days <= 60),
    response_probability DOUBLE PRECISION NOT NULL DEFAULT 0.86,
    quality DOUBLE PRECISION NOT NULL DEFAULT 0.88,
    reliability DOUBLE PRECISION NOT NULL DEFAULT 0.88,
    observed_quotes INTEGER NOT NULL DEFAULT 0,
    observed_fulfilments INTEGER NOT NULL DEFAULT 0,
    avg_response_seconds DOUBLE PRECISION,
    is_live_seller BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.marketflow_deals (
    deal_id TEXT PRIMARY KEY,
    session_id TEXT,
    buyer_alias TEXT NOT NULL,
    buyer_visitor_id TEXT,
    supplier_id TEXT NOT NULL,
    supplier_masked_name TEXT NOT NULL,
    supplier_real_name TEXT NOT NULL,
    product TEXT NOT NULL,
    product_name TEXT NOT NULL,
    specs JSONB NOT NULL DEFAULT '[]'::jsonb,
    quantity DOUBLE PRECISION NOT NULL CHECK (quantity > 0),
    unit TEXT NOT NULL,
    city TEXT NOT NULL,
    zone_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'rfq_sent' CHECK (status IN ('rfq_sent', 'quoted', 'escrow_locked', 'pickup_dispatched', 'delivered', 'cancelled')),
    list_unit_price DOUBLE PRECISION NOT NULL,
    quoted_unit_price DOUBLE PRECISION,
    quoted_total_inr DOUBLE PRECISION,
    platform_escrow_fee_inr DOUBLE PRECISION,
    quoted_lead_time_days INTEGER,
    stock_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
    escrow_ref TEXT,
    gate_pass_code TEXT,
    leakage_blocked_count INTEGER NOT NULL DEFAULT 0,
    messages JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    quoted_at TIMESTAMPTZ,
    escrow_locked_at TIMESTAMPTZ,
    dispatched_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
