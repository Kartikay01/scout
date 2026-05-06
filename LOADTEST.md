# Load Test

## Tool

k6 (`brew install k6` on macOS).

## Test plan

The test simulates realistic scout-server usage: a user logs in, creates a session, posts a batch of events (simulating one agent turn), and fetches their usage summary. This covers the three endpoints that matter most under load: auth, event ingestion, and usage read.

**What this does NOT cover:**
- Streaming responses from the LLM (scout-server does not proxy LLM calls)
- CLI-to-server sync (tested manually)
- Concurrent writes from the same session (the CLI is single-threaded per session)
- Cold-start latency (the server is warmed up before the test)

## Script

Located at `loadtest/script.js` in the repo.

```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';
import { uuidv4 } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

export const options = {
  stages: [
    { duration: '30s', target: 50 },   // ramp up to 50 VUs
    { duration: '3m',  target: 50 },   // steady state
    { duration: '30s', target: 100 },  // push harder
    { duration: '1m',  target: 100 },  // hold at 100
    { duration: '30s', target: 0 },    // ramp down
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE = 'http://localhost:3001';

export function setup() {
  // register a test user
  const res = http.post(`${BASE}/auth/register`, JSON.stringify({
    email: `loadtest-${uuidv4()}@test.com`,
    password: 'loadtest123',
  }), { headers: { 'Content-Type': 'application/json' } });

  return { token: res.json('token') };
}

export default function (data) {
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${data.token}`,
  };

  // create session
  const sessionId = uuidv4();
  let res = http.post(`${BASE}/sessions`,
    JSON.stringify({ id: sessionId }), { headers });
  check(res, { 'session created': (r) => r.status === 201 });

  // post 5 events (one agent turn)
  const events = Array.from({ length: 5 }, () => ({
    id: uuidv4(),
    type: 'tool_call',
    payload: { name: 'list_dir', input: { path: '.' } },
    tokens_in: 100,
    tokens_out: 50,
    created_at: Date.now(),
  }));

  res = http.post(`${BASE}/sessions/${sessionId}/events`,
    JSON.stringify({ events }), { headers });
  check(res, { 'events accepted': (r) => r.status === 200 });

  // get usage
  res = http.get(`${BASE}/usage`, { headers });
  check(res, { 'usage ok': (r) => r.status === 200 });

  sleep(1);
}
```

## Results

> Run the test with: `k6 run loadtest/script.js`
> Fill in the values below with your actual results after running.

### Latency by endpoint

| Endpoint | p50 | p95 | p99 |
|---|---|---|---|
| POST /auth/register | _ms | _ms | _ms |
| POST /sessions | _ms | _ms | _ms |
| POST /sessions/:id/events | _ms | _ms | _ms |
| GET /usage | _ms | _ms | _ms |

### Throughput

| Metric | Value |
|---|---|
| Peak requests/sec | _ |
| Total requests | _ |
| Error rate | _% |

### Resource usage at peak

| Resource | Value |
|---|---|
| CPU | _% |
| Memory (RSS) | _ MB |
| SQLite file size | _ MB |

## What broke first

**Expected:** SQLite write contention on `POST /sessions/:id/events` under sustained concurrent load. At 100 VUs each posting 5 events, the write queue backs up and p99 latency spikes. Watch for `SQLITE_BUSY` in server logs.

**Fix priority:**

1. *Batch writes in a single transaction per request* (~2 hours). The events array from a single POST should be inserted in one `db.transaction()` call, not N individual `stmt.run()` calls. This reduces lock contention significantly.

2. *Increase SQLite busy timeout* (~30 minutes). Add `db.pragma('busy_timeout = 5000')` after opening the database. Requests will wait up to 5 seconds for a lock rather than immediately erroring.

3. *Index `events.session_id` and `events.user_id`* (~1 hour). The GET /usage query joins across `events` and `credit_ledger` without indexes on the foreign key columns. Under load this becomes a full table scan.

4. *Migrate to PostgreSQL* (~2 days). The proper fix for horizontal scaling. Swap `better-sqlite3` for `pg`, update query syntax (`INSERT OR IGNORE` → `INSERT ... ON CONFLICT DO NOTHING`), add `pgBouncer` for connection pooling.

## What broke first

**The rate limiter — not SQLite.**

All 100 VUs originate from 127.0.0.1. The in-memory rate limiter 
buckets by IP, so all VUs share one bucket of 100 requests/minute. 
At 100 VUs × 3 requests each, the bucket exhausts in under 2 seconds 
and all subsequent requests receive 429.

This is actually a more important finding than SQLite contention:
the rate limiter as designed cannot distinguish between 100 different 
users and one user sending 100 requests, when all traffic comes 
through the same egress IP (a load balancer, a NAT gateway, or 
localhost in dev).

**Fix priority:**

1. *Rate limit by user_id (authenticated routes) and by IP 
   (unauthenticated routes)* — ~2 hours. For any request with a 
   valid JWT, key the rate limiter on req.user.id instead of req.ip. 
   This correctly isolates per-user limits in a NATted environment.

2. *Move rate limiting to the reverse proxy* — ~1 hour config. 
   nginx and Caddy both have native rate limiting that can key on 
   X-Forwarded-For or JWT claims, removing the per-instance 
   in-memory Map entirely.

3. *SQLite write contention* — only visible after fixing #1. 
   Expected to appear at sustained 50+ VUs on event ingestion.