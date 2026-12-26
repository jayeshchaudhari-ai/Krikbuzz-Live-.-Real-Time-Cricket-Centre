# Krikbuzz Live — Architecture

This document describes the system architecture, data model, realtime replay protocol, AI grounding pipeline, scaling strategy, and key engineering trade-offs for **Krikbuzz Live**.

---

## 1. High-Level System Diagram

```mermaid
flowchart TB
    subgraph ClientTier["Client Tier (Vercel CDN)"]
        PWA["React 18 + Vite + Tailwind PWA\nLight/Dark · Offline Scorecard · Voice Ask"]
        SW["Service Worker (sw.js + sw-push.js)\nWorkbox NetworkFirst + Push Listener"]
    end

    subgraph EdgeTier["API & Realtime Tier (Render / Docker Compose)"]
        API["Express REST API\nAuth · Matches · Predictions · Chat · Ask · Admin Simulate"]
        WS["Native ws Hub\n/ws?matchId=<id>&since=<seq>"]
        Sim["Ball Simulator\nmatchId='demo' · 2.5s interval · Loops forever"]
        Limiter["Sliding-Window Rate Limiter\nChat: 5 msgs / 10s · Auth & Ask limits"]
        AI["LLM Service (Groq / Gemini)\nGrounding Guardrail · 429 Circuit Breaker · RPM Budget"]
    end

    subgraph DataTier["Persistence & Messaging"]
        Mongo[("MongoDB Atlas\nUsers · Matches · Balls · Predictions · Chat · PushSubs")]
        PubSub["Pub/Sub Bus\nIn-Memory (1 node) / Redis Pub/Sub (G1 scale-out)"]
    end

    subgraph External["External Services"]
        LLM["Groq (openai/gpt-oss-20b)\n& optional Gemini (gemini-3.5-flash-lite)"]
        Push["Web Push Service (FCM / Autopush)\nVAPID signed"]
    end

    PWA -->|HTTPS + Bearer JWT| API
    PWA <-->|WSS /ws?matchId&since| WS
    SW -.->|Offline cache| PWA
    API --> Mongo
    API --> Limiter
    Limiter -.-> PubSub
    API --> AI
    AI --> LLM
    API -->|Publish chat| PubSub
    Sim -->|Atomic $inc lastSeq + Ball insert| Mongo
    Sim -->|Publish ball / leaderboard / summary| PubSub
    Sim -.->|Wicket alert| Push
    Push -.-> SW
    PubSub --> WS
```

---

## 2. Core Flows

### A. Gap-Free Reconnect Replay (`/ws?matchId=<id>&since=<seq>`)

```mermaid
sequenceDiagram
    participant C as Client (useMatchSocket)
    participant W as ws Hub (server)
    participant P as Pub/Sub (Memory / Redis)
    participant M as MongoDB

    Note over C: Fresh page load fetches snapshot via<br/>GET /api/matches/:id + ?tail=60 (sets lastSeq)
    C->>W: Connect WSS /ws?matchId=demo&since=lastSeq
    W->>W: Add client in state='buffering'
    W->>P: Subscribe room channel (sync room map, no churn race)
    W->>C: { type: "connected", serverId, since }
    W->>M: Ball.find({ matchId, seq: { $gt: since } }).sort({ seq: 1 })
    Note over P,W: Live balls arriving during DB read<br/>are appended to client.buffer
    M-->>W: Missed balls in ascending seq order
    loop Replay missed balls
        W->>C: { type: "ball", seq, ... } (updates lastSentSeq)
    end
    loop Drain client.buffer
        W->>W: Skip if ball.seq <= lastSentSeq (dedup)
        W->>C: Remaining buffered events
    end
    W->>W: Switch synchronously to state='live'
    P-->>W: Subsequent live events (pre-serialized JSON once per room)
    W->>C: Live fan-out (< 1s; measured 4ms across 50 clients)
```

### B. Grounded AI Pipeline ("Ask the Match" & Moderation)

1. `computeScorecard(balls, match)` computes **100% deterministic** runs, wickets, overs (legal balls only), CRR, RRR, extras, batting/bowling figures, and fall of wickets from MongoDB.
2. `buildMatchFactPack(scorecard, match)` creates a compact, verified JSON fact pack.
3. The LLM receives **only** that JSON fact pack with strict instructions to answer concisely and return an exact refusal phrase if the data cannot answer the question.
4. `areNumbersGrounded(answer, factPack)` extracts every number in the LLM output and checks it against the fact pack. If any unverified number appears, the answer is rejected and served by `fallbackAnswerQuestion()`.
5. Chat moderation runs a fast deterministic abuse regex filter first, then LLM JSON classification (`{ flagged, reason }`), returning **HTTP 422 `MODERATION_BLOCKED`** on abuse (after checking the **5 msgs / 10s → HTTP 429** sliding window).

---

## 3. Data Model (MongoDB / Mongoose)

| Collection | Key Fields | Indexes & Constraints | Purpose |
| :--- | :--- | :--- | :--- |
| **`users`** | `name`, `email`, `passwordHash`, `role` (`fan` \| `admin`) | `email` unique | Server-enforced auth & RBAC (`signup` always forces `fan`) |
| **`matches`** | `matchId`, `title`, `venue`, `oversPerInnings`, `teamA`, `teamB`, `status`, `cycle`, `currentInnings`, `target`, `lastSeq`, `inningsSummaries[]` | `matchId` unique | Match config, atomic `lastSeq` counter, looping cycle state & G2 summaries |
| **`balls`** | `matchId`, `seq`, `cycle`, `innings`, `over`, `ballInOver`, `overDisplay`, `isLegal`, `extraType`, `runsOffBat`, `extraRuns`, `totalRuns`, `isWicket`, `wicketType`, `dismissedBatter`, `batter`, `nonStriker`, `bowler`, `label`, `commentary`, `commentarySource`, `scoreboard`, `timestamp` | `{ matchId: 1, seq: 1 }` **unique**; `{ matchId: 1, cycle: 1, innings: 1, over: 1 }` | Immutable, strictly ordered delivery log powering scorecard & replay |
| **`predictions`** | `matchId`, `cycle`, `innings`, `over`, `userId`, `userName`, `bucket` (`0-5` \| `6-10` \| `11+`), `status`, `actualRuns`, `actualBucket`, `points`, `scoredAt` | `{ matchId: 1, cycle: 1, innings: 1, over: 1, userId: 1 }` **unique** | Enforces 1 prediction per fan per over; aggregated for leaderboard |
| **`chatmessages`** | `matchId`, `userId`, `userName`, `userRole`, `text`, `createdAt` | `{ matchId: 1, createdAt: -1 }` | Persisted moderated fan chat history |
| **`pushsubscriptions`** | `matchId`, `userId`, `endpoint`, `keys: { p256dh, auth }` | `endpoint` unique; `matchId` | Web Push endpoints notified on wickets via VAPID |

---

## 4. Key Trade-Offs & Design Decisions

| Decision | Chosen Approach | Trade-Off / Why |
| :--- | :--- | :--- |
| **Realtime transport** | Native `ws` over Socket.IO | Lower memory/frame overhead, simpler URL contract (`/ws?matchId&since`), explicit buffer→replay→dedup state machine, pre-serialized JSON fan-out once per broadcast. |
| **Scorecard computation** | Pure deterministic reducer (`computeScorecard`) from persisted `balls` | Guarantees scorecard accuracy, eliminates drift across wides/no-balls/byes/leg-byes, makes unit testing trivial, and serves as the sole source of truth for AI grounding. Slightly more CPU than caching, mitigated by small match windows. |
| **Sequence ordering & replay** | Atomic `$inc: { lastSeq: 1 }` on `Match` + unique `{ matchId, seq }` index | Strict monotonic ordering even across demo cycles. For fresh page reloads, the client fetches `?tail=60` and connects WS at `lastSeq` to prevent replaying thousands of old-cycle balls on UI mount. |
| **Multi-instance scaling (G1)** | Optional Redis Pub/Sub + Lua distributed simulator lock + Redis sorted-set rate limiter | Zero extra infrastructure needed for single-node dev/free hosting (in-memory fallback), while horizontally scaling cleanly across `server-1` & `server-2` when `REDIS_URL` is configured. |
| **AI provider & quota management** | Gemini → Groq (`openai/gpt-oss-20b`) fallback + 429 circuit breaker + RPM budget | Never blocks the live ball feed (`commentary` is async/non-blocking). Background LLM commentary/summaries default to grounded deterministic templates (`AI_COMMENTARY_ENABLED=false`) to stay within free-tier quotas while keeping **Fan Chat Moderation** and **Ask the Match** powered by live AI. |
| **AI hallucination protection** | JSON fact pack + `areNumbersGrounded()` post-check | Blocks invented numbers cleanly with deterministic fallback. Trade-off: checks numeric *presence* in the fact pack rather than full entity-to-number binding (noted as next hardening step). |
| **Deployment split** | Frontend on Vercel, API/WS/Simulator on Render, DB on MongoDB Atlas | Vercel serverless cannot hold persistent WebSockets or run a continuous 2.5s `setInterval` simulator, so hosting Express+`ws` on Render gives reliable always-on streaming with fast CDN delivery for the PWA. |
| **Rate limit order on chat** | Rate limit (`429`) runs *before* AI moderation (`422`) | Prevents spammers from exhausting LLM quota with rapid abusive messages. |

---

## 5. What Breaks First at 100,000 Concurrent Fans

1. **Single-node WebSocket memory, file descriptors & event-loop fan-out CPU** — solved by horizontally scaling stateless WS gateways behind an L7 load balancer connected via **Redis Pub/Sub** (or NATS/Kafka/partitioned channels), keeping per-room pre-serialized frames.
2. **MongoDB read storms during mass reconnects** (e.g., network blip during a last-over thriller) — solved by caching the last N balls in a **Redis List / Sorted Set** replay window, serving snapshot reads from a short-TTL CDN/Redis cache, and enforcing **jittered exponential reconnect backoff** (already implemented on the client).
3. **Single-document `$inc` contention if scaling to thousands of simultaneous matches** — fine per match (cricket has ≤1 ball every few seconds per match), and already partitioned naturally by `matchId`.
4. **LLM API rate limits & cost under high chat/Q&A volume** — solved with per-user/IP rate limits, cached common Q&A answers invalidated per ball `seq`, queue-based moderation fallback, and higher-tier LLM capacity.
