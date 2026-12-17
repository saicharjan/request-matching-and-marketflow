from dataclasses import dataclass, field


@dataclass
class PartnerState:
    id: str
    lat: float
    lon: float
    zone_id: str
    vehicle_type: str
    status: str  # available | offered | en_route_pickup | on_trip | repositioning
    speed_multiplier: float
    acceptance_prob: float
    cancellation_prob: float
    current_request_id: str | None = None
    busy_time_s: float = 0.0
    online_time_s: float = 0.0
    last_state_change_s: float = 0.0
    incentive_earned: float = 0.0


@dataclass
class RequestState:
    id: str
    arrival_time_s: float
    pickup_lat: float
    pickup_lon: float
    pickup_zone_id: str
    dropoff_lat: float
    dropoff_lon: float
    dropoff_zone_id: str
    vehicle_type: str
    max_wait_seconds: float
    status: str = "waiting"  # waiting | offered | matched | in_progress | completed | cancelled | expired
    assigned_partner_id: str | None = None
    matched_time_s: float | None = None
    pickup_completed_time_s: float | None = None
    completed_time_s: float | None = None
    estimated_pickup_eta_s: float | None = None
    match_partner_lat: float | None = None
    match_partner_lon: float | None = None
    match_partner_zone_id: str | None = None
    rejected_partner_ids: set[str] = field(default_factory=set)
    offer_attempts: int = 0


def is_partner_eligible(partner: PartnerState, request: RequestState, eta_seconds: float) -> bool:
    """Check whether a partner can legally serve a request right now."""
    if partner.status != "available":
        return False
    if partner.id in request.rejected_partner_ids:
        return False
    if partner.vehicle_type != request.vehicle_type:
        return False
    if eta_seconds > request.max_wait_seconds:
        return False
    return True
