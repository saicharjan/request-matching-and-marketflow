import { getApiBaseUrl } from "@/lib/api";

export type SellerProfile = {
  seller_id: string;
  email: string;
  factory_name: string;
  gstin: string;
  hub_city: string;
  owned_supplier_ids: string[];
  is_demo_account: boolean;
};

type StoredSellerSession = {
  token: string;
  expires_at: number;
  seller: SellerProfile;
};

const SELLER_SESSION_KEY = "marketflow_seller_session";

function readRawSession(): StoredSellerSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(SELLER_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSellerSession;
    if (!parsed?.token || !parsed?.seller?.seller_id || parsed.expires_at * 1000 <= Date.now()) {
      sessionStorage.removeItem(SELLER_SESSION_KEY);
      queueMicrotask(() => {
        window.dispatchEvent(new Event("marketflow-seller-changed"));
      });
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getSellerToken(): string | null {
  return readRawSession()?.token ?? null;
}

export function getStoredSeller(): SellerProfile | null {
  return readRawSession()?.seller ?? null;
}

export function isSellerAuthenticated(): boolean {
  return getSellerToken() !== null;
}

function saveSellerSession(session: StoredSellerSession): void {
  try {
    sessionStorage.setItem(SELLER_SESSION_KEY, JSON.stringify(session));
    window.dispatchEvent(new Event("marketflow-seller-changed"));
  } catch {
    // ignore storage quota
  }
}

export function clearSellerSession(): void {
  try {
    sessionStorage.removeItem(SELLER_SESSION_KEY);
    window.dispatchEvent(new Event("marketflow-seller-changed"));
  } catch {
    // ignore storage errors
  }
}

export function recordLocalOwnedSku(supplierId: string): void {
  const normalizedId = supplierId.trim();
  if (!normalizedId) return;
  const session = readRawSession();
  if (!session) return;
  const existing = Array.isArray(session.seller.owned_supplier_ids)
    ? session.seller.owned_supplier_ids
    : [];
  if (existing.includes(normalizedId)) return;
  saveSellerSession({
    ...session,
    seller: {
      ...session.seller,
      owned_supplier_ids: [...existing, normalizedId],
    },
  });
}

export async function loginSeller(params: {
  email?: string;
  password?: string;
  demo?: boolean;
}): Promise<SellerProfile> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/api/v1/marketplace/seller/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: params.email?.trim() || undefined,
      password: params.password || undefined,
      demo: Boolean(params.demo),
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(String(body?.detail || `Seller sign-in failed (HTTP ${res.status})`));
  }
  saveSellerSession({
    token: String(body.seller_token),
    expires_at: Number(body.expires_at),
    seller: body.seller as SellerProfile,
  });
  return body.seller as SellerProfile;
}

export async function registerSeller(params: {
  email: string;
  password: string;
  factory_name: string;
  gstin: string;
  hub_city: string;
}): Promise<SellerProfile> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/api/v1/marketplace/seller/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: params.email.trim(),
      password: params.password,
      factory_name: params.factory_name.trim(),
      gstin: params.gstin.trim().toUpperCase(),
      hub_city: params.hub_city.trim(),
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(String(body?.detail || `Seller registration failed (HTTP ${res.status})`));
  }
  saveSellerSession({
    token: String(body.seller_token),
    expires_at: Number(body.expires_at),
    seller: body.seller as SellerProfile,
  });
  return body.seller as SellerProfile;
}

export async function sellerFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getSellerToken();
  if (!token) {
    throw new Error("Seller session expired. Please sign in to Seller Hub.");
  }
  const base = getApiBaseUrl();
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) {
    clearSellerSession();
    throw new Error(
      String(body?.detail || "Seller session unauthorized or expired. Please sign in again.")
    );
  }
  if (res.status === 403) {
    throw new Error(
      String(body?.detail || "You do not have permission to modify this factory SKU.")
    );
  }
  if (!res.ok) {
    throw new Error(String(body?.detail || `HTTP ${res.status}`));
  }
  return body as T;
}
