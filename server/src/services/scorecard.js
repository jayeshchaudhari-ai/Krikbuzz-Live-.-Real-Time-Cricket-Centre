export const BUCKETS = ['0-5', '6-10', '11+'];

/**
 * Maps total runs in an over to its prediction bucket.
 */
export function getBucket(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/**
 * Scores a prediction:
 *   - 10 points for exact bucket match
 *   - 3 points for adjacent bucket (0-5 <-> 6-10 <-> 11+)
 *   - 0 points otherwise
 */
export function scorePrediction(predictedBucket, actualRuns) {
  const actualBucket = getBucket(actualRuns);
  const predIdx = BUCKETS.indexOf(predictedBucket);
  const actualIdx = BUCKETS.indexOf(actualBucket);

  if (predIdx === -1) {
    return { actualBucket, points: 0 };
  }

  const diff = Math.abs(predIdx - actualIdx);
  const points = diff === 0 ? 10 : diff === 1 ? 3 : 0;
  return { actualBucket, points };
}

/**
 * Formats legal ball count into standard cricket overs notation (e.g. 5 -> "0.5", 6 -> "1.0").
 */
export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Math.floor(legalBalls || 0));
  const completedOvers = Math.floor(safeBalls / 6);
  const remainingBalls = safeBalls % 6;
  return `${completedOvers}.${remainingBalls}`;
}

/**
 * Computes run rate rounded to 2 decimal places.
 */
export function computeRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

function getTeamForInnings(match, innings) {
  const firstIsA = !match || match.battingFirst !== 'B';
  const teamA = match?.teamA || { code: 'IND', name: 'India' };
  const teamB = match?.teamB || { code: 'AUS', name: 'Australia' };

  if (innings === 1) {
    return {
      battingTeam: firstIsA ? teamA : teamB,
      bowlingTeam: firstIsA ? teamB : teamA,
    };
  }
  return {
    battingTeam: firstIsA ? teamB : teamA,
    bowlingTeam: firstIsA ? teamA : teamB,
  };
}

function computeInningsStats(balls, innings, match) {
  const { battingTeam, bowlingTeam } = getTeamForInnings(match, innings);
  const battersMap = new Map();
  const bowlersMap = new Map();
  const overMap = new Map();
  const fallOfWickets = [];

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  const extras = { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 };

  const ensureBatter = (name) => {
    if (!battersMap.has(name)) {
      battersMap.set(name, {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        out: false,
        dismissal: 'not out',
      });
    }
    return battersMap.get(name);
  };

  const ensureBowler = (name) => {
    if (!bowlersMap.has(name)) {
      bowlersMap.set(name, {
        name,
        legalBalls: 0,
        runsConceded: 0,
        wickets: 0,
        wides: 0,
        noballs: 0,
      });
    }
    return bowlersMap.get(name);
  };

  for (const ball of balls) {
    runs += ball.totalRuns;
    if (ball.isLegal) {
      legalBalls += 1;
    }

    if (ball.extraType === 'wide') {
      extras.wides += ball.extraRuns;
      extras.total += ball.extraRuns;
    } else if (ball.extraType === 'noball') {
      extras.noballs += ball.extraRuns;
      extras.total += ball.extraRuns;
    } else if (ball.extraType === 'bye') {
      extras.byes += ball.extraRuns;
      extras.total += ball.extraRuns;
    } else if (ball.extraType === 'legbye') {
      extras.legbyes += ball.extraRuns;
      extras.total += ball.extraRuns;
    }

    const batter = ensureBatter(ball.batter);
    if (ball.extraType !== 'wide') {
      batter.balls += 1;
    }
    batter.runs += ball.runsOffBat || 0;
    if (ball.runsOffBat === 4) batter.fours += 1;
    if (ball.runsOffBat === 6) batter.sixes += 1;

    const bowler = ensureBowler(ball.bowler);
    if (ball.isLegal) bowler.legalBalls += 1;
    // Byes & leg-byes are not charged against the bowler
    const bowlerRuns =
      ball.extraType === 'bye' || ball.extraType === 'legbye' ? 0 : ball.totalRuns;
    bowler.runsConceded += bowlerRuns;
    if (ball.extraType === 'wide') bowler.wides += 1;
    if (ball.extraType === 'noball') bowler.noballs += 1;

    if (ball.isWicket) {
      wickets += 1;
      const outBatterName = ball.dismissedBatter || ball.batter;
      const outBatter = ensureBatter(outBatterName);
      outBatter.out = true;
      outBatter.dismissal =
        ball.wicketType === 'run out'
          ? 'run out'
          : `${ball.wicketType || 'out'} b ${ball.bowler}`;

      if (ball.wicketType !== 'run out') {
        bowler.wickets += 1;
      }

      fallOfWickets.push({
        wicketNumber: wickets,
        score: runs,
        over: formatOvers(legalBalls),
        batter: outBatterName,
        bowler: ball.bowler,
      });
    }

    const overNum = ball.over;
    if (!overMap.has(overNum)) {
      overMap.set(overNum, {
        over: overNum,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        balls: [],
      });
    }
    const overRec = overMap.get(overNum);
    overRec.runs += ball.totalRuns;
    if (ball.isWicket) overRec.wickets += 1;
    if (ball.isLegal) overRec.legalBalls += 1;
    overRec.balls.push({
      seq: ball.seq,
      label: ball.label,
      totalRuns: ball.totalRuns,
      isWicket: ball.isWicket,
      isLegal: ball.isLegal,
      extraType: ball.extraType,
    });
  }

  const batting = Array.from(battersMap.values()).map((b) => ({
    ...b,
    strikeRate: b.balls > 0 ? Number(((b.runs * 100) / b.balls).toFixed(1)) : 0,
  }));

  const bowling = Array.from(bowlersMap.values()).map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    economy: computeRunRate(bw.runsConceded, bw.legalBalls),
  }));

  const overSummaries = Array.from(overMap.values())
    .sort((a, b) => a.over - b.over)
    .map((o) => ({
      ...o,
      completed: o.legalBalls >= 6,
      bucket: getBucket(o.runs),
    }));

  const overs = formatOvers(legalBalls);
  const runRate = computeRunRate(runs, legalBalls);
  const completedOvers = Math.floor(legalBalls / 6);
  const lastBall = balls.length > 0 ? balls[balls.length - 1] : null;

  return {
    innings,
    battingTeam: battingTeam.name,
    battingTeamCode: battingTeam.code,
    battingTeamColor: battingTeam.color,
    bowlingTeam: bowlingTeam.name,
    bowlingTeamCode: bowlingTeam.code,
    runs,
    wickets,
    legalBalls,
    overs,
    completedOvers,
    runRate,
    extras,
    batting,
    bowling,
    fallOfWickets,
    overSummaries,
    lastBall: lastBall
      ? {
          seq: lastBall.seq,
          over: lastBall.over,
          overDisplay: lastBall.overDisplay,
          label: lastBall.label,
          batter: lastBall.batter,
          nonStriker: lastBall.nonStriker,
          bowler: lastBall.bowler,
          commentary: lastBall.commentary,
        }
      : null,
  };
}

/**
 * Pure deterministic scorecard reducer built solely from persisted ball documents.
 */
export function computeScorecard(allBalls, match = null) {
  const maxCycle =
    match?.cycle ||
    allBalls.reduce((max, b) => Math.max(max, b.cycle || 1), 1);

  const cycleBalls = allBalls
    .filter((b) => (b.cycle || 1) === maxCycle)
    .sort((a, b) => a.seq - b.seq);

  const oversPerInnings = match?.oversPerInnings || 5;
  const maxLegalBalls = oversPerInnings * 6;

  const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
  const inn2Balls = cycleBalls.filter((b) => b.innings === 2);

  const inn1 = computeInningsStats(inn1Balls, 1, match);
  const inn2 = computeInningsStats(inn2Balls, 2, match);

  const hasInn2 = inn2Balls.length > 0;
  const inn1Complete = inn1.wickets >= 10 || inn1.legalBalls >= maxLegalBalls;
  const target = inn1Complete || hasInn2 ? inn1.runs + 1 : null;

  let currentInnings = match?.currentInnings || (hasInn2 || inn1Complete ? 2 : 1);
  if (!hasInn2 && !inn1Complete) currentInnings = 1;
  if (hasInn2) currentInnings = 2;

  const active = currentInnings === 2 ? inn2 : inn1;
  const inningsList = hasInn2 || inn1Complete ? [inn1, inn2] : [inn1];

  const remainingBalls = Math.max(0, maxLegalBalls - inn2.legalBalls);
  const runsNeeded = target !== null ? Math.max(0, target - inn2.runs) : null;
  const requiredRunRate =
    currentInnings === 2 && target !== null && remainingBalls > 0 && runsNeeded > 0
      ? Number(((runsNeeded * 6) / remainingBalls).toFixed(2))
      : null;

  let result = null;
  if (target !== null) {
    if (inn2.runs >= target) {
      result = `${inn2.battingTeam} won by ${10 - inn2.wickets} wicket${10 - inn2.wickets === 1 ? '' : 's'}`;
    } else if (inn2.wickets >= 10 || inn2.legalBalls >= maxLegalBalls) {
      if (inn2.runs === inn1.runs) {
        result = 'Match tied';
      } else {
        const margin = inn1.runs - inn2.runs;
        result = `${inn1.battingTeam} won by ${margin} run${margin === 1 ? '' : 's'}`;
      }
    }
  }

  // Combine batting/bowling across match for overall top performers
  const allBatters = inningsList
    .flatMap((inn) => inn.batting.map((b) => ({ ...b, team: inn.battingTeam, innings: inn.innings })))
    .sort((a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate);

  const allBowlers = inningsList
    .flatMap((inn) => inn.bowling.map((bw) => ({ ...bw, team: inn.bowlingTeam, innings: inn.innings })))
    .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);

  // Track which overs have already started (for prediction lock checks)
  const startedOvers = [];
  for (const b of cycleBalls) {
    const key = `${b.innings}:${b.over}`;
    if (!startedOvers.includes(key)) startedOvers.push(key);
  }

  // Next open over to predict in current innings
  const activeOverCount = Math.floor(active.legalBalls / 6);
  const activeHasCurrentOverBall = active.overSummaries.some(
    (o) => o.over === activeOverCount + 1 && o.balls.length > 0
  );
  const nextPredictOver = activeHasCurrentOverBall
    ? activeOverCount + 2
    : activeOverCount + 1;

  return {
    matchId: match?.matchId || cycleBalls[0]?.matchId || 'demo',
    title: match?.title || 'Live Match',
    cycle: maxCycle,
    oversPerInnings,
    currentInnings,
    battingTeam: active.battingTeam,
    battingTeamCode: active.battingTeamCode,
    bowlingTeam: active.bowlingTeam,
    bowlingTeamCode: active.bowlingTeamCode,
    runs: active.runs,
    wickets: active.wickets,
    legalBalls: active.legalBalls,
    overs: active.overs,
    runRate: active.runRate,
    extras: active.extras,
    target,
    runsNeeded,
    ballsRemaining: currentInnings === 2 ? remainingBalls : Math.max(0, maxLegalBalls - inn1.legalBalls),
    requiredRunRate,
    result,
    lastSeq: allBalls.reduce((max, b) => Math.max(max, b.seq || 0), 0),
    ballCount: cycleBalls.length,
    startedOvers,
    nextPredictOver:
      nextPredictOver <= oversPerInnings ? nextPredictOver : null,
    topScorer: allBatters[0] || null,
    topBowler: allBowlers[0] || null,
    inningsList,
    currentInningsData: active,
  };
}

/**
 * Compact deterministic JSON fact pack fed to Gemini for zero-hallucination Q&A.
 */
export function buildMatchFactPack(scorecard, match = null) {
  const recentOvers = (scorecard.currentInningsData?.overSummaries || []).slice(-3).map((o) => ({
    over: o.over,
    runs: o.runs,
    wickets: o.wickets,
    completed: o.completed,
    bucket: o.bucket,
    events: o.balls.map((b) => b.label),
  }));

  return {
    matchTitle: scorecard.title,
    venue: match?.venue || 'Unknown venue',
    status: scorecard.result ? 'completed' : match?.status || 'live',
    oversPerInnings: scorecard.oversPerInnings,
    currentInnings: scorecard.currentInnings,
    currentScore: {
      battingTeam: scorecard.battingTeam,
      bowlingTeam: scorecard.bowlingTeam,
      runs: scorecard.runs,
      wickets: scorecard.wickets,
      overs: scorecard.overs,
      runRate: scorecard.runRate,
      extras: scorecard.extras,
    },
    target: scorecard.target,
    runsNeeded: scorecard.runsNeeded,
    ballsRemaining: scorecard.ballsRemaining,
    requiredRunRate: scorecard.requiredRunRate,
    result: scorecard.result,
    topScorer: scorecard.topScorer
      ? {
          name: scorecard.topScorer.name,
          team: scorecard.topScorer.team,
          runs: scorecard.topScorer.runs,
          balls: scorecard.topScorer.balls,
          fours: scorecard.topScorer.fours,
          sixes: scorecard.topScorer.sixes,
          strikeRate: scorecard.topScorer.strikeRate,
          out: scorecard.topScorer.out,
        }
      : null,
    topBowler: scorecard.topBowler
      ? {
          name: scorecard.topBowler.name,
          team: scorecard.topBowler.team,
          wickets: scorecard.topBowler.wickets,
          runsConceded: scorecard.topBowler.runsConceded,
          overs: scorecard.topBowler.overs,
          economy: scorecard.topBowler.economy,
        }
      : null,
    inningsSummaries: scorecard.inningsList.map((inn) => ({
      innings: inn.innings,
      battingTeam: inn.battingTeam,
      bowlingTeam: inn.bowlingTeam,
      runs: inn.runs,
      wickets: inn.wickets,
      overs: inn.overs,
      runRate: inn.runRate,
      extras: inn.extras,
      topBatters: [...inn.batting]
        .sort((a, b) => b.runs - a.runs)
        .slice(0, 5)
        .map((b) => ({
          name: b.name,
          runs: b.runs,
          balls: b.balls,
          fours: b.fours,
          sixes: b.sixes,
          strikeRate: b.strikeRate,
          dismissal: b.dismissal,
        })),
      topBowlers: [...inn.bowling]
        .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)
        .slice(0, 5)
        .map((bw) => ({
          name: bw.name,
          overs: bw.overs,
          runsConceded: bw.runsConceded,
          wickets: bw.wickets,
          economy: bw.economy,
        })),
      fallOfWickets: inn.fallOfWickets,
    })),
    recentOvers,
  };
}
