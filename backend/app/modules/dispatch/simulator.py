import heapq
import math
import random
import uuid
import zlib
from dataclasses import dataclass
from typing import Any, Literal

from app.modules.dispatch.batch_matcher import match_batch_bipartite
from app.modules.dispatch.eligibility import PartnerState, RequestState
from app.modules.dispatch.eta import estimate_travel_seconds
from app.modules.dispatch.events import EventLogEntry, SimEvent, format_sim_time
from app.modules.dispatch.incentives import IncentiveAction, evaluate_zone_incentives
from app.modules.dispatch.metrics import compute_simulation_metrics
from app.modules.dispatch.nearest_matcher import match_nearest_partner
from app.modules.dispatch.zones import Zone, load_scenarios, load_zones, sample_point_in_zone


AlgorithmType = Literal["nearest", "batched"]


@dataclass
class GeneratedScenarioStream:
    scenario: dict[str, Any]
    seed: int
    partners: list[PartnerState]
    requests: list[RequestState]


def _weighted_choice(rng: random.Random, weights: dict[str, float]) -> str:
    keys = list(weights.keys())
    vals = [max(0.0, weights[k]) for k in keys]
    return rng.choices(keys, weights=vals, k=1)[0]


def _stable_seed(*parts: object) -> int:
    """Process-independent seed for behavioural draws.

    Python's built-in ``hash()`` on strings is salted per process (PYTHONHASHSEED), which
    made accept/cancel draws differ between serverless cold starts. CRC32 over a canonical
    string keeps every paired comparison reproducible across machines and invocations.
    """
    return zlib.crc32("|".join(str(p) for p in parts).encode("utf-8")) & 0xFFFFFFFF


def _pick_dropoff_zone(
    rng: random.Random,
    pickup_zone: str,
    zones: dict[str, Zone],
    demand_weights: dict[str, float],
    local_share: float,
) -> str:
    """Intra-city B2B freight is mostly hub-local; the rest goes to an adjacent hub."""
    if rng.random() < local_share:
        return pickup_zone
    neighbors = {nid: demand_weights.get(nid, 0.1) for nid in zones[pickup_zone].neighbors}
    if not neighbors:
        return pickup_zone
    return _weighted_choice(rng, neighbors)


def generate_scenario_stream(
    scenario_id: str,
    seed: int,
    overrides: dict[str, Any] | None = None,
) -> GeneratedScenarioStream:
    """Generate deterministic partner fleet & request arrival stream for fair algorithm comparison."""
    scenarios = load_scenarios()
    if scenario_id not in scenarios:
        raise ValueError(f"Unknown scenario_id {scenario_id!r}")
    scenario = dict(scenarios[scenario_id])
    if overrides:
        for k, v in overrides.items():
            if v is not None and k in scenario:
                scenario[k] = v

    zones = load_zones()
    rng = random.Random(seed)
    vehicle_types = ("standard", "xl")
    vehicle_weights = (0.80, 0.20)

    partners: list[PartnerState] = []
    for idx in range(1, int(scenario["num_partners"]) + 1):
        zid = _weighted_choice(rng, scenario["supply_weights"])
        lat, lon = sample_point_in_zone(zones[zid], rng)
        vtype = rng.choices(vehicle_types, weights=vehicle_weights, k=1)[0]
        acc_jitter = rng.uniform(-0.06, 0.06)
        canc_jitter = rng.uniform(-0.02, 0.02)
        partners.append(
            PartnerState(
                id=f"D{idx:03d}",
                lat=lat,
                lon=lon,
                zone_id=zid,
                vehicle_type=vtype,
                status="available",
                speed_multiplier=round(rng.uniform(0.90, 1.15), 3),
                acceptance_prob=min(0.98, max(0.35, float(scenario["base_acceptance_prob"]) + acc_jitter)),
                cancellation_prob=min(0.45, max(0.01, float(scenario["base_cancellation_prob"]) + canc_jitter)),
                online_time_s=float(scenario["duration_seconds"]),
            )
        )

    duration_s = float(scenario["duration_seconds"])
    base_rate_per_s = float(scenario["request_rate_per_min"]) / 60.0
    spike_zone = scenario.get("spike_zone")
    spike_start = float(scenario.get("spike_start_s", 0))
    spike_end = float(scenario.get("spike_end_s", 0))
    spike_mult = float(scenario.get("spike_multiplier", 1.0))

    requests: list[RequestState] = []
    t = 0.0
    req_idx = 0
    while t < duration_s:
        in_spike = spike_zone is not None and spike_start <= t <= spike_end
        effective_rate = base_rate_per_s * (spike_mult if in_spike else 1.0)
        inter_arrival = rng.expovariate(max(1e-4, effective_rate))
        t += inter_arrival
        if t >= duration_s - 30:
            break
        req_idx += 1
        d_weights = dict(scenario["demand_weights"])
        if in_spike and spike_zone in d_weights:
            d_weights[spike_zone] = d_weights[spike_zone] * spike_mult
        p_zone = _weighted_choice(rng, d_weights)
        drop_zone = _pick_dropoff_zone(
            rng,
            p_zone,
            zones,
            scenario["demand_weights"],
            float(scenario.get("local_dropoff_share", 0.6)),
        )
        p_lat, p_lon = sample_point_in_zone(zones[p_zone], rng)
        d_lat, d_lon = sample_point_in_zone(zones[drop_zone], rng)
        vtype = rng.choices(vehicle_types, weights=vehicle_weights, k=1)[0]
        requests.append(
            RequestState(
                id=f"R{req_idx:03d}",
                arrival_time_s=round(t, 2),
                pickup_lat=p_lat,
                pickup_lon=p_lon,
                pickup_zone_id=p_zone,
                dropoff_lat=d_lat,
                dropoff_lon=d_lon,
                dropoff_zone_id=drop_zone,
                vehicle_type=vtype,
                max_wait_seconds=float(scenario["max_wait_seconds"]),
            )
        )

    return GeneratedScenarioStream(scenario=scenario, seed=seed, partners=partners, requests=requests)


def _clone_stream(stream: GeneratedScenarioStream) -> tuple[list[PartnerState], list[RequestState]]:
    partners = [
        PartnerState(
            id=p.id,
            lat=p.lat,
            lon=p.lon,
            zone_id=p.zone_id,
            vehicle_type=p.vehicle_type,
            status="available",
            speed_multiplier=p.speed_multiplier,
            acceptance_prob=p.acceptance_prob,
            cancellation_prob=p.cancellation_prob,
            online_time_s=p.online_time_s,
        )
        for p in stream.partners
    ]
    requests = [
        RequestState(
            id=r.id,
            arrival_time_s=r.arrival_time_s,
            pickup_lat=r.pickup_lat,
            pickup_lon=r.pickup_lon,
            pickup_zone_id=r.pickup_zone_id,
            dropoff_lat=r.dropoff_lat,
            dropoff_lon=r.dropoff_lon,
            dropoff_zone_id=r.dropoff_zone_id,
            vehicle_type=r.vehicle_type,
            max_wait_seconds=r.max_wait_seconds,
        )
        for r in stream.requests
    ]
    return partners, requests


def run_simulation(
    scenario_id: str = "normal_demand",
    algorithm: AlgorithmType = "nearest",
    seed: int = 42,
    batch_window_seconds: int = 8,
    incentive_enabled: bool | None = None,
    incentive_bonus: float | None = None,
    overrides: dict[str, Any] | None = None,
    stream: GeneratedScenarioStream | None = None,
) -> dict[str, Any]:
    """Execute a discrete-event dispatch simulation using Python's heapq priority queue."""
    zones = load_zones()
    base_stream = stream or generate_scenario_stream(scenario_id, seed, overrides)
    scenario = base_stream.scenario
    partners, requests = _clone_stream(base_stream)
    partner_map = {p.id: p for p in partners}
    request_map = {r.id: r for r in requests}

    use_incentive = bool(scenario["incentive_enabled"]) if incentive_enabled is None else incentive_enabled
    bonus_val = float(scenario["incentive_bonus"] or 45.0) if incentive_bonus is None else float(incentive_bonus)
    if not use_incentive:
        bonus_val = 0.0

    duration_s = float(scenario["duration_seconds"])
    beh_rng = random.Random(seed + 10_000)
    # Requests arrive during [0, duration_s]; the engine then keeps running (no new arrivals)
    # until every in-flight pickup and trip resolves, so late orders are not counted as failures
    # just because the observation window closed.
    max_wait_s = float(scenario["max_wait_seconds"])
    dispatch_horizon_s = duration_s + max_wait_s

    queue: list[SimEvent] = []
    seq = 0

    def push(time_s: float, event_type: str, payload: dict[str, Any]) -> None:
        nonlocal seq
        seq += 1
        heapq.heappush(queue, SimEvent(time_s=round(time_s, 3), seq=seq, event_type=event_type, payload=payload))

    event_log: list[EventLogEntry] = []

    def log_event(time_s: float, event_type: str, entity_id: str, zone_id: str | None, message: str, **details: Any) -> None:
        event_log.append(
            EventLogEntry(
                sim_time_s=round(time_s, 2),
                formatted_time=format_sim_time(time_s),
                event_type=event_type,
                entity_id=entity_id,
                zone_id=zone_id,
                message=message,
                details=details,
            )
        )

    log_event(0.0, "SIM_START", "SYSTEM", None, f"Simulation begins ({algorithm}, seed={seed})")

    # Movement segments let the frontend animate every vehicle on the real map without
    # re-running the simulation client-side.
    start_positions = {p.id: (p.lat, p.lon, p.zone_id) for p in partners}
    segments: list[dict[str, Any]] = []

    def add_segment(
        partner_id: str,
        kind: str,
        t0: float,
        t1: float,
        from_ll: tuple[float, float],
        to_ll: tuple[float, float],
        request_id: str | None = None,
    ) -> None:
        segments.append(
            {
                "partner_id": partner_id,
                "kind": kind,
                "request_id": request_id,
                "t0": round(t0, 1),
                "t1": round(t1, 1),
                "from": [round(from_ll[0], 5), round(from_ll[1], 5)],
                "to": [round(to_ll[0], 5), round(to_ll[1], 5)],
            }
        )

    for req in requests:
        push(req.arrival_time_s, "REQUEST_ARRIVAL", {"request_id": req.id})
        push(req.arrival_time_s + req.max_wait_seconds, "REQUEST_TIMEOUT", {"request_id": req.id})

    if algorithm == "batched":
        b_t = float(max(1, batch_window_seconds))
        while b_t <= dispatch_horizon_s:
            push(b_t, "BATCH_FLUSH", {})
            b_t += float(max(1, batch_window_seconds))

    if use_incentive and bonus_val > 0:
        inc_t = 90.0
        while inc_t < duration_s:
            push(inc_t, "INCENTIVE_CHECK", {})
            inc_t += 90.0

    waiting_queue: list[str] = []
    active_zone_bonuses: dict[str, float] = {}
    incentive_actions: list[IncentiveAction] = []
    offers_sent = 0
    offers_accepted = 0
    total_incentive_cost = 0.0

    def send_offer(now_s: float, req: RequestState, partner: PartnerState, eta_s: float) -> None:
        nonlocal offers_sent
        offers_sent += 1
        req.status = "offered"
        req.offer_attempts += 1
        partner.status = "offered"
        partner.current_request_id = req.id
        log_event(
            now_s,
            "OFFER_SENT",
            partner.id,
            req.pickup_zone_id,
            f"Partner {partner.id} receives offer for {req.id} (ETA {round(eta_s / 60, 1)} min)",
            request_id=req.id,
            eta_s=eta_s,
        )
        push(
            now_s + 2.5,
            "OFFER_RESPONSE",
            {"request_id": req.id, "partner_id": partner.id, "eta_s": eta_s},
        )

    last_event_s = 0.0
    while queue:
        ev = heapq.heappop(queue)
        now_s = ev.time_s
        last_event_s = now_s

        if ev.event_type == "REQUEST_ARRIVAL":
            req = request_map[ev.payload["request_id"]]
            log_event(
                now_s,
                "REQUEST_GENERATED",
                req.id,
                req.pickup_zone_id,
                f"Request {req.id} generated in {zones[req.pickup_zone_id].name} ({req.vehicle_type})",
            )
            waiting_queue.append(req.id)
            if algorithm == "nearest":
                match = match_nearest_partner(req, partners, zones)
                if match is not None:
                    partner, eta_s = match
                    waiting_queue.remove(req.id)
                    send_offer(now_s, req, partner, eta_s)

        elif ev.event_type == "BATCH_FLUSH":
            still_waiting = [request_map[rid] for rid in waiting_queue if request_map[rid].status == "waiting"]
            available_partners = [p for p in partners if p.status == "available"]
            if still_waiting and available_partners:
                assignments = match_batch_bipartite(still_waiting, available_partners, zones, now_s)
                for req, partner, eta_s in assignments:
                    if req.id in waiting_queue:
                        waiting_queue.remove(req.id)
                    send_offer(now_s, req, partner, eta_s)

        elif ev.event_type == "OFFER_RESPONSE":
            req = request_map[ev.payload["request_id"]]
            partner = partner_map[ev.payload["partner_id"]]
            eta_s = float(ev.payload["eta_s"])

            # If request already expired before offer response
            if req.status in ("cancelled", "expired"):
                partner.status = "available"
                partner.current_request_id = None
                continue

            # Acceptance probability declines slightly on long pickup ETAs and increases with zone bonus
            eta_penalty = max(0.0, (eta_s - 240.0) / 1200.0)
            bonus_here = active_zone_bonuses.get(req.pickup_zone_id, 0.0)
            bonus_lift = min(0.18, bonus_here / 300.0) if bonus_here > 0 else 0.0
            eff_accept_prob = min(0.98, max(0.15, partner.acceptance_prob - eta_penalty + bonus_lift))

            # Deterministic draw per (request, offer_attempt) keeps paired comparisons clean
            draw_rng = random.Random(_stable_seed(seed, req.id, req.offer_attempts, partner.id))
            accepted = draw_rng.random() < eff_accept_prob

            if accepted:
                offers_accepted += 1
                req.status = "matched"
                req.assigned_partner_id = partner.id
                req.matched_time_s = round(now_s, 2)
                req.estimated_pickup_eta_s = eta_s
                req.match_partner_lat = partner.lat
                req.match_partner_lon = partner.lon
                req.match_partner_zone_id = partner.zone_id
                partner.status = "en_route_pickup"
                partner.last_state_change_s = now_s
                if bonus_here > 0:
                    total_incentive_cost += bonus_here
                    partner.incentive_earned += bonus_here
                log_event(
                    now_s,
                    "OFFER_ACCEPTED",
                    partner.id,
                    req.pickup_zone_id,
                    f"{partner.id} accepts {req.id}",
                    request_id=req.id,
                )
                push(now_s + eta_s, "PICKUP_REACHED", {"request_id": req.id, "partner_id": partner.id})
                add_segment(
                    partner.id,
                    "pickup",
                    now_s,
                    now_s + eta_s,
                    (partner.lat, partner.lon),
                    (req.pickup_lat, req.pickup_lon),
                    req.id,
                )
            else:
                req.rejected_partner_ids.add(partner.id)
                req.status = "waiting"
                partner.status = "available"
                partner.current_request_id = None
                log_event(
                    now_s,
                    "OFFER_REJECTED",
                    partner.id,
                    req.pickup_zone_id,
                    f"{partner.id} rejected {req.id}; retrying allocation",
                    request_id=req.id,
                )
                if now_s - req.arrival_time_s < req.max_wait_seconds:
                    if algorithm == "nearest":
                        retry = match_nearest_partner(req, partners, zones)
                        if retry is not None:
                            next_partner, next_eta = retry
                            send_offer(now_s, req, next_partner, next_eta)
                        else:
                            waiting_queue.append(req.id)
                    else:
                        waiting_queue.append(req.id)

        elif ev.event_type == "PICKUP_REACHED":
            req = request_map[ev.payload["request_id"]]
            partner = partner_map[ev.payload["partner_id"]]
            pickup_wait = now_s - req.arrival_time_s
            draw_rng = random.Random(_stable_seed(seed, req.id, "cancel"))
            wait_canc_risk = partner.cancellation_prob + (0.12 if pickup_wait > req.max_wait_seconds else 0.0)
            if draw_rng.random() < wait_canc_risk or req.status in ("cancelled", "expired"):
                req.status = "cancelled"
                partner.busy_time_s += max(0.0, now_s - partner.last_state_change_s)
                partner.status = "available"
                partner.current_request_id = None
                partner.lat = req.pickup_lat
                partner.lon = req.pickup_lon
                partner.zone_id = req.pickup_zone_id
                log_event(
                    now_s,
                    "TRIP_CANCELLED",
                    req.id,
                    req.pickup_zone_id,
                    f"Request {req.id} cancelled at pickup after {round(pickup_wait / 60, 1)} min wait",
                    partner_id=partner.id,
                )
            else:
                req.pickup_completed_time_s = round(now_s, 2)
                req.status = "in_progress"
                partner.status = "on_trip"
                partner.lat = req.pickup_lat
                partner.lon = req.pickup_lon
                partner.zone_id = req.pickup_zone_id
                trip_s = estimate_travel_seconds(
                    req.pickup_lat,
                    req.pickup_lon,
                    req.pickup_zone_id,
                    req.dropoff_lat,
                    req.dropoff_lon,
                    req.dropoff_zone_id,
                    zones,
                    speed_multiplier=partner.speed_multiplier,
                )
                log_event(
                    now_s,
                    "TRIP_STARTED",
                    req.id,
                    req.pickup_zone_id,
                    f"{partner.id} reached pickup & started trip {req.id} to {zones[req.dropoff_zone_id].name}",
                    partner_id=partner.id,
                    trip_s=trip_s,
                )
                push(now_s + trip_s, "TRIP_COMPLETED", {"request_id": req.id, "partner_id": partner.id})
                add_segment(
                    partner.id,
                    "trip",
                    now_s,
                    now_s + trip_s,
                    (req.pickup_lat, req.pickup_lon),
                    (req.dropoff_lat, req.dropoff_lon),
                    req.id,
                )

        elif ev.event_type == "TRIP_COMPLETED":
            req = request_map[ev.payload["request_id"]]
            partner = partner_map[ev.payload["partner_id"]]
            req.status = "completed"
            req.completed_time_s = round(now_s, 2)
            partner.busy_time_s += max(0.0, now_s - partner.last_state_change_s)
            partner.status = "available"
            partner.current_request_id = None
            partner.lat = req.dropoff_lat
            partner.lon = req.dropoff_lon
            partner.zone_id = req.dropoff_zone_id
            partner.last_state_change_s = now_s
            log_event(
                now_s,
                "TRIP_COMPLETED",
                req.id,
                req.dropoff_zone_id,
                f"Trip {req.id} completed by {partner.id}; partner now available in {zones[req.dropoff_zone_id].name}",
                partner_id=partner.id,
            )
            # In nearest mode, a newly freed driver immediately picks up the oldest eligible waiting request
            if algorithm == "nearest" and waiting_queue:
                for idx_w, wid in enumerate(waiting_queue):
                    wreq = request_map[wid]
                    if wreq.status != "waiting":
                        continue
                    eta_s = estimate_travel_seconds(
                        partner.lat,
                        partner.lon,
                        partner.zone_id,
                        wreq.pickup_lat,
                        wreq.pickup_lon,
                        wreq.pickup_zone_id,
                        zones,
                        speed_multiplier=partner.speed_multiplier,
                    )
                    if partner.id not in wreq.rejected_partner_ids and partner.vehicle_type == wreq.vehicle_type and eta_s <= wreq.max_wait_seconds:
                        waiting_queue.pop(idx_w)
                        send_offer(now_s, wreq, partner, eta_s)
                        break

        elif ev.event_type == "REQUEST_TIMEOUT":
            req = request_map[ev.payload["request_id"]]
            if req.status == "waiting":
                req.status = "expired"
                if req.id in waiting_queue:
                    waiting_queue.remove(req.id)
                log_event(
                    now_s,
                    "REQUEST_EXPIRED",
                    req.id,
                    req.pickup_zone_id,
                    f"Request {req.id} expired waiting in {zones[req.pickup_zone_id].name}",
                )

        elif ev.event_type == "INCENTIVE_CHECK":
            waiting_reqs = [request_map[rid] for rid in waiting_queue if request_map[rid].status == "waiting"]
            active_zone_bonuses, new_actions = evaluate_zone_incentives(
                now_s, partners, waiting_reqs, zones, bonus_val, beh_rng
            )
            for act in new_actions:
                incentive_actions.append(act)
                if act.repositioned and act.target_lat is not None and act.target_lon is not None:
                    total_incentive_cost += act.bonus_amount
                    mover = partner_map[act.partner_id]
                    travel_s = estimate_travel_seconds(
                        mover.lat,
                        mover.lon,
                        mover.zone_id,
                        act.target_lat,
                        act.target_lon,
                        act.zone_id,
                        zones,
                        speed_multiplier=mover.speed_multiplier,
                    )
                    add_segment(
                        mover.id,
                        "reposition",
                        now_s,
                        now_s + travel_s,
                        (mover.lat, mover.lon),
                        (act.target_lat, act.target_lon),
                    )
                    mover.status = "repositioning"
                    push(
                        now_s + travel_s,
                        "REPOSITION_ARRIVED",
                        {
                            "partner_id": mover.id,
                            "zone_id": act.zone_id,
                            "lat": act.target_lat,
                            "lon": act.target_lon,
                        },
                    )
                    log_event(
                        now_s,
                        "INCENTIVE_REPOSITION",
                        act.partner_id,
                        act.zone_id,
                        f"{act.partner_id} heads to {zones[act.zone_id].name} for a ₹{act.bonus_amount:.0f} bonus "
                        f"({round(travel_s / 60, 1)} min drive)",
                        bonus=act.bonus_amount,
                    )

        elif ev.event_type == "REPOSITION_ARRIVED":
            mover = partner_map[ev.payload["partner_id"]]
            if mover.status == "repositioning":
                mover.lat = float(ev.payload["lat"])
                mover.lon = float(ev.payload["lon"])
                mover.zone_id = str(ev.payload["zone_id"])
                mover.status = "available"
                mover.last_state_change_s = now_s

    end_s = max(duration_s, last_event_s)
    for partner in partners:
        partner.online_time_s = end_s
        if partner.status in ("en_route_pickup", "on_trip"):
            partner.busy_time_s += max(0.0, end_s - partner.last_state_change_s)

    metrics = compute_simulation_metrics(
        duration_seconds=end_s,
        requests=requests,
        partners=partners,
        zones=zones,
        offers_sent=offers_sent,
        offers_accepted=offers_accepted,
        incentive_cost=total_incentive_cost,
    )

    return {
        "run_id": f"sim-{uuid.uuid4().hex[:8]}",
        "scenario_id": scenario["id"],
        "scenario_name": scenario["name"],
        "algorithm": algorithm,
        "seed": seed,
        "batch_window_seconds": batch_window_seconds if algorithm == "batched" else 0,
        "incentive_enabled": use_incentive,
        "eta_notice": "Simulated Haversine + congestion ETA proxy only. Not a real navigation ETA.",
        "metrics": metrics,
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
        "partners": [
            {
                "id": p.id,
                "zone_id": p.zone_id,
                "lat": p.lat,
                "lon": p.lon,
                "start_lat": start_positions[p.id][0],
                "start_lon": start_positions[p.id][1],
                "start_zone_id": start_positions[p.id][2],
                "vehicle_type": p.vehicle_type,
                "status": p.status,
                "busy_time_s": round(p.busy_time_s, 1),
                "incentive_earned": round(p.incentive_earned, 2),
            }
            for p in partners
        ],
        "segments": segments,
        "requests_sample": [
            {
                "id": r.id,
                "arrival_time_s": r.arrival_time_s,
                "pickup_zone_id": r.pickup_zone_id,
                "dropoff_zone_id": r.dropoff_zone_id,
                "pickup_lat": r.pickup_lat,
                "pickup_lon": r.pickup_lon,
                "dropoff_lat": r.dropoff_lat,
                "dropoff_lon": r.dropoff_lon,
                "vehicle_type": r.vehicle_type,
                "status": r.status,
                "assigned_partner_id": r.assigned_partner_id,
                "matched_time_s": r.matched_time_s,
                "pickup_completed_time_s": r.pickup_completed_time_s,
                "completed_time_s": r.completed_time_s,
                "estimated_pickup_eta_s": r.estimated_pickup_eta_s,
                "match_partner_lat": r.match_partner_lat,
                "match_partner_lon": r.match_partner_lon,
                "match_partner_zone_id": r.match_partner_zone_id,
            }
            for r in requests[:400]
        ],
        "event_log": [
            {
                "sim_time_s": e.sim_time_s,
                "formatted_time": e.formatted_time,
                "event_type": e.event_type,
                "entity_id": e.entity_id,
                "zone_id": e.zone_id,
                "message": e.message,
                "details": e.details,
            }
            for e in event_log[:900]
        ],
        "incentive_actions": [
            {
                "sim_time_s": a.sim_time_s,
                "zone_id": a.zone_id,
                "partner_id": a.partner_id,
                "bonus_amount": a.bonus_amount,
                "repositioned": a.repositioned,
            }
            for a in incentive_actions
        ],
    }


def run_paired_experiment(
    scenario_id: str = "demand_spike",
    seeds: list[int] | None = None,
    batch_window_seconds: int = 8,
    incentive_enabled: bool | None = None,
    incentive_bonus: float | None = None,
) -> dict[str, Any]:
    """Compare Algorithm A (nearest) and Algorithm B (batched) across identical seeded scenarios."""
    seed_list = seeds or [42, 43, 44, 45, 46]
    per_seed: list[dict[str, Any]] = []

    metric_keys = [
        "avg_time_to_match_s",
        "avg_pickup_eta_s",
        "avg_actual_pickup_wait_s",
        "p90_pickup_wait_s",
        "p95_pickup_wait_s",
        "match_completion_rate",
        "driver_utilisation",
        "acceptance_rate",
        "cancellation_rate",
        "incentive_cost",
    ]

    nearest_acc: dict[str, list[float]] = {k: [] for k in metric_keys}
    batched_acc: dict[str, list[float]] = {k: [] for k in metric_keys}

    for s in seed_list:
        stream = generate_scenario_stream(scenario_id, s)
        res_a = run_simulation(
            scenario_id=scenario_id,
            algorithm="nearest",
            seed=s,
            incentive_enabled=incentive_enabled,
            incentive_bonus=incentive_bonus,
            stream=stream,
        )
        res_b = run_simulation(
            scenario_id=scenario_id,
            algorithm="batched",
            seed=s,
            batch_window_seconds=batch_window_seconds,
            incentive_enabled=incentive_enabled,
            incentive_bonus=incentive_bonus,
            stream=stream,
        )
        for k in metric_keys:
            nearest_acc[k].append(float(res_a["metrics"][k]))
            batched_acc[k].append(float(res_b["metrics"][k]))
        per_seed.append(
            {
                "seed": s,
                "nearest": res_a["metrics"],
                "batched": res_b["metrics"],
            }
        )

    def summarize(vals: list[float]) -> dict[str, float]:
        n = len(vals)
        mean = sum(vals) / n
        variance = sum((x - mean) ** 2 for x in vals) / n
        return {
            "mean": round(mean, 3),
            "std": round(math.sqrt(variance), 3),
            "min": round(min(vals), 3),
            "max": round(max(vals), 3),
        }

    summary_nearest = {k: summarize(nearest_acc[k]) for k in metric_keys}
    summary_batched = {k: summarize(batched_acc[k]) for k in metric_keys}
    deltas = {
        k: round(summary_batched[k]["mean"] - summary_nearest[k]["mean"], 3)
        for k in metric_keys
    }

    return {
        "scenario_id": scenario_id,
        "scenario_name": load_scenarios()[scenario_id]["name"],
        "seeds": seed_list,
        "batch_window_seconds": batch_window_seconds,
        "nearest_summary": summary_nearest,
        "batched_summary": summary_batched,
        "batched_minus_nearest": deltas,
        "per_seed": per_seed,
    }
