"use client";

export type ProcurementHandoff = {
  supplierId: string;
  supplierName: string;
  productName: string;
  quantity: number | null;
  unit: string | null;
  city: string;
  zoneId: string;
  recommendedScenario: string;
  createdAt: string;
};

export type DispatchHandoff = {
  scenarioId: string;
  scenarioName: string;
  batchWindow: number;
  seed: number;
  p95ReductionS?: number;
  createdAt: string;
};

const ORDER_KEY = "marketflow_handoff_order";
const DISPATCH_KEY = "marketflow_handoff_dispatch";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function validateProcurementHandoff(raw: unknown): ProcurementHandoff | null {
  if (!isRecord(raw)) return null;
  if (
    !isNonEmptyString(raw.supplierId) ||
    !isNonEmptyString(raw.supplierName) ||
    !isNonEmptyString(raw.productName) ||
    !isNonEmptyString(raw.city) ||
    !isNonEmptyString(raw.zoneId) ||
    !isNonEmptyString(raw.recommendedScenario) ||
    !isNonEmptyString(raw.createdAt)
  ) {
    return null;
  }

  const quantity =
    raw.quantity === null
      ? null
      : isFiniteNumber(raw.quantity)
      ? raw.quantity
      : undefined;
  if (quantity === undefined) return null;

  const unit =
    raw.unit === null ? null : typeof raw.unit === "string" ? raw.unit : undefined;
  if (unit === undefined) return null;

  return {
    supplierId: raw.supplierId,
    supplierName: raw.supplierName,
    productName: raw.productName,
    quantity,
    unit,
    city: raw.city,
    zoneId: raw.zoneId,
    recommendedScenario: raw.recommendedScenario,
    createdAt: raw.createdAt,
  };
}

function validateDispatchHandoff(raw: unknown): DispatchHandoff | null {
  if (!isRecord(raw)) return null;
  if (
    !isNonEmptyString(raw.scenarioId) ||
    !isNonEmptyString(raw.scenarioName) ||
    !isNonEmptyString(raw.createdAt) ||
    !isFiniteNumber(raw.batchWindow) ||
    !isFiniteNumber(raw.seed)
  ) {
    return null;
  }

  if (raw.p95ReductionS !== undefined && !isFiniteNumber(raw.p95ReductionS)) {
    return null;
  }

  const result: DispatchHandoff = {
    scenarioId: raw.scenarioId,
    scenarioName: raw.scenarioName,
    batchWindow: raw.batchWindow,
    seed: raw.seed,
    createdAt: raw.createdAt,
  };
  if (isFiniteNumber(raw.p95ReductionS)) {
    result.p95ReductionS = raw.p95ReductionS;
  }
  return result;
}

export function mapCityToNcrZone(city: string): { zoneId: string; scenarioId: string } {
  const c = city.toLowerCase();
  if (c.includes("bawana") || c.includes("rohini")) {
    return { zoneId: "Z1", scenarioId: "uneven_distribution" };
  }
  if (c.includes("noida") || c.includes("ghaziabad")) {
    return { zoneId: "Z3", scenarioId: "normal_demand" };
  }
  if (c.includes("mayapuri") || c.includes("naraina")) {
    return { zoneId: "Z4", scenarioId: "uneven_distribution" };
  }
  if (c.includes("gurugram") || c.includes("gurgaon") || c.includes("manesar")) {
    return { zoneId: "Z5", scenarioId: "high_cancellation" };
  }
  if (c.includes("okhla") || c.includes("faridabad")) {
    return { zoneId: "Z6", scenarioId: "peak_hours" };
  }
  return { zoneId: "Z2", scenarioId: "demand_spike" };
}

export function saveProcurementHandoff(order: ProcurementHandoff): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(ORDER_KEY, JSON.stringify(order));
    window.dispatchEvent(new Event("marketflow-workflow-changed"));
  } catch {
    // ignore storage quota
  }
}

export function getProcurementHandoff(): ProcurementHandoff | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(ORDER_KEY);
    if (!raw) return null;
    return validateProcurementHandoff(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function clearProcurementHandoff(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(ORDER_KEY);
  } catch {
    // ignore storage access errors
  }
  window.dispatchEvent(new Event("marketflow-workflow-changed"));
}

export function saveDispatchHandoff(sim: DispatchHandoff): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(DISPATCH_KEY, JSON.stringify(sim));
    window.dispatchEvent(new Event("marketflow-workflow-changed"));
  } catch {
    // ignore storage quota
  }
}

export function getDispatchHandoff(): DispatchHandoff | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(DISPATCH_KEY);
    if (!raw) return null;
    return validateDispatchHandoff(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function clearDispatchHandoff(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(DISPATCH_KEY);
  } catch {
    // ignore storage access errors
  }
  window.dispatchEvent(new Event("marketflow-workflow-changed"));
}
