from fastapi.testclient import TestClient

from app.main import app
from app.modules.dispatch.batch_matcher import hungarian_rectangular, match_batch_bipartite
from app.modules.dispatch.eligibility import PartnerState, RequestState, is_partner_eligible
from app.modules.dispatch.simulator import generate_scenario_stream, run_paired_experiment, run_simulation
from app.modules.dispatch.zones import load_scenarios, load_zones


client = TestClient(app)


def test_hungarian_beats_greedy_on_asymmetric_matrix():
    # Classic case where greedy picks (R0->P0: 2) forcing (R1->P1: 9) => total 11,
    # whereas global optimal picks (R0->P1: 3) + (R1->P0: 4) => total 7.
    cost = [
        [2.0, 3.0, 100_000.0, 1e9],
        [4.0, 9.0, 1e9, 100_000.0],
    ]
    assigned = hungarian_rectangular(cost)
    assert assigned == [1, 0]


def test_eligibility_and_rejection_exclusion():
    partner = PartnerState(
        id="D001",
        lat=19.08,
        lon=72.87,
        zone_id="Z2",
        vehicle_type="standard",
        status="available",
        speed_multiplier=1.0,
        acceptance_prob=0.9,
        cancellation_prob=0.05,
    )
    req = RequestState(
        id="R001",
        arrival_time_s=10.0,
        pickup_lat=19.08,
        pickup_lon=72.87,
        pickup_zone_id="Z2",
        dropoff_lat=19.09,
        dropoff_lon=72.90,
        dropoff_zone_id="Z6",
        vehicle_type="standard",
        max_wait_seconds=300.0,
    )
    assert is_partner_eligible(partner, req, 120.0) is True
    assert is_partner_eligible(partner, req, 350.0) is False

    req.rejected_partner_ids.add("D001")
    assert is_partner_eligible(partner, req, 120.0) is False

    req.rejected_partner_ids.clear()
    req.vehicle_type = "xl"
    assert is_partner_eligible(partner, req, 120.0) is False


def test_batch_matcher_respects_max_cardinality_with_sparse_eligibility():
    zones = load_zones()
    p1 = PartnerState("D1", 28.633, 77.219, "Z2", "standard", "available", 1.0, 0.9, 0.05)
    p2 = PartnerState("D2", 28.662, 77.185, "Z1", "xl", "available", 1.0, 0.9, 0.05)
    r1 = RequestState("R1", 0.0, 28.633, 77.219, "Z2", 28.586, 77.246, "Z6", "standard", 600.0)
    r2 = RequestState("R2", 0.0, 28.662, 77.185, "Z1", 28.633, 77.219, "Z2", "xl", 600.0)

    matches = match_batch_bipartite([r1, r2], [p1, p2], zones, 5.0)
    pair_ids = {(r.id, p.id) for r, p, _eta in matches}
    assert pair_ids == {("R1", "D1"), ("R2", "D2")}


def test_all_seven_scenarios_and_paired_seed_fairness():
    scenarios = load_scenarios()
    assert len(scenarios) == 7

    for sid in scenarios:
        stream = generate_scenario_stream(sid, seed=42)
        res_a = run_simulation(scenario_id=sid, algorithm="nearest", seed=42, stream=stream)
        res_b = run_simulation(scenario_id=sid, algorithm="batched", seed=42, batch_window_seconds=8, stream=stream)
        assert res_a["metrics"]["total_requests"] == res_b["metrics"]["total_requests"]
        assert res_a["metrics"]["total_requests"] > 0
        assert len(res_a["metrics"]["zone_metrics"]) == 6


def test_incentive_experiment_tracks_cost():
    res = run_simulation(scenario_id="incentive_experiment", algorithm="batched", seed=42, incentive_enabled=True, incentive_bonus=50.0)
    assert res["incentive_enabled"] is True
    assert res["metrics"]["incentive_cost"] >= 0.0


def test_simulator_api_endpoints():
    z_res = client.get("/api/v1/simulator/zones")
    assert z_res.status_code == 200
    assert len(z_res.json()["zones"]) == 6

    s_res = client.get("/api/v1/simulator/scenarios")
    assert s_res.status_code == 200
    assert len(s_res.json()["scenarios"]) == 7

    run_res = client.post("/api/v1/simulator/run", json={"scenario_id": "demand_spike", "algorithm": "batched", "seed": 42})
    assert run_res.status_code == 200
    run_body = run_res.json()
    assert run_body["metrics"]["total_requests"] > 0
    assert "paired_comparison" in run_body
    assert "p95_wait_reduction_s" in run_body["paired_comparison"]
    matched_sample = next((r for r in run_body["requests_sample"] if r["matched_time_s"] is not None), None)
    assert matched_sample is not None
    assert matched_sample["match_partner_lat"] is not None
    assert matched_sample["pickup_lat"] is not None

    cmp_res = client.post("/api/v1/simulator/compare", json={"scenario_id": "demand_spike", "seeds": [42, 43]})
    assert cmp_res.status_code == 200
    assert "batched_minus_nearest" in cmp_res.json()


def test_cold_start_runs_and_baseline_compare():
    runs_cold = client.get("/api/v1/simulator/runs")
    assert runs_cold.status_code == 200
    cold_list = runs_cold.json()["runs"]
    assert len(cold_list) == 4
    assert all(r["source"] == "baseline" for r in cold_list)

    # Running a live simulation prepends it ahead of baseline runs
    live_run = client.post("/api/v1/simulator/run", json={"scenario_id": "normal_demand", "algorithm": "nearest", "seed": 77})
    assert live_run.status_code == 200
    runs_after = client.get("/api/v1/simulator/runs").json()["runs"]
    assert len(runs_after) == 5
    assert runs_after[0]["source"] == "live"
    assert runs_after[0]["seed"] == 77

    base_cmp = client.get("/api/v1/simulator/baseline-compare")
    assert base_cmp.status_code == 200
    assert base_cmp.json()["scenario_id"] == "demand_spike"
