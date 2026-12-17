import { getStoredUser } from "@/lib/auth";

const VISITOR_KEY = "marketflow_visitor_id";

export function getVisitorId(): string {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = `v-${crypto.randomUUID()}`;
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return "v-anonymous-unavailable";
  }
}

export function trackEvent(
  event: "page_view" | "ui_action",
  path: string,
  meta: Record<string, unknown> = {}
): void {
  try {
    const base = (process.env.NEXT_PUBLIC_MARKETFLOW_API_URL ?? "").replace(/\/+$/, "");
    void fetch(`${base}/api/v1/telemetry/event`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        visitor_id: getVisitorId(),
        user_email: getStoredUser()?.email ?? null,
        event,
        path,
        meta,
      }),
    }).catch(() => {});
  } catch {
    // tracking must never break the UI
  }
}
