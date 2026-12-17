-- MarketFlow seed notes:
-- Primary runtime seed data is loaded from data/procurement/suppliers.csv
-- and data/dispatch/{zones.json,scenarios.json} via scripts/seed_catalog.py.

INSERT INTO simulation_zones (id, name, lat, lon, base_speed_kmh, congestion_factor)
VALUES
    ('Z1', 'North', 19.16, 72.86, 28.0, 1.15),
    ('Z2', 'Central', 19.08, 72.87, 20.0, 1.45),
    ('Z3', 'East', 19.09, 72.94, 25.0, 1.22),
    ('Z4', 'West', 19.07, 72.81, 24.0, 1.28),
    ('Z5', 'South', 18.97, 72.83, 22.0, 1.35),
    ('Z6', 'Airport', 19.09, 72.90, 32.0, 1.10)
ON CONFLICT (id) DO NOTHING;
