# FlowForge — Visual AI Workflow Orchestrator

![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![React Flow](https://img.shields.io/badge/React_Flow-12-FF0072?logo=react&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![Gemini AI](https://img.shields.io/badge/Gemini_AI-@google/genai-4285F4?logo=google&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

> **Build, execute, and observe AI, RAG, and Security/DevOps automation pipelines as a real-time Directed Acyclic Graph (DAG).**

---

## What is FlowForge?

**FlowForge** is a full-stack visual AI workflow automation platform built for composing modular data, LLM, retrieval, and DevSecOps pipelines on an interactive node-based canvas. Users drag and wire nodes together, configure templates with upstream variable references (`{{input}}`, `{{nodeId.output}}`), and execute workflows with live WebSocket telemetry.

Under the hood, FlowForge compiles every canvas graph into a validated DAG using **Kahn's Algorithm**, executes independent branches concurrently in topological waves via `Promise.all`, persists workflow definitions, run logs, and vector embeddings in **PostgreSQL 16**, and coordinates distributed job execution, Pub/Sub streaming, rate limiting, and TTL caching through **Redis 7**.

The entire platform runs with a single `docker compose up --build -d` command behind an **Nginx** reverse proxy with zero authentication friction so teams and evaluators can test workflows immediately at `http://localhost:5173`.

---

## Features

### Modular Node Library (13 Node Types)

#### Core & AI Nodes
| Node | Node Type | Description |
| --- | --- | --- |
| **Input** | `input` | Workflow entry point holding static text, JSON payloads, or URLs (overridden automatically by webhook payloads). |
| **HTTP Fetch** | `http_fetch` | Executes SSRF-guarded `GET` or `POST` requests with custom JSON headers, JSON pretty-printing, and HTML-to-text extraction. |
| **LLM Generate** | `llm_generate` | Calls Gemini (or OpenAI) with prompt templates, system instructions, temperature control, per-node model selection, and fallback models. |
| **Structured Extractor** | `extractor` | Uses the LLM to extract structured JSON objects or concise Markdown bullet points from upstream text. |
| **Condition Router** | `condition` | Safely evaluates `contains`, `not_contains`, `equals`, `length_gt`, and `regex` rules (no `eval()`) to route `true` / `false` branches. |
| **Output Inspector** | `output` | Terminal collector displaying Markdown-rendered or raw JSON/text results, execution latency, and token metrics. |

#### Security & DevOps Nodes
| Node | Node Type | Description |
| --- | --- | --- |
| **SSL Certificate Check** | `ssl_check` | Connects via Node `tls` to inspect certificate subject, issuer, expiry date, `daysRemaining`, TLS protocol, cipher, and SHA-256 fingerprint. |
| **Security Headers Audit** | `security_headers` | Audits HSTS, CSP, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, and `Permissions-Policy`, returning a score and `A+`–`F` grade. |
| **DNS & Email Auth** | `dns_lookup` | Queries `A`, `AAAA`, `MX`, `NS`, and `TXT` records via `node:dns/promises` and checks **SPF** and **DMARC** (`_dmarc.<domain>`) records. |
| **Secret Scanner** | `secret_scan` | Scans text or logs for private keys, AWS Access Key IDs, GitHub PATs, Google API keys, Slack webhooks/tokens, JWTs, and hardcoded secrets with masked previews. |
| **Webhook Notifier** | `webhook_notify` | Delivers SSRF-guarded `POST` alert payloads formatted for generic webhooks, Slack, or Discord. |

#### RAG & Knowledge Nodes
| Node | Node Type | Description |
| --- | --- | --- |
| **RAG Ingest** | `rag_ingest` | Splits upstream documents into overlapping chunks, computes embeddings (`gemini-embedding-001`), and stores them in PostgreSQL `knowledge_chunks`. |
| **RAG Retrieve** | `rag_retrieve` | Embeds incoming queries, ranks chunks by cosine similarity with `minScore` filtering, and outputs `[1]`-cited context (or `NO_RELEVANT_CONTEXT` to block hallucinations). |

### Workflow Engine & Production Capabilities
- **Interactive DAG Canvas (`@xyflow/react`):** Drag-and-drop palette with search and collapsible categories, one-click **Tidy Layout** topological column arrangement, animated active/skipped branch edges, resizable split panes, and clickable upstream variable chips (`{{input}}`, `{{nodeId.output}}`).
- **Topological Wave Parallel Execution:** Validates graphs with Kahn's algorithm (returning HTTP `400` with `cycleNodeIds` on cycles or self-loops), skips inactive conditional branches (`node:skipped`), and runs independent nodes concurrently per wave with `Promise.all`.
- **Real-Time WebSocket Streaming:** Subscribes to `WS /ws/runs/:runId` (backed by Redis Lists + Pub/Sub with in-memory fallback) to stream `node:start`, `node:retry`, `node:success`, `node:skipped`, `node:error`, `run:model_changed`, and `run:complete` events.
- **Pre-Run & Live Mid-Run Gemini Model Switching:** Select a model before starting (`POST /api/workflows/:id/run` `modelOverride`), override per node, or swap models live mid-run between topological waves (`PATCH /api/runs/:runId/model`) with automatic fallback on transient `429` / `503` / `404` errors.
- **Deterministic SHA-256 Node Output Caching:** Caches `llm_generate`, `extractor`, and `http_fetch` results for 10 minutes (bounded 200-entry LRU + Redis backing) keyed by `(nodeType, resolvedModel, config, directInput)`, with per-node `skipCache` override and `Cached` UI pills.
- **Built-In PostgreSQL RAG:** Stores chunked documents and embeddings in PostgreSQL, caches per-text embeddings in Redis, and exposes an in-app **Knowledge & Metrics** modal to inspect or delete ingested collections.
- **Production Guardrails:** SSRF protection (`validateExternalUrl` / `safeFetch`) blocking `localhost`, loopback, private CIDRs, cloud metadata (`169.254.169.254`), Docker hostnames, DNS rebinding, and unsafe redirects; configurable exponential backoff retries (`maxRetries: 2`, `backoffMs: 500` defaults on `http_fetch` & `llm_generate`); `AbortController` mid-run cancellation (`POST /api/runs/:runId/cancel`); and Redis fixed-window rate limiting.
- **Webhook Triggers & Portability:** Trigger any saved workflow externally via `POST /api/hooks/:workflowId` (`202 Accepted`), test payloads from the in-app **Webhook** modal, or export/import workflows as `.flowforge.json`.

---

## Architecture

```text
+--------------------------------------+
|   Browser UI (React 19 + Vite)       |
|   @xyflow/react · Tailwind · Motion  |
+------------------+-------------------+
                   | HTTP (:5173) & WS (/ws/*)
                   v
+--------------------------------------+
|   Nginx Reverse Proxy (:5173 -> :80) |
|   Static SPA + /api/* + /ws/* proxy  |
+------------------+-------------------+
                   | HTTP (:3001) & Upgrade WS
                   v
+-------------------------------------------------------------+
|   Fastify Backend (:3001)                                   |
|   REST API · WS Server · Parallel DAG Engine · SSRF Guard   |
+--------+---------------------+---------------------+--------+
         |                     |                     |
         v                     v                     v
+-----------------+   +-----------------+   +-------------------+
|  PostgreSQL 16  |   |     Redis 7     |   |   AI Providers    |
|  (:5432)        |   |     (:6379)     |   |   Gemini API      |
|  - workflows    |   |  - BullMQ Queue |   |   (@google/genai) |
|  - workflow_runs|   |  - WS Pub/Sub   |   |   OpenAI Adapter  |
|  - knowledge_   |   |  - TTL Cache    |   |   (swappable)     |
|    chunks       |   |  - Rate Limiter |   +-------------------+
+-----------------+   +-----------------+
```

### Services Overview
| Service | Tech | Port | Responsibility |
| --- | --- | --- | --- |
| `frontend` | React 19, Vite 6, Nginx Alpine | `5173` → `80` | Serves the visual DAG studio and proxies `/api/*`, `/ws/*`, and `/health` to `backend`. |
| `backend` | Node.js 22, Fastify 5, TypeScript | `3001` | Exposes REST/WebSocket APIs, validates/executes DAG waves, enforces SSRF & rate limits, and streams events. |
| `postgres` | PostgreSQL 16 Alpine | `5432` | Persists workflows, historical run logs (`node_logs`), and RAG `knowledge_chunks`. |
| `redis` | Redis 7 Alpine (AOF) | `6379` | Powers BullMQ run queues, WebSocket Pub/Sub event replay, TTL caches, and rate limiting. |

---

## Tech Stack

<details>
<summary><strong>Frontend</strong> — React 19, TypeScript, Vite, React Flow, Tailwind CSS &amp; Framer Motion</summary>

- **Framework & Build:** `react` (`^19.0.0`), `react-dom` (`^19.0.0`), `vite` (`^6.1.0`), `typescript` (`^5.7.3`)
- **Visual Graph Editor:** `@xyflow/react` (`^12.4.4`) with custom node cards, dual `true`/`false` handles, minimap, controls, and topological auto-layout (`computeTidyLayout`)
- **Styling & Animation:** `tailwindcss` (`^3.4.17`), `framer-motion` (`^15.0.2`), `lucide-react` (`^0.475.0`), custom dark scrollbars, and resizable split panels
- **Built-in UI Tooling:** Markdown output renderer (`MarkdownViewer`), expanded Output Reader modal (`OutputModal`), Knowledge & Metrics modal, Webhook Tester modal, and toast notifications

</details>

<details>
<summary><strong>Backend &amp; DAG Engine</strong> — Node.js 22, Fastify 5, BullMQ, ioredis &amp; Built-in Security Modules</summary>

- **Server & Realtime:** `fastify` (`^5.2.1`), `@fastify/cors` (`^10.0.2`), `@fastify/websocket` (`^11.0.1`)
- **Queue & Pub/Sub:** `bullmq` (`^6.7.13`) and `ioredis` (`^6.1.1`) for durable run execution, distributed cancellation, and WebSocket event replay (with automatic in-memory fallback for local/test runs)
- **DAG & Resilience:** Kahn's algorithm topological sort, concurrent wave execution (`Promise.all`), `AbortController` cooperative cancellation, exponential backoff retries, and SHA-256 `NodeOutputCache`
- **Security & Diagnostics:** Native `node:crypto`, `node:tls`, `node:dns/promises`, `node:net`, and `safeFetch` SSRF guard blocking private CIDRs, loopback, cloud metadata, Docker hostnames, and unsafe redirects

</details>

<details>
<summary><strong>AI &amp; Knowledge</strong> — Gemini API (@google/genai), OpenAI Adapter &amp; PostgreSQL Cosine RAG</summary>

- **Primary Provider:** `@google/genai` (`^0.14.0`) supporting `gemini-3.5-flash-lite`, `gemini-3.8-flash`, `gemini-4-hydrogen`, `gemini-4-neon`, `gemini-4-carbon`, and custom model IDs
- **Resilience & Adapter Pattern:** Provider-agnostic `LLMProvider` interface (`GeminiProvider` + `OpenAIProvider`) with automatic `429`/`503`/`404` model fallback chains
- **RAG Pipeline:** Boundary-aware overlapping text chunker, `gemini-embedding-001` (with `text-embedding-004` fallback), Redis-cached embeddings (`CachedLLMProvider`), and cosine similarity retrieval
- **Observability:** Captures per-node `promptTokens`, `completionTokens`, and `totalTokens` plus `/api/metrics` (JSON) and `/metrics` (Prometheus text)

</details>

<details>
<summary><strong>Database &amp; Infrastructure</strong> — PostgreSQL 16, Shared Type Contracts, Docker Compose &amp; Vitest</summary>

- **Database:** `pg` (`^8.13.3`) connecting to `postgres:16-alpine` with auto-initialized `workflows`, `workflow_runs`, and `knowledge_chunks` tables plus startup template seeding
- **Shared Contracts:** `@flowforge/shared` workspace package sharing strict TypeScript definitions across backend and frontend
- **Containers & Proxy:** Multi-stage `backend/Dockerfile` and `frontend/Dockerfile` (`nginx:alpine`), orchestrated via `docker-compose.yml`
- **Testing:** `vitest` (`^3.0.5`) covering DAG sorting, parallel waves, conditional branching, retries, caching, SSRF protection, LLM fallback, RAG retrieval, and Fastify routes

</details>

---

## Project Structure

```text
FlowForge/
├── .env.example                          # Environment template (DB, Redis, Gemini/OpenAI, ports)
├── docker-compose.yml                    # Orchestrates postgres, redis, backend, and frontend
├── package.json                          # npm workspaces root scripts
├── tsconfig.base.json                    # Shared TypeScript compiler options
├── shared/
│   ├── package.json                      # @flowforge/shared workspace
│   └── src/
│       ├── index.ts
│       └── types.ts                      # Node types, graph schemas, WS events, model presets
├── backend/
│   ├── Dockerfile
│   ├── package.json                      # @flowforge/backend workspace
│   └── src/
│       ├── index.ts                      # Fastify server startup, health & metrics routes
│       ├── config/env.ts                 # Environment configuration
│       ├── db/
│       │   ├── pool.ts                   # PostgreSQL pool & startup wait
│       │   ├── migrate.ts                # Auto-creates workflows, workflow_runs, knowledge_chunks
│       │   ├── seed.ts                   # 5 starter workflow templates
│       │   ├── workflowsRepo.ts          # Workflow & run CRUD
│       │   └── knowledgeRepo.ts          # RAG chunk storage & collection management
│       ├── engine/
│       │   ├── dag.ts                    # Kahn's algorithm topological sort & cycle detection
│       │   ├── executor.ts               # Parallel wave runner, retries, cancellation & caching
│       │   ├── interpolation.ts          # {{input}} and {{nodeId.output}} template resolver
│       │   ├── condition.ts              # Safe non-eval() condition evaluator
│       │   ├── nodeCache.ts              # SHA-256 10m TTL / 200-entry LRU output cache
│       │   ├── nodes.ts                  # Core & HTTP/LLM/Extractor executors
│       │   ├── securityNodes.ts          # ssl_check, security_headers, dns_lookup, secret_scan, webhook_notify
│       │   ├── ragNodes.ts               # rag_ingest & rag_retrieve executors
│       │   ├── errors.ts                 # CycleDetectedError & GraphValidationError
│       │   └── __tests__/                # dag, nodes, ragNodes, securityNodes tests
│       ├── llm/
│       │   ├── provider.ts               # LLMProvider interface
│       │   ├── gemini.ts                 # GeminiProvider + 429/503/404 fallback chain
│       │   ├── openai.ts                 # Swappable OpenAIProvider adapter
│       │   ├── cached.ts                 # Per-text Redis embedding cache decorator
│       │   ├── factory.ts                # LLM_PROVIDER factory
│       │   └── __tests__/provider.test.ts
│       ├── rag/chunker.ts                # Text chunking & cosine similarity
│       ├── redis/
│       │   ├── client.ts                 # ioredis command/pub/sub & BullMQ connections
│       │   ├── cache.ts                  # TTL cache helper
│       │   ├── rateLimiter.ts            # Fixed-window run rate limiter
│       │   └── __tests__/cache.test.ts
│       ├── security/
│       │   ├── ssrf.ts                   # validateExternalUrl, safeFetch & CIDR/DNS checks
│       │   └── __tests__/ssrf.test.ts
│       ├── routes/
│       │   ├── workflows.ts              # REST API: CRUD, run, cancel, model switch, webhooks, knowledge
│       │   ├── ws.ts                     # WS /ws/runs/:runId route
│       │   └── __tests__/workflows.test.ts
│       └── services/
│           ├── runManager.ts             # BullMQ queue/worker, Pub/Sub streaming & cancellation
│           └── metrics.ts                # Runtime & token observability counters
└── frontend/
    ├── Dockerfile                        # Multi-stage build served via nginx:alpine
    ├── nginx.conf                        # SPA fallback + /api/*, /ws/*, /health reverse proxy
    ├── package.json                      # @flowforge/frontend workspace
    └── src/
        ├── App.tsx                       # Main 3-pane studio, WS client & shortcuts
        ├── api/client.ts                 # Typed REST client
        ├── constants/nodes.ts            # Palette definitions & default node configs
        ├── context/ExecutionContext.tsx   # Live per-node runtime status context
        ├── utils/layout.ts               # Topological Tidy Layout algorithm
        └── components/
            ├── TopBar.tsx                # Title, Model Picker, Knowledge, Webhook, Save, Run/Stop
            ├── LeftSidebar.tsx           # Searchable node palette, templates & saved workflows
            ├── WorkflowCanvas.tsx        # @xyflow/react canvas, Tidy Layout, minimap & controls
            ├── CustomNode.tsx            # Node cards with status, latency, Cached & token pills
            ├── RightSidebar.tsx          # Resizable Inspector / Run History container
            ├── NodeConfigForm.tsx        # Per-node forms, variable chips, retry & cache toggles
            ├── RunHistoryPanel.tsx       # Live execution stream & persisted run inspector
            ├── MarkdownViewer.tsx        # Formatted Markdown previewer
            ├── OutputModal.tsx           # Expanded output reader modal (Framer Motion)
            ├── KnowledgeMetricsModal.tsx # RAG collections & live metrics modal (Framer Motion)
            ├── WebhookModal.tsx          # Copyable webhook URL, cURL & live test trigger
            ├── ResizeHandle.tsx          # Drag-to-resize panel splitters
            ├── ToastContainer.tsx        # Error & status toast notifications
            └── NodeIcon.tsx              # Lucide icons per node type
```

---

## Getting Started (Quickstart)

### Prerequisites
- **Docker** and **Docker Compose** (v2+)
- A **Google Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey) *(optional: OpenAI API key if switching `LLM_PROVIDER=openai`)*

### 3-Step Setup

1. **Create your environment file:**
   ```bash
   cp .env.example .env
   ```
2. **Add your Gemini API key in `.env`:**
   ```env
   LLM_PROVIDER=gemini
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```
3. **Build and launch all services:**
   ```bash
   docker compose up --build -d
   ```

Once the containers are healthy:
- Open the FlowForge UI at **`http://localhost:5173`**
- Verify API, PostgreSQL, and Redis status at **`http://localhost:5173/health`** (`{"status":"ok","database":"connected","redis":"connected"}`)
- View runtime & token metrics at **`http://localhost:5173/api/metrics`** (or Prometheus text at `http://localhost:3001/metrics`)

---

### Seeded Starter Templates

On initial startup, FlowForge seeds 5 ready-to-run workflows into PostgreSQL (also accessible anytime under **Starter Templates** in the left sidebar):

| Starter Template | Pipeline Pattern | What It Demonstrates |
| --- | --- | --- |
| **Web Article to LinkedIn Post** | `Input` → `HTTP Fetch` → `LLM (Summarize)` → `LLM (Post)` → `Output` | Linear chaining, HTML stripping, and `{{input}}` interpolation |
| **Customer Feedback Router** | `Input` → `Condition (regex)` → `true`: Bug Triage / `false`: Thank You | Conditional branching and automatic `skipped` branch marking |
| **Domain Security Posture Auditor** | `Input` → `[SSL Check, Security Headers, DNS & Email Auth]` → `LLM Report` → `Output` | Parallel topological wave execution and fan-in aggregation |
| **RAG Knowledge Base Ingest** | `Input` → `RAG Ingest` → `Output` | Document chunking, `gemini-embedding-001` vectors, and PostgreSQL storage |
| **RAG Grounded Q&A (Anti-Hallucination)** | `Input` → `RAG Retrieve` → `Condition ([1])` → `true`: Cited LLM / `false`: Guardrail | Similarity-threshold gating to prevent ungrounded LLM responses |

---

### Webhook Trigger Example

Every saved workflow exposes a live webhook endpoint (`POST /api/hooks/:workflowId`). Open the **Webhook** modal in the top bar or trigger it directly via `curl`:

```bash
curl -X POST "http://localhost:5173/api/hooks/<workflowId>" \
  -H "Content-Type: application/json" \
  -d '{"event":"feedback_received","text":"Found a bug when exporting workflow JSON."}'
```

**Response (`202 Accepted`):**
```json
{
  "runId": "22222222-2222-4222-8222-222222222222",
  "workflowId": "11111111-1111-4111-8111-111111111111",
  "status": "running"
}
```

---

### API Reference

| Method & Endpoint | Description |
| --- | --- |
| `GET /health` | Checks PostgreSQL and Redis connectivity |
| `GET /api/templates` | Lists the 5 built-in starter workflow templates |
| `GET /api/workflows` | Lists all saved workflows |
| `POST /api/workflows` | Creates a new workflow |
| `GET /api/workflows/:id` | Fetches a workflow by UUID |
| `PUT /api/workflows/:id` | Updates a workflow's name, description, or graph |
| `DELETE /api/workflows/:id` | Deletes a workflow |
| `POST /api/workflows/:id/run` | Validates DAG (`400` on cycle), starts async run, returns `{ runId }` (supports `modelOverride`) |
| `GET /api/workflows/:id/runs` | Fetches persisted run history and `node_logs` |
| `POST /api/runs/:runId/cancel` | Cancels an active run via `AbortController` |
| `PATCH /api/runs/:runId/model` | Switches the active run's Gemini model live between topological waves |
| `POST /api/hooks/:workflowId` | Triggers a workflow via external JSON webhook (`202 Accepted`) |
| `GET /api/knowledge` | Lists ingested RAG collections and chunk counts |
| `DELETE /api/knowledge/:collection` | Deletes a RAG collection from PostgreSQL |
| `GET /api/metrics` | Returns JSON runtime, retry, SSRF, and token usage metrics |
| `WS /ws/runs/:runId` | Streams live execution events (`node:start`, `node:retry`, `node:success`, `node:skipped`, `node:error`, `run:model_changed`, `run:complete`) |

---

## Running Tests & Local Development

Requires **Node.js 22+**, **PostgreSQL 16**, and optionally **Redis 7** (backend falls back to in-memory execution/streaming if `REDIS_URL` is omitted):

```bash
npm install
npm run build:shared
npm test          # Runs all 8 Vitest suites (DAG, nodes, SSRF, RAG, cache, LLM, routes)
npm run typecheck # Typechecks shared, backend, and frontend
npm run build     # Builds shared, backend, and frontend production bundles
```

To run backend and frontend dev servers locally in separate terminals:

```bash
npm run dev:backend
npm run dev:frontend
```
