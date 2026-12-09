# FlowForge — Visual AI Workflow Orchestrator

FlowForge is a full-stack, real-time visual AI workflow automation platform. Users drag, connect, and configure modular nodes on an interactive canvas (`@xyflow/react`), execute workflows as a **Directed Acyclic Graph (DAG)** with **parallel topological wave execution**, and stream live per-node statuses and logs over **WebSockets**.

---

## Architecture

FlowForge is structured as an npm workspaces TypeScript monorepo:

```text
FlowForge/
├── shared/                 # @flowforge/shared — strict TypeScript contracts for nodes, graphs, runs & WS events
├── backend/                # Fastify + TypeScript API, PostgreSQL persistence, parallel DAG engine, LLM adapters
├── frontend/               # React + Vite + Tailwind CSS + @xyflow/react visual canvas & resizable 3-pane UI
├── docker-compose.yml      # Orchestrates postgres (16), backend (:3001), and frontend (:5173 -> Nginx)
└── .env.example            # Environment variable template
```

### Execution Flow
1. **Frontend Canvas (`http://localhost:5173`):** Auto-saves unsaved canvas edits and triggers `POST /api/workflows/:id/run`.
2. **DAG Validation & Parallel Waves:** The backend validates `{ nodes, edges }` via **Kahn's Algorithm**. Any cycle or self-loop aborts immediately with HTTP `400` (`cycleNodeIds` included). Valid DAGs run independent ready nodes concurrently in parallel waves (`Promise.all`).
3. **Variable Interpolation:** Before each node executes, `{{input}}` (immediate active upstream output, joined on fan-in) and `{{nodeId.output}}` placeholders are resolved across node configuration fields.
4. **Conditional Branching:** `condition` nodes evaluate safe non-`eval()` operators (`contains`, `not_contains`, `equals`, `length_gt`, `regex`) and route down `true` or `false` handles while marking unreached downstream nodes as `skipped`.
5. **Live WebSocket Streaming:** `WS /ws/runs/:runId` replays buffered events and streams `node:start`, `node:success`, `node:skipped`, `node:error`, and `run:complete` in real time, then persists `node_logs` in PostgreSQL (`workflow_runs`).

---

## Core Node Types

| Type | Description | Key Config |
| --- | --- | --- |
| `input` | Workflow entry point | Static text, JSON, or URL (`value`, `inputFormat`) |
| `http_fetch` | HTTP client with JSON & HTML-to-text parsing | `method` (`GET`/`POST`), `url` (supports `{{...}}`), `body` |
| `llm_generate` | Generative AI prompt execution | `promptTemplate`, `systemInstruction`, `temperature`, `model` |
| `extractor` | Structured JSON or Markdown bullet extraction | `mode` (`json`/`bullets`), `fields`, `instructions` |
| `condition` | Safe non-`eval()` conditional branch router | `operator`, `value`, `caseSensitive` → `true` / `false` handles |
| `output` | Terminal result & latency inspector | `format` (`markdown`/`text`/`json`) |

---

## Quick Start (Docker Compose)

### 1. Configure Environment
```bash
cp .env.example .env
```
Edit `.env` and add your Gemini API key:
```env
LLM_PROVIDER=gemini
GEMINI_API_KEY=your_actual_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
```

### 2. Start PostgreSQL, Backend & Frontend
```bash
docker compose up --build -d
```

Open **`http://localhost:5173`** in your browser. Two starter workflows are seeded automatically on first startup:
1. **Web Article to LinkedIn Post** (`Input` → `HTTP Fetch` → `LLM Generate` → `LLM Generate` → `Output`)
2. **Customer Feedback Router** (`Input` → `Condition Router` → `true`: Bug Triage Ticket / `false`: Thank You Reply)

*(Nginx on `:5173` proxies `/api/*`, `/ws/*`, and `/health` to the backend container.)*

---

## Swapping LLM Providers (Gemini ↔ OpenAI)

The backend uses a provider-agnostic [`LLMProvider`](backend/src/llm/provider.ts) interface selected via `LLM_PROVIDER`:

- **Gemini (default):** `LLM_PROVIDER=gemini`, `GEMINI_API_KEY=...`, `GEMINI_MODEL=gemini-3.5-flash-lite`
- **OpenAI (or OpenAI-compatible APIs):**
  ```env
  LLM_PROVIDER=openai
  OPENAI_API_KEY=sk-...
  OPENAI_MODEL=gpt-4o-mini
  OPENAI_BASE_URL=https://api.openai.com/v1
  ```

Restart the backend (`docker compose up -d backend`) after changing `.env`.

---

## Local Development & Tests

Requires Node.js 22+ and PostgreSQL 16 (configured via `DATABASE_URL` in `.env`):

```bash
npm install
npm run build:shared
npm test          # Run Vitest unit & route integration tests
npm run typecheck # Typecheck shared, backend, and frontend
npm run dev:backend
npm run dev:frontend
```

---

## REST & WebSocket API

- `GET /health` — Service & PostgreSQL health check
- `GET /api/templates` — Built-in starter workflow templates
- `GET /api/workflows` — List saved workflows
- `POST /api/workflows` — Create a workflow
- `GET /api/workflows/:id` — Fetch a workflow
- `PUT /api/workflows/:id` — Update workflow name/description/graph
- `DELETE /api/workflows/:id` — Delete a workflow
- `POST /api/workflows/:id/run` — Validate DAG (`400` on cycle) and start async run (`{ runId }`)
- `GET /api/workflows/:id/runs` — Fetch persisted run history and `node_logs`
- `WS /ws/runs/:runId` — Live execution event stream (`node:start`, `node:success`, `node:skipped`, `node:error`, `run:complete`)
