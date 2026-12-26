import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import request from 'supertest';
import WebSocket from 'ws';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { attachWsHub } from '../src/services/wsHub.js';
import { ensureSeedData } from '../src/seed.js';
import { simulator } from '../src/services/simulator.js';
import { pubsub } from '../src/services/pubsub.js';
import { resetRateLimitsForTest } from '../src/services/rateLimit.js';
import { config } from '../src/config.js';

let mongod;
let server;
let wsHub;
let port;
let fanToken;
let fan2Token;
let adminToken;

function openWs(pathAndQuery) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${pathAndQuery}`);
    const received = [];
    ws.on('message', (raw) => {
      try {
        received.push(JSON.parse(raw.toString()));
      } catch {
        // ignore
      }
    });
    ws.on('open', () => resolve({ ws, received }));
    ws.on('error', reject);
  });
}

function waitFor(predicate, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error('Timed out waiting for condition'));
      }
    }, 20);
  });
}

describe('Krikbuzz Live contract & realtime suite', () => {
  before(async () => {
    // Ensure deterministic offline behavior in tests (no external Gemini calls needed)
    config.geminiApiKey = '';
    config.redisUrl = '';
    resetRateLimitsForTest();

    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await ensureSeedData();

    const app = createApp();
    server = http.createServer(app);
    wsHub = attachWsHub(server);

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = server.address().port;
  });

  after(async () => {
    simulator.stopAll();
    if (wsHub) await wsHub.close();
    await pubsub.close();
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('GET /api/health returns { status: "ok" }', async () => {
    const res = await request(server).get('/api/health').expect(200);
    assert.equal(res.body.status, 'ok');
  });

  it('M1: signup always creates fan role, login works, admin-only simulate enforced', async () => {
    // Attempt privilege escalation on signup
    const s1 = await request(server)
      .post('/api/auth/signup')
      .send({ name: 'Fan One', email: 'fan1@test.com', password: 'password123', role: 'admin' })
      .expect(201);
    assert.ok(s1.body.token);
    assert.equal(s1.body.user.role, 'fan');
    fanToken = s1.body.token;

    const s2 = await request(server)
      .post('/api/auth/signup')
      .send({ name: 'Fan Two', email: 'fan2@test.com', password: 'password123' })
      .expect(201);
    fan2Token = s2.body.token;

    // Fan cannot simulate
    await request(server)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ action: 'step' })
      .expect(403);

    // Unauthenticated cannot simulate
    await request(server)
      .post('/api/matches/demo/simulate')
      .send({ action: 'step' })
      .expect(401);

    // Seeded admin logs in and CAN simulate
    const adminLogin = await request(server)
      .post('/api/auth/login')
      .send({ email: config.adminEmail, password: config.adminPassword })
      .expect(200);
    assert.equal(adminLogin.body.user.role, 'admin');
    adminToken = adminLogin.body.token;
  });

  it('M4: predictions lock on over start, forbid duplicates, score 10/3/0, and update leaderboard', async () => {
    // Before over 1 starts, fan1 predicts 6-10 and fan2 predicts 0-5
    await request(server)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' })
      .expect(201);

    // Duplicate prediction rejected
    await request(server)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '0-5' })
      .expect(409);

    await request(server)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 1, bucket: '11+' })
      .expect(201);

    // Bowl ball 1 of over 1 (four = 4 runs) -> locks over 1
    await request(server)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', outcome: 'four', skipAI: true })
      .expect(201);

    // Now predicting over 1 MUST fail (locked!)
    await request(server)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' })
      .expect(409);

    // Bowl 5 more legal balls (1 + 1 + 0 + 0 + 0 = 2 runs -> total over = 6 runs -> bucket '6-10')
    const rest = ['one', 'one', 'dot', 'dot', 'dot'];
    for (const outcome of rest) {
      await request(server)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'step', outcome, skipAI: true })
        .expect(201);
    }

    // fan1 picked 6-10 (EXACT = 10 pts), fan2 picked 11+ (ADJACENT = 3 pts)
    const lb = await request(server).get('/api/matches/demo/leaderboard').expect(200);
    assert.equal(lb.body.leaderboard.length, 2);
    assert.equal(lb.body.leaderboard[0].userName, 'Fan One');
    assert.equal(lb.body.leaderboard[0].points, 10);
    assert.equal(lb.body.leaderboard[1].userName, 'Fan Two');
    assert.equal(lb.body.leaderboard[1].points, 3);
  });

  it('M2 & M3: GET balls?since=<seq> and WS replay deliver exact missed balls in ascending order', async () => {
    const restBalls = await request(server).get('/api/matches/demo/balls?since=2').expect(200);
    assert.deepEqual(
      restBalls.body.balls.map((b) => b.seq),
      [3, 4, 5, 6]
    );

    const { ws, received } = await openWs('/ws?matchId=demo&since=2');
    try {
      await waitFor(() => received.filter((m) => m.type === 'ball').length === 4);
      const seqs = received.filter((m) => m.type === 'ball').map((m) => m.seq);
      assert.deepEqual(seqs, [3, 4, 5, 6]);
    } finally {
      ws.close();
    }
  });

  it('M3 Evaluation: 50 concurrent WS clients receive live ball within 1s', async () => {
    const clients = await Promise.all(
      Array.from({ length: 50 }, () => openWs('/ws?matchId=demo&since=6'))
    );

    try {
      const start = Date.now();
      await request(server)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'step', outcome: 'six', skipAI: true })
        .expect(201);

      await waitFor(
        () => clients.every((c) => c.received.some((m) => m.type === 'ball' && m.seq === 7)),
        1500
      );
      const elapsedMs = Date.now() - start;
      assert.ok(elapsedMs < 1000, `Expected fan-out < 1000ms, got ${elapsedMs}ms`);
    } finally {
      for (const c of clients) c.ws.close();
    }
  });

  it('M5: chat enforces rate limit (5/10s -> 429) and AI moderation (abuse -> 422)', async () => {
    // Abusive message -> 422
    const abused = await request(server)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'you are an idiot moron go die' })
      .expect(422);
    assert.equal(abused.body.code, 'MODERATION_BLOCKED');

    // Note: the blocked message also consumed 1 rate-limit slot (1/5).
    // Send 4 clean messages to fill slots 2..5
    for (let i = 0; i < 4; i += 1) {
      await request(server)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fan2Token}`)
        .send({ text: `Great shot number ${i + 1}!` })
        .expect(201);
    }
    await request(server)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ text: 'Fifth clean cheer!' })
      .expect(201);

    // 6th message within 10s -> 429
    await request(server)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ text: 'Sixth message should hit rate limit' })
      .expect(429);
  });

  it('M6b: Ask the match returns exact stored stats and refuses unanswerable questions', async () => {
    const res1 = await request(server)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is the top scorer?' })
      .expect(200);
    assert.ok(typeof res1.body.answer === 'string');
    assert.match(res1.body.answer, /top scorer/i);
    assert.equal(res1.body.refused, false);

    const res2 = await request(server)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the weather forecast tomorrow?' })
      .expect(200);
    assert.equal(res2.body.refused, true);
    assert.match(res2.body.answer, /don't have enough data/i);
  });

  it('Additional endpoints: /auth/me, /matches, /matches/:id, /predictions/me, /chat GET, and G2 innings summary', async () => {
    const me = await request(server)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${fanToken}`)
      .expect(200);
    assert.equal(me.body.user.role, 'fan');

    const matchesRes = await request(server).get('/api/matches').expect(200);
    assert.ok(Array.isArray(matchesRes.body.matches));
    assert.ok(matchesRes.body.matches.some((m) => m.matchId === 'demo'));

    const matchRes = await request(server).get('/api/matches/demo').expect(200);
    assert.equal(matchRes.body.matchId, 'demo');
    assert.ok(matchRes.body.scorecard);

    const myPreds = await request(server)
      .get('/api/matches/demo/predictions/me')
      .set('Authorization', `Bearer ${fanToken}`)
      .expect(200);
    assert.ok(myPreds.body.predictions.length >= 1);

    const chatHist = await request(server).get('/api/matches/demo/chat').expect(200);
    assert.ok(chatHist.body.messages.length >= 1);

    // Complete remaining legal balls of innings 1 (demo = 5 overs = 30 legal balls; currently at 7)
    for (let i = 0; i < 23; i += 1) {
      await request(server)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'step', outcome: 'one', skipAI: true })
        .expect(201);
    }

    let hasSummary = false;
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      const m = await request(server).get('/api/matches/demo').expect(200);
      if ((m.body.inningsSummaries || []).some((s) => s.innings === 1 && s.highlights?.length === 3)) {
        hasSummary = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(hasSummary, 'Expected innings 1 AI summary with 3 highlights');
  });
});
