import math
from typing import Any

from app.modules.dispatch.eligibility import PartnerState, RequestState
from app.modules.dispatch.zones import Zone


def percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = max(0, min(len(ordered) - 1, math.ceil(pct * len(ordered)) - 1))
    return round(ordered[idx], 2)


def compute_simulation_metrics(
    duration_seconds: float,
    requests: list[RequestState],
    partners: list[PartnerState],
    zones: dict[str, Zone],
    offers_sent: int,
    offers_accepted: int,
    incentive_cost: float,
) -> dict[str, Any]:
    total_requests = len(requests)
    completed = [r for r in requests if r.status == "completed"]
    cancelled = [r for r in requests if r.status in ("cancelled", "expired")]
    matched_requests = [r for r in requests if r.matched_time_s is not None]

    time_to_match = [
        r.matched_time_s - r.arrival_time_s
        for r in matched_requests
        if r.matched_time_s is not None
    ]
    pickup_etas = [
        r.estimated_pickup_eta_s
        for r in matched_requests
        if r.estimated_pickup_eta_s is not None
    ]
    actual_pickup_waits = [
        r.pickup_completed_time_s - r.arrival_time_s
        for r in requests
        if r.pickup_completed_time_s is not None
    ]

    total_online = sum(max(1.0, p.online_time_s) for p in partners)
    total_busy = sum(p.busy_time_s for p in partners)
    avg_idle_s = (total_online - total_busy) / max(1, len(partners))

    # Per-zone breakdown including p90/p95 pickup wait so localized degradation isn't masked by averages
    zone_metrics: list[dict[str, Any]] = []
    for zid, zone in zones.items():
        z_reqs = [r for r in requests if r.pickup_zone_id == zid]
        z_comp = [r for r in z_reqs if r.status == "completed"]
        z_waits = [
            r.pickup_completed_time_s - r.arrival_time_s
            for r in z_reqs
            if r.pickup_completed_time_s is not None
        ]
        zone_metrics.append(
            {
                "zone_id": zid,
                "zone_name": zone.name,
                "requests": len(z_reqs),
                "completed": len(z_comp),
                "completion_rate": round(len(z_comp) / len(z_reqs), 4) if z_reqs else 0.0,
                "avg_pickup_wait_s": round(sum(z_waits) / len(z_waits), 2) if z_waits else 0.0,
                "p90_pickup_wait_s": percentile(z_waits, 0.90),
                "p95_pickup_wait_s": percentile(z_waits, 0.95),
            }
        )

    num_completed = len(completed)
    return {
        "duration_seconds": duration_seconds,
        "total_requests": total_requests,
        "completed_requests": num_completed,
        "cancelled_requests": len(cancelled),
        "offers_sent": offers_sent,
        "offers_accepted": offers_accepted,
        "avg_time_to_match_s": round(sum(time_to_match) / len(time_to_match), 2) if time_to_match else 0.0,
        "avg_pickup_eta_s": round(sum(pickup_etas) / len(pickup_etas), 2) if pickup_etas else 0.0,
        "avg_actual_pickup_wait_s": round(sum(actual_pickup_waits) / len(actual_pickup_waits), 2) if actual_pickup_waits else 0.0,
        "p90_pickup_wait_s": percentile(actual_pickup_waits, 0.90),
        "p95_pickup_wait_s": percentile(actual_pickup_waits, 0.95),
        "match_completion_rate": round(num_completed / total_requests, 4) if total_requests else 0.0,
        "driver_utilisation": round(min(1.0, total_busy / total_online), 4) if total_online else 0.0,
        "avg_idle_time_s": round(max(0.0, avg_idle_s), 2),
        "incentive_cost": round(incentive_cost, 2),
        "incentive_cost_per_completion": round(incentive_cost / num_completed, 2) if num_completed else 0.0,
        "acceptance_rate": round(offers_accepted / offers_sent, 4) if offers_sent else 0.0,
        "cancellation_rate": round(len(cancelled) / total_requests, 4) if total_requests else 0.0,
        "zone_metrics": zone_metrics,
    }
