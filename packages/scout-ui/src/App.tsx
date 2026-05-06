import React, { useState, useEffect } from 'react';
import {
  login,
  register,
  setAuthToken,
  getAuthToken,
  clearAuthToken,
  type Session,
  getSessions,
} from './api.js';
import UsageChart from './components/UsageChart.js';

function formatDate(ts: number): string {
  return new Date(ts).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusColor(status: string): string {
  if (status === 'complete') return '#10b981';
  if (status === 'error') return '#ef4444';
  return '#f59e0b';
}

// ─── Login / Register View ────────────────────────────────────────────────────

function AuthView({ onSuccess }: { onSuccess: () => void }) {
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    setError(null);
    setLoading(true);
    try {
      const res = isRegister
        ? await register(email, password)
        : await login(email, password);
      setAuthToken(res.token);
      onSuccess();
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') handleSubmit();
  }

  return (
    <div style={authStyles.page}>
      <div style={authStyles.card}>
        <h1 style={authStyles.title}>Scout</h1>
        <p style={authStyles.subtitle}>
          {isRegister ? 'Create an account' : 'Sign in to continue'}
        </p>

        {error && (
          <div style={authStyles.error}>{error}</div>
        )}

        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={handleKeyDown}
          style={authStyles.input}
          autoFocus
        />
        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={handleKeyDown}
          style={authStyles.input}
        />

        <button
          onClick={handleSubmit}
          disabled={loading || !email || !password}
          style={{
            ...authStyles.btn,
            opacity: loading || !email || !password ? 0.6 : 1,
          }}
        >
          {loading ? 'Please wait...' : isRegister ? 'Create account' : 'Sign in'}
        </button>

        <button
          onClick={() => { setIsRegister(!isRegister); setError(null); }}
          style={authStyles.toggle}
        >
          {isRegister
            ? 'Already have an account? Sign in'
            : "Don't have an account? Register"}
        </button>
      </div>
    </div>
  );
}

// ─── Dashboard View ───────────────────────────────────────────────────────────

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);

  useEffect(() => {
    getSessions()
      .then((res) => setSessions(res.sessions))
      .catch(() => setSessions([]))
      .finally(() => setLoadingSessions(false));
  }, []);

  return (
    <div style={dashStyles.page}>
      {/* Header */}
      <div style={dashStyles.header}>
        <h1 style={dashStyles.logo}>Scout</h1>
        <button onClick={onLogout} style={dashStyles.logoutBtn}>
          Sign out
        </button>
      </div>

      <div style={dashStyles.content}>
        {/* Usage section */}
        <section style={dashStyles.section}>
          <h2 style={dashStyles.sectionTitle}>Usage — last 7 days</h2>
          <UsageChart />
        </section>

        {/* Sessions section */}
        <section style={dashStyles.section}>
          <h2 style={dashStyles.sectionTitle}>Recent sessions</h2>
          {loadingSessions ? (
            <p style={{ color: '#6b7280', fontSize: 14 }}>Loading...</p>
          ) : sessions.length === 0 ? (
            <p style={{ color: '#6b7280', fontSize: 14 }}>
              No sessions yet. Run <code>scout "hello"</code> to get started.
            </p>
          ) : (
            <div style={dashStyles.tableWrap}>
              <table style={dashStyles.table}>
                <thead>
                  <tr>
                    <th style={dashStyles.th}>Session ID</th>
                    <th style={dashStyles.th}>Created</th>
                    <th style={dashStyles.th}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => (
                    <tr key={s.id} style={dashStyles.tr}>
                      <td style={dashStyles.td}>
                        <code style={{ fontSize: 13 }}>{s.id.slice(0, 8)}...</code>
                      </td>
                      <td style={dashStyles.td}>{formatDate(s.created_at)}</td>
                      <td style={dashStyles.td}>
                        <span style={{
                          ...dashStyles.badge,
                          color: statusColor(s.status),
                          background: statusColor(s.status) + '18',
                        }}>
                          {s.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// ─── App root ─────────────────────────────────────────────────────────────────

export default function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(() => !!getAuthToken());

  function handleLogout() {
    clearAuthToken();
    setIsLoggedIn(false);
  }

  if (!isLoggedIn) {
    return <AuthView onSuccess={() => setIsLoggedIn(true)} />;
  }

  return <Dashboard onLogout={handleLogout} />;
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const authStyles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#f9fafb',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  card: {
    background: '#fff',
    border: '1px solid #e5e7eb',
    borderRadius: 12,
    padding: '36px 40px',
    width: 360,
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
  },
  title: {
    margin: '0 0 2px',
    fontSize: 26,
    fontWeight: 700,
    color: '#111827',
  },
  subtitle: {
    margin: '0 0 8px',
    fontSize: 14,
    color: '#6b7280',
  },
  error: {
    background: '#fef2f2',
    border: '1px solid #fecaca',
    borderRadius: 6,
    padding: '10px 12px',
    fontSize: 13,
    color: '#dc2626',
  },
  input: {
    padding: '10px 12px',
    borderRadius: 6,
    border: '1px solid #d1d5db',
    fontSize: 14,
    outline: 'none',
    width: '100%',
    boxSizing: 'border-box' as const,
  },
  btn: {
    padding: '10px 0',
    borderRadius: 6,
    border: 'none',
    background: '#111827',
    color: '#fff',
    fontSize: 14,
    fontWeight: 500,
    cursor: 'pointer',
    marginTop: 4,
  },
  toggle: {
    background: 'none',
    border: 'none',
    color: '#6b7280',
    fontSize: 13,
    cursor: 'pointer',
    textAlign: 'center' as const,
    padding: 0,
  },
};

const dashStyles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: '100vh',
    background: '#f9fafb',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '16px 32px',
    background: '#fff',
    borderBottom: '1px solid #e5e7eb',
  },
  logo: {
    margin: 0,
    fontSize: 20,
    fontWeight: 700,
    color: '#111827',
  },
  logoutBtn: {
    padding: '7px 14px',
    borderRadius: 6,
    border: '1px solid #d1d5db',
    background: '#fff',
    color: '#374151',
    fontSize: 13,
    cursor: 'pointer',
  },
  content: {
    maxWidth: 900,
    margin: '0 auto',
    padding: '32px 24px',
    display: 'flex',
    flexDirection: 'column',
    gap: 36,
  },
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
  },
  sectionTitle: {
    margin: 0,
    fontSize: 16,
    fontWeight: 600,
    color: '#111827',
  },
  tableWrap: {
    background: '#fff',
    border: '1px solid #e5e7eb',
    borderRadius: 10,
    overflow: 'hidden',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse' as const,
    fontSize: 14,
  },
  th: {
    padding: '10px 16px',
    textAlign: 'left' as const,
    fontSize: 12,
    fontWeight: 600,
    color: '#6b7280',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.05em',
    background: '#f9fafb',
    borderBottom: '1px solid #e5e7eb',
  },
  tr: {
    borderBottom: '1px solid #f3f4f6',
  },
  td: {
    padding: '12px 16px',
    color: '#374151',
  },
  badge: {
    display: 'inline-block',
    padding: '2px 8px',
    borderRadius: 99,
    fontSize: 12,
    fontWeight: 500,
  },
};