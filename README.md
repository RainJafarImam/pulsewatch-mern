# PulseWatch AI — API Uptime & Incident Copilot

## 1. Project Name & Description

**PulseWatch AI — API Uptime & Incident Copilot** is a modular MERN stack API uptime monitor and AI-assisted incident triage copilot. It performs live HTTP/HTTPS health probes with configurable SLA thresholds, persists historical check logs in MongoDB for latency sparklines and fleet analytics, and uses the official `@google/genai` SDK (`gemini-3.8-flash`)—backed by a deterministic rule-based fallback engine—to diagnose incidents and generate DevOps runbooks and status-page updates.

---

## 2. Features & Functionality

- **Live HTTP/HTTPS Probing (5s Timeout)**: Sends real `GET` requests with an `AbortController` 5-second timeout and measures round-trip latency with `performance.now()`.
- **SLA-Based Status Classification**: Classifies every probe as `operational` (matches `expectedStatusCode` within `latencyThresholdMs`), `degraded` (matches status code but latency exceeds threshold), or `down` (status mismatch, timeout, DNS/TLS error, or connection failure).
- **CheckLog History & Inline SVG Sparklines**: Persists every check to a `CheckLog` collection and enriches `GET /api/services` with each service's latest 10 latencies via a single MongoDB aggregation pipeline (no N+1 queries), rendered as an inline SVG sparkline per card.
- **Concurrent Batch Polling**: `POST /api/services/ping-all` runs live checks across all registered services concurrently via `Promise.allSettled` so one slow or failing endpoint never blocks the batch.
- **MongoDB Aggregation Analytics**: `GET /api/services/analytics` computes `totalServices`, `operationalCount`, `degradedCount`, `downCount`, `avgLatencyMs`, and `overallUptimePercent` using a server-side `$group` pipeline.
- **Live Search & Status Filtering**: Supports real-time search across service names, URLs, and tags (`?search=`) combined with status pills (`?status=operational|degraded|down|unknown`).
- **AI Incident Copilot with Zero-Failure Fallback**: `POST /api/services/:id/ai-diagnose` sends service configuration and the last 10 `CheckLog` records to `gemini-3.8-flash` for strict JSON triage (`severity`, `likelyRootCause`, 3-step `recommendedActions`, `statusUpdateSummary`), seamlessly falling back to a deterministic rule-based triage engine (`source: "fallback"`) when `GEMINI_API_KEY` is omitted or unreachable.
- **Validation, Security & Error Handling**: Uses Zod schemas (`validateBody` middleware), `helmet` security headers, `express-rate-limit` (15 requests/minute on `/api/services/:id/ai-diagnose`), centralized error normalization (`ValidationError`, `CastError`, MongoDB duplicate key `11000`, `404`, `500`), and graceful `SIGINT`/`SIGTERM` shutdown.

---

## 3. Technologies Used

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 6, `@vitejs/plugin-react`, Vanilla CSS (light theme) |
| **Backend** | Node.js (ESM), Express 4, Zod 4, Helmet 9, `express-rate-limit` 8, `cors`, `dotenv` |
| **Database** | MongoDB, Mongoose 8 (compound indexes & aggregation pipelines) |
| **AI & Fallback** | `@google/genai` (`^3.9.0`, `gemini-3.8-flash`) + deterministic rule-based triage engine |
| **Testing** | Node.js built-in `node:assert/strict` & native `fetch` (`server/tests/api.test.js`) |
| **IDE & Workflow** | VS Code with **Frigga Code0** (`frigga.code0`) extension |

---

## 4. Application Architecture

```mermaid
flowchart LR
    UI["React + Vite Dashboard (/client)"] -->|"/api proxy"| API["Express API (/server)"]
    API -->|"Zod validate + Helmet + Rate Limit"| CTRL["serviceController.js"]
    CTRL -->|"pingSingleService / pingAllServices"| HC["healthCheckService.js"]
    HC -->|"5s AbortController fetch"| EXT["Monitored HTTP/HTTPS Endpoints"]
    HC -->|"Save snapshot + CheckLog"| DB[("MongoDB: Service & CheckLog")]
    CTRL -->|"Aggregations & CRUD"| DB
    CTRL -->|"Service + last 10 CheckLogs"| AI["aiTriageService.js"]
    AI -->|"GEMINI_API_KEY set"| GEM["@google/genai (gemini-3.8-flash)"]
    AI -->|"Key missing or API error"| FB["Deterministic Rule-Based Fallback"]
```

### Directory Structure

```text
pulsewatch-mern/
├── .gitignore
├── README.md
├── screenshots/
│   ├── dashboard.png
│   └── ai-triage.png
├── client/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx
│       ├── api.js
│       ├── index.css
│       ├── main.jsx
│       └── components/
│           ├── AiTriageModal.jsx
│           ├── AnalyticsBar.jsx
│           ├── ServiceCard.jsx
│           └── ServiceForm.jsx
└── server/
    ├── .env.example
    ├── package.json
    ├── server.js
    ├── config/
    │   └── db.js
    ├── controllers/
    │   └── serviceController.js
    ├── middleware/
    │   ├── errorHandler.js
    │   └── validate.js
    ├── models/
    │   ├── CheckLog.js
    │   └── Service.js
    ├── routes/
    │   └── serviceRoutes.js
    ├── services/
    │   ├── aiTriageService.js
    │   └── healthCheckService.js
    ├── tests/
    │   └── api.test.js
    └── validators/
        └── serviceValidator.js
```

### REST API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Server uptime and MongoDB connection status |
| `GET` | `/api/services` | List services (`?status=` and `?search=`) with last 10 `recentLatencies` |
| `GET` | `/api/services/analytics` | MongoDB aggregation metrics (`totalServices`, `overallUptimePercent`, `avgLatencyMs`, counts) |
| `POST` | `/api/services` | Create a monitored service (Zod-validated) |
| `PUT` | `/api/services/:id` | Update service configuration (Zod-validated) |
| `DELETE` | `/api/services/:id` | Delete service and cascade-delete its `CheckLog` records |
| `POST` | `/api/services/:id/ping` | Run live probe, persist `CheckLog`, update service status |
| `POST` | `/api/services/ping-all` | Run concurrent batch checks across all services via `Promise.allSettled` |
| `POST` | `/api/services/:id/ai-diagnose` | Rate-limited AI incident triage (`gemini-3.8-flash` or fallback) |

---

## 5. Setup & Installation Instructions

### Prerequisites
- **Node.js** v20+ (tested on Node `v24.14.0` with npm `11.9.0`)
- **MongoDB** running locally on `mongodb://127.0.0.1:27017` or a MongoDB Atlas connection string
- *(Optional)* **Gemini API Key** for live `gemini-3.8-flash` responses (the app runs with deterministic fallback if left blank)

### 1. Clone the Repository
```bash
git clone https://github.com/RainJafarImam/pulsewatch-mern.git
cd pulsewatch-mern
```

### 2. Install Dependencies
```bash
# Install backend dependencies
cd server
npm install

# Install frontend dependencies
cd ../client
npm install
```

### 3. Configure Environment Variables
Create `server/.env` based on `server/.env.example`:

```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/pulsewatch
CLIENT_ORIGIN=http://localhost:5173
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.8-flash
```

---

## 6. Instructions to Run & Test

### Start the Backend Server
```bash
cd server
npm run dev
```
*(Or `npm start` for non-watch mode. The API listens on `http://localhost:5000`.)*

### Run the Backend Integration Test Suite
With MongoDB and the backend server running:
```bash
cd server
npm test
```
This executes `node tests/api.test.js` covering all 8 integration assertions (`GET /api/health`, Zod `400` validation, `POST /api/services`, `POST /api/services/:id/ping` + `CheckLog` creation, `GET /api/services/analytics`, `POST /api/services/:id/ai-diagnose`, `CastError` `400`, and cascading `DELETE`).

### Start the Frontend Dashboard
```bash
cd client
npm run dev
```
Open `http://localhost:5173` in your browser. Vite proxies `/api/*` requests to `http://localhost:5000` via `client/vite.config.js`.

To verify the production frontend bundle:
```bash
cd client
npm run build
```

---

## 7. Verification & Screenshots

### Observed Verification Results
- **Backend API Suite (`npm test`)**: **8/8 tests passed** (`GET /api/health`, Zod invalid URL rejection `400`, `POST /api/services` `201`, live `ping` + `CheckLog` creation `200`, `/api/services/analytics` aggregation `200`, `/api/services/:id/ai-diagnose` structured JSON `200`, invalid ObjectId `CastError` `400`, and cascading `DELETE` removing associated `CheckLog` entries).
- **Production Client Build (`npm run build`)**: Built cleanly (`34 modules transformed`).
- **Live Browser Verification (`http://localhost:5173/`, `0` console errors)**:
  - `https://api.github.com` → **Operational** (`HTTP 200`, `84 ms`)
  - `https://jsonplaceholder.typicode.com/posts/1` → **Operational** (`HTTP 200`, `77 ms`)
  - `https://httpstat.us/503` → **Down** (TLS/unreachable error `ERR_SSL_TLSV1_UNRECOGNIZED_NAME`, `461 ms`)
  - **AnalyticsBar**: `Total: 3`, `Uptime %: 66.7%`, `Avg Latency: 207 ms`, `Down: 1`.

### Dashboard Overview (`screenshots/dashboard.png`)
![PulseWatch AI Dashboard](./screenshots/dashboard.png)

### AI Incident Copilot Modal (`screenshots/ai-triage.png`)
![PulseWatch AI Triage Modal](./screenshots/ai-triage.png)

---

## 8. Known Limitations

- **On-Demand Probing Only**: Health checks run manually via **Run Check** or **Check All Services**; there is no background cron scheduler or alert webhook dispatcher yet.
- **No Authentication / RBAC**: Designed as a single-workspace monitor without user login, multi-tenant isolation, or role-based permissions.
- **SSRF Considerations**: URL validation enforces `http:`/`https:` syntax; in multi-tenant production environments, add DNS resolution checks to block private, loopback, and link-local IP ranges (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.0.0/16`, `::1`) before `fetch()`.
- **AI Fallback Mode**: When `GEMINI_API_KEY` is omitted in `server/.env` (or if the Gemini API errors/times out), `/api/services/:id/ai-diagnose` intentionally returns deterministic rule-based diagnostics (`source: "fallback"`) instead of failing.

---

## 9. AI Development Experience (Frigga Code0) & 4 Specific Code0 Tasks

The **CodeZero (`frigga.code0`)** VS Code extension was used alongside implementation to audit architecture boundaries, trace end-to-end execution paths, verify validation/error paths, and review repository hygiene before submission.

### Task 1 — Architecture & Layer Separation Audit via Code Graph
- **How Code0 helped**: Used Code0's Code Graph to inspect dependency edges across `server/routes/serviceRoutes.js` → `server/controllers/serviceController.js` → `server/services/` (`healthCheckService.js`, `aiTriageService.js`) → `server/models/` (`Service.js`, `CheckLog.js`) and confirm no controller logic leaked into routes or models.
- **What was independently verified**: Checked `serviceRoutes.js` route ordering manually so static paths (`/analytics`, `/ping-all`) sit above `/:id` parameter routes, preventing Express from treating `analytics` as a MongoDB `ObjectId`.
- **Final outcome**: Clean, interview-ready MVC + Service separation with single-purpose modules and zero circular imports.

### Task 2 — End-to-End Trace of `/api/services/:id/ai-diagnose` & Fallback Behavior
- **How Code0 helped**: Traced the request flow from `ServiceCard.jsx` ("AI Diagnose") → `api.js` → `aiDiagnoseLimiter` → `diagnoseService` → `analyzeServiceIncident()` → `AiTriageModal.jsx` to verify that both Gemini (`source: "gemini"`) and fallback (`source: "fallback"`) paths return the exact same JSON contract.
- **What was independently verified**: Tested `POST /api/services/:id/ai-diagnose` without `GEMINI_API_KEY` in `npm test` (Test #6) and against the live failing endpoint in the browser UI, inspecting the modal's `Severity: P1`, `Fallback` badge, root cause, 3-step runbook, and status summary.
- **Final outcome**: Guaranteed structured triage output in the UI regardless of API key availability or upstream LLM latency.

### Task 3 — Validation & Error-Handling Review (Zod + CastError + Cascading Delete)
- **How Code0 helped**: Audited how `validateBody(createServiceSchema)` in `middleware/validate.js`, Mongoose `CastError` in `middleware/errorHandler.js`, and `CheckLog.deleteMany({ serviceId })` in `deleteService` handle malformed inputs and cleanup.
- **What was independently verified**: Executed `npm test` (`server/tests/api.test.js`) confirming `400` responses on invalid URLs (Test #2) and malformed MongoDB IDs (Test #7), plus `deletedLogsCount >= 1` on `DELETE /api/services/:id` (Test #8).
- **Final outcome**: All 8 integration assertions pass deterministically with clean JSON errors and zero orphaned `CheckLog` documents.

### Task 4 — Diff & Commit Hygiene Review via Git Tree Before Pushing
- **How Code0 helped**: Reviewed the workspace file tree and ignore rules via Git Tree to ensure secrets (`server/.env`), dependencies (`node_modules/`), and build artifacts (`client/dist/`) remain excluded while `server/.env.example` and `/screenshots` are preserved.
- **What was independently verified**: Ran `git status` after writing `README.md` to confirm `server/.env`, `node_modules/`, and `client/dist/` do not appear in tracked or untracked changes.
- **Final outcome**: Clean repository state ready to stage, commit, and push with no leaked credentials or generated build clutter.
