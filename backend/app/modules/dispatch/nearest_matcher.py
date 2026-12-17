from app.modules.dispatch.eligibility import PartnerState, RequestState, is_partner_eligible
from app.modules.dispatch.eta import estimate_travel_seconds
from app.modules.dispatch.zones import Zone


def match_nearest_partner(
    request: RequestState,
    partners: list[PartnerState],
    zones: dict[str, Zone],
) -> tuple[PartnerState, float] | None:
    """Algorithm A: Greedy nearest eligible available partner by lowest simulated pickup ETA."""
    best_partner: PartnerState | None = None
    best_eta = float("inf")

    for partner in partners:
        eta = estimate_travel_seconds(
            partner.lat,
            partner.lon,
            partner.zone_id,
            request.pickup_lat,
            request.pickup_lon,
            request.pickup_zone_id,
            zones,
            speed_multiplier=partner.speed_multiplier,
        )
        if is_partner_eligible(partner, request, eta):
            if eta < best_eta or (eta == best_eta and best_partner is not None and partner.id < best_partner.id):
                best_eta = eta
                best_partner = partner

    if best_partner is None:
        return None
    return best_partner, best_eta
