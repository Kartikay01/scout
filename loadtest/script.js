import http from 'k6/http';
import { check, sleep } from 'k6';

function uuidv4() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

export const options = {
  stages: [
    { duration: '30s', target: 20 },
    { duration: '2m',  target: 20 },
    { duration: '30s', target: 50 },
    { duration: '1m',  target: 50 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.05'],
  },
};

const BASE = 'http://localhost:3001';

export default function () {
  const email = `loadtest-${uuidv4()}@test.com`;

  let res = http.post(`${BASE}/auth/register`,
    JSON.stringify({ email, password: 'loadtest123' }),
    { headers: { 'Content-Type': 'application/json' } });

  if (res.status !== 201) {
    console.log(`register failed: ${res.status} body: ${res.body.slice(0, 150)}`);
    sleep(1);
    return;
  }

  const token = res.json('token');
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
  };

  const sessionId = uuidv4();
  res = http.post(`${BASE}/sessions`,
    JSON.stringify({ id: sessionId }), { headers });
  check(res, { 'session created': (r) => r.status === 201 });
  if (res.status !== 201) {
    console.log(`session failed: ${res.status} body: ${res.body.slice(0, 150)}`);
    sleep(1);
    return;
  }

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
  if (res.status !== 200) {
    console.log(`events failed: ${res.status} body: ${res.body.slice(0, 150)}`);
  }

  res = http.get(`${BASE}/usage`, { headers });
  check(res, { 'usage ok': (r) => r.status === 200 });
  if (res.status !== 200) {
    console.log(`usage failed: ${res.status} body: ${res.body.slice(0, 150)}`);
  }

  sleep(1);
}