# Krikbuzz Live

Real-time cricket match centre with a native WebSocket hub, gap-free reconnect replay, over-run predictions, moderated fan chat, and Gemini-powered commentary & grounded Q&A.

## Architecture

```mermaid
flowchart LR
    Client["React + Vite PWA (mobile-first)"] -->|REST + Bearer JWT| API["Express API"]
    Client <-->|Native WS /ws?matchId&since| WS["ws Hub (server-1 & server-2)"]
    Sim["Ball Simulator (demo, 2.5s)"] -->|Atomic seq+1| Mongo[("MongoDB")]
    Sim -->|Publish ball| Redis[("Redis Pub/Sub + Rate Limit")]
    API --> Mongo
    API --> Redis
    Redis --> WS
    Sim -.->|Async non-blocking| Gemini["Gemini 3.5 Flash-Lite"]
    API -->|Moderation & Grounded Ask| Gemini
```

### Key Features Implemented
- **M1 Auth & Roles:** JWT signup/login (`fan` enforced on signup; `admin` seeded securely). Admin-only `POST /api/matches/:id/simulate`.
- **M2 Sequenced Live Feed & Scorecard:** Atomic monotonic `seq` per match (`{ matchId, seq }` unique index), pure deterministic `computeScorecard()` handling wides/no-balls/byes/leg-byes, exact overs notation (`0.5` → `1.0`), CRR/RRR, batting & bowling tables.
- **M3 Native WebSocket Fan-Out & Replay:** `/ws?matchId=<id>&since=<seq>` buffers live events during DB catch-up, replays missed balls strictly in ascending `seq` order, deduplicates overlap, and pre-serializes payloads once per broadcast for `< 1s` fan-out across 50+ clients.
- **M4 Predictions & Leaderboard:** Predict `0-5`, `6-10`, or `11+` runs for the next over. Locked once the over begins, unique Mongo index prevents double predictions, automatic scoring (`10` exact, `3` adjacent, `0` opposite), live WS leaderboard updates.
- **M5 Fan Chat:** Real-time chat with Redis sliding-window rate limit (**5 msgs / 10s → HTTP 429**) and 2-layer moderation (fast abuse filter + Gemini classification → **HTTP 422**).
- **M6 Grounded AI:**
  - *(a)* Non-blocking 1-line commentary emitted asynchronously after the ball is broadcast, validated with `areNumbersGrounded()` against the ball fact JSON.
  - *(b)* "Ask the match" sends only a deterministic JSON fact pack to Gemini, enforces a post-generation numeric grounding guardrail, supports rich deterministic fallbacks (player stats, boundaries, fall of wickets, innings scores), and refuses unanswerable questions.
- **M7 Mobile-First Quality:** Responsive stadium UI, bottom nav on mobile, 2-column desktop view, loading/empty/error states, ARIA live regions, keyboard-accessible modal.
- **G1 Horizontal Scaling:** `docker-compose.yml` `--profile scale` launches `server-2` on port `4001` sharing live match events with `server-1` (`4000`) via Redis Pub/Sub.
- **G2 AI Innings Summary:** Generates 3 grounded highlights when each innings finishes.
- **Bonus (+30 pts):** Offline PWA scorecard (`vite-plugin-pwa` + `localStorage` fallback + PNG icons), Web Push wicket notifications (`/api/push/*` + `public/sw-push.js` Workbox `importScripts`), and Voice "Ask the match" (Web Speech API).

## Quick Start

### Option A: Docker Compose (Recommended — includes MongoDB, Redis, API, Client)
```bash
cp .env.example .env
# Optional: set GEMINI_API_KEY in .env (falls back cleanly if empty)
docker compose up --build
```
To test **G1** multi-instance Redis Pub/Sub scaling:
```bash
docker compose --profile scale up --build
# server-1: http://localhost:4000 (runs simulator)
# server-2: http://localhost:4001 (fans out via Redis Pub/Sub)
```
Open `http://localhost:5173`.

### Option B: Local Node Development
Start MongoDB (and optionally Redis), then:
```bash
cp .env.example .env
npm run install:all
npm run dev:server   # http://localhost:4000
npm run dev:client   # http://localhost:5173 (proxies /api and /ws)
```

Default seeded admin (for simulator controls):
- Email: `admin@krikbuzz.live`
- Password: `AdminPass123!`

## API & WebSocket Contract

| Endpoint | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Returns `{ "status": "ok" }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `{ token, user }` (always `fan`) |
| `POST /api/auth/login` | Public | `{ email, password }` → `{ token, user }` |
| `GET /api/matches` | Public | Lists matches with live scorecards |
| `GET /api/matches/:id/balls?since=<seq>` | Public | Returns `{ balls: [...] }` strictly after `seq` |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls then streams `{ type: "ball", seq, ... }` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` (`0-5` \| `6-10` \| `11+`) |
| `GET /api/matches/:id/leaderboard` | Public | Live prediction leaderboard |
| `POST /api/matches/:id/chat` | Bearer | `{ text }` — 429 rate limit, 422 moderation block |
| `POST /api/matches/:id/ask` | Public | `{ question }` → `{ answer, grounded, refused }` |
| `POST /api/matches/:id/simulate` | Admin | `{ action: "step" \| "start" \| "stop" \| "reset" }` |
| `GET /api/push/public-key` | Public | VAPID key status for wicket push notifications |
| `POST /api/push/subscribe` | Optional | Registers Web Push subscription for wicket alerts |

## Tests & Benchmarks

Unit + full contract tests run completely self-contained via `mongodb-memory-server` (includes a 50-client WS `< 1s` latency assertion):
```bash
npm test
```

Standalone 50-client load & reconnect-replay test against a live server:
```bash
npm run test:load
```

## Walkthrough Prep
1. **How does a reconnecting fan get missed balls?**
   The client tracks `lastSeq` and reconnects to `/ws?matchId=<id>&since=<lastSeq>`. The server immediately buffers live pub/sub frames, replays `seq > since` from MongoDB in ascending order, flushes buffered frames while deduplicating `ball.seq <= lastSentSeq`, then switches to live delivery.
2. **How do you stop the AI from inventing stats?**
   `computeScorecard()` calculates all totals, strike rates, economies, and rankings deterministically from MongoDB. Gemini receives only that verified JSON fact pack with strict refusal instructions, plus `areNumbersGrounded()` validates numeric claims before returning the answer.
3. **What breaks first at 100,000 fans?**
   Single-node WebSocket memory/FD limits and per-fan broadcast CPU, followed by MongoDB read storms when many mobile clients reconnect at once. Fix with horizontally scaled WS gateways behind a load balancer + Redis Pub/Sub (or NATS/Kafka), pre-serialized frames, Redis list caching of recent replay windows, and jittered exponential reconnect backoff.
