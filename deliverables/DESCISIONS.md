# Decisions

Key technical choices made during this build, with simple reasoning and trade-offs.

---

## 1. Search: ripgrep with fallback

**Choice:** Use `rg` (ripgrep) for search, fallback to manual file walk if not installed.

**Why:**
- Very fast and efficient
- Handles large repos well
- Respects `.gitignore`

**Trade-off:**
- Slight overhead (~20ms) to start a subprocess

---

## 2. run_command: disabled

**Choice:** Tool exists but never executes commands.

**Why:**
- Prevents prompt injection attacks like `rm -rf`
- Keeps system safe by default

**Trade-off:**
- Cannot run useful commands (tests, builds)

---

## 3. Event idempotency: UUID from client

**Choice:** Client generates event ID (UUID), server ignores duplicates.

**Why:**
- Safe retries without duplicate writes
- Standard approach for idempotency

**Trade-off:**
- Client controls IDs (acceptable risk here)

---

## 4. Auth token storage: sessionStorage

**Choice:** Store JWT in memory + sessionStorage (not localStorage)

**Why:**
- Safer than localStorage (cleared on tab close)
- Better UX than memory-only (survives refresh)

**Trade-off:**
- User logs in again on new tab

---

## 5. Circuit breaker settings

**Choice:**
- Opens after 5 failures  
- Waits 60s before retry  
- Needs 2 successes to recover  

**Why:**
- Avoids reacting to temporary glitches
- Recovers automatically after outages

**Trade-off:**
- Requests fail fast during outage window

---

## 6. Token budgets: per-session + per-user

**Choice:**
- Per-session limit (client-side)
- Per-user daily limit (server-side)

**Why:**
- Prevents runaway sessions
- Prevents excessive daily usage

**Trade-off:**
- Client-side limit can be bypassed, server limit is final

---

## 7. Database: SQLite

**Choice:** Use SQLite (`better-sqlite3`) with WAL mode

**Why:**
- Simple setup
- Good enough performance for single-node usage

**Trade-off:**
- Does not scale across multiple servers

---

## 8. Streaming output

**Choice:** Stream response as it arrives (no buffering)

**Why:**
- Faster feedback to user
- Better UX for long operations

**Trade-off:**
- Harder to modify output after it's printed

---

## 9. 401 errors: no retry

**Choice:** Do not retry or count 401 errors

**Why:**
- Caused by bad credentials, not system failure
- Retrying won’t fix it

**Trade-off:**
- Won’t detect edge cases like flaky auth systems

---

## 10. LLM provider: OpenAI (gpt-4o)

**Choice:** Use OpenAI instead of Anthropic

**Why:**
- Works well with current setup
- Tool calling supported

**Trade-off:**
- Slightly weaker against prompt injection
- Handled via tool-level safeguards