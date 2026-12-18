import random
from dataclasses import dataclass

from app.modules.dispatch.eligibility import PartnerState, RequestState
from app.modules.dispatch.zones import Zone, sample_point_in_zone


@dataclass(frozen=True)
class IncentiveAction:
    sim_time_s: float
    zone_id: str
    partner_id: str
    bonus_amount: float
    repositioned: bool
    target_lat: float | None = None
    target_lon: float | None = None


def evaluate_zone_incentives(
    sim_time_s: float,
    partners: list[PartnerState],
    waiting_requests: list[RequestState],
    zones: dict[str, Zone],
    bonus_amount: float,
    rng: random.Random,
    deficit_ratio_threshold: float = 0.75,
) -> tuple[dict[str, float], list[IncentiveAction]]:
    """Rule-based zone supply-demand balancing policy.

    Identifies deficit zones where available supply / waiting demand < threshold and offers
    repositioning bonuses to idle partners in neighboring surplus zones. Behavioural response
    is explicitly probabilistic, not deterministic magic supply creation.

    This function only decides *who* accepts a repositioning bonus and *where* they head.
    The simulator owns the physical move: the partner drives there over real travel time and
    is unavailable until arrival, so incentives never teleport supply across the city.
    """
    if bonus_amount <= 0:
        return {}, []

    supply_by_zone: dict[str, list[PartnerState]] = {zid: [] for zid in zones}
    for partner in partners:
        if partner.status == "available":
            supply_by_zone[partner.zone_id].append(partner)

    demand_by_zone: dict[str, int] = {zid: 0 for zid in zones}
    for req in waiting_requests:
        demand_by_zone[req.pickup_zone_id] += 1

    zone_bonuses: dict[str, float] = {}
    actions: list[IncentiveAction] = []

    for zid, demand in demand_by_zone.items():
        if demand == 0:
            continue
        avail = len(supply_by_zone[zid])
        ratio = avail / max(1, demand)
        if ratio >= deficit_ratio_threshold:
            continue

        zone_bonuses[zid] = bonus_amount
        deficit_zone = zones[zid]
        # Candidate idle partners in adjacent surplus zones (supply > demand + 1)
        candidates: list[PartnerState] = []
        for neighbor_id in deficit_zone.neighbors:
            if len(supply_by_zone[neighbor_id]) > demand_by_zone[neighbor_id] + 1:
                candidates.extend(supply_by_zone[neighbor_id])

        # Behavioural response probability scales monotonically with bonus, capped at 0.75
        reposition_prob = min(0.75, 0.20 + (bonus_amount / 120.0))
        moved = 0
        for partner in candidates:
            if moved >= max(1, demand - avail):
                break
            if partner.status != "available":
                continue
            repositioned = rng.random() < reposition_prob
            target_lat: float | None = None
            target_lon: float | None = None
            if repositioned:
                target_lat, target_lon = sample_point_in_zone(deficit_zone, rng)
                partner.incentive_earned += bonus_amount
                moved += 1
            actions.append(
                IncentiveAction(
                    sim_time_s=round(sim_time_s, 2),
                    zone_id=zid,
                    partner_id=partner.id,
                    bonus_amount=bonus_amount if repositioned else 0.0,
                    repositioned=repositioned,
                    target_lat=target_lat,
                    target_lon=target_lon,
                )
            )

    return zone_bonuses, actions
