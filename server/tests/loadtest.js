import WebSocket from 'ws';

/**
 * Standalone 50-client WebSocket fan-out & reconnect replay benchmark.
 * Reads the current lastSeq first so it works cleanly even on long-running demo matches
 * with thousands of historical deliveries.
 *
 * Usage:
 *   WS_URL=ws://localhost:4000/ws API_URL=http://localhost:4000 CLIENT_COUNT=50 node tests/loadtest.js
 */
const WS_URL = process.env.WS_URL || 'ws://localhost:4000/ws';
const API_URL = process.env.API_URL || WS_URL.replace(/^ws/, 'http').replace(/\/ws\/?$/, '');
const MATCH_ID = process.env.MATCH_ID || 'demo';
const CLIENT_COUNT = Number(process.env.CLIENT_COUNT || 50);
const WAIT_BALLS = Number(process.env.WAIT_BALLS || 2);

function connectClient(id, since = 0) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_URL}?matchId=${encodeURIComponent(MATCH_ID)}&since=${since}`);
    const state = { id, ws, balls: [], arrivals: new Map(), lastSeq: since };

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball') {
          state.balls.push(msg.seq);
          state.arrivals.set(msg.seq, Date.now());
          if (msg.seq > state.lastSeq) state.lastSeq = msg.seq;
        }
      } catch {
        // ignore
      }
    });

    ws.on('open', () => resolve(state));
    ws.on('error', reject);
  });
}

async function fetchCurrentSeq() {
  try {
    const res = await fetch(`${API_URL}/api/matches/${encodeURIComponent(MATCH_ID)}`);
    if (!res.ok) return 0;
    const data = await res.json();
    return Number(data?.scorecard?.lastSeq || 0);
  } catch {
    return 0;
  }
}

async function main() {
  const initialSeq = await fetchCurrentSeq();
  const replayStart = Math.max(0, initialSeq - 3);
  console.log(
    `Connecting ${CLIENT_COUNT} WS clients to ${WS_URL}?matchId=${MATCH_ID}&since=${replayStart} (head=${initialSeq})...`
  );

  const clients = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, i) => connectClient(i + 1, replayStart))
  );

  // Let tiny initial replay settle
  await new Promise((r) => setTimeout(r, 800));
  const baselineSeq = Math.max(initialSeq, ...clients.map((c) => c.lastSeq));
  const targetSeq = baselineSeq + WAIT_BALLS;

  console.log(`Baseline seq=${baselineSeq}. Waiting for live balls through seq=${targetSeq}...`);

  // Disconnect 10 clients mid-stream to verify reconnect replay
  const dropped = clients.slice(0, Math.min(10, Math.floor(CLIENT_COUNT / 5)));
  const droppedSince = new Map();
  for (const c of dropped) {
    droppedSince.set(c.id, c.lastSeq);
    c.ws.close();
  }

  // Wait for active clients to receive targetSeq
  const deadline = Date.now() + 30_000;
  const active = clients.slice(dropped.length);
  while (Date.now() < deadline) {
    if (active.every((c) => c.lastSeq >= targetSeq)) break;
    await new Promise((r) => setTimeout(r, 50));
  }

  // Check spread latency across active clients for targetSeq
  const times = active
    .map((c) => c.arrivals.get(targetSeq))
    .filter(Boolean)
    .sort((a, b) => a - b);

  const spreadMs = times.length > 1 ? times[times.length - 1] - times[0] : 0;
  console.log(
    `Active fan-out for seq=${targetSeq}: ${times.length}/${active.length} received, fan-out spread=${spreadMs}ms`
  );

  // Reconnect dropped clients with their last seq
  const reconnected = await Promise.all(
    dropped.map((c) => connectClient(c.id, droppedSince.get(c.id) || 0))
  );
  await new Promise((r) => setTimeout(r, 1200));

  let replayFailures = 0;
  for (const c of reconnected) {
    const startSeq = (droppedSince.get(c.id) || 0) + 1;
    const expected = [];
    for (let s = startSeq; s <= targetSeq; s += 1) expected.push(s);
    const got = c.balls.filter((s) => s >= startSeq && s <= targetSeq);
    const exactMatch =
      got.length === expected.length && got.every((val, idx) => val === expected[idx]);
    if (!exactMatch) {
      replayFailures += 1;
      console.error(`Client ${c.id} replay mismatch! expected=${expected} got=${got}`);
    }
  }

  for (const c of active) c.ws.close();
  for (const c of reconnected) c.ws.close();

  console.log(
    `Reconnect replay check: ${reconnected.length - replayFailures}/${reconnected.length} gap-free & ordered.`
  );
  if (spreadMs >= 1000 || replayFailures > 0 || times.length < active.length) {
    process.exit(1);
  }
  console.log('PASS: 50-client fan-out (<1s) and reconnect replay verified!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
