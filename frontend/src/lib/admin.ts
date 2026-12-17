import { getApiBaseUrl } from "@/lib/api";

const ADMIN_SESSION_KEY = "marketflow_admin_session";

type StoredAdminSession = {
  token: string;
  expires_at: number;
};

export function getAdminToken(): string | null {
  try {
    const raw = sessionStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAdminSession;
    if (!parsed?.token || parsed.expires_at * 1000 <= Date.now()) {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
      return null;
    }
    return parsed.token;
  } catch {
    return null;
  }
}

export function isAdminAuthenticated(): boolean {
  return getAdminToken() !== null;
}

export function clearAdminSession(): void {
  try {
    sessionStorage.removeItem(ADMIN_SESSION_KEY);
    window.dispatchEvent(new Event("marketflow-admin-changed"));
  } catch {
    // ignore storage errors
  }
}

export async function loginAdmin(adminKey: string): Promise<void> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/api/v1/telemetry/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ admin_key: adminKey.trim() }),
  });
  if (!res.ok) {
    let detail = "Invalid admin credentials.";
    try {
      const body = await res.json();
      if (body?.detail) detail = String(body.detail);
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  const data = (await res.json()) as { admin_token: string; expires_at: number };
  sessionStorage.setItem(
    ADMIN_SESSION_KEY,
    JSON.stringify({ token: data.admin_token, expires_at: data.expires_at })
  );
  window.dispatchEvent(new Event("marketflow-admin-changed"));
}

export async function adminFetch<T>(path: string): Promise<T> {
  const token = getAdminToken();
  if (!token) {
    throw new Error("Admin session expired. Please sign in again.");
  }
  const base = getApiBaseUrl();
  const res = await fetch(`${base}${path}`, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
  });
  if (res.status === 401 || res.status === 403) {
    clearAdminSession();
    throw new Error("Admin session unauthorized or expired.");
  }
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.detail) detail = String(body.detail);
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}
