# PulseWatch AI — API Uptime & Incident Copilot

## 1. Project Name & Description

**PulseWatch AI — API Uptime & Incident Copilot** is a modular MERN stack API uptime monitor and AI-assisted incident triage copilot. It performs live HTTP/HTTPS health probes with configurable SLA thresholds, persists historical check logs in MongoDB for latency sparklines, detailed check history inspection, and fleet analytics, and uses the official `@google/genai` SDK (`gemini-3.8-flash`)—backed by a deterministic rule-based fallback engine—to diagnose incidents and generate DevOps runbooks and status-page updates.

---

## 2. Features & Functionality

- **Dedicated Health Check Route (`GET /api/health`)**: Modularized into `server/routes/healthRoutes.js` to report server uptime, timestamp, and MongoDB connection state cleanly without coupling `server.js` directly to `serviceController.js`.
- **Live HTTP/HTTPS Probing (5s Timeout)**: Sends real `GET` requests with an `AbortController` 5-second timeout and measures round-trip latency with `performance.now()`.
- **SLA-Based Status Classification**: Classifies every probe as `operational` (matches `expectedStatusCode` within `latencyThresholdMs`), `degraded` (matches status code but latency exceeds threshold), or `down` (status mismatch, timeout, DNS/TLS error, or connection failure).
- **Check History API, Modal & Inline SVG Sparklines**: Persists every check in `CheckLog`, exposes `GET /api/services/:id/logs` to inspect recent probe timestamps, status badges, HTTP codes, latencies, and errors in `CheckHistoryModal.jsx`, and enriches `GET /api/services` with the latest 10 latencies via a single MongoDB aggregation pipeline (no N+1 queries) for inline SVG sparklines.
- **Edit Service CRUD Flow & Cascading Delete**: Supports creating, updating (`Edit` modal via `PUT /api/services/:id`), and deleting services (`DELETE /api/services/:id` cascades cleanup to associated `CheckLog` documents).
- **Concurrent Batch Polling & 30s Auto-Refresh**: `POST /api/services/ping-all` checks all registered endpoints concurrently via `Promise.allSettled`; the top bar includes an `Auto-Refresh (30s)` toggle for hands-free periodic polling.
- **MongoDB Aggregation Analytics**: `GET /api/services/analytics` computes `totalServices`, `operationalCount`, `degradedCount`, `downCount`, `avgLatencyMs`, and `overallUptimePercent` using a server-side `$group` pipeline.
- **Live Search & Status Filtering**: Filters services in real time across names, URLs, and tags (`?search=`) combined with status pills (`?status=operational|degraded|down|unknown`).
- **AI Incident Copilot with Zero-Failure Fallback**: `POST /api/services/:id/ai-diagnose` sends service configuration and the last 10 `CheckLog` records to `gemini-3.8-flash` for strict JSON triage (`severity`, `likelyRootCause`, 3-step `recommendedActions`, `statusUpdateSummary`), seamlessly falling back to a deterministic rule-based triage engine (`source: "fallback"`) when `GEMINI_API_KEY` is omitted or unreachable.
- **SSRF Protection, Validation, Security & Error Handling**: `serviceValidator.js` enforces `http:`/`https:` URLs and blocks private, loopback, and metadata hosts (`localhost`, `::1`, `0.0.0.0`, `169.254.169.254`, `127.0.0.0/8`, `10.0.0.0/8`, `192.168.0.0/16`), paired with reusable Zod middleware (`validate.js`), `helmet`, `express-rate-limit` (15 req/min on `/api/services/:id/ai-diagnose`), centralized error handling (`ValidationError`, `CastError`, duplicate key `11000`, `404`, `500`), and graceful `SIGINT`/`SIGTERM` shutdown.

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
    API -->|"healthRoutes.js"| CTRL["serviceController.js"]
    API -->|"serviceRoutes.js (Zod + SSRF + Rate Limit)"| CTRL
    CTRL -->|"pingSingleService / pingAllServices"| HC["healthCheckService.js"]
    HC -->|"5s AbortController fetch"| EXT["Monitored HTTP/HTTPS Endpoints"]
    HC -->|"Save snapshot + CheckLog"| DB[("MongoDB: Service & CheckLog")]
    CTRL -->|"Aggregations, Logs & CRUD"| DB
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
│   ├── ai-triage.png
│   ├── check-history.png
│   ├── code0-graph.png
│   └── dashboard.png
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
│           ├── CheckHistoryModal.jsx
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
    │   ├── healthRoutes.js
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
| `GET` | `/api/health` | Server uptime and MongoDB connection status (via `healthRoutes.js`) |
| `GET` | `/api/services` | List services (`?status=` and `?search=`) with last 10 `recentLatencies` |
| `GET` | `/api/services/analytics` | MongoDB aggregation metrics (`totalServices`, `overallUptimePercent`, `avgLatencyMs`, counts) |
| `GET` | `/api/services/:id/logs` | Retrieve recent `CheckLog` entries for a service (`404` if missing) |
| `POST` | `/api/services` | Create a monitored service (Zod + SSRF host validated) |
| `PUT` | `/api/services/:id` | Update service configuration (Zod + SSRF host validated) |
| `DELETE` | `/api/services/:id` | Delete service and cascade-delete its `CheckLog` records |
| `POST` | `/api/services/:id/ping` | Run live probe, persist `CheckLog`, update service status |
| `POST` | `/api/services/ping-all` | Run concurrent batch checks across all services via `Promise.allSettled` |
| `POST` | `/api/services/:id/ai-diagnose` | Rate-limited AI incident triage (`gemini-3.8-flash` or deterministic fallback) |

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
This executes `node tests/api.test.js` covering all **11 integration assertions** (`GET /api/health`, invalid URL `400`, SSRF loopback URL rejection `400`, `POST /api/services` `201`, `POST /api/services/:id/ping` + `CheckLog` creation `200`, `GET /api/services/:id/logs` `200` & `404`, `GET /api/services/analytics` `200`, `POST /api/services/:id/ai-diagnose` `200`, `CastError` `400`, and cascading `DELETE` `200`).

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
- **Backend API Suite (`npm test`)**: **11/11 tests passed** (`GET /api/health`, Zod invalid URL `400`, SSRF loopback URL `400`, service creation `201`, live `ping` + `CheckLog` creation `200`, `GET /api/services/:id/logs` `200` and missing-service `404`, `/api/services/analytics` aggregation `200`, `/api/services/:id/ai-diagnose` structured JSON `200`, invalid ObjectId `CastError` `400`, and cascading `DELETE` removing associated `CheckLog` entries).
- **Production Client Build (`npm run build`)**: Built cleanly (**35 modules transformed** in `1.05s`).
- **Live Browser Verification (`http://localhost:5173/` at `1440x900`)**:
  - **0 unexpected console errors** during initial page load and normal dashboard interactions (`Auto-Refresh (30s)` toggle, `History`, `Edit`, `Run Check`, and `AI Diagnose`; `1` expected `400 Bad Request` occurred only during the intentional SSRF test submitting `http://127.0.0.1:5000`).
  - Live services rendered with sparklines and SLA metrics (`https://api.github.com` → `Operational`, `HTTP 200`, `813 ms`; `https://jsonplaceholder.typicode.com/posts/1` → `Operational`, `HTTP 200`, `112 ms`; `https://httpstat.us/503` → `Down`, `512 ms`).
  - `CheckHistoryModal` rendered formatted check timestamps, `Operational` status badges, HTTP status codes, and latencies (`813 ms`, `377 ms`, `84 ms`, `428 ms`).
  - **AI Diagnose Mode**: Verified in **deterministic fallback mode (`Fallback` badge, `Severity: P1`, analyzing 3 recent checks)** because `GEMINI_API_KEY` was omitted in `server/.env` during verification (live `gemini-3.8-flash` mode activates automatically when a valid `GEMINI_API_KEY` is provided).

### Screenshots

#### Dashboard Overview (`screenshots/dashboard.png`)
![PulseWatch AI Dashboard](./screenshots/dashboard.png)

#### Check History Modal (`screenshots/check-history.png`)
![PulseWatch AI Check History Modal](./screenshots/check-history.png)

#### AI Incident Copilot Modal (`screenshots/ai-triage.png`)
![PulseWatch AI Triage Modal](./screenshots/ai-triage.png)

#### CodeZero Dependency Graph (`screenshots/code0-graph.png`)
![CodeZero Dependency Graph](./screenshots/code0-graph.png)

---

## 8. Known Limitations

- **On-Demand & Client-Interval Probing**: Health checks run manually via **Run Check** / **Check All Services** or while the browser's **Auto-Refresh (30s)** toggle is active; there is no standalone server-side cron scheduler or webhook alert dispatcher yet.
- **No Authentication / RBAC**: Designed as a single-workspace monitor without user login, multi-tenant isolation, or role-based permissions.
- **Hostname-Level SSRF Guard**: `serviceValidator.js` blocks `localhost`, `::1`, `0.0.0.0`, `169.254.169.254`, `127.0.0.0/8`, `10.0.0.0/8`, and `192.168.0.0/16` at validation time; in multi-tenant production environments, add post-DNS-resolution IP validation (including `172.16.0.0/12` and DNS-rebinding checks) before `fetch()`.
- **AI Fallback Mode**: When `GEMINI_API_KEY` is omitted in `server/.env` (or if the Gemini API errors/times out), `/api/services/:id/ai-diagnose` intentionally returns deterministic rule-based diagnostics (`source: "fallback"`) instead of failing.

---

## 9. AI Development Experience (Frigga Code0) & 4 Specific Code0 Tasks

The **CodeZero (`frigga.code0`)** VS Code extension was used throughout development across planning, graph auditing, feature implementation, verification, and git hygiene.

### Task 1 — Dependency Graph Audit & `healthRoutes.js` Extraction
- **How Code0 helped**: Used CodeZero's **Graph** view to inspect module dependencies in `server/` and spotted a direct coupling edge from `server/server.js` to `server/controllers/serviceController.js` for `GET /api/health`, while all `/api/services` endpoints went through `routes/`.
- **What was independently verified**: Extracted `server/routes/healthRoutes.js`, updated `server.js` to mount `/api/health`, and inspected `git diff --stat` and route behavior to confirm `/api/health` stayed clean and decoupled.
- **Final outcome**: Uniform route-layer separation (`server.js` → `routes/` → `controllers/` → `services/` → `models/`) committed on `main` (`7445c40`).

### Task 2 — Check History API, SSRF URL Guard, `.code0/` Ignore & 11-Test Suite
- **How Code0 helped**: Used CodeZero **Chat / Tasks** to design and implement `GET /api/services/:id/logs`, add `isBlockedHost()` SSRF protection in `server/validators/serviceValidator.js`, add `.code0/` to `.gitignore`, and expand `server/tests/api.test.js` from 8 to 11 integration tests.
- **What was independently verified**: Checked the process bound to port `5000` (clearing any stale pre-edit server process so the updated server handled requests) and ran `npm test` directly in `server/` to verify all **11/11** assertions passed, including loopback SSRF `400` rejection and `GET /api/services/:id/logs` `200`/`404` responses.
- **Final outcome**: Validated backend Milestone 1 merged into `main` (`eacb53b`) with SSRF protection, check history retrieval, and clean `.gitignore` coverage.

### Task 3 — Frontend Upgrades (`CheckHistoryModal`, Edit CRUD & 30s Auto-Refresh)
- **How Code0 helped**: Used CodeZero **Chat / Tasks** to implement `client/src/components/CheckHistoryModal.jsx`, wire the `Edit` service modal (`PUT /api/services/:id`) in `App.jsx` and `ServiceForm.jsx`, add `History`/`Edit` actions on `ServiceCard.jsx`, and build the `Auto-Refresh (30s)` interval toggle.
- **What was independently verified**: Verified all features in a live Chromium browser at `http://localhost:5173` (`1440x900`)—confirming timestamped history rows, inline `400` SSRF error display when submitting `http://127.0.0.1:5000` in Edit mode, `Auto-Refresh (30s)` state toggling, `AI Diagnose` (`P1` Fallback), `0` unexpected console errors, and `npm run build` (`35` modules).
- **Final outcome**: Complete Milestone 2 frontend merged into `main` (`4c85331`).

### Task 4 — Architectural Graph Verification (`21` Nodes) & Branch Hygiene
- **How Code0 helped**: Re-inspected CodeZero's **Graph** view (`21 nodes · 23 edges`, captured in `./screenshots/code0-graph.png`) and **Git Tree** to confirm `healthRoutes.js` and `CheckHistoryModal.jsx` integrated cleanly with zero circular dependencies, and verified temporary `code0/*` feature branches were merged and cleaned up.
- **What was independently verified**: Ran `git status`, `git ls-files server/.env`, and `git log --oneline` to confirm `server/.env`, `node_modules/`, `.code0/`, and `client/dist/` remain untracked/ignored while only clean source, docs, and referenced screenshots are committed.
- **Final outcome**: Public, self-contained, submission-ready `main` branch on GitHub.
