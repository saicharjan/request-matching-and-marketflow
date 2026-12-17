export type AuthUser = {
  id: string;
  email: string;
  full_name?: string;
  company?: string;
  access_token?: string;
};

const AUTH_STORAGE_KEY = "marketflow_auth_user";

function getSupabaseAuthConfig(): { url: string; key: string } | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
  if (!url || !key) return null;
  return { url, key };
}

export function isAuthConfigured(): boolean {
  return getSupabaseAuthConfig() !== null;
}

export function getStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthUser;
    return parsed?.email ? parsed : null;
  } catch {
    return null;
  }
}

function saveUser(user: AuthUser | null): void {
  try {
    if (user) {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    }
    window.dispatchEvent(new Event("marketflow-auth-changed"));
  } catch {
    // ignore storage errors
  }
}

export async function signUpCustomer(params: {
  email: string;
  password: string;
  fullName: string;
  company: string;
}): Promise<{ user: AuthUser | null; needsEmailConfirm: boolean }> {
  const cfg = getSupabaseAuthConfig();
  if (!cfg) {
    throw new Error("Supabase Auth is not configured on this environment.");
  }

  const res = await fetch(`${cfg.url}/auth/v1/signup`, {
    method: "POST",
    headers: {
      apikey: cfg.key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: params.email.trim(),
      password: params.password,
      data: {
        full_name: params.fullName.trim(),
        company: params.company.trim(),
        role: "buyer",
      },
    }),
  });
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body?.msg || body?.error_description || body?.message || `Sign up failed (HTTP ${res.status})`);
  }

  const rawUser = body.user ?? body;
  const user: AuthUser = {
    id: rawUser.id ?? "",
    email: rawUser.email ?? params.email.trim(),
    full_name: params.fullName.trim(),
    company: params.company.trim(),
    access_token: body.access_token,
  };
  const needsEmailConfirm = !body.access_token;
  if (!needsEmailConfirm) {
    saveUser(user);
  }
  return { user, needsEmailConfirm };
}

export async function signInCustomer(email: string, password: string): Promise<AuthUser> {
  const cfg = getSupabaseAuthConfig();
  if (!cfg) {
    throw new Error("Supabase Auth is not configured on this environment.");
  }

  const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: cfg.key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: email.trim(), password }),
  });
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body?.error_description || body?.msg || body?.message || `Sign in failed (HTTP ${res.status})`);
  }

  const user: AuthUser = {
    id: body.user?.id ?? "",
    email: body.user?.email ?? email.trim(),
    full_name: body.user?.user_metadata?.full_name ?? "",
    company: body.user?.user_metadata?.company ?? "",
    access_token: body.access_token,
  };
  saveUser(user);
  return user;
}

export async function signOutCustomer(): Promise<void> {
  const cfg = getSupabaseAuthConfig();
  const current = getStoredUser();
  if (cfg && current?.access_token) {
    void fetch(`${cfg.url}/auth/v1/logout`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${current.access_token}`,
      },
    }).catch(() => {});
  }
  saveUser(null);
}
