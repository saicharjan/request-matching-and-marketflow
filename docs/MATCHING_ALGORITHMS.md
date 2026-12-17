# MarketFlow — Matching Algorithms & Mathematical Formulation

## 1. Why Two Separate Matching Engines?
A B2B procurement enquiry can wait hours for supplier quotations and optimizes **multi-attribute trust, capacity, and price**. Real-time urban dispatch must allocate scarce moving supply within seconds and optimizes **spatial-temporal collective wait time**. Sharing APIs and telemetry while keeping the matching engines decoupled prevents invalid assumptions from leaking across domains.

---

## 2. Module 1: Two-Stage Procurement Matching

### Stage A — Hard Eligibility Filter (`eligible()` in `supplier_search.py`)
A supplier $s$ is eligible for normalized requirement $r$ if and only if:
1. $s.\text{product} = r.\text{product}$
2. $s.\text{availability} \neq \text{"unknown"}$
3. $r.\text{specs} \subseteq s.\text{specs}$
4. $s.\text{unit} = r.\text{unit}$ (after normalizing `ton`/`tonne`/`mt` $\to$ `1000 kg`)
5. $s.\text{moq} \le r.\text{quantity} \le s.\text{capacity}$
6. $r.\text{city} \in s.\text{serviceable}$

When zero suppliers pass Stage A, `diagnose_no_match()` pinpoints the exact failing constraint (product, specs, city, unit, MOQ floor, or capacity ceiling).

### Stage B — Weighted Multi-Criteria Ranking (`rank_suppliers()` in `ranking.py`)
User weights $w_k \ge 0$ are normalized so $\sum_k \hat{w}_k = 1$:

$$\text{Score}(s, r) = \sum_{k \in \mathcal{K}} \hat{w}_k \cdot p_k(s, r)$$

where the 7 normalized component scores $p_k \in [0, 1]$ are:
- **Product relevance (`0.15`):** $0.75 + 0.25 \cdot \cos(\text{trigram}(r), \text{trigram}(s))$
- **Availability (`0.25`):** `available` $= 1.0$, `made_to_order` $= 0.65$, `limited` $= 0.40$
- **Price competitiveness (`0.15`):** Min-max inverted across eligible shortlist: $\frac{P_{\max} - P_s}{P_{\max} - P_{\min}}$ ($1.0$ if $P_{\max} = P_{\min}$)
- **Delivery (`0.15`):** $(\mathbb{1}[s.\text{city} = r.\text{city}] \cdot 1.0 + \mathbb{1}[s.\text{city} \neq r.\text{city}] \cdot 0.55) \cdot \max(0.4, 1 - \frac{\text{lead\_time\_days}}{30})$
- **Response probability (`0.08`):** Synthetic estimated likelihood of replying to an RFQ
- **Quality (`0.10`):** Synthetic quality score
- **Reliability (`0.12`):** Synthetic fulfilment consistency (deliberately decoupled from response probability so fast-replying but unreliable traders do not dominate reliable manufacturers)

---

## 3. Module 2: Real-Time Dispatch Algorithms

### Simulated ETA Proxy (`eta.py`)
Straight-line Haversine distance $d_{\text{hav}}$ is scaled by an urban corridor tortuosity factor $\tau \in \{1.22, 1.32, 1.48\}$ (same zone, neighbor zone, cross-city) and divided by the mean congestion-adjusted speed:

$$\text{ETA}_{\text{proxy}} = \frac{\max(0.35,\; d_{\text{hav}} \cdot \tau)}{\max\left(5.0,\; \frac{1}{2}\left(\frac{v_{\text{orig}}}{c_{\text{orig}}} + \frac{v_{\text{dest}}}{c_{\text{dest}}}\right) \cdot m_{\text{partner}}\right)} \times 3600\text{ s}$$

### Algorithm A — Greedy Nearest Available (`nearest_matcher.py`)
Processes each request $r$ immediately upon arrival (or retry after offer rejection) and selects:

$$p^* = \arg\min_{p \in \mathcal{E}(r)} \text{ETA}_{\text{proxy}}(p, r)$$

Greedy matching minimizes single-request match delay ($t_{\text{match}}$) when supply is plentiful, but ignores opportunity cost across concurrent nearby requests.

### Algorithm B — Batched Minimum-Cost Bipartite Matching (`batch_matcher.py`)
Accumulates waiting requests $R$ over a configurable batch window $W$ (default `8s`) and solves rectangular minimum-cost assignment via a pure-Python **Kuhn-Munkres (Hungarian) algorithm** over an $|R| \times (|P| + |R|)$ matrix:

$$C_{i,j} = \begin{cases}
\max(1.0,\; \text{ETA}_{\text{proxy}}(p_j, r_i) - \min(25.0,\; 0.12 \cdot \text{wait\_age}_i)) & \text{if } j < |P| \text{ and } p_j \in \mathcal{E}(r_i) \\
100{,}000.0 & \text{if } j = |P| + i \text{ (unmatched fallback)} \\
10^9 & \text{otherwise (infeasible)}
\end{cases}$$

Because every eligible pair has cost $< 10^4 \ll 10^5$, minimizing $\sum C_{i, \pi(i)}$ **strictly maximizes the number of completed assignments first**, and **minimizes total pickup ETA + age fairness cost second**.

### Offer Rejection & Retries
If a partner rejects an offer (probability modulated by base acceptance, long-ETA penalty, and active zone bonus), the partner returns to `available`, the rejecting partner is added to `request.rejected_partner_ids`, and the request re-enters allocation without ever counting as a completed match.
