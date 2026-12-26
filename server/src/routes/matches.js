import { Router } from 'express';
import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { Prediction } from '../models/Prediction.js';
import { ChatMessage } from '../models/ChatMessage.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  BUCKETS,
  computeScorecard,
  buildMatchFactPack,
} from '../services/scorecard.js';
import { checkRateLimit } from '../services/rateLimit.js';
import { moderateMessage, answerMatchQuestion } from '../services/gemini.js';
import { pubsub } from '../services/pubsub.js';
import { simulator, getLeaderboardData } from '../services/simulator.js';
import { config } from '../config.js';

const router = Router();

async function loadMatchWithScorecard(matchId) {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) return null;

  const balls = await Ball.find({ matchId, cycle: match.cycle || 1 })
    .sort({ seq: 1 })
    .lean();
  const scorecard = computeScorecard(balls, match);
  return { match, balls, scorecard };
}

// GET /api/matches
router.get('/', async (_req, res, next) => {
  try {
    const matches = await Match.find().sort({ matchId: 1 }).lean();
    const enriched = await Promise.all(
      matches.map(async (match) => {
        const balls = await Ball.find({ matchId: match.matchId, cycle: match.cycle || 1 })
          .sort({ seq: 1 })
          .lean();
        const scorecard = computeScorecard(balls, match);
        return {
          id: match.matchId,
          matchId: match.matchId,
          title: match.title,
          venue: match.venue,
          format: match.format,
          status: match.status,
          cycle: match.cycle,
          oversPerInnings: match.oversPerInnings,
          simulatorRunning: simulator.isRunning(match.matchId) || match.simulatorRunning,
          teamA: { code: match.teamA.code, name: match.teamA.name, color: match.teamA.color },
          teamB: { code: match.teamB.code, name: match.teamB.name, color: match.teamB.color },
          scorecard,
          inningsSummaries: match.inningsSummaries || [],
        };
      })
    );

    return res.json({ matches: enriched });
  } catch (err) {
    return next(err);
  }
});

// GET /api/matches/:id
router.get('/:id', async (req, res, next) => {
  try {
    const data = await loadMatchWithScorecard(req.params.id);
    if (!data) {
      return res.status(404).json({ error: 'Match not found' });
    }
    const { match, scorecard } = data;
    return res.json({
      id: match.matchId,
      matchId: match.matchId,
      title: match.title,
      venue: match.venue,
      format: match.format,
      status: match.status,
      cycle: match.cycle,
      oversPerInnings: match.oversPerInnings,
      simulatorRunning: simulator.isRunning(match.matchId) || match.simulatorRunning,
      teamA: { code: match.teamA.code, name: match.teamA.name, color: match.teamA.color },
      teamB: { code: match.teamB.code, name: match.teamB.name, color: match.teamB.color },
      scorecard,
      inningsSummaries: match.inningsSummaries || [],
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/matches/:id/balls?since=<seq>
router.get('/:id/balls', async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const match = await Match.findOne({ matchId }).lean();
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const rawSince = req.query.since;
    const rawTail = req.query.tail;

    // Fast initial-load tail mode (does not change default ?since=<seq> contract)
    if ((rawSince === undefined || rawSince === '') && rawTail !== undefined && rawTail !== '') {
      const tail = Number(rawTail);
      if (!Number.isInteger(tail) || tail < 1) {
        return res.status(400).json({ error: 'tail must be a positive integer' });
      }
      const latest = await Ball.find({ matchId })
        .sort({ seq: -1 })
        .limit(Math.min(tail, 200))
        .lean();
      const balls = latest.reverse();
      return res.json({
        matchId,
        since: 0,
        lastSeq: match.lastSeq || balls[balls.length - 1]?.seq || 0,
        balls,
      });
    }

    const since = rawSince !== undefined && rawSince !== '' ? Number(rawSince) : 0;
    if (!Number.isFinite(since) || since < 0) {
      return res.status(400).json({ error: 'since must be a non-negative integer' });
    }

    const query = Ball.find({
      matchId,
      seq: { $gt: Math.floor(since) },
    }).sort({ seq: 1 });

    // Optional limit for large replay pagination; omitted by default so contract tests get every ball after seq
    if (req.query.limit !== undefined && req.query.limit !== '') {
      const limit = Number(req.query.limit);
      if (Number.isInteger(limit) && limit > 0) {
        query.limit(Math.min(limit, 500));
      }
    }

    const balls = await query.lean();

    return res.json({
      matchId,
      since: Math.floor(since),
      balls,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/matches/:id/predictions { innings, over, bucket }
router.post('/:id/predictions', requireAuth, async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const match = await Match.findOne({ matchId }).lean();
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const innings = Number(req.body?.innings);
    const over = Number(req.body?.over);
    const bucket = String(req.body?.bucket || '').trim();

    if (![1, 2].includes(innings)) {
      return res.status(400).json({ error: 'innings must be 1 or 2' });
    }
    if (!Number.isInteger(over) || over < 1 || over > match.oversPerInnings) {
      return res.status(400).json({
        error: `over must be an integer between 1 and ${match.oversPerInnings}`,
      });
    }
    if (!BUCKETS.includes(bucket)) {
      return res.status(400).json({
        error: 'bucket must be one of: 0-5, 6-10, 11+',
      });
    }

    const cycle = match.cycle || 1;

    // Lock check: once ANY ball in (cycle, innings, over) exists — or match moved past this innings — reject
    if (match.status === 'completed') {
      return res.status(409).json({ error: 'Match cycle has completed; predictions are locked' });
    }
    if (innings < match.currentInnings) {
      return res.status(409).json({ error: `Innings ${innings} has already ended; predictions are locked` });
    }

    const existingBall = await Ball.exists({ matchId, cycle, innings, over });
    if (existingBall) {
      return res.status(409).json({
        error: `Over ${over} (innings ${innings}) has already started; predictions are locked`,
      });
    }

    const prediction = await Prediction.create({
      matchId,
      cycle,
      innings,
      over,
      userId: req.user._id,
      userName: req.user.name,
      bucket,
      status: 'pending',
    });

    return res.status(201).json({
      prediction: {
        id: prediction._id.toString(),
        matchId: prediction.matchId,
        cycle: prediction.cycle,
        innings: prediction.innings,
        over: prediction.over,
        bucket: prediction.bucket,
        status: prediction.status,
        points: prediction.points,
        createdAt: prediction.createdAt,
      },
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        error: 'You have already submitted a prediction for this over',
      });
    }
    return next(err);
  }
});

// GET /api/matches/:id/predictions/me
router.get('/:id/predictions/me', requireAuth, async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const predictions = await Prediction.find({
      matchId,
      userId: req.user._id,
    })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    return res.json({
      predictions: predictions.map((p) => ({
        id: p._id.toString(),
        matchId: p.matchId,
        cycle: p.cycle,
        innings: p.innings,
        over: p.over,
        bucket: p.bucket,
        status: p.status,
        actualRuns: p.actualRuns,
        actualBucket: p.actualBucket,
        points: p.points,
        scoredAt: p.scoredAt,
        createdAt: p.createdAt,
      })),
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/matches/:id/leaderboard
router.get('/:id/leaderboard', async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const match = await Match.findOne({ matchId }).lean();
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const leaderboard = await getLeaderboardData(matchId);
    return res.json({ matchId, leaderboard });
  } catch (err) {
    return next(err);
  }
});

// GET /api/matches/:id/chat
router.get('/:id/chat', async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const messages = await ChatMessage.find({ matchId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return res.json({
      messages: messages.reverse().map((m) => ({
        id: m._id.toString(),
        matchId: m.matchId,
        userId: m.userId.toString(),
        userName: m.userName,
        userRole: m.userRole,
        text: m.text,
        createdAt: m.createdAt,
      })),
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/matches/:id/chat { text }
router.post('/:id/chat', requireAuth, async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const match = await Match.findOne({ matchId }).lean();
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const text = String(req.body?.text || '').trim();
    if (!text) {
      return res.status(400).json({ error: 'Chat message text is required' });
    }
    if (text.length > 400) {
      return res.status(400).json({ error: 'Message must be 400 characters or fewer' });
    }

    // Rate limit: 5 messages per 10 seconds per user
    const rl = await checkRateLimit(
      `chat:${req.user._id.toString()}`,
      config.rateLimitMax,
      config.rateLimitWindowMs
    );
    if (!rl.allowed) {
      const retrySec = Math.ceil(rl.retryAfterMs / 1000);
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        error: `Rate limit exceeded: max ${config.rateLimitMax} messages per 10 seconds. Try again in ${retrySec}s.`,
        retryAfterMs: rl.retryAfterMs,
      });
    }

    // AI moderation (rule pre-filter + Gemini check) -> HTTP 422
    const mod = await moderateMessage(text);
    if (!mod.allowed) {
      return res.status(422).json({
        error: mod.reason || 'Message rejected by moderation',
        code: 'MODERATION_BLOCKED',
        source: mod.source,
      });
    }

    const saved = await ChatMessage.create({
      matchId,
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      text,
    });

    const payload = {
      id: saved._id.toString(),
      matchId: saved.matchId,
      userId: saved.userId.toString(),
      userName: saved.userName,
      userRole: saved.userRole,
      text: saved.text,
      createdAt: saved.createdAt,
    };

    await pubsub.publish(matchId, { type: 'chat', ...payload });

    return res.status(201).json({ message: payload });
  } catch (err) {
    return next(err);
  }
});

// POST /api/matches/:id/ask { question }
router.post('/:id/ask', async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const question = String(req.body?.question || '').trim();
    if (!question) {
      return res.status(400).json({ error: 'question is required' });
    }
    if (question.length > 300) {
      return res.status(400).json({ error: 'question must be 300 characters or fewer' });
    }

    const rl = await checkRateLimit(`ask:${req.ip || 'anon'}`, 20, 60_000);
    if (!rl.allowed) {
      return res.status(429).json({
        error: 'Too many Ask the Match questions. Please wait a moment and try again.',
      });
    }

    const data = await loadMatchWithScorecard(matchId);
    if (!data) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const factPack = buildMatchFactPack(data.scorecard, data.match);
    const result = await answerMatchQuestion(question, factPack);

    return res.json({
      answer: result.answer,
      grounded: result.grounded,
      refused: result.refused,
      source: result.source,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/matches/:id/simulate — ADMIN ONLY
router.post('/:id/simulate', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const match = await Match.findOne({ matchId });
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const action = String(req.body?.action || 'step').toLowerCase();
    const outcome = req.body?.outcome || null;
    const skipAI = Boolean(req.body?.skipAI);

    if (action === 'start') {
      const intervalMs = Number(req.body?.intervalMs || config.simulatorIntervalMs);
      simulator.start(matchId, Math.max(500, intervalMs));
      return res.json({ status: 'started', matchId, simulatorRunning: true });
    }

    if (action === 'stop') {
      simulator.stop(matchId);
      return res.json({ status: 'stopped', matchId, simulatorRunning: false });
    }

    if (action === 'reset') {
      match.cycle += 1;
      match.currentInnings = 1;
      match.target = null;
      match.status = 'live';
      await match.save();
      await pubsub.publish(matchId, {
        type: 'match_cycle',
        matchId,
        cycle: match.cycle,
        message: `Match reset to cycle #${match.cycle} by admin`,
      });
      return res.json({ status: 'reset', matchId, cycle: match.cycle });
    }

    // Default: simulate one ball immediately
    const ball = await simulator.stepBall(matchId, {
      outcome,
      skipAI,
      forceReset: true,
    });

    if (!ball) {
      return res.status(409).json({ error: 'Simulator busy or match could not advance' });
    }

    return res.status(201).json({ status: 'ball_simulated', ball });
  } catch (err) {
    return next(err);
  }
});

export default router;
