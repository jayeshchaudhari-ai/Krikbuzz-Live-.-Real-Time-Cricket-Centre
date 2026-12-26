import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { Prediction } from '../models/Prediction.js';
import { computeScorecard, scorePrediction, formatOvers } from './scorecard.js';
import { pubsub } from './pubsub.js';
import { formatBallMessage } from './wsHub.js';
import { generateCommentary, generateInningsSummary } from './gemini.js';
import { notifyWicket } from './push.js';
import { config } from '../config.js';

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'run out', 'stumped'];

// Weighted realistic T20 outcome distribution
const OUTCOMES = [
  { kind: 'dot', weight: 28 },
  { kind: 'one', weight: 26 },
  { kind: 'two', weight: 10 },
  { kind: 'three', weight: 2 },
  { kind: 'four', weight: 14 },
  { kind: 'six', weight: 7 },
  { kind: 'wicket', weight: 6 },
  { kind: 'wide', weight: 4 },
  { kind: 'noball', weight: 2 },
  { kind: 'legbye', weight: 1 },
];

const TOTAL_WEIGHT = OUTCOMES.reduce((s, o) => s + o.weight, 0);

function pickOutcome(override = null) {
  if (override) return override;
  let r = Math.random() * TOTAL_WEIGHT;
  for (const item of OUTCOMES) {
    r -= item.weight;
    if (r <= 0) return item.kind;
  }
  return 'dot';
}

function getTeamsForInnings(match, innings) {
  const firstIsA = match.battingFirst !== 'B';
  if (innings === 1) {
    return {
      batting: firstIsA ? match.teamA : match.teamB,
      bowling: firstIsA ? match.teamB : match.teamA,
    };
  }
  return {
    batting: firstIsA ? match.teamB : match.teamA,
    bowling: firstIsA ? match.teamA : match.teamB,
  };
}

/**
 * Reconstructs striker, non-striker, bowler, and current over state purely from persisted balls.
 */
function deriveCreaseState(inningsBalls, battingTeam, bowlingTeam) {
  const batters = battingTeam.batters?.length
    ? battingTeam.batters
    : ['Batter 1', 'Batter 2', 'Batter 3', 'Batter 4', 'Batter 5', 'Batter 6', 'Batter 7', 'Batter 8', 'Batter 9', 'Batter 10', 'Batter 11'];
  const bowlers = bowlingTeam.bowlers?.length
    ? bowlingTeam.bowlers
    : ['Bowler 1', 'Bowler 2', 'Bowler 3', 'Bowler 4'];

  let striker = batters[0];
  let nonStriker = batters[1];
  let nextBatterIdx = 2;
  let legalBalls = 0;

  for (const b of inningsBalls) {
    if (b.batter) striker = b.batter;
    if (b.nonStriker) nonStriker = b.nonStriker;

    if (b.isLegal) {
      legalBalls += 1;
    }

    if (b.isWicket) {
      const incoming = batters[nextBatterIdx] || `Batter ${nextBatterIdx + 1}`;
      nextBatterIdx += 1;
      if (b.dismissedBatter === nonStriker) {
        nonStriker = incoming;
      } else {
        striker = incoming;
      }
    } else if (b.runsOffBat % 2 === 1 || ((b.extraType === 'bye' || b.extraType === 'legbye') && b.extraRuns % 2 === 1)) {
      const tmp = striker;
      striker = nonStriker;
      nonStriker = tmp;
    }

    // End of over swaps strike
    if (b.isLegal && legalBalls % 6 === 0) {
      const tmp = striker;
      striker = nonStriker;
      nonStriker = tmp;
    }
  }

  const completedOvers = Math.floor(legalBalls / 6);
  const currentOver = completedOvers + 1;
  const ballInOver = (legalBalls % 6) + 1;
  const bowler = bowlers[completedOvers % bowlers.length];

  return { striker, nonStriker, bowler, legalBalls, currentOver, ballInOver };
}

function buildDelivery(outcomeKind, state) {
  let isLegal = true;
  let extraType = null;
  let runsOffBat = 0;
  let extraRuns = 0;
  let isWicket = false;
  let wicketType = null;
  let dismissedBatter = null;
  let label = '0';

  switch (outcomeKind) {
    case 'dot':
      label = '0';
      break;
    case 'one':
      runsOffBat = 1;
      label = '1';
      break;
    case 'two':
      runsOffBat = 2;
      label = '2';
      break;
    case 'three':
      runsOffBat = 3;
      label = '3';
      break;
    case 'four':
      runsOffBat = 4;
      label = '4';
      break;
    case 'six':
      runsOffBat = 6;
      label = '6';
      break;
    case 'wicket':
      isWicket = true;
      wicketType = WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)];
      dismissedBatter = state.striker;
      label = 'W';
      break;
    case 'wide':
      isLegal = false;
      extraType = 'wide';
      extraRuns = 1;
      label = 'WD';
      break;
    case 'noball':
      isLegal = false;
      extraType = 'noball';
      extraRuns = 1;
      runsOffBat = Math.random() < 0.35 ? 4 : Math.random() < 0.5 ? 1 : 0;
      label = runsOffBat > 0 ? `NB+${runsOffBat}` : 'NB';
      break;
    case 'legbye':
      extraType = 'legbye';
      extraRuns = 1;
      label = '1LB';
      break;
    default:
      label = '0';
  }

  return {
    isLegal,
    extraType,
    runsOffBat,
    extraRuns,
    totalRuns: runsOffBat + extraRuns,
    isWicket,
    wicketType,
    dismissedBatter,
    label,
  };
}

export async function getLeaderboardData(matchId, cycle = null) {
  const matchFilter = { matchId };
  if (cycle !== null) matchFilter.cycle = cycle;

  const rows = await Prediction.aggregate([
    { $match: { ...matchFilter, status: 'scored' } },
    {
      $group: {
        _id: '$userId',
        userName: { $last: '$userName' },
        points: { $sum: '$points' },
        exactHits: {
          $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] },
        },
        nearHits: {
          $sum: { $cond: [{ $eq: ['$points', 3] }, 1, 0] },
        },
        predictions: { $sum: 1 },
      },
    },
    { $sort: { points: -1, exactHits: -1, userName: 1 } },
    { $limit: 50 },
  ]);

  return rows.map((r, idx) => ({
    rank: idx + 1,
    userId: r._id.toString(),
    userName: r.userName,
    points: r.points,
    exactHits: r.exactHits,
    nearHits: r.nearHits,
    predictions: r.predictions,
  }));
}

async function scoreCompletedOver(matchId, cycle, innings, over, overRuns) {
  const pending = await Prediction.find({
    matchId,
    cycle,
    innings,
    over,
    status: 'pending',
  });

  if (pending.length === 0) return false;

  const now = new Date();
  await Promise.all(
    pending.map((pred) => {
      const { actualBucket, points } = scorePrediction(pred.bucket, overRuns);
      pred.status = 'scored';
      pred.actualRuns = overRuns;
      pred.actualBucket = actualBucket;
      pred.points = points;
      pred.scoredAt = now;
      return pred.save();
    })
  );

  const leaderboard = await getLeaderboardData(matchId);
  await pubsub.publish(matchId, {
    type: 'leaderboard_update',
    matchId,
    cycle,
    innings,
    over,
    actualRuns: overRuns,
    leaderboard,
  });

  return true;
}

const RELEASE_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;

class MatchSimulator {
  constructor() {
    this.timers = new Map();
    this.locks = new Set();
    this.cooldownTicks = new Map();
  }

  async _acquireLock(matchId) {
    if (this.locks.has(matchId)) return null;
    this.locks.add(matchId);

    const redis = pubsub.getRedisClient();
    if (!redis) {
      return { matchId, redis: null, token: null };
    }

    const token = `${config.serverId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const lockKey = `krikbuzz:simlock:${matchId}`;
    try {
      const ok = await redis.set(lockKey, token, 'PX', 10_000, 'NX');
      if (ok !== 'OK') {
        this.locks.delete(matchId);
        return null;
      }
      return { matchId, redis, lockKey, token };
    } catch {
      return { matchId, redis: null, token: null };
    }
  }

  async _releaseLock(handle) {
    if (!handle) return;
    if (handle.redis && handle.lockKey && handle.token) {
      await handle.redis
        .eval(RELEASE_LOCK_LUA, 1, handle.lockKey, handle.token)
        .catch(() => {});
    }
    this.locks.delete(handle.matchId);
  }

  /**
   * Simulates exactly one delivery for matchId (or advances cycle when completed + loopForever).
   * Broadcasts the ball immediately BEFORE running async Gemini commentary so live feed is never blocked.
   */
  async stepBall(matchId, options = {}) {
    const lockHandle = await this._acquireLock(matchId);
    if (!lockHandle) return null;

    try {
      const match = await Match.findOne({ matchId });
      if (!match) return null;

      // Brief pause between completed match cycle and looping back to cycle+1
      if (match.status === 'completed') {
        if (!match.loopForever) return null;

        const remainingCooldown = this.cooldownTicks.get(matchId) ?? 2;
        if (!options.forceReset && remainingCooldown > 0) {
          this.cooldownTicks.set(matchId, remainingCooldown - 1);
          return null;
        }

        this.cooldownTicks.delete(matchId);
        match.cycle += 1;
        match.currentInnings = 1;
        match.target = null;
        match.status = 'live';
        await match.save();

        await pubsub.publish(matchId, {
          type: 'match_cycle',
          matchId,
          cycle: match.cycle,
          message: `New match cycle #${match.cycle} started!`,
        });
      }

      const cycle = match.cycle || 1;
      const innings = match.currentInnings || 1;
      const cycleBalls = await Ball.find({ matchId, cycle }).sort({ seq: 1 }).lean();
      const inningsBalls = cycleBalls.filter((b) => b.innings === innings);

      const { batting, bowling } = getTeamsForInnings(match, innings);
      const state = deriveCreaseState(inningsBalls, batting, bowling);
      const outcomeKind = pickOutcome(options.outcome || null);
      const delivery = buildDelivery(outcomeKind, state);

      // Atomically reserve strictly increasing seq for this match
      const updatedMatch = await Match.findOneAndUpdate(
        { matchId },
        { $inc: { lastSeq: 1 } },
        { new: true }
      );
      const seq = updatedMatch.lastSeq;

      const legalBallsAfter = state.legalBalls + (delivery.isLegal ? 1 : 0);
      const overDisplay = delivery.isLegal
        ? formatOvers(legalBallsAfter)
        : `${Math.floor(state.legalBalls / 6)}.${(state.legalBalls % 6) + 1}`;

      const rawBall = {
        matchId,
        seq,
        cycle,
        innings,
        over: state.currentOver,
        ballInOver: state.ballInOver,
        overDisplay,
        ...delivery,
        batter: state.striker,
        nonStriker: state.nonStriker,
        bowler: state.bowler,
        commentary: null,
        commentarySource: null,
        timestamp: new Date(),
      };

      // Compute deterministic scoreboard snapshot including this new ball
      const provisionalScorecard = computeScorecard([...cycleBalls, rawBall], updatedMatch);
      rawBall.scoreboard = {
        runs: provisionalScorecard.runs,
        wickets: provisionalScorecard.wickets,
        overs: provisionalScorecard.overs,
        legalBalls: provisionalScorecard.legalBalls,
        runRate: provisionalScorecard.runRate,
        innings: provisionalScorecard.currentInnings,
        currentInnings: provisionalScorecard.currentInnings,
        battingTeam: provisionalScorecard.battingTeam,
        battingTeamCode: provisionalScorecard.battingTeamCode,
        bowlingTeam: provisionalScorecard.bowlingTeam,
        bowlingTeamCode: provisionalScorecard.bowlingTeamCode,
        target: provisionalScorecard.target,
        runsNeeded: provisionalScorecard.runsNeeded,
        ballsRemaining: provisionalScorecard.ballsRemaining,
        requiredRunRate: provisionalScorecard.requiredRunRate,
        result: provisionalScorecard.result,
        nextPredictOver: provisionalScorecard.nextPredictOver,
        cycle,
      };

      const savedBall = await Ball.create(rawBall);

      // Publish IMMEDIATELY (<10ms) — AI commentary NEVER blocks the live feed!
      await pubsub.publish(matchId, formatBallMessage(savedBall.toObject()));

      // Check if an over just completed -> score pending predictions
      const overCompleted = delivery.isLegal && legalBallsAfter % 6 === 0;
      if (overCompleted) {
        const overSummary = provisionalScorecard.currentInningsData.overSummaries.find(
          (o) => o.over === state.currentOver
        );
        if (overSummary) {
          await scoreCompletedOver(matchId, cycle, innings, state.currentOver, overSummary.runs);
        }
      }

      // Check innings / match completion
      const maxLegalBalls = (updatedMatch.oversPerInnings || 5) * 6;
      const inningsFinished =
        provisionalScorecard.wickets >= 10 ||
        provisionalScorecard.legalBalls >= maxLegalBalls ||
        (innings === 2 &&
          updatedMatch.target !== null &&
          provisionalScorecard.runs >= updatedMatch.target);

      if (inningsFinished) {
        // Score any final incomplete over predictions (e.g. chase finished mid-over or all out)
        if (!overCompleted) {
          const finalOver = provisionalScorecard.currentInningsData.overSummaries.find(
            (o) => o.over === state.currentOver
          );
          if (finalOver) {
            await scoreCompletedOver(matchId, cycle, innings, state.currentOver, finalOver.runs);
          }
        }

        const finishedInningsData = provisionalScorecard.currentInningsData;
        if (innings === 1) {
          updatedMatch.currentInnings = 2;
          updatedMatch.target = finishedInningsData.runs + 1;
          await updatedMatch.save();
        } else {
          updatedMatch.status = 'completed';
          await updatedMatch.save();
          this.cooldownTicks.set(matchId, 2);
        }

        // G2: Async AI innings summary with 3 highlights
        this._generateInningsSummaryAsync(
          matchId,
          updatedMatch.title,
          cycle,
          finishedInningsData
        );
      }

      // M6a: Async non-blocking AI commentary
      if (!options.skipAI) {
        this._generateCommentaryAsync(savedBall, rawBall.scoreboard);
      }

      // Bonus: Web Push notification on wickets
      if (delivery.isWicket) {
        notifyWicket(matchId, savedBall, rawBall.scoreboard).catch(() => {});
      }

      return savedBall;
    } finally {
      await this._releaseLock(lockHandle);
    }
  }

  _generateCommentaryAsync(savedBall, scoreboard) {
    generateCommentary(savedBall, scoreboard)
      .then(async ({ commentary, source }) => {
        await Ball.updateOne(
          { _id: savedBall._id },
          { $set: { commentary, commentarySource: source } }
        );
        await pubsub.publish(savedBall.matchId, {
          type: 'commentary',
          matchId: savedBall.matchId,
          seq: savedBall.seq,
          commentary,
          source,
        });
      })
      .catch((err) => {
        console.warn('[simulator] Async commentary error:', err.message);
      });
  }

  _generateInningsSummaryAsync(matchId, matchTitle, cycle, inningsData) {
    generateInningsSummary(inningsData, matchTitle)
      .then(async ({ highlights, source }) => {
        const summaryDoc = {
          cycle,
          innings: inningsData.innings,
          battingTeam: inningsData.battingTeam,
          runs: inningsData.runs,
          wickets: inningsData.wickets,
          overs: inningsData.overs,
          runRate: inningsData.runRate,
          highlights,
          source,
          generatedAt: new Date(),
        };

        await Match.updateOne(
          { matchId },
          {
            $push: {
              inningsSummaries: {
                $each: [summaryDoc],
                $slice: -10,
              },
            },
          }
        );

        await pubsub.publish(matchId, {
          type: 'innings_summary',
          matchId,
          ...summaryDoc,
        });
      })
      .catch((err) => {
        console.warn('[simulator] Async innings summary error:', err.message);
      });
  }

  start(matchId = 'demo', intervalMs = config.simulatorIntervalMs) {
    if (this.timers.has(matchId)) return true;

    const timer = setInterval(() => {
      this.stepBall(matchId).catch((err) => {
        console.warn(`[simulator:${matchId}] Tick failed:`, err.message);
      });
    }, intervalMs);
    timer.unref();
    this.timers.set(matchId, timer);

    Match.updateOne({ matchId }, { $set: { simulatorRunning: true } }).catch(() => {});
    console.log(`[simulator] Started "${matchId}" (${intervalMs}ms interval)`);
    return true;
  }

  stop(matchId = 'demo') {
    const timer = this.timers.get(matchId);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(matchId);
    }
    Match.updateOne({ matchId }, { $set: { simulatorRunning: false } }).catch(() => {});
    return true;
  }

  isRunning(matchId) {
    return this.timers.has(matchId);
  }

  stopAll() {
    for (const timer of this.timers.values()) clearInterval(timer);
    this.timers.clear();
  }
}

export const simulator = new MatchSimulator();
export { scoreCompletedOver };
