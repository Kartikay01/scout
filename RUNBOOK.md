# On-Call Runbook

**Audience:** On-call engineer (even if unfamiliar with the codebase)

**Architecture (simple):**  
Single Node.js server + SQLite DB (`scout-server.db`).  
CLI writes data → server stores it → UI reads it.

---

## Top 5 Alerts

---

### Alert 1: High latency (p99 > 2000ms)

**What it means:**  
System is getting slow (usually DB contention or CPU issues)

**User impact:**  
- CLI feels stuck after each step  
- Sessions appear late in UI  

**Check:**

1. Look for DB lock errors:
```bash
journalctl -u scout-server --since "10 minutes ago" | grep SQLITE_BUSY
```

2. Check CPU usage:
```bash
top -p $(pgrep -f "node.*scout-server")
```

3. Check DB health:
```bash
sqlite3 scout-server.db "PRAGMA integrity_check;"
```

---

### Alert 2: Too many "Out of credits" (402 errors)

**What it means:**  
Users hitting token limits too often

**User impact:**  
- Sessions stop mid-way  
- New sessions fail  

**Check:**

1. Top token users:
```sql
SELECT user_id, SUM(delta_tokens)
FROM credit_ledger
WHERE created_at > (unixepoch() - 86400) * 1000
GROUP BY user_id
ORDER BY 2 DESC
LIMIT 10;
```

2. Runaway sessions:
```sql
SELECT session_id, COUNT(*), SUM(tokens_in + tokens_out)
FROM events
WHERE created_at > (unixepoch() - 3600) * 1000
GROUP BY session_id
ORDER BY 3 DESC
LIMIT 5;
```

3. Check budget config:
```sql
SELECT MIN(daily_token_budget), MAX(daily_token_budget)
FROM users;
```

---

### Alert 3: Server errors (5xx > 1%)

**What it means:**  
Bug or system failure

**User impact:**  
- Requests fail  
- UI may break  

**Check:**

1. Find failing endpoint:
```bash
journalctl -u scout-server --since "5 minutes ago" | grep '"status":5'
```

2. Check logs for error details (use request_id)

3. Check file descriptors / DB:
```bash
lsof -p $(pgrep -f "node.*scout-server") | wc -l
sqlite3 scout-server.db "SELECT 1;"
```

---

### Alert 4: High memory usage (> 512MB)

**What it means:**  
Memory leak or large data build-up

**User impact:**  
- Slow responses  
- Possible crashes  

**Check:**

1. Rate limiter size (if exposed)

2. Take heap snapshot:
```bash
kill -USR1 $(pgrep -f "node.*scout-server")
```

3. Slow queries:
```bash
journalctl -u scout-server | grep 'GET /sessions'
```

---

### Alert 5: Login failures (> 10%)

**What it means:**  
Auth issue or attack

**User impact:**  
- Users can't log in  

**Check:**

1. Test login manually:
```bash
curl -X POST http://localhost:3001/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test","password":"test"}'
```

2. Check JWT secret:
```bash
printenv JWT_SECRET
```

3. Check for suspicious IPs:
```bash
journalctl -u scout-server | grep 'POST /auth/login'
```

---

## Kill Switches

Use these to stabilize the system quickly.

---

### 1. Disable sync (CLI)

**How:**
```bash
SCOUT_SYNC_ENABLED=false
```

**Effect:**
- CLI works normally  
- No data sent to server  

**Use when:**  
Server is slow or failing

---

### 2. Disable new sessions

**How:**  
Block `POST /sessions` via env flag

**Effect:**
- No new sessions  
- Existing ones continue  

**Use when:**  
Too much load on DB

---

### 3. Disable credit checks

**How:**
```bash
SKIP_CREDIT_CHECK=true
```

**Effect:**
- No "out of credits" errors  
- Unlimited usage temporarily  

**Use when:**  
Bug in credit system  

**Important:**  
Turn this off ASAP (within ~1 hour)
