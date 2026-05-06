# Scout

Scout is a miniature agentic copilot. It consists of three components: a CLI agent, a backend server for session persistence and usage metering, and a minimal web dashboard.

## Architecture

```mermaid
graph TD
    CLI["scout-cli - TypeScript CLI"]
    SERVER["scout-server-Express + SQLite"]
    UI["scout-ui-React SPA"]
    CLAUDE["OpenAI API"]
    LOCALDB["SQLite-~/.scout/sessions.db"]
    SERVERDB["SQLite-scout-server.db"]
    FS["Local filesystem-(sandboxed to workDir)"]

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
- ripgrep (optional, for faster file search) (`brew install ripgrep` on macOS)

### Install

```bash
git clone https://github.com/Kartikay01/scout.git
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

export OPENAI_API_KEY=sk-...

# one-shot
scout "hello, what's the latest 1-liner development in robotics development?"

# interactive
scout chat
```

### Connect the CLI to the server (for tracking usage)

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

- **No multi-user isolation beyond JWT.** Auth is present and functional.
- **No binary distribution.** The CLI is installed via `npm link`.
- **No multi-region or containerised deployment.** A single Node process with SQLite is the deployment target.
- **No multiple LLM providers.**
- **scout-ui is intentionally minimal.** It is a usage view, not a session browser.