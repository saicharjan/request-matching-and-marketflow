export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_MARKETFLOW_API_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  return "";
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getApiBaseUrl();
  const url = `${base}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      if (errBody?.detail) {
        detail = typeof errBody.detail === "string" ? errBody.detail : JSON.stringify(errBody.detail);
      }
    } catch {
      // ignore non-JSON error
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}
