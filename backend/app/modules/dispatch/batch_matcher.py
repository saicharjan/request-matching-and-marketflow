from app.modules.dispatch.eligibility import PartnerState, RequestState, is_partner_eligible
from app.modules.dispatch.eta import estimate_travel_seconds
from app.modules.dispatch.zones import Zone


_INELIGIBLE_COST = 1e9
_UNMATCHED_PENALTY = 100_000.0


def hungarian_rectangular(cost: list[list[float]]) -> list[int]:
    """Minimum-cost bipartite assignment solver (Kuhn-Munkres / Jonker-Volgenant) for n_rows <= n_cols."""
    n_rows = len(cost)
    if n_rows == 0:
        return []
    n_cols = len(cost[0])
    u = [0.0] * (n_rows + 1)
    v = [0.0] * (n_cols + 1)
    p = [0] * (n_cols + 1)
    way = [0] * (n_cols + 1)

    for i in range(1, n_rows + 1):
        p[0] = i
        j0 = 0
        minv = [float("inf")] * (n_cols + 1)
        used = [False] * (n_cols + 1)
        while True:
            used[j0] = True
            i0 = p[j0]
            delta = float("inf")
            j1 = 0
            for j in range(1, n_cols + 1):
                if not used[j]:
                    cur = cost[i0 - 1][j - 1] - u[i0] - v[j]
                    if cur < minv[j]:
                        minv[j] = cur
                        way[j] = j0
                    if minv[j] < delta:
                        delta = minv[j]
                        j1 = j
            for j in range(n_cols + 1):
                if used[j]:
                    u[p[j]] += delta
                    v[j] -= delta
                else:
                    minv[j] -= delta
            j0 = j1
            if p[j0] == 0:
                break
        while True:
            j1 = way[j0]
            p[j0] = p[j1]
            j0 = j1
            if j0 == 0:
                break

    assigned = [-1] * n_rows
    for j in range(1, n_cols + 1):
        if p[j] != 0:
            assigned[p[j] - 1] = j - 1
    return assigned


def match_batch_bipartite(
    requests: list[RequestState],
    partners: list[PartnerState],
    zones: dict[str, Zone],
    current_time_s: float,
) -> list[tuple[RequestState, PartnerState, float]]:
    """Algorithm B: Maximum-cardinality minimum-cost bipartite matching across a request batch."""
    if not requests or not partners:
        return []

    n_req = len(requests)
    n_part = len(partners)
    n_cols = n_part + n_req

    etas: list[list[float]] = [[0.0] * n_part for _ in range(n_req)]
    cost: list[list[float]] = [[_INELIGIBLE_COST] * n_cols for _ in range(n_req)]

    for i, req in enumerate(requests):
        wait_age = max(0.0, current_time_s - req.arrival_time_s)
        age_credit = min(25.0, wait_age * 0.12)
        for j, partner in enumerate(partners):
            eta = estimate_travel_seconds(
                partner.lat,
                partner.lon,
                partner.zone_id,
                req.pickup_lat,
                req.pickup_lon,
                req.pickup_zone_id,
                zones,
                speed_multiplier=partner.speed_multiplier,
            )
            etas[i][j] = eta
            if is_partner_eligible(partner, req, eta):
                # Keep cost strictly positive so dummy penalty ordering is preserved
                cost[i][j] = max(1.0, eta - age_credit)
        # Dedicated unmatched fallback column for row i
        cost[i][n_part + i] = _UNMATCHED_PENALTY

    assignment = hungarian_rectangular(cost)
    matches: list[tuple[RequestState, PartnerState, float]] = []
    for i, col_idx in enumerate(assignment):
        if 0 <= col_idx < n_part and cost[i][col_idx] < _UNMATCHED_PENALTY:
            matches.append((requests[i], partners[col_idx], etas[i][col_idx]))
    return matches
