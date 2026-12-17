"""Run Module 1 procurement offline evaluation across all 10 buyer profiles."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.modules.procurement.metrics import evaluate_procurement  # noqa: E402


def main() -> None:
    report = evaluate_procurement()
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
