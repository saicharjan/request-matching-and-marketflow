export type ExtractedFields = {
  product: string | NoneOrString;
  product_name: string | null;
  specs: string[];
  quantity: number | null;
  unit: string | null;
  city: string | null;
  language: string;
  extraction_source: string;
};

type NoneOrString = string | null;

export type SupplierMatch = {
  id: string;
  name: string;
  masked_name?: string;
  is_live_seller?: boolean;
  city: string;
  product_name: string;
  specs: string[];
  moq: number;
  capacity: number;
  unit_price: number;
  unit: string;
  availability: string;
  lead_time_days: number;
  response_probability: number;
  quality: number;
  reliability: number;
  score: number;
  price_competitiveness: number;
  reasons: string[];
  score_breakdown: Record<string, number>;
};

export type MatchResponse = {
  session_id: string;
  session_token?: string | null;
  status: "clarify" | "matches" | "no_match";
  question: string | null;
  diagnostic: string | null;
  extracted: ExtractedFields;
  matches: SupplierMatch[];
  latency_ms: number;
  notice: string;
};

export type CatalogSupplier = {
  id: string;
  name: string;
  masked_name?: string;
  is_live_seller?: boolean;
  product: string;
  product_name: string;
  specs: string[];
  moq: number;
  capacity: number;
  availability: string;
  unit_price: number;
  unit: string;
  city: string;
  serviceable: string[];
  lead_time_days: number;
  response_probability: number;
  quality: number;
  reliability: number;
  observed_quotes?: number;
  observed_fulfilments?: number;
  avg_response_seconds?: number | null;
};

export type SellerListing = CatalogSupplier & {
  masked_code: string;
  updated_at?: string;
};

export type DealMessage = {
  id: string;
  sender_role: "buyer" | "seller" | "system";
  sender_label: string;
  text: string;
  redacted: boolean;
  reasons: string[];
  created_at: string;
};

export type MarketplaceDeal = {
  deal_id: string;
  rfq_group_id?: string | null;
  session_id: string | null;
  buyer_alias: string;
  supplier_id: string;
  supplier_masked_name: string;
  supplier_real_name: string | null;
  identity_unlocked: boolean;
  product: string;
  product_name: string;
  specs: string[];
  quantity: number;
  unit: string;
  city: string;
  zone_id: string;
  status: "rfq_sent" | "quoted" | "escrow_locked" | "pickup_dispatched" | "delivered" | "cancelled";
  list_unit_price: number;
  quoted_unit_price: number | null;
  quoted_total_inr: number | null;
  platform_escrow_fee_inr: number | null;
  quoted_lead_time_days: number | null;
  stock_confirmed: boolean;
  escrow_ref: string | null;
  gate_pass_code: string | null;
  leakage_blocked_count: number;
  messages: DealMessage[];
  created_at: string | null;
  quoted_at: string | null;
  escrow_locked_at: string | null;
  dispatched_at: string | null;
  delivered_at: string | null;
  updated_at: string | null;
  is_demo_seed?: boolean;
};

export type MarketplaceSummary = {
  total_listings: number;
  live_seller_listings: number;
  total_deals: number;
  awaiting_seller_quote: number;
  quoted_awaiting_escrow: number;
  escrow_protected_orders: number;
  escrow_gmv_inr: number;
  leakage_attempts_blocked: number;
  escrow_fee_rate: number;
  registered_seller_accounts?: number;
};

export type ZoneInfo = {
  id: string;
  name: string;
  label: string;
  lat: number;
  lon: number;
  radius_km?: number;
  base_speed_kmh?: number;
  congestion_factor: number;
  neighbors: string[];
};

export type ScenarioConfig = {
  id: string;
  name: string;
  description: string;
  duration_seconds: number;
  num_partners: number;
  request_rate_per_min: number;
  spike_zone: string | null;
  base_acceptance_prob: number;
  base_cancellation_prob: number;
  max_wait_seconds: number;
  incentive_enabled: boolean;
  incentive_bonus: number;
};

export type ZoneMetric = {
  zone_id: string;
  zone_name: string;
  requests: number;
  completed: number;
  completion_rate: number;
  avg_pickup_wait_s: number;
  p90_pickup_wait_s: number;
  p95_pickup_wait_s: number;
};

export type SimulationMetrics = {
  duration_seconds: number;
  total_requests: number;
  completed_requests: number;
  cancelled_requests: number;
  offers_sent: number;
  offers_accepted: number;
  avg_time_to_match_s: number;
  avg_pickup_eta_s: number;
  avg_actual_pickup_wait_s: number;
  p90_pickup_wait_s: number;
  p95_pickup_wait_s: number;
  match_completion_rate: number;
  driver_utilisation: number;
  avg_idle_time_s: number;
  incentive_cost: number;
  incentive_cost_per_completion: number;
  acceptance_rate: number;
  cancellation_rate: number;
  zone_metrics: ZoneMetric[];
};

export type SimulationRunResponse = {
  run_id: string;
  scenario_id: string;
  scenario_name: string;
  algorithm: "nearest" | "batched";
  seed: number;
  batch_window_seconds: number;
  incentive_enabled: boolean;
  eta_notice: string;
  metrics: SimulationMetrics;
  zones: ZoneInfo[];
  partners: {
    id: string;
    zone_id: string;
    lat: number;
    lon: number;
    start_lat?: number;
    start_lon?: number;
    start_zone_id?: string;
    vehicle_type: string;
    status: string;
    busy_time_s: number;
    incentive_earned: number;
  }[];
  segments?: {
    partner_id: string;
    kind: "pickup" | "trip" | "reposition";
    request_id: string | null;
    t0: number;
    t1: number;
    from: [number, number];
    to: [number, number];
  }[];
  requests_sample: {
    id: string;
    arrival_time_s: number;
    pickup_zone_id: string;
    dropoff_zone_id: string;
    pickup_lat: number;
    pickup_lon: number;
    dropoff_lat: number;
    dropoff_lon: number;
    vehicle_type: string;
    status: string;
    assigned_partner_id: string | null;
    matched_time_s: number | null;
    pickup_completed_time_s: number | null;
    completed_time_s: number | null;
    estimated_pickup_eta_s: number | null;
    match_partner_lat: number | null;
    match_partner_lon: number | null;
    match_partner_zone_id: string | null;
  }[];
  paired_comparison?: {
    nearest: {
      p95_pickup_wait_s: number;
      avg_pickup_eta_s: number;
      match_completion_rate: number;
      avg_time_to_match_s: number;
    };
    batched: {
      p95_pickup_wait_s: number;
      avg_pickup_eta_s: number;
      match_completion_rate: number;
      avg_time_to_match_s: number;
    };
    p95_wait_reduction_s: number;
    avg_eta_reduction_s: number;
    completion_gain_pp: number;
  };
  event_log: {
    sim_time_s: number;
    formatted_time: string;
    event_type: string;
    entity_id: string;
    zone_id: string | null;
    message: string;
    details: Record<string, unknown>;
  }[];
};

export type StatSummary = {
  mean: number;
  std: number;
  min: number;
  max: number;
};

export type ExperimentCompareResponse = {
  scenario_id: string;
  scenario_name: string;
  seeds: number[];
  batch_window_seconds: number;
  nearest_summary: Record<string, StatSummary>;
  batched_summary: Record<string, StatSummary>;
  batched_minus_nearest: Record<string, number>;
};
