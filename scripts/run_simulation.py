"""CLI runner for Module 2 dispatch simulations and paired A/B comparisons."""

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.modules.dispatch.simulator import run_paired_experiment  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Run paired MarketFlow dispatch experiment")
    parser.add_argument("--scenario", default="demand_spike")
    parser.add_argument("--seeds", nargs="+", type=int, default=[42, 43, 44, 45, 46])
    parser.add_argument("--batch-window", type=int, default=8)
    args = parser.parse_args()

    result = run_paired_experiment(
        scenario_id=args.scenario,
        seeds=args.seeds,
        batch_window_seconds=args.batch_window,
    )
    print(json.dumps({
        "scenario": result["scenario_name"],
        "seeds": result["seeds"],
        "nearest_summary": result["nearest_summary"],
        "batched_summary": result["batched_summary"],
        "batched_minus_nearest": result["batched_minus_nearest"],
    }, indent=2))


if __name__ == "__main__":
    main()
