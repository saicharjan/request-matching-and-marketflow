"""Verify and optionally seed supplier catalog into PostgreSQL (or validate CSV locally)."""

import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.modules.procurement.supplier_search import load_suppliers  # noqa: E402
from app.modules.dispatch.zones import load_scenarios, load_zones  # noqa: E402


def main() -> None:
    suppliers = load_suppliers()
    zones = load_zones()
    scenarios = load_scenarios()

    summary = {
        "suppliers_count": len(suppliers),
        "products": sorted({s.product for s in suppliers}),
        "zones_count": len(zones),
        "scenarios_count": len(scenarios),
        "database_url_configured": bool(os.environ.get("DATABASE_URL")),
    }
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
