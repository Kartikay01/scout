# Load Test

## Tool

k6 (`brew install k6` on macOS)

## Test plan

The test simulates typical scout-server usage:
- user registers  
- creates a session  
- sends events (one agent turn)  
- fetches usage  

Focus is on the main endpoints: auth, session creation, event ingestion, and usage read.

Not covered:
- LLM streaming  
- CLI sync  
- same-session concurrency  
- cold starts  

## Script

Located at `loadtest/script.js`

---

## Results

> Run with: `k6 run loadtest/script.js`

### Latency (overall)

| Metric | Value |
|---|---|
| Avg | 1.65s |
| Median (p50) | 37.56ms |
| p90 | 4.86s |
| p95 | 10.15s |
| Max | 11.46s |

p95 latency failed the threshold (expected < 500ms)

---

### Throughput

| Metric | Value |
|---|---|
| Requests/sec | ~14.9 req/s |
| Total requests | 4040 |
| Total iterations | 1010 |
| Error rate | 0.00% |

---

### Checks

| Metric | Value |
|---|---|
| Total checks | 3030 |
| Success rate | 100% |
| Failed checks | 0 |

---

### Execution

| Metric | Value |
|---|---|
| Avg iteration time | 7.6s |
| p95 iteration time | 12.57s |
| Max VUs | 50 |

---

### Network

| Metric | Value |
|---|---|
| Data sent | 2.5 MB |
| Data received | 2.0 MB |

---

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

**Latency, not errors.**

- System handled all requests correctly (0% failures)  
- Latency increases significantly under load  
- p95 reached ~10 seconds  

This suggests backend slowdown under concurrency, likely due to database contention or request queuing.

---

## Fix priority

1. **Batch DB writes**  
   Insert events in a single transaction instead of multiple writes  

2. **Increase DB busy timeout**  
   Prevent immediate failures when the database is locked  

3. **Add indexes**  
   Especially on `session_id` and `user_id`  

4. **Move to PostgreSQL (if scaling further)**  
   Better suited for concurrent workloads  

---