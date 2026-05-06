# Scout

Scout is a miniature agentic file assistant. It runs a tool-calling loop against the Anthropic API to answer questions about and manipulate files in a local directory. It consists of three components: a CLI agent, a backend server for session persistence and usage metering, and a minimal web dashboard.

## Architecture

```mermaid
graph TD
    CLI["scout-cli\nTypeScript CLI"]
    SERVER["scout-server\nExpress + SQLite"]
    UI["scout-ui\nReact SPA"]
    CLAUDE["Claude API\nclaude-sonnet-4-20250514"]
    LOCALDB["SQLite\n~/.scout/sessions.db"]
    SERVERDB["SQLite\nscout-server.db"]
    FS["Local filesystem\n(sandboxed to workDir)"]

    CLI -->|"stream (HTTPS)"| CLAUDE
    CLI -->|"sync events (REST)"| SERVER
    CLI -->|"read/write"| LOCALDB
    CLI -->|"tool calls"| FS
    UI -->|"REST + JWT"| SERVER
    SERVER -->|"read/write"| SERVERDB
```

## Setup

### Prerequisites
- Node.js 18+
- pnpm (`npm i -g pnpm`)
- ripgrep — optional but recommended (`brew install ripgrep` on macOS)

### Install

```bash
git clone <repo>
cd scout
pnpm install
```

### Configure

```bash
cp .env.example packages/scout-server/.env
```

Edit `packages/scout-server/.env`:
JWT_SECRET=any-long-random-string-here
PORT=3001
CORS_ORIGIN=http://localhost:5173

### Run the server

```bash
pnpm dev:server
```

### Run the UI

```bash
pnpm dev:ui
# open http://localhost:5173
```

### Run the CLI

```bash
cd packages/scout-cli
pnpm build
npm link

export ANTHROPIC_API_KEY=sk-ant-...

# one-shot
scout "list the files in the current directory"

# interactive
scout chat
```

### Connect the CLI to the server (optional)

Register via the UI, then grab a token:

```bash
TOKEN=$(curl -s -X POST http://localhost:3001/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","password":"yourpassword"}' \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")

export SCOUT_TOKEN=$TOKEN
export SCOUT_SERVER_URL=http://localhost:3001
```

Sessions will now sync to the server and appear in the dashboard.

## Scope cuts

The following were intentionally not built. Each is documented in DECISIONS.md.

- **run_command is disabled.** Arbitrary shell execution is a prompt injection vector. The tool definition exists and is sent to the model, but the executor always refuses. An allowlist + confirmation model is the planned v2 approach.
- **No multi-user isolation beyond JWT.** Auth is present and functional. RBAC, SSO, and per-organisation tenancy are not built.
- **No binary distribution.** The CLI is installed via `npm link`. A proper distribution (Homebrew, npm publish, standalone binary via `pkg`) is out of scope.
- **No multi-region or containerised deployment.** A single Node process with SQLite is the deployment target. The architecture supports a PostgreSQL migration when horizontal scaling is needed.
- **No multiple LLM providers.** Only `claude-sonnet-4-20250514` is supported.
- **scout-ui is intentionally minimal.** It is a usage view, not a session browser. No session detail, no replay, no live tail.