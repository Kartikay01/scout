const BASE_URL = '';  // empty = same origin, proxied by vite to localhost:3001

// ─── Token storage (sessionStorage, not localStorage) ────────────────────────
// sessionStorage is tab-scoped and cleared when the tab closes.
// This reduces exposure on shared machines compared to localStorage
// which persists indefinitely across browser sessions.

let memoryToken: string | null = null;

export function setAuthToken(token: string): void {
  memoryToken = token;
  try {
    sessionStorage.setItem('scout_token', token);
  } catch {
    // sessionStorage unavailable (private browsing edge cases) — memory only
  }
}

export function getAuthToken(): string | null {
  if (memoryToken) return memoryToken;
  try {
    const stored = sessionStorage.getItem('scout_token');
    if (stored) {
      memoryToken = stored;
      return stored;
    }
  } catch {
    // ignore
  }
  return null;
}

export function clearAuthToken(): void {
  memoryToken = null;
  try {
    sessionStorage.removeItem('scout_token');
  } catch {
    // ignore
  }
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface AuthResponse {
  userId: string;
  token: string;
}

export interface UsageDay {
  date: string;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
}

export interface UsageResponse {
  days: UsageDay[];
  totals: {
    tokens_in: number;
    tokens_out: number;
    cost_usd: number;
  };
}

export interface Session {
  id: string;
  user_id: string;
  status: string;
  created_at: number;
}

export interface SessionsResponse {
  sessions: Session[];
}

// ─── Fetch wrapper ───────────────────────────────────────────────────────────

async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> ?? {}),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });

  if (res.status === 401) {
    clearAuthToken();
    window.location.reload();
    throw new Error('Session expired');
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }

  return res.json() as Promise<T>;
}

// ─── API calls ───────────────────────────────────────────────────────────────

export async function login(
  email: string,
  password: string
): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function register(
  email: string,
  password: string
): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function getUsage(): Promise<UsageResponse> {
  return apiFetch<UsageResponse>('/usage');
}

export async function getSessions(): Promise<SessionsResponse> {
  return apiFetch<SessionsResponse>('/sessions');
}