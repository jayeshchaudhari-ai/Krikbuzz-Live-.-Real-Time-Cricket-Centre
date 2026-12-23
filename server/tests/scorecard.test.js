import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatOvers,
  computeRunRate,
  getBucket,
  scorePrediction,
  computeScorecard,
  buildMatchFactPack,
} from '../src/services/scorecard.js';
import {
  areNumbersGrounded,
  fallbackAnswerQuestion,
  fallbackCommentary,
} from '../src/services/gemini.js';

describe('scorecard math & prediction scoring', () => {
  it('formats legal balls into cricket overs accurately', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(1), '0.1');
    assert.equal(formatOvers(5), '0.5');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(13), '2.1');
  });

  it('computes run rate safely including zero legal balls', () => {
    assert.equal(computeRunRate(10, 0), 0);
    assert.equal(computeRunRate(12, 6), 12);
    assert.equal(computeRunRate(10, 4), 15);
  });

  it('maps runs to buckets and scores exact=10, adjacent=3, opposite=0', () => {
    assert.equal(getBucket(0), '0-5');
    assert.equal(getBucket(5), '0-5');
    assert.equal(getBucket(6), '6-10');
    assert.equal(getBucket(10), '6-10');
    assert.equal(getBucket(11), '11+');

    assert.deepEqual(scorePrediction('0-5', 4), { actualBucket: '0-5', points: 10 });
    assert.deepEqual(scorePrediction('6-10', 4), { actualBucket: '0-5', points: 3 });
    assert.deepEqual(scorePrediction('11+', 4), { actualBucket: '0-5', points: 0 });
    assert.deepEqual(scorePrediction('6-10', 14), { actualBucket: '11+', points: 3 });
    assert.deepEqual(scorePrediction('0-5', 14), { actualBucket: '11+', points: 0 });
  });

  it('excludes wides & no-balls from legal ball count and computes exact batting/bowling stats', () => {
    const match = {
      matchId: 'demo',
      title: 'Test Match',
      oversPerInnings: 5,
      battingFirst: 'A',
      teamA: { code: 'IND', name: 'India' },
      teamB: { code: 'AUS', name: 'Australia' },
    };

    const balls = [
      { seq: 1, cycle: 1, innings: 1, over: 1, overDisplay: '0.1', isLegal: true, extraType: null, runsOffBat: 4, extraRuns: 0, totalRuns: 4, isWicket: false, batter: 'Rohit', bowler: 'Starc', label: '4' },
      { seq: 2, cycle: 1, innings: 1, over: 1, overDisplay: '0.2', isLegal: false, extraType: 'wide', runsOffBat: 0, extraRuns: 1, totalRuns: 1, isWicket: false, batter: 'Rohit', bowler: 'Starc', label: 'WD' },
      { seq: 3, cycle: 1, innings: 1, over: 1, overDisplay: '0.2', isLegal: false, extraType: 'noball', runsOffBat: 1, extraRuns: 1, totalRuns: 2, isWicket: false, batter: 'Rohit', bowler: 'Starc', label: 'NB+1' },
      { seq: 4, cycle: 1, innings: 1, over: 1, overDisplay: '0.2', isLegal: true, extraType: null, runsOffBat: 6, extraRuns: 0, totalRuns: 6, isWicket: false, batter: 'Kohli', bowler: 'Starc', label: '6' },
      { seq: 5, cycle: 1, innings: 1, over: 1, overDisplay: '0.3', isLegal: true, extraType: null, runsOffBat: 0, extraRuns: 0, totalRuns: 0, isWicket: true, wicketType: 'bowled', dismissedBatter: 'Kohli', batter: 'Kohli', bowler: 'Starc', label: 'W' },
    ];

    const sc = computeScorecard(balls, match);
    assert.equal(sc.runs, 13);
    assert.equal(sc.wickets, 1);
    assert.equal(sc.legalBalls, 3);
    assert.equal(sc.overs, '0.3');
    assert.equal(sc.runRate, 26);
    assert.equal(sc.extras.wides, 1);
    assert.equal(sc.extras.noballs, 1);
    assert.equal(sc.topScorer.name, 'Kohli');
    assert.equal(sc.topScorer.runs, 6);
    assert.equal(sc.topBowler.name, 'Starc');
    assert.equal(sc.topBowler.wickets, 1);
  });

  it('guards AI answers against ungrounded numbers and refuses out-of-scope queries', () => {
    const factPack = buildMatchFactPack({
      title: 'IND vs AUS',
      oversPerInnings: 5,
      currentInnings: 1,
      battingTeam: 'India',
      bowlingTeam: 'Australia',
      runs: 18,
      wickets: 1,
      overs: '1.0',
      runRate: 18,
      extras: { wides: 1, noballs: 0, byes: 0, legbyes: 0, total: 1 },
      target: null,
      runsNeeded: null,
      ballsRemaining: 24,
      requiredRunRate: null,
      result: null,
      topScorer: { name: 'Rohit Sharma', team: 'India', runs: 12, balls: 4, fours: 1, sixes: 1, strikeRate: 300, out: false },
      topBowler: { name: 'Pat Cummins', team: 'Australia', wickets: 1, runsConceded: 18, overs: '1.0', economy: 18 },
      inningsList: [],
      currentInningsData: { overSummaries: [] },
    });

    assert.equal(areNumbersGrounded('Rohit Sharma has 12 runs off 4 balls.', factPack), true);
    assert.equal(areNumbersGrounded('Rohit Sharma has 97 runs off 40 balls.', factPack), false);

    const topQ = fallbackAnswerQuestion('Who is the top scorer?', factPack);
    assert.match(topQ.answer, /Rohit Sharma/);
    assert.match(topQ.answer, /12/);
    assert.equal(topQ.refused, false);

    const weatherQ = fallbackAnswerQuestion('What is the weather forecast tomorrow?', factPack);
    assert.equal(weatherQ.refused, true);
    assert.match(weatherQ.answer, /don't have enough data/i);

    const comm = fallbackCommentary({
      batter: 'Kohli',
      bowler: 'Starc',
      overDisplay: '1.2',
      runsOffBat: 6,
      totalRuns: 6,
      extraType: null,
      isWicket: false,
    });
    assert.match(comm, /SIX/);
    assert.match(comm, /Kohli/);
  });
});
