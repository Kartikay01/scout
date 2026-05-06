# On-Call Runbook

**Audience:** A new on-call engineer paged at 2am who has not worked on this codebase before.

**Architecture in one sentence:** scout-server is a single Node.js/Express process backed by a SQLite file (`scout-server.db`), sitting behind whatever reverse proxy you use. The CLI syncs events to it; the UI reads from it.

---

## Top 5 Alerts

---

### Alert 1: Event ingestion p99 > 2000ms for 5 consecutive minutes

**Threshold rationale:** Normal p99 is ~200ms. 2000ms is 10× normal — a clear signal of write contention or process degradation, not noise. 5 minutes avoids paging on a single spike.

**User-visible symptom:** CLI sessions appear to hang at the end of each turn (the sync call blocks). Sessions take minutes to appear in the UI dashboard.

**First three things to check:**

1. Check for `SQLITE_BUSY` errors in server logs:
```bash
   journalctl -u scout-server --since "10 minutes ago" | grep SQLITE_BUSY
```
   If present: SQLite write contention. See kill-switch #2 below.

2. Check server CPU and memory:
```bash
   top -p $(pgrep -f "node.*scout-server")
```
   If CPU > 90%: likely bcrypt blocking the event loop during an auth spike. Check concurrent login rate in logs.

3. Check SQLite file size and integrity:
```bash
   ls -lh scout-server.db
   sqlite3 scout-server.db "PRAGMA integrity_check;"
```
   If integrity_check returns anything other than `ok`: the database is corrupt. Stop the server immediately, restore from the most recent backup, and escalate.

---

### Alert 2: 402 response rate > 5% on POST /sessions/:id/events for 10 minutes

**Threshold rationale:** A 402 means a user has hit their daily token budget. Occasional 402s are expected. 5% sustained means either a misconfigured budget or a runaway session affecting many users.

**User-visible symptom:** Users see "Out of credits" mid-session and cannot continue. New sessions also fail immediately if the daily budget is already spent.

**First three things to check:**

1. Find which users are burning the most tokens today:
```sql
   sqlite3 scout-server.db "
   SELECT user_id, SUM(delta_tokens) as total
   FROM credit_ledger
   WHERE created_at > (unixepoch() - 86400) * 1000
   GROUP BY user_id
   ORDER BY total DESC
   LIMIT 10;"
```

2. Check if one user has a runaway session:
```sql
   sqlite3 scout-server.db "
   SELECT session_id, COUNT(*) as events, SUM(tokens_in + tokens_out) as tokens
   FROM events
   WHERE created_at > (unixepoch() - 3600) * 1000
   GROUP BY session_id
   ORDER BY tokens DESC
   LIMIT 5;"
```
   If one session shows thousands of events: the loop detector may have failed. The session is still running. See kill-switch #3.

3. Verify the default `daily_token_budget` in the users table is correct:
```sql
   sqlite3 scout-server.db "
   SELECT MIN(daily_token_budget), MAX(daily_token_budget), AVG(daily_token_budget)
   FROM users;"
```
   If the budget is unexpectedly low (e.g. 1 token): a bug in user creation set the wrong default. Update affected users:
```sql
   sqlite3 scout-server.db "
   UPDATE users SET daily_token_budget = 100000
   WHERE daily_token_budget < 1000;"
```

---

### Alert 3: HTTP 5xx rate > 1% for 3 consecutive minutes

**Threshold rationale:** Any 5xx is a server bug, not user error. 1% sustained for 3 minutes means it is reproducible and affecting real users, not a one-off transient error.

**User-visible symptom:** CLI sync fails with non-402 errors. UI shows blank dashboard or loading errors. New registrations or logins may fail.

**First three things to check:**

1. Find the specific endpoint returning 5xx:
```bash
   journalctl -u scout-server --since "5 minutes ago" \
     | grep '"status":5' | jq '{path: .path, status: .status, request_id: .request_id}'
```

2. Find the full error for a specific request_id:
```bash
   journalctl -u scout-server --since "10 minutes ago" \
     | grep '<request_id_from_above>' | jq .
```
   The global error handler logs the full stack trace with the request_id.

3. Check if the SQLite file is locked or the process has run out of file descriptors:
```bash
   lsof -p $(pgrep -f "node.*scout-server") | wc -l
   # if > 1000: file descriptor leak
   
   sqlite3 scout-server.db "SELECT 1;"
   # if this hangs: the DB is locked by another process
```

---

### Alert 4: Server process memory RSS > 512MB

**Threshold rationale:** The server has no in-memory caches and no large data structures. Normal RSS is ~80-120MB. 512MB means something is accumulating unboundedly — most likely the rate limiter Map or a result set that is not being garbage collected.

**User-visible symptom:** Intermittent 500 errors and increased latency as Node approaches OOM and begins aggressive garbage collection. If Node OOMs, the process crashes and all in-flight requests fail.

**First three things to check:**

1. Check the rate limiter Map size (it accumulates one entry per unique IP and is pruned every 5 minutes):
```bash
   # add a /debug/stats endpoint temporarily if not present, or check in a REPL:
   node -e "
   const { rateLimitMap } = require('./dist/index.js');
   console.log('Rate limit entries:', rateLimitMap.size);
   "
```
   If > 100,000 entries: the pruning interval is not keeping up. Reduce the prune interval from 5 minutes to 1 minute.

2. Take a heap snapshot:
```bash
   kill -USR1 $(pgrep -f "node.*scout-server")
   # if --inspect is enabled, connect Chrome DevTools and take a heap snapshot
```

3. Check for large SQLite query results being held in memory:
```bash
   journalctl -u scout-server --since "30 minutes ago" \
     | grep 'GET /sessions' | jq '.duration_ms' | sort -n | tail -10
```
   If GET /sessions is taking > 1 second: a user has thousands of sessions and the query is returning all of them without pagination. Add `LIMIT 100` to the query as an emergency fix.

---

### Alert 5: Authentication error rate > 10% on POST /auth/login for 5 minutes

**Threshold rationale:** A 10% error rate on login is unusual — either a client bug sending malformed requests, a JWT_SECRET rotation issue, or a brute-force attempt triggering the rate limiter.

**User-visible symptom:** Users cannot log in. The UI login form shows error messages. New CLI setups cannot obtain a token.

**First three things to check:**

1. Test login manually with known-good credentials:
```bash
   curl -s -X POST http://localhost:3001/auth/login \
     -H "Content-Type: application/json" \
     -d '{"email":"known@user.com","password":"knownpassword"}' | jq
```
   If this returns 401: the password_hash in the DB may be corrupt, or bcryptjs is not installed correctly.

2. Verify JWT_SECRET is set in the server environment:
```bash
   printenv JWT_SECRET | wc -c
   # should be > 10 characters
```
   If empty: the server started without JWT_SECRET. The startup check should have caught this, but if the env var was unset after startup, restart the server with the correct value.

3. Check for a brute-force pattern in the logs:
```bash
   journalctl -u scout-server --since "10 minutes ago" \
     | grep 'POST /auth/login' \
     | jq -r '.ip // "unknown"' \
     | sort | uniq -c | sort -rn | head -10
```
   If one IP accounts for > 50% of login attempts: it is a brute-force attempt. Block the IP at the reverse proxy level.

---

## Three Kill-Switches

Kill-switches are ordered by severity. Apply the least disruptive one first.

---

### Kill-switch 1: Disable event sync (CLI-side)

**How:** Set `SCOUT_SYNC_ENABLED=false` as an environment variable on the machines running the CLI, or add `"syncEnabled": false` to `~/.scout/config.json`.

**Effect:** The CLI continues to work fully. The agent loop runs, tool calls execute, and sessions are stored locally in `~/.scout/sessions.db`. No events are sent to the server. Sessions do not appear in the dashboard and token usage is not tracked centrally.

**Use when:** The server is degraded and sync calls are causing the CLI to hang or error at the end of each turn. This keeps the CLI working for users while you fix the server.

**Re-enable:** Remove the flag. On next CLI invocation, `syncToServer` will flush all pending events (those with `synced = 0` in the local DB) to the server.

---

### Kill-switch 2: Disable new session creation

**How:** Add a middleware in `sessions.ts` that checks an environment variable:
```javascript
if (process.env.DISABLE_NEW_SESSIONS === 'true' && req.method === 'POST' && req.path === '/') {
  return res.status(503).json({ error: 'Service temporarily unavailable. Please try again shortly.' });
}
```
Set `DISABLE_NEW_SESSIONS=true` and restart the server (or hot-reload if tsx watch is running).

**Effect:** `POST /sessions` returns 503. The CLI handles non-402 server errors gracefully — it logs a warning but does not crash. Existing sessions can still post events. The UI can still read existing sessions and usage data.

**Use when:** SQLite write contention is critical and you need to reduce the number of concurrent write operations. Capping new session creation reduces the total write load without affecting in-progress sessions.

**Re-enable:** Unset `DISABLE_NEW_SESSIONS`, restart.

---

### Kill-switch 3: Disable credit enforcement

**How:** Set `SKIP_CREDIT_CHECK=true` in the server environment. In `sessions.ts`, the event ingestion route checks this flag before calling `checkCredits()`:
```javascript
if (process.env.SKIP_CREDIT_CHECK !== 'true') {
  const { allowed } = checkCredits(req.user.id);
  if (!allowed) return res.status(402).json({ error: 'Out of credits' });
}
```

**Effect:** All event ingestion requests succeed regardless of the user's token balance. Users can run unlimited sessions. The credit ledger is still updated (so you can audit usage after re-enabling), but the 402 gate is bypassed.

**Use when:** A bug in the credit accounting logic is generating false 402 responses and blocking legitimate users. This is a temporary measure to restore service while you diagnose and fix the accounting bug.

**Time-box:** This kill-switch must not stay on for more than 1 hour. Without credit enforcement, a runaway agent session has no server-side budget cap. Re-enable as soon as the accounting bug is fixed.

**Re-enable:** Unset `SKIP_CREDIT_CHECK`, restart. Audit the credit ledger for any sessions that ran without enforcement and adjust balances if needed.