-- MarketFlow Migration 003: Seller Factory Accounts (PBKDF2 Auth) + Reverse-Auction RFQ Groups
-- Applied live via Supabase MCP on project ocghzdkxgrzvugkxppun.

CREATE TABLE IF NOT EXISTS public.marketflow_seller_accounts (
    seller_id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    factory_name TEXT NOT NULL,
    gstin TEXT NOT NULL,
    hub_city TEXT NOT NULL,
    owned_supplier_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_demo_account BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.marketflow_deals ADD COLUMN IF NOT EXISTS rfq_group_id TEXT;
