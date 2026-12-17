import json
import random
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class Zone:
    id: str
    name: str
    label: str
    lat: float
    lon: float
    radius_km: float
    base_speed_kmh: float
    congestion_factor: float
    neighbors: tuple[str, ...]


def dispatch_data_dir() -> Path:
    return Path(__file__).resolve().parents[4] / "data" / "dispatch"


@lru_cache(maxsize=2)
def load_zones(path: Path | None = None) -> dict[str, Zone]:
    target = path or (dispatch_data_dir() / "zones.json")
    raw = json.loads(target.read_text(encoding="utf-8"))
    zones: dict[str, Zone] = {}
    for z in raw["zones"]:
        zones[z["id"]] = Zone(
            id=z["id"],
            name=z["name"],
            label=z["label"],
            lat=float(z["lat"]),
            lon=float(z["lon"]),
            radius_km=float(z["radius_km"]),
            base_speed_kmh=float(z["base_speed_kmh"]),
            congestion_factor=float(z["congestion_factor"]),
            neighbors=tuple(z["neighbors"]),
        )
    return zones


@lru_cache(maxsize=2)
def load_scenarios(path: Path | None = None) -> dict[str, dict[str, Any]]:
    target = path or (dispatch_data_dir() / "scenarios.json")
    raw = json.loads(target.read_text(encoding="utf-8"))
    return {item["id"]: item for item in raw["scenarios"]}


def sample_point_in_zone(zone: Zone, rng: random.Random) -> tuple[float, float]:
    """Sample a synthetic coordinate inside the zone's approximate radius."""
    # ~111 km per degree of latitude
    deg_radius = (zone.radius_km * 0.65) / 111.0
    lat_offset = rng.uniform(-deg_radius, deg_radius)
    lon_offset = rng.uniform(-deg_radius, deg_radius)
    return round(zone.lat + lat_offset, 5), round(zone.lon + lon_offset, 5)
