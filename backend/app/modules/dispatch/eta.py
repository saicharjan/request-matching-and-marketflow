import math

from app.modules.dispatch.zones import Zone


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle straight-line distance in kilometers."""
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    return 2.0 * r * math.asin(min(1.0, math.sqrt(a)))


def estimate_travel_seconds(
    origin_lat: float,
    origin_lon: float,
    origin_zone_id: str,
    dest_lat: float,
    dest_lon: float,
    dest_zone_id: str,
    zones: dict[str, Zone],
    speed_multiplier: float = 1.0,
) -> float:
    """Simulated ETA proxy: Haversine distance adjusted by urban route tortuosity and zone congestion.

    Explicitly labelled as a synthetic ETA proxy, not a real-world navigation API ETA.
    """
    straight_km = haversine_km(origin_lat, origin_lon, dest_lat, dest_lon)
    origin_zone = zones[origin_zone_id]
    dest_zone = zones[dest_zone_id]

    if origin_zone_id == dest_zone_id:
        route_factor = 1.22
    elif dest_zone_id in origin_zone.neighbors:
        route_factor = 1.32
    else:
        route_factor = 1.48

    estimated_road_km = max(0.35, straight_km * route_factor)
    effective_speed_kmh = (
        ((origin_zone.base_speed_kmh / origin_zone.congestion_factor)
         + (dest_zone.base_speed_kmh / dest_zone.congestion_factor))
        / 2.0
    ) * max(0.4, speed_multiplier)

    hours = estimated_road_km / max(5.0, effective_speed_kmh)
    return round(hours * 3600.0, 2)
