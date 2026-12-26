import { WebSocketServer, WebSocket } from 'ws';
import { Ball } from '../models/Ball.js';
import { pubsub } from './pubsub.js';
import { config } from '../config.js';

/**
 * Serializes a Ball Mongoose/lean doc into the required WS contract payload.
 */
export function formatBallMessage(ball) {
  return {
    type: 'ball',
    seq: ball.seq,
    matchId: ball.matchId,
    cycle: ball.cycle,
    innings: ball.innings,
    over: ball.over,
    ballInOver: ball.ballInOver,
    overDisplay: ball.overDisplay,
    isLegal: ball.isLegal,
    extraType: ball.extraType,
    runsOffBat: ball.runsOffBat,
    extraRuns: ball.extraRuns,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedBatter: ball.dismissedBatter,
    batter: ball.batter,
    nonStriker: ball.nonStriker,
    bowler: ball.bowler,
    label: ball.label,
    commentary: ball.commentary,
    commentarySource: ball.commentarySource,
    scoreboard: ball.scoreboard,
    timestamp: ball.timestamp,
  };
}

/**
 * Attaches a native WebSocket hub at /ws?matchId=<id>&since=<seq>.
 * Implements gap-free replay:
 *   1) Buffer live events immediately upon connection
 *   2) Replay persisted balls with seq > since in ascending order
 *   3) Flush buffered events deduplicating balls with seq <= lastSentSeq
 *   4) Switch to direct pre-serialized fan-out for low latency (< 1s for 50+ clients)
 */
export function attachWsHub(httpServer) {
  const wss = new WebSocketServer({ noServer: true });
  // matchId -> Set<clientState>
  const rooms = new Map();
  // matchId -> unsubscribe function from pubsub
  const roomUnsubs = new Map();
  // matchId -> pending ensureRoom promise (prevents subscribe/unsubscribe races)
  const roomPending = new Map();

  async function ensureRoom(matchId) {
    if (!rooms.has(matchId)) {
      rooms.set(matchId, new Set());
    }
    if (!roomUnsubs.has(matchId)) {
      if (!roomPending.has(matchId)) {
        const subPromise = pubsub
          .subscribe(matchId, (event) => {
            fanOut(matchId, event);
          })
          .then((unsub) => {
            // If room was deleted while subscribing, immediately unsubscribe
            if (!rooms.has(matchId) || rooms.get(matchId).size === 0) {
              unsub();
              roomUnsubs.delete(matchId);
            } else {
              roomUnsubs.set(matchId, unsub);
            }
          })
          .finally(() => {
            roomPending.delete(matchId);
          });
        roomPending.set(matchId, subPromise);
      }
      await roomPending.get(matchId);
    }
    if (!rooms.has(matchId)) {
      rooms.set(matchId, new Set());
    }
    return rooms.get(matchId);
  }

  function fanOut(matchId, event) {
    const clients = rooms.get(matchId);
    if (!clients || clients.size === 0) return;

    // Pre-serialize once per event for high fan-out efficiency
    const serialized = JSON.stringify(event);
    const isBall = event?.type === 'ball' && Number.isInteger(event.seq);

    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      if (client.state === 'buffering') {
        client.buffer.push({ event, serialized });
        continue;
      }

      if (isBall) {
        if (event.seq <= client.lastSentSeq) continue;
        client.lastSentSeq = event.seq;
      }
      try {
        client.ws.send(serialized);
      } catch {
        // Socket closing; cleaned up on close event
      }
    }
  }

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const host = req.headers.host || 'localhost';
      const url = new URL(req.url || '/', `http://${host}`);

      if (url.pathname !== '/ws') {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }

      const matchId = (url.searchParams.get('matchId') || 'demo').trim();
      const rawSince = url.searchParams.get('since');
      const parsedSince = rawSince !== null && rawSince !== '' ? Number(rawSince) : 0;
      const since =
        Number.isFinite(parsedSince) && parsedSince >= 0 ? Math.floor(parsedSince) : 0;

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req, { matchId, since });
      });
    } catch {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
    }
  });

  wss.on('connection', async (ws, _req, { matchId, since }) => {
    const client = {
      ws,
      matchId,
      lastSentSeq: since,
      state: 'buffering',
      buffer: [],
      isAlive: true,
    };

    // Add client synchronously before any await so rapid churn cannot orphan/delete its room
    let room = rooms.get(matchId);
    if (!room) {
      room = new Set();
      rooms.set(matchId, room);
    }
    room.add(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('close', () => {
      const activeRoom = rooms.get(matchId);
      if (activeRoom) {
        activeRoom.delete(client);
        if (activeRoom.size === 0 && !roomPending.has(matchId)) {
          rooms.delete(matchId);
          const unsub = roomUnsubs.get(matchId);
          if (unsub) {
            unsub();
            roomUnsubs.delete(matchId);
          }
        }
      }
    });

    ws.on('error', () => {
      // Handled by close
    });

    try {
      await ensureRoom(matchId);

      // Welcome handshake (non-ball control frame)
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'connected',
            matchId,
            since,
            serverId: config.serverId,
          })
        );
      }

      // Replay missed balls strictly after `since`, in ascending seq order
      const missedBalls = await Ball.find({
        matchId,
        seq: { $gt: since },
      })
        .sort({ seq: 1 })
        .lean();

      for (const ball of missedBalls) {
        if (ws.readyState !== WebSocket.OPEN) break;
        if (ball.seq <= client.lastSentSeq) continue;
        ws.send(JSON.stringify(formatBallMessage(ball)));
        client.lastSentSeq = ball.seq;
      }

      // Drain buffered live events emitted during DB replay
      const pending = client.buffer;
      client.buffer = [];
      for (const item of pending) {
        if (ws.readyState !== WebSocket.OPEN) break;
        if (item.event?.type === 'ball' && Number.isInteger(item.event.seq)) {
          if (item.event.seq <= client.lastSentSeq) continue;
          client.lastSentSeq = item.event.seq;
        }
        ws.send(item.serialized);
      }

      client.state = 'live';
    } catch (err) {
      console.warn('[ws] Replay failed:', err.message);
      client.state = 'live';
      client.buffer = [];
    }
  });

  // Heartbeat to detect dropped mobile connections
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room) {
        if (!client.isAlive) {
          client.ws.terminate();
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
    }
  }, 30_000);
  heartbeat.unref();

  return {
    wss,
    getConnectedCount(matchId) {
      if (matchId) return rooms.get(matchId)?.size || 0;
      let total = 0;
      for (const room of rooms.values()) total += room.size;
      return total;
    },
    close() {
      clearInterval(heartbeat);
      for (const unsub of roomUnsubs.values()) unsub();
      roomUnsubs.clear();
      rooms.clear();
      return new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}
