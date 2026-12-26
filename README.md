# Krikbuzz Live

A real-time, mobile-first cricket match centre with a native WebSocket hub, gap-free reconnect replay, over-run predictions, moderated fan chat, grounded AI Q&A, offline PWA scorecard, Web Push wicket alerts, and Voice "Ask the match".

## Live Deployment

| Service | URL |
| :--- | :--- |
| **Web App (Vercel)** | https://krikbuzz-live-real-time-cricket-cen.vercel.app |
| **API & WebSocket Server (Render)** | https://krikbuzz-live-real-time-cricket-centre.onrender.com |
| **Health Check** | https://krikbuzz-live-real-time-cricket-centre.onrender.com/api/health |
| **Architecture & Data Model** | [ARCHITECTURE.md](./ARCHITECTURE.md) |
| **WebSocket Endpoint** | `wss://krikbuzz-live-real-time-cricket-centre.onrender.com/ws?matchId=demo&since=0` |
| **GitHub Repository** | https://github.com/jayeshchaudhari-ai/Krikbuzz-Live-.-Real-Time-Cricket-Centre |

> **Note:** On Render's free tier, the backend may sleep after ~15 minutes of inactivity. Opening `/api/health` wakes it up in ~20–30 seconds.

---

## Architecture

```mermaid
flowchart LR
    Client["React + Vite PWA (Vercel)"] -->|REST + Bearer JWT| API["Express API (Render)"]
    Client <-->|Native WSS /ws?matchId&since| WS["ws Hub"]
    Sim["Ball Simulator (demo, 2.5s loop)"] -->|Atomic seq+1| Mongo[("MongoDB Atlas")]
    Sim -->|Publish event| PubSub["Pub/Sub (In-Memory / Redis G1)"]
    API --> Mongo
    API --> PubSub
    PubSub --> WS
    API -->|Moderation & Grounded Ask| LLM["Groq (openai/gpt-oss-20b) / Gemini"]
    Sim -.->|Optional non-blocking| LLM
    Sim -.->|Wicket Web Push| Push["VAPID Push Service -> sw-push.js"]
```

---

## Requirements Coverage

### Mandatory (`M1`–`M7`)
- **M1 Auth & Roles:** JWT signup/login (`bcryptjs` password hashing). Signup **always** assigns `fan` role server-side even if a client sends `role: "admin"`. Seeded `admin` role protects `POST /api/matches/:id/simulate` (`401` unauthenticated, `403` fan). Includes login/signup rate limiting and automatic `401` expiry logout on the client.
- **M2 Live Feed & Scorecard:** Every delivery on match `demo` is persisted with an atomically incremented `seq` (`$inc: { lastSeq: 1 }`, unique `{ matchId, seq }` index). Pure deterministic `computeScorecard()` handles wides, no-balls, byes, leg-byes, legal-ball-only overs (`0.5` → `1.0`), CRR/RRR, projected score, batting & bowling tables, and fall of wickets.
- **M3 Realtime & Reconnect Replay:** Native `ws` hub at `/ws?matchId=<id>&since=<seq>` buffers live events on connect, replays missed balls from MongoDB in ascending `seq` order, drains buffered frames while deduplicating `seq <= lastSentSeq`, and pre-serializes each event once per fan-out. Client loads current snapshot via `?tail=60` on page reload (no flicker/fast-forward) and reconnects with its tracked `lastSeq` using exponential backoff + jitter.
- **M4 Predictions & Leaderboard:** Predict runs bucket (`0-5`, `6-10`, `11+`) before the over starts. Locked server-side once any ball of that over exists (`409`). Unique compound Mongo index prevents double predictions. Automatic scoring at over end (`10` exact, `3` adjacent, `0` opposite), live WS `leaderboard_update`, and top-3 podium UI.
- **M5 Fan Chat:** Real-time WS chat per match with sliding-window rate limit (**5 messages / 10 seconds → HTTP 429**, Redis-backed when connected), 2-layer moderation (fast abuse filter + LLM classification → **HTTP 422 `MODERATION_BLOCKED`**), colored initial avatars, and one-tap reaction chips.
- **M6 Grounded AI:**
  - *(a)* **Ball commentary:** Grounded one-line commentary per ball that never blocks the live feed. Uses deterministic `fallbackCommentary()` by default to stay free-tier quota safe; set `AI_COMMENTARY_ENABLED=true` to generate via **Gemini / Groq** with `areNumbersGrounded()` post-validation.
  - *(b)* **"Ask the match":** Sends only a verified JSON `factPack` (computed from MongoDB) to **Gemini / Groq** (`openai/gpt-oss-20b`), validates quoted numbers with `areNumbersGrounded()`, refuses unanswerable questions (e.g., weather, predictions, careers), and includes deterministic fallbacks for top scorer/bowler, player-specific stats, boundaries, fall of wickets, and innings scores.
- **M7 Product Quality:** Mobile-first bottom navigation bar + desktop 2-column Cricbuzz/ESPNcricinfo-inspired match centre, Light & Dark mode toggle (persisted in `localStorage`), **Over-by-Over Runs SVG bar chart**, **live crease mini-strip**, **floating zero-layout-shift moment badges (`FOUR!`, `SIX!`, `WICKET!`)**, **commentary filter chips** (`All`, `Wickets`, `4s & 6s`, `Extras`) with 12-ball compact wrap, loading/empty/error states, ARIA live regions, and keyboard-accessible auth modal with stable focus handling.

### Good to Have (`G1`–`G2`)
- **G1 Multi-Instance Scaling (Redis Pub/Sub):** Optional Redis Pub/Sub (`ioredis`) + Redis distributed simulator lock (`SET NX PX` + Lua release) + shared Redis sliding-window rate limiter. Launch 2 instances (`server-1:4000` + `server-2:4001`) via `docker compose --profile scale up --build` (or with any managed Redis URL such as Upstash). On single-instance deployments, falls back cleanly to in-memory Pub/Sub and rate limiting.
- **G2 Innings Summary (3 Highlights):** Automatically generated and broadcast when each innings finishes (toggle live LLM generation via `AI_INNINGS_SUMMARY_ENABLED=true`; defaults to grounded stat highlights to preserve free-tier quota).

### Bonus (`+30`)
- **Offline PWA Scorecard:** `vite-plugin-pwa` with `NetworkFirst` runtime caching, `localStorage` scorecard fallback, `192×192` & `512×512` PNG icons, and installable manifest.
- **Web Push Notifications for Wickets:** VAPID `web-push` backend (`/api/push/public-key`, `/api/push/subscribe`) + custom Workbox-imported `client/public/sw-push.js` handling `push` and `notificationclick` events, plus deduplicated foreground toast/notification.
- **Voice "Ask the match":** Web Speech API (`en-IN`) microphone input inside `AskPanel`.

---

## API & WebSocket Contract

| Endpoint | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/health` | Public | `{ "status": "ok", "db": "connected", "serverId", "redis", "gemini", "groq" }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `{ token, user }` (always `fan`) |
| `POST /api/auth/login` | Public | `{ email, password }` → `{ token, user }` |
| `GET /api/auth/me` | Bearer | Returns the authenticated user |
| `GET /api/matches` | Public | Lists matches with computed live scorecards |
| `GET /api/matches/:id` | Public | Single match detail & full live scorecard |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }` strictly after `seq` (supports optional `limit` or initial-load `tail`) |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls in order, then streams `{ "type": "ball", "seq", ... }` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` (`0-5` \| `6-10` \| `11+`), locks when over starts |
| `GET /api/matches/:id/predictions/me` | Bearer | Authenticated fan's prediction history |
| `GET /api/matches/:id/leaderboard` | Public | Live prediction leaderboard |
| `GET /api/matches/:id/chat` | Public | Recent fan chat history |
| `POST /api/matches/:id/chat` | Bearer | `{ text }` — `429` rate limit (`5/10s`), `422` AI moderation block |
| `POST /api/matches/:id/ask` | Public | `{ question }` → `{ answer, grounded, refused, source }` |
| `POST /api/matches/:id/simulate` | Admin | `{ action: "step" \| "start" \| "stop" \| "reset" }` |
| `GET /api/push/public-key` | Public | VAPID configuration status and public key |
| `POST /api/push/subscribe` | Optional | Registers Web Push subscription for wicket alerts |

---

## Local Quick Start

### Option A: Local Node Development
1. Ensure MongoDB is running (local or Atlas) and copy env templates:
   ```bash
   cp .env.example .env
   cp client/.env.example client/.env
   ```
2. Set `MONGO_URI` and an LLM key (`GROQ_API_KEY` or `GEMINI_API_KEY`) in `.env`.
   *(Optional: generate VAPID keys with `npx web-push generate-vapid-keys` for Web Push.)*
3. Install and run:
   ```bash
   npm run install:all
   npm run dev:server   # http://localhost:4000
   npm run dev:client   # http://localhost:5173 (proxies /api and /ws)
   ```

### Option B: Docker Compose (with MongoDB + Redis)
```bash
cp .env.example .env
docker compose up --build
```
To run **G1** 2-instance scaling with Redis Pub/Sub:
```bash
# Optionally uncomment `server server-2:4001;` in client/nginx.conf
docker compose --profile scale up --build
# server-1: http://localhost:4000 (runs simulator)
# server-2: http://localhost:4001 (fans out via Redis Pub/Sub)
```

### Seeded Admin Account (for `POST /api/matches/:id/simulate`)
Configured via `ADMIN_EMAIL` / `ADMIN_PASSWORD` env vars (local dev defaults from `.env.example`: `admin@krikbuzz.live` / `AdminPass123!`). Override `ADMIN_PASSWORD` and `JWT_SECRET` in production.

---

## Environment Variables

### Backend (`server/` / Render)
| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `PORT` | `4000` | HTTP & WS port |
| `MONGO_URI` | `mongodb://localhost:27017/krikbuzz` | MongoDB connection string (Atlas in prod) |
| `REDIS_URL` | *(empty)* | Optional Redis URL for G1 Pub/Sub, shared rate limit & sim lock |
| `JWT_SECRET` | *(dev fallback)* | Strong random secret in production |
| `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` | see `.env.example` | Seeded admin credentials |
| `CORS_ORIGIN` | `*` | Allowed frontend origin(s), comma-separated (trailing slashes stripped) |
| `SIMULATOR_ENABLED` | `true` | Auto-runs the always-live `demo` match simulator |
| `SIMULATOR_INTERVAL_MS` | `2500` | Delivery cadence (ms; ≤3000ms required) |
| `DEMO_OVERS_PER_INNINGS` | `5` | Overs per innings for looping `demo` match |
| `GROQ_API_KEY` / `GROQ_MODEL` | `openai/gpt-oss-20b` | Free-tier Groq LLM (automatic fallback after Gemini) |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Optional primary Gemini LLM |
| `AI_COMMENTARY_ENABLED` | `false` | Set `true` to use live LLM for every ball's commentary |
| `AI_INNINGS_SUMMARY_ENABLED` | `false` | Set `true` to use live LLM for end-of-innings highlights |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | *(empty)* | Enables Web Push wicket notifications |

### Frontend (`client/` / Vercel)
| Variable | Purpose |
| :--- | :--- |
| `VITE_API_URL` | Backend base URL (`https://<your-render-url>`, empty locally) |
| `VITE_WS_URL` | Backend WebSocket base URL (`wss://<your-render-url>`, auto-upgrades `ws://` on HTTPS) |

---

## Tests & Verified Results

```bash
npm --prefix server run test:unit   # Scorecard math, prediction scoring & AI grounding guardrails
npm test                            # Full unit + contract suite (uses mongodb-memory-server)
npm run test:load                   # 50-client WS <1s fan-out & reconnect replay benchmark
npm --prefix client run build       # Production Vite + PWA build
```

Verified results:
- **Unit tests (`test:unit`):** **6 / 6 passed**
- **50-client live WS load test (`test:load`):** **40/40 active clients received live ball within `4ms` spread** (< 1s target), **10/10 dropped clients replayed gap-free & in ascending order**
- **Live API & AI verification:** Health, sequenced replay, `401`/`403` RBAC, prediction `409` lock, chat `422` Groq AI moderation, chat `429` rate limit (`5/10s`), and grounded Groq `Ask the Match` + out-of-scope refusal all verified
- **Production build (`client`):** Passed (`dist/sw.js` generated with `importScripts("sw-push.js")` and 13 precached entries)

*(To load-test the deployed backend: `$env:WS_URL="wss://krikbuzz-live-real-time-cricket-centre.onrender.com/ws"; $env:API_URL="https://krikbuzz-live-real-time-cricket-centre.onrender.com"; npm run test:load`)*

---

## Feature Status

| Requirement | Status | Notes |
| :--- | :--- | :--- |
| **M1** Auth & roles (`fan` / `admin`) | Complete | Bcrypt, Bearer JWT, server-enforced `401`/`403`, signup forces `fan` |
| **M2** Sequenced live feed & scorecard | Complete | Atomic `seq`, legal-ball overs, CRR/RRR, batting/bowling tables, FOW |
| **M3** Realtime WS fan-out & replay | Complete | 50-client load test: `4ms` spread, `10/10` gap-free reconnect replay |
| **M4** Over predictions & leaderboard | Complete | Locked on over start (`409`), unique index, `10`/`3`/`0` scoring, podium UI |
| **M5** Fan chat, rate limit & AI mod | Complete | Live WS, `5/10s` (`429`), rule + live Groq AI moderation (`422`) |
| **M6a** Ball commentary (non-blocking) | Complete | Grounded per-ball line; toggle live LLM via `AI_COMMENTARY_ENABLED=true` |
| **M6b** Grounded "Ask the match" | Complete | Live Groq AI + JSON fact pack + numeric guardrail + refusal |
| **M7** Product quality & a11y | Complete | Mobile-first, Light/Dark mode, over chart, crease strip, filters, ARIA |
| **G1** 2-instance Redis Pub/Sub | Ready (optional) | Code + `docker compose --profile scale` + Lua sim lock |
| **G2** AI innings summary (3 highlights) | Complete | Triggered on innings end; toggle live LLM via `AI_INNINGS_SUMMARY_ENABLED=true` |
| **Bonus** Offline PWA scorecard | Complete | `vite-plugin-pwa`, `localStorage` fallback, `192`/`512` PNG icons |
| **Bonus** Web Push for wickets | Complete | VAPID backend + `client/public/sw-push.js` + foreground toast fallback |
| **Bonus** Voice "Ask the match" | Complete | Web Speech API (`en-IN`) in `AskPanel` |

## Test Logins

| Role | Email | Password | Permissions |
| :--- | :--- | :--- | :--- |
| **Admin** (local seed / `.env.example`) | `admin@krikbuzz.live` | `AdminPass123!` *(overridden by `ADMIN_PASSWORD` in production)* | All fan features + `POST /api/matches/:id/simulate` (Admin bar) |
| **Fan** (self-service) | Sign up in the UI or via `POST /api/auth/signup` | Any 6+ character password | Predictions, leaderboard, fan chat, Ask the match |

## AI Usage Log

### AI Tools Used in Development
- **Antigravity (AI coding assistant):** Used for full-stack code audit against the problem brief, implementing Web Push service worker (`sw-push.js`), Redis distributed simulator lock, WS room churn race fix, Groq/Gemini dual-provider fallback with 429 circuit breaker & RPM budget, snapshot `?tail=60` reload fix, login modal focus-jump fix, Cricbuzz/ESPNcricinfo-inspired UI redesign + Light/Dark mode + Over-by-Over chart, live API/WS testing, and drafting `README.md` / `ARCHITECTURE.md`.

### AI Features Built Into the App (Runtime)
- **Providers:** Groq (`openai/gpt-oss-20b`, active in production) and Gemini (`gemini-3.5-flash-lite`, optional primary) with automatic fallback.
- **Guardrails:** Deterministic `computeScorecard()` JSON fact pack, exact refusal message for out-of-scope queries, `areNumbersGrounded()` numeric verification, 429 cooldown circuit breaker, and sliding-window RPM pacing.
- **Quota trade-off:** Interactive endpoints (`POST /api/matches/:id/chat` moderation and `POST /api/matches/:id/ask` Q&A) always use live AI; high-frequency ball commentary & innings summaries default to grounded deterministic templates (`AI_COMMENTARY_ENABLED=false`, `AI_INNINGS_SUMMARY_ENABLED=false`) to prevent free-tier `429` exhaustion during an always-live 2.5s simulator loop.

## Walkthrough Prep

1. **How does a reconnecting fan get missed balls?**
   The client tracks `lastSeq` and reconnects to `/ws?matchId=<id>&since=<lastSeq>`. The server immediately starts buffering live pub/sub events for that socket, queries MongoDB for `seq > since` in ascending order, flushes buffered frames while deduplicating `ball.seq <= lastSentSeq`, and switches synchronously to direct live delivery. On a fresh page reload, the client fetches the current snapshot via `?tail=60` and connects the WS at `lastSeq` to avoid replaying old cycles.
2. **How do you stop the AI from inventing stats?**
   All scores, strike rates, economies, rankings, and fall-of-wickets are computed deterministically by `computeScorecard()` from MongoDB. The LLM receives only that compact JSON `factPack` with strict refusal instructions, and `areNumbersGrounded()` validates numeric claims before returning an answer (falling back to the verified deterministic stats engine if an unverified number appears).
3. **What breaks first at 100,000 fans?**
   Single-node WebSocket memory/file-descriptor limits and per-client fan-out CPU, followed by MongoDB read storms when many mobile fans reconnect simultaneously after a network blip. Mitigation: horizontally scaled WS gateways behind a load balancer with Redis Pub/Sub (or NATS/Kafka), pre-serialized broadcast frames, Redis sorted-set/list caches for recent replay windows, CDN-cached snapshot reads, and jittered exponential reconnect backoff.
