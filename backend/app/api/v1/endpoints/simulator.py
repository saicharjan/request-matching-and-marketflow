from functools import lru_cache
from typing import Any, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.modules.dispatch.simulator import generate_scenario_stream, run_paired_experiment, run_simulation
from app.modules.dispatch.zones import load_scenarios, load_zones
from app.shared.store import STORE


router = APIRouter(prefix="/api/v1/simulator", tags=["Dispatch Simulator"])


class SimulationRunRequest(BaseModel):
    scenario_id: str = "normal_demand"
    algorithm: Literal["nearest", "batched"] = "nearest"
    seed: int = Field(default=42, ge=1, le=999999)
    batch_window_seconds: int = Field(default=8, ge=1, le=60)
    incentive_enabled: bool | None = None
    incentive_bonus: float | None = Field(default=None, ge=0.0, le=500.0)
    num_partners: int | None = Field(default=None, ge=4, le=80)
    request_rate_per_min: float | None = Field(default=None, ge=0.5, le=20.0)


class ExperimentCompareRequest(BaseModel):
    scenario_id: str = "demand_spike"
    seeds: list[int] = Field(default_factory=lambda: [42, 43, 44, 45, 46], min_length=1, max_length=20)
    batch_window_seconds: int = Field(default=8, ge=1, le=60)
    incentive_enabled: bool | None = None
    incentive_bonus: float | None = Field(default=None, ge=0.0, le=500.0)


@lru_cache(maxsize=1)
def _baseline_runs() -> tuple[dict[str, Any], ...]:
    """Deterministic cold-start baseline runs so Analytics is populated immediately."""
    runs: list[dict[str, Any]] = []
    for scenario_id in ("normal_demand", "demand_spike"):
        stream = generate_scenario_stream(scenario_id, seed=42)
        for algo in ("nearest", "batched"):
            res = run_simulation(
                scenario_id=scenario_id,
                algorithm=algo,
                seed=42,
                batch_window_seconds=8,
                stream=stream,
            )
            runs.append(
                {
                    "run_id": f"base-{scenario_id[:4]}-{algo}-42",
                    "scenario_id": res["scenario_id"],
                    "scenario_name": res["scenario_name"],
                    "algorithm": res["algorithm"],
                    "seed": res["seed"],
                    "batch_window_seconds": res["batch_window_seconds"],
                    "incentive_enabled": res["incentive_enabled"],
                    "source": "baseline",
                    "metrics": res["metrics"],
                }
            )
    return tuple(runs)


@lru_cache(maxsize=1)
def _baseline_compare() -> dict[str, Any]:
    return run_paired_experiment(scenario_id="demand_spike", seeds=[42, 43, 44], batch_window_seconds=8)


@router.get("/zones")
def get_zones():
    zones = load_zones()
    return {
        "city_name": "Delhi NCR",
        "notice": "Delhi NCR industrial & commercial dispatch corridors. Travel times use a calibrated Haversine + corridor congestion model.",
        "zones": [
            {
                "id": z.id,
                "name": z.name,
                "label": z.label,
                "lat": z.lat,
                "lon": z.lon,
                "radius_km": z.radius_km,
                "base_speed_kmh": z.base_speed_kmh,
                "congestion_factor": z.congestion_factor,
                "neighbors": list(z.neighbors),
            }
            for z in zones.values()
        ],
    }


@router.get("/scenarios")
def get_scenarios():
    scenarios = load_scenarios()
    return {"scenarios": list(scenarios.values())}


@router.post("/run")
def execute_simulation(body: SimulationRunRequest):
    overrides = {}
    if body.num_partners is not None:
        overrides["num_partners"] = body.num_partners
    if body.request_rate_per_min is not None:
        overrides["request_rate_per_min"] = body.request_rate_per_min
    try:
        stream = generate_scenario_stream(body.scenario_id, body.seed, overrides or None)
        result = run_simulation(
            scenario_id=body.scenario_id,
            algorithm=body.algorithm,
            seed=body.seed,
            batch_window_seconds=body.batch_window_seconds,
            incentive_enabled=body.incentive_enabled,
            incentive_bonus=body.incentive_bonus,
            overrides=overrides or None,
            stream=stream,
        )
        alt_algo: Literal["nearest", "batched"] = "nearest" if body.algorithm == "batched" else "batched"
        counterfactual = run_simulation(
            scenario_id=body.scenario_id,
            algorithm=alt_algo,
            seed=body.seed,
            batch_window_seconds=body.batch_window_seconds,
            incentive_enabled=body.incentive_enabled,
            incentive_bonus=body.incentive_bonus,
            overrides=overrides or None,
            stream=stream,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    nearest_m = result["metrics"] if body.algorithm == "nearest" else counterfactual["metrics"]
    batched_m = result["metrics"] if body.algorithm == "batched" else counterfactual["metrics"]
    result["paired_comparison"] = {
        "nearest": {
            "p95_pickup_wait_s": nearest_m["p95_pickup_wait_s"],
            "avg_pickup_eta_s": nearest_m["avg_pickup_eta_s"],
            "match_completion_rate": nearest_m["match_completion_rate"],
            "avg_time_to_match_s": nearest_m["avg_time_to_match_s"],
        },
        "batched": {
            "p95_pickup_wait_s": batched_m["p95_pickup_wait_s"],
            "avg_pickup_eta_s": batched_m["avg_pickup_eta_s"],
            "match_completion_rate": batched_m["match_completion_rate"],
            "avg_time_to_match_s": batched_m["avg_time_to_match_s"],
        },
        "p95_wait_reduction_s": round(nearest_m["p95_pickup_wait_s"] - batched_m["p95_pickup_wait_s"], 2),
        "avg_eta_reduction_s": round(nearest_m["avg_pickup_eta_s"] - batched_m["avg_pickup_eta_s"], 2),
        "completion_gain_pp": round((batched_m["match_completion_rate"] - nearest_m["match_completion_rate"]) * 100, 2),
    }

    STORE.record_simulation_run(
        {
            "run_id": result["run_id"],
            "scenario_id": result["scenario_id"],
            "scenario_name": result["scenario_name"],
            "algorithm": result["algorithm"],
            "seed": result["seed"],
            "batch_window_seconds": result["batch_window_seconds"],
            "incentive_enabled": result["incentive_enabled"],
            "source": "live",
            "metrics": result["metrics"],
        }
    )
    return result


@router.post("/compare")
def compare_algorithms(body: ExperimentCompareRequest):
    try:
        return run_paired_experiment(
            scenario_id=body.scenario_id,
            seeds=body.seeds,
            batch_window_seconds=body.batch_window_seconds,
            incentive_enabled=body.incentive_enabled,
            incentive_bonus=body.incentive_bonus,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/baseline-compare")
def get_baseline_comparison():
    return _baseline_compare()


@router.get("/runs")
def list_simulation_runs():
    live = list(reversed(STORE.simulation_runs))
    baseline = list(_baseline_runs())
    return {"runs": live + baseline}
