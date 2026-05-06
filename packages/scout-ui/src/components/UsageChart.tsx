import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { getUsage, getSessions, type UsageResponse } from '../api.js';

function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' });
}

function formatCost(usd: number): string {
  return `$${usd.toFixed(4)}`;
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

interface TooltipPayload {
  name: string;
  value: number;
  color: string;
}

function CustomTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipPayload[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;

  const tokensIn = payload.find((p) => p.name === 'Input tokens')?.value ?? 0;
  const tokensOut = payload.find((p) => p.name === 'Output tokens')?.value ?? 0;
  const cost = ((tokensIn * 3) / 1_000_000 + (tokensOut * 15) / 1_000_000);

  return (
    <div style={{
      background: '#fff',
      border: '1px solid #e5e7eb',
      borderRadius: 8,
      padding: '10px 14px',
      fontSize: 13,
    }}>
      <p style={{ margin: '0 0 6px', fontWeight: 600, color: '#111' }}>{label}</p>
      {payload.map((p) => (
        <p key={p.name} style={{ margin: '2px 0', color: p.color }}>
          {p.name}: {formatTokens(p.value)}
        </p>
      ))}
      <p style={{ margin: '6px 0 0', color: '#6b7280', fontSize: 12 }}>
        Cost: {formatCost(cost)}
      </p>
    </div>
  );
}

export default function UsageChart() {
  const [usage, setUsage] = useState<UsageResponse | null>(null);
  const [sessionCount, setSessionCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function fetchData() {
    setLoading(true);
    setError(null);
    try {
      const [usageData, sessionsData] = await Promise.all([
        getUsage(),
        getSessions(),
      ]);
      setUsage(usageData);
      setSessionCount(sessionsData.sessions.length);
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Failed to load usage data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { fetchData(); }, []);

  if (loading) {
    return (
      <div style={styles.centered}>
        <p style={{ color: '#6b7280' }}>Loading usage data...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div style={styles.centered}>
        <p style={{ color: '#ef4444' }}>Failed to load usage data: {error}</p>
        <button onClick={fetchData} style={styles.retryBtn}>
          Retry
        </button>
      </div>
    );
  }

  if (!usage) return null;

  const chartData = usage.days.map((d) => ({
    date: formatDate(d.date),
    'Input tokens': d.tokens_in,
    'Output tokens': d.tokens_out,
  }));

  return (
    <div>
      {/* Stat cards */}
      <div style={styles.cardRow}>
        <div style={styles.card}>
          <p style={styles.cardLabel}>Total tokens (7d)</p>
          <p style={styles.cardValue}>
            {formatTokens(usage.totals.tokens_in + usage.totals.tokens_out)}
          </p>
          <p style={styles.cardSub}>
            {formatTokens(usage.totals.tokens_in)} in · {formatTokens(usage.totals.tokens_out)} out
          </p>
        </div>
        <div style={styles.card}>
          <p style={styles.cardLabel}>Estimated cost (7d)</p>
          <p style={styles.cardValue}>{formatCost(usage.totals.cost_usd)}</p>
          <p style={styles.cardSub}>at $3/M input · $15/M output</p>
        </div>
        <div style={styles.card}>
          <p style={styles.cardLabel}>Sessions (7d)</p>
          <p style={styles.cardValue}>{sessionCount}</p>
          <p style={styles.cardSub}>total sessions</p>
        </div>
      </div>

      {/* Chart */}
      <div style={styles.chartWrap}>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 12, fill: '#6b7280' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tickFormatter={formatTokens}
              tick={{ fontSize: 12, fill: '#6b7280' }}
              axisLine={false}
              tickLine={false}
              width={48}
            />
            <Tooltip content={<CustomTooltip />} />
            <Legend
              wrapperStyle={{ fontSize: 13, paddingTop: 12 }}
            />
            <Bar dataKey="Input tokens" fill="#3b82f6" radius={[3, 3, 0, 0]} />
            <Bar dataKey="Output tokens" fill="#10b981" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  centered: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '48px 0',
    gap: 12,
  },
  retryBtn: {
    padding: '8px 16px',
    borderRadius: 6,
    border: '1px solid #d1d5db',
    background: '#fff',
    cursor: 'pointer',
    fontSize: 14,
  },
  cardRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: 16,
    marginBottom: 28,
  },
  card: {
    background: '#f9fafb',
    border: '1px solid #e5e7eb',
    borderRadius: 10,
    padding: '16px 20px',
  },
  cardLabel: {
    margin: '0 0 4px',
    fontSize: 12,
    color: '#6b7280',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  cardValue: {
    margin: '0 0 4px',
    fontSize: 28,
    fontWeight: 600,
    color: '#111827',
  },
  cardSub: {
    margin: 0,
    fontSize: 12,
    color: '#9ca3af',
  },
  chartWrap: {
    background: '#fff',
    border: '1px solid #e5e7eb',
    borderRadius: 10,
    padding: '20px 16px 8px',
  },
};