import { config } from '../config.js';

const REFUSAL_MESSAGE =
  "I don't have enough data from this match to answer that.";

// Deterministic abuse/profanity/threat pre-filter so moderation reliably returns HTTP 422
const ABUSE_PATTERNS = [
  /\b(fuck|fucking|fucker|shit|bullshit|bitch|asshole|bastard|dickhead|motherfucker|cunt|whore|slut)\b/i,
  /\b(kill yourself|kys|i will kill you|die you|hope you die|go die)\b/i,
  /\b(idiot|moron|stupid fool|loser|trash player|dumbass|retard|retarded)\b/i,
  /\b(madarchod|behenchod|bhosdike|chutiya|gandu|harami|kamina)\b/i,
  /\b(nigger|faggot|kike|chink)\b/i,
];

function extractNumbers(str) {
  const matches = String(str || '').match(/\d+(?:\.\d+)?/g) || [];
  return matches.map((n) => n);
}

function collectAllowedNumbers(obj, acc = new Set()) {
  if (obj === null || obj === undefined) return acc;
  if (typeof obj === 'number' && Number.isFinite(obj)) {
    acc.add(String(obj));
    acc.add(String(Math.round(obj)));
    if (!Number.isInteger(obj)) {
      acc.add(obj.toFixed(1));
      acc.add(obj.toFixed(2));
    }
    return acc;
  }
  if (typeof obj === 'string') {
    for (const n of extractNumbers(obj)) {
      acc.add(n);
    }
    return acc;
  }
  if (Array.isArray(obj)) {
    for (const item of obj) collectAllowedNumbers(item, acc);
    return acc;
  }
  if (typeof obj === 'object') {
    for (const val of Object.values(obj)) collectAllowedNumbers(val, acc);
  }
  return acc;
}

/**
 * Checks whether numbers quoted in the LLM answer are grounded in the verified factPack.
 */
export function areNumbersGrounded(answer, factPack) {
  const allowed = collectAllowedNumbers(factPack);
  // Allow common small cricket ordinals/constants like 1, 2, 3, 4, 6
  ['1', '2', '3', '4', '6'].forEach((n) => allowed.add(n));

  const mentioned = extractNumbers(answer);
  for (const num of mentioned) {
    if (allowed.has(num)) continue;
    // Allow minor rounding difference (e.g. "7.5" matching "7.50")
    const asFloat = Number(num);
    let closeMatch = false;
    for (const a of allowed) {
      if (Math.abs(Number(a) - asFloat) < 0.01) {
        closeMatch = true;
        break;
      }
    }
    if (!closeMatch) {
      return false;
    }
  }
  return true;
}

let rateLimitedUntil = 0;
let groqRateLimitedUntil = 0;
// Sliding 60s request timestamps to stay safely under free-tier RPM limits
const allGeminiCalls = [];
const commentaryGeminiCalls = [];
const allGroqCalls = [];
const commentaryGroqCalls = [];

function pruneWindow(arr, now = Date.now()) {
  const cutoff = now - 60_000;
  while (arr.length > 0 && arr[0] <= cutoff) {
    arr.shift();
  }
}

function canCallGroq(priority = 'interactive') {
  const now = Date.now();
  if (now < groqRateLimitedUntil) return false;
  pruneWindow(allGroqCalls, now);
  pruneWindow(commentaryGroqCalls, now);

  if (allGroqCalls.length >= Math.max(1, config.groqMaxRpm || 18)) return false;
  if (priority === 'background') {
    if (commentaryGroqCalls.length >= Math.max(1, config.groqCommentaryMaxRpm || 10)) {
      return false;
    }
  }
  return true;
}

function recordGroqCall(priority = 'interactive') {
  const now = Date.now();
  allGroqCalls.push(now);
  if (priority === 'background') {
    commentaryGroqCalls.push(now);
  }
}

function canCallGemini(priority = 'interactive') {
  const now = Date.now();
  if (now < rateLimitedUntil) return false;
  pruneWindow(allGeminiCalls, now);
  pruneWindow(commentaryGeminiCalls, now);

  const maxTotal = Math.max(1, config.geminiMaxRpm || 12);
  if (allGeminiCalls.length >= maxTotal) return false;

  if (priority === 'background') {
    const maxBg = Math.max(1, config.geminiCommentaryMaxRpm || 8);
    if (commentaryGeminiCalls.length >= maxBg) return false;
  }
  return true;
}

function recordGeminiCall(priority = 'interactive') {
  const now = Date.now();
  allGeminiCalls.push(now);
  if (priority === 'background') {
    commentaryGeminiCalls.push(now);
  }
}

function parseRetryDelayMs(errText, retryAfterHeader) {
  const headerSec = Number(retryAfterHeader);
  if (Number.isFinite(headerSec) && headerSec > 0) {
    return Math.min(headerSec * 1000, 300_000);
  }
  const match = String(errText || '').match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  if (match) {
    return Math.min(Math.ceil(Number(match[1]) * 1000), 300_000);
  }
  // Default cooldown when free-tier RPM/RPD limit is hit
  return 60_000;
}

async function callGemini({
  systemInstruction,
  prompt,
  jsonMode = false,
  timeoutMs = 7000,
  maxOutputTokens = 256,
  priority = 'interactive',
}) {
  if (!config.geminiApiKey) return null;
  if (!canCallGemini(priority)) return null;
  recordGeminiCall(priority);

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    config.geminiModel
  )}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const body = {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: jsonMode ? 0.1 : 0.3,
        maxOutputTokens,
        ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    };

    if (systemInstruction) {
      body.systemInstruction = {
        parts: [{ text: systemInstruction }],
      };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      if (res.status === 429) {
        const cooldownMs = parseRetryDelayMs(errText, res.headers.get('retry-after'));
        rateLimitedUntil = Date.now() + cooldownMs;
        console.warn(
          `[gemini] HTTP 429 quota/rate limit reached (${config.geminiModel}). Pausing Gemini calls for ${Math.ceil(
            cooldownMs / 1000
          )}s and using grounded fallbacks.`
        );
      } else {
        console.warn(`[gemini] HTTP ${res.status}: ${errText.slice(0, 400)}`);
      }
      return null;
    }

    const data = await res.json();
    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || '';
    return text || null;
  } catch (err) {
    if (err.name !== 'AbortError') {
      console.warn('[gemini] Request error:', err.message);
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function callGroq({
  systemInstruction,
  prompt,
  jsonMode = false,
  timeoutMs = 7000,
  maxOutputTokens = 256,
  priority = 'interactive',
}) {
  if (!config.groqApiKey) return null;
  if (!canCallGroq(priority)) return null;
  recordGroqCall(priority);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const messages = [];
    if (systemInstruction) {
      messages.push({ role: 'system', content: systemInstruction });
    }
    messages.push({ role: 'user', content: prompt });

    const isGptOss = String(config.groqModel || '').includes('gpt-oss');
    const maxCompletion = isGptOss
      ? Math.max(maxOutputTokens, jsonMode ? 220 : 180)
      : maxOutputTokens;
    const body = {
      model: config.groqModel,
      messages,
      temperature: jsonMode ? 0.1 : 0.3,
      max_completion_tokens: maxCompletion,
      ...(isGptOss ? { reasoning_effort: 'low' } : {}),
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
    };

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.groqApiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      if (res.status === 429) {
        const cooldownMs = Math.max(
          15_000,
          parseRetryDelayMs(errText, res.headers.get('retry-after'))
        );
        groqRateLimitedUntil = Date.now() + cooldownMs;
        console.warn(
          `[groq] HTTP 429 rate limit reached (${config.groqModel}). Pausing Groq calls for ${Math.ceil(
            cooldownMs / 1000
          )}s.`
        );
      } else {
        console.warn(`[groq] HTTP ${res.status}: ${errText.slice(0, 400)}`);
      }
      return null;
    }

    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content?.trim() || '';
    return text || null;
  } catch (err) {
    if (err.name !== 'AbortError') {
      console.warn('[groq] Request error:', err.message);
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function callLLM(options) {
  if (config.geminiApiKey) {
    const text = await callGemini(options);
    if (text) return { text, source: 'gemini' };
  }
  if (config.groqApiKey) {
    const text = await callGroq(options);
    if (text) return { text, source: 'groq' };
  }
  return null;
}

export function fallbackCommentary(ball) {
  const { batter, bowler, overDisplay, runsOffBat, extraType, isWicket, wicketType, totalRuns } = ball;

  if (isWicket) {
    return `${overDisplay}: OUT! ${bowler} strikes as ${ball.dismissedBatter || batter} falls (${wicketType || 'wicket'}).`;
  }
  if (extraType === 'wide') {
    return `${overDisplay}: Wide from ${bowler}, ${totalRuns} extra run${totalRuns === 1 ? '' : 's'} added.`;
  }
  if (extraType === 'noball') {
    return `${overDisplay}: No ball by ${bowler}! ${totalRuns} run${totalRuns === 1 ? '' : 's'} on the board.`;
  }
  if (extraType === 'bye' || extraType === 'legbye') {
    return `${overDisplay}: ${totalRuns} ${extraType === 'legbye' ? 'leg bye' : 'bye'}${totalRuns === 1 ? '' : 's'} sneaked by ${batter}.`;
  }
  if (runsOffBat === 6) {
    return `${overDisplay}: SIX! ${batter} launches ${bowler} cleanly over the ropes!`;
  }
  if (runsOffBat === 4) {
    return `${overDisplay}: FOUR! Crisp stroke by ${batter} off ${bowler} races to the fence.`;
  }
  if (runsOffBat === 0) {
    return `${overDisplay}: Dot ball — tight line from ${bowler}, ${batter} defends safely.`;
  }
  return `${overDisplay}: ${batter} works ${bowler} for ${runsOffBat} run${runsOffBat === 1 ? '' : 's'}.`;
}

/**
 * M6a: Generate a single-line commentary strictly from the ball data.
 * Never throws; falls back cleanly to a deterministic line.
 */
export async function generateCommentary(ball, scoreboard) {
  // Keep external LLM quota reserved for interactive chat/Q&A unless explicitly enabled
  if (!config.aiCommentaryEnabled) {
    return { commentary: fallbackCommentary(ball), source: 'fallback' };
  }

  const ballFact = {
    over: ball.overDisplay,
    batter: ball.batter,
    bowler: ball.bowler,
    runsOffBat: ball.runsOffBat,
    extraType: ball.extraType,
    extraRuns: ball.extraRuns,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedBatter: ball.dismissedBatter,
    scoreAfterBall: scoreboard
      ? `${scoreboard.battingTeamCode} ${scoreboard.runs}/${scoreboard.wickets} (${scoreboard.overs})`
      : null,
  };

  const isKeyEvent =
    ball.isWicket || ball.runsOffBat === 6 || ball.runsOffBat === 4;

  const llm = await callLLM({
    systemInstruction:
      'You are a crisp T20 cricket commentator. Write EXACTLY ONE lively sentence (max 22 words) describing ONLY the given ball JSON. Do not invent fielders, speeds, shot zones, or numbers not present in the JSON. No quotes, no markdown.',
    prompt: JSON.stringify(ballFact),
    timeoutMs: 6000,
    maxOutputTokens: 80,
    // Reserve background RPM budget so wickets/boundaries and Ask/Moderation always have Gemini quota
    priority: isKeyEvent ? 'interactive' : 'background',
  });

  if (llm?.text) {
    const cleaned = llm.text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
    if (cleaned.length > 0 && cleaned.length <= 220) {
      if (areNumbersGrounded(cleaned, ballFact)) {
        return { commentary: cleaned, source: llm.source };
      }
      console.warn(`[${llm.source}] Guardrail blocked ungrounded number in commentary:`, cleaned);
    }
  }

  return { commentary: fallbackCommentary(ball), source: 'fallback' };
}

/**
 * M5: Two-layer chat moderation (deterministic abuse regex + Gemini classification).
 */
export async function moderateMessage(text) {
  const normalized = String(text || '').trim();
  if (!normalized) {
    return { allowed: false, reason: 'Message cannot be empty', source: 'rule' };
  }

  for (const pattern of ABUSE_PATTERNS) {
    if (pattern.test(normalized)) {
      return {
        allowed: false,
        reason: 'Message blocked for abusive or disrespectful language.',
        source: 'rule',
      };
    }
  }

  // Flag extreme repeated-character spam
  if (/(.)\1{12,}/.test(normalized)) {
    return {
      allowed: false,
      reason: 'Message blocked as spam.',
      source: 'rule',
    };
  }

  if (!config.geminiApiKey && !config.groqApiKey) {
    return { allowed: true, reason: null, source: 'rule' };
  }

  const llm = await callLLM({
    systemInstruction:
      'You are a strict live cricket fan-chat moderator. Flag harassment, slurs, profanity, hate speech, threats, sexual abuse, or personal attacks. Normal cricket banter (e.g., "Great shot!", "What a bowl!", "Oh no what a collapse") is ALLOWED. Return JSON only: {"flagged": boolean, "reason": string}.',
    prompt: JSON.stringify({ message: normalized }),
    jsonMode: true,
    timeoutMs: 4500,
    maxOutputTokens: 80,
  });

  if (llm?.text) {
    try {
      const parsed = JSON.parse(llm.text);
      if (parsed.flagged === true) {
        return {
          allowed: false,
          reason: parsed.reason || 'Message flagged by AI moderation.',
          source: llm.source,
        };
      }
      return { allowed: true, reason: null, source: llm.source };
    } catch {
      // Fail open on malformed LLM JSON
    }
  }

  return { allowed: true, reason: null, source: 'fallback' };
}

/**
 * Deterministic grounded QA fallback when Gemini is unconfigured or fails guardrails.
 */
export function fallbackAnswerQuestion(question, factPack) {
  const q = String(question || '').toLowerCase().trim();

  // Out-of-scope questions MUST be refused
  const unanswerablePatterns = [
    /\b(weather|rain|temperature|humidity|forecast|pitch report|dew)\b/,
    /\b(who will win|predict|prediction|odds|bet|betting|guarantee)\b/,
    /\b(career|world cup|ipl trophy|age|height|wife|salary|net worth|history|last year|previous match|next match)\b/,
    /\b(president|capital|stock|bitcoin|movie|song|recipe|code|python)\b/,
    /\b(umpire|referee|crowd attendance|attendance|stadium capacity|ticket)\b/,
  ];
  if (unanswerablePatterns.some((p) => p.test(q))) {
    return { answer: REFUSAL_MESSAGE, grounded: true, source: 'fallback', refused: true };
  }

  const cs = factPack.currentScore;

  if (/\b(top scorer|highest scorer|most runs|leading scorer|best batter|best batsman|orange cap)\b/.test(q)) {
    if (!factPack.topScorer) {
      return { answer: 'No runs have been recorded yet in this match.', grounded: true, source: 'fallback', refused: false };
    }
    const ts = factPack.topScorer;
    return {
      answer: `${ts.name} (${ts.team}) is the top scorer with ${ts.runs} runs off ${ts.balls} balls (${ts.fours} fours, ${ts.sixes} sixes, SR ${ts.strikeRate}).`,
      grounded: true,
      source: 'fallback',
      refused: false,
    };
  }

  if (/\b(top bowler|best bowler|most wickets|leading wicket|highest wicket|purple cap)\b/.test(q)) {
    if (!factPack.topBowler) {
      return { answer: 'No bowling figures are recorded yet in this match.', grounded: true, source: 'fallback', refused: false };
    }
    const tb = factPack.topBowler;
    return {
      answer: `${tb.name} (${tb.team}) leads the bowling with ${tb.wickets} wicket${tb.wickets === 1 ? '' : 's'} for ${tb.runsConceded} runs in ${tb.overs} overs (econ ${tb.economy}).`,
      grounded: true,
      source: 'fallback',
      refused: false,
    };
  }

  if (/\b(run rate|crr|rrr|required rate)\b/.test(q)) {
    let ans = `${cs.battingTeam}'s current run rate is ${cs.runRate} (${cs.runs}/${cs.wickets} in ${cs.overs} overs).`;
    if (factPack.requiredRunRate !== null && factPack.runsNeeded !== null) {
      ans += ` Required run rate is ${factPack.requiredRunRate} (${factPack.runsNeeded} needed from ${factPack.ballsRemaining} balls).`;
    }
    return { answer: ans, grounded: true, source: 'fallback', refused: false };
  }

  if (/\b(target|need|chase|chasing)\b/.test(q)) {
    if (factPack.target === null) {
      return {
        answer: `No target is set yet — ${cs.battingTeam} are batting first at ${cs.runs}/${cs.wickets} in ${cs.overs} overs.`,
        grounded: true,
        source: 'fallback',
        refused: false,
      };
    }
    return {
      answer: `The target is ${factPack.target}. ${cs.battingTeam} need ${factPack.runsNeeded} runs from ${factPack.ballsRemaining} balls (RRR ${factPack.requiredRunRate ?? 0}).`,
      grounded: true,
      source: 'fallback',
      refused: false,
    };
  }

  if (/\b(extra|extras|wide|wides|no ball|noball|bye|byes)\b/.test(q)) {
    const ex = cs.extras;
    return {
      answer: `${cs.battingTeam} have ${ex.total} extras in the current innings (${ex.wides} wides, ${ex.noballs} no-balls, ${ex.byes} byes, ${ex.legbyes} leg-byes).`,
      grounded: true,
      source: 'fallback',
      refused: false,
    };
  }

  // Specific player batting or bowling lookup from stored inningsSummaries
  const allInn = factPack.inningsSummaries || [];
  const allBatters = allInn.flatMap((inn) =>
    (inn.topBatters || []).map((b) => ({ ...b, team: inn.battingTeam, innings: inn.innings }))
  );
  const allBowlers = allInn.flatMap((inn) =>
    (inn.topBowlers || []).map((bw) => ({ ...bw, team: inn.bowlingTeam || '', innings: inn.innings }))
  );
  const matchPlayerByQuery = (list) =>
    list.find((p) => {
      const full = p.name.toLowerCase();
      if (q.includes(full)) return true;
      const parts = full.split(/\s+/).filter((t) => t.length >= 4);
      return parts.some((part) => new RegExp(`\\b${part}\\b`, 'i').test(q));
    });

  const asksBowling = /\b(wicket|wickets|bowl|bowled|bowling|economy|conceded|figures|spell)\b/.test(q);
  const matchedBowler = asksBowling ? matchPlayerByQuery(allBowlers) : null;
  if (matchedBowler) {
    return {
      answer: `${matchedBowler.name} has ${matchedBowler.wickets} wicket${matchedBowler.wickets === 1 ? '' : 's'} for ${matchedBowler.runsConceded} runs in ${matchedBowler.overs} overs (economy ${matchedBowler.economy}).`,
      grounded: true,
      source: 'fallback',
      refused: false,
    };
  }
  const matchedBatter = matchPlayerByQuery(allBatters);
  if (matchedBatter) {
    return {
      answer: `${matchedBatter.name} (${matchedBatter.team}) scored ${matchedBatter.runs} runs off ${matchedBatter.balls} balls (${matchedBatter.fours} fours, ${matchedBatter.sixes} sixes, SR ${matchedBatter.strikeRate}, ${matchedBatter.dismissal}).`,
      grounded: true,
      source: 'fallback',
      refused: false,
    };
  }
  const fallbackMatchedBowler = matchPlayerByQuery(allBowlers);
  if (fallbackMatchedBowler) {
    return {
      answer: `${fallbackMatchedBowler.name} has bowled ${fallbackMatchedBowler.overs} overs, conceding ${fallbackMatchedBowler.runsConceded} runs for ${fallbackMatchedBowler.wickets} wicket${fallbackMatchedBowler.wickets === 1 ? '' : 's'} (economy ${fallbackMatchedBowler.economy}).`,
      grounded: true,
      source: 'fallback',
      refused: false,
    };
  }

  // Boundaries count across recorded innings
  if (/\b(fours|sixes|boundaries|how many 4|how many 6)\b/.test(q)) {
    const activeInn = allInn.find((i) => i.innings === factPack.currentInnings) || allInn[allInn.length - 1];
    if (!activeInn) {
      return { answer: 'No boundaries have been recorded yet.', grounded: true, source: 'fallback', refused: false };
    }
    const fours = (activeInn.topBatters || []).reduce((s, b) => s + (b.fours || 0), 0);
    const sixes = (activeInn.topBatters || []).reduce((s, b) => s + (b.sixes || 0), 0);
    return {
      answer: `In innings ${activeInn.innings} (${activeInn.battingTeam}), the top batters have hit ${fours} fours and ${sixes} sixes.`,
      grounded: true,
      source: 'fallback',
      refused: false,
    };
  }

  // Fall of wickets
  if (/\b(fall of wicket|fall of wickets|fow|who got out|dismissed|wickets fell)\b/.test(q)) {
    const activeInn = allInn.find((i) => i.innings === factPack.currentInnings) || allInn[allInn.length - 1];
    const fow = activeInn?.fallOfWickets || [];
    if (!fow.length) {
      return { answer: 'No wickets have fallen in the current innings yet.', grounded: true, source: 'fallback', refused: false };
    }
    return {
      answer: `Fall of wickets (${activeInn.battingTeam}): ${fow.map((f) => `${f.wicketNumber}-${f.score} (${f.batter}, ${f.over})`).join(', ')}.`,
      grounded: true,
      source: 'fallback',
      refused: false,
    };
  }

  // Specific innings score (1st / 2nd)
  if (/\b(first innings|1st innings|innings 1)\b/.test(q)) {
    const inn1 = allInn.find((i) => i.innings === 1);
    if (inn1) {
      return {
        answer: `${inn1.battingTeam} scored ${inn1.runs}/${inn1.wickets} in ${inn1.overs} overs (RR ${inn1.runRate}) in the 1st innings.`,
        grounded: true,
        source: 'fallback',
        refused: false,
      };
    }
  }
  if (/\b(second innings|2nd innings|innings 2)\b/.test(q)) {
    const inn2 = allInn.find((i) => i.innings === 2);
    if (!inn2) {
      return { answer: 'The 2nd innings has not started yet.', grounded: true, source: 'fallback', refused: false };
    }
    return {
      answer: `${inn2.battingTeam} are ${inn2.runs}/${inn2.wickets} in ${inn2.overs} overs (RR ${inn2.runRate}) in the 2nd innings.`,
      grounded: true,
      source: 'fallback',
      refused: false,
    };
  }

  if (/\b(last over|recent over|previous over|this over)\b/.test(q)) {
    const recent = factPack.recentOvers || [];
    if (!recent.length) {
      return { answer: 'No overs have been bowled yet.', grounded: true, source: 'fallback', refused: false };
    }
    const last = recent[recent.length - 1];
    return {
      answer: `Over ${last.over}: ${last.runs} runs, ${last.wickets} wicket${last.wickets === 1 ? '' : 's'} (${last.events.join(', ')}).`,
      grounded: true,
      source: 'fallback',
      refused: false,
    };
  }

  if (/\b(score|status|summary|how many runs|wickets|overs|winning|won|result)\b/.test(q)) {
    if (factPack.result) {
      return {
        answer: `Result: ${factPack.result}. Current innings: ${cs.battingTeam} ${cs.runs}/${cs.wickets} in ${cs.overs} overs (RR ${cs.runRate}).`,
        grounded: true,
        source: 'fallback',
        refused: false,
      };
    }
    let ans = `${cs.battingTeam} are ${cs.runs}/${cs.wickets} in ${cs.overs} overs (RR ${cs.runRate}) against ${cs.bowlingTeam}.`;
    if (factPack.target !== null) {
      ans += ` Target: ${factPack.target} (${factPack.runsNeeded} needed from ${factPack.ballsRemaining} balls).`;
    }
    return { answer: ans, grounded: true, source: 'fallback', refused: false };
  }

  return { answer: REFUSAL_MESSAGE, grounded: true, source: 'fallback', refused: true };
}

/**
 * M6b: Grounded "Ask the match" Q&A using ONLY deterministic factPack JSON
 * plus a post-generation numeric grounding guardrail.
 */
export async function answerMatchQuestion(question, factPack) {
  const cleanQuestion = String(question || '').trim();
  if (!cleanQuestion) {
    return { answer: 'Please ask a question about the match.', grounded: true, source: 'rule', refused: false };
  }

  if (config.geminiApiKey || config.groqApiKey) {
    const systemInstruction = [
      'You are Krikbuzz Live match analyst.',
      'Answer the user question using ONLY the verified MATCH_DATA JSON provided.',
      'NEVER invent, estimate, or recall external facts, player careers, weather, predictions of future outcomes, or numbers not present in MATCH_DATA.',
      `If MATCH_DATA cannot answer the question directly, reply EXACTLY with: "${REFUSAL_MESSAGE}"`,
      'Keep answers concise (1-3 sentences), plain text, no markdown.',
    ].join(' ');

    const llm = await callLLM({
      systemInstruction,
      prompt: `MATCH_DATA:\n${JSON.stringify(factPack)}\n\nQUESTION: ${cleanQuestion}`,
      timeoutMs: 8000,
      maxOutputTokens: 180,
    });

    if (llm?.text) {
      const cleaned = llm.text.replace(/\s+/g, ' ').trim();
      const refused = cleaned.toLowerCase().includes("don't have enough data");

      if (refused) {
        return { answer: REFUSAL_MESSAGE, grounded: true, source: llm.source, refused: true };
      }

      if (areNumbersGrounded(cleaned, factPack)) {
        return { answer: cleaned, grounded: true, source: llm.source, refused: false };
      }

      // Guardrail tripped: LLM introduced an unverified number
      console.warn(`[${llm.source}] Guardrail blocked ungrounded number in Ask answer:`, cleaned);
      return fallbackAnswerQuestion(cleanQuestion, factPack);
    }
  }

  return fallbackAnswerQuestion(cleanQuestion, factPack);
}

/**
 * G2: Generate 3 concise highlights at the end of an innings.
 */
export async function generateInningsSummary(inningsData, matchTitle) {
  const topBat = [...(inningsData.batting || [])]
    .sort((a, b) => b.runs - a.runs)[0];
  const topBowl = [...(inningsData.bowling || [])]
    .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)[0];

  const fallbackHighlights = [
    `${inningsData.battingTeam} posted ${inningsData.runs}/${inningsData.wickets} in ${inningsData.overs} overs at a run rate of ${inningsData.runRate}.`,
    topBat
      ? `${topBat.name} led the batting with ${topBat.runs} off ${topBat.balls} balls (${topBat.fours}x4, ${topBat.sixes}x6).`
      : `Extras contributed ${inningsData.extras?.total || 0} runs to the total.`,
    topBowl
      ? `${topBowl.name} was the pick of the bowlers with ${topBowl.wickets}/${topBowl.runsConceded} in ${topBowl.overs} overs.`
      : `Innings featured ${inningsData.overSummaries?.length || 0} overs of action.`,
  ];

  const payload = {
    matchTitle,
    innings: inningsData.innings,
    battingTeam: inningsData.battingTeam,
    bowlingTeam: inningsData.bowlingTeam,
    runs: inningsData.runs,
    wickets: inningsData.wickets,
    overs: inningsData.overs,
    runRate: inningsData.runRate,
    extras: inningsData.extras?.total || 0,
    topBatters: [...(inningsData.batting || [])].sort((a, b) => b.runs - a.runs).slice(0, 3),
    topBowlers: [...(inningsData.bowling || [])]
      .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)
      .slice(0, 3),
  };

  if (config.aiInningsSummaryEnabled && (config.geminiApiKey || config.groqApiKey)) {
    const llm = await callLLM({
      systemInstruction:
        'Summarize this completed cricket innings with EXACTLY 3 crisp highlight bullet strings based ONLY on the JSON. Return JSON only: {"highlights": ["...", "...", "..."]}. Never invent numbers.',
      prompt: JSON.stringify(payload),
      jsonMode: true,
      timeoutMs: 8000,
      maxOutputTokens: 200,
    });

    if (llm?.text) {
      try {
        const parsed = JSON.parse(llm.text);
        if (
          Array.isArray(parsed.highlights) &&
          parsed.highlights.length === 3 &&
          parsed.highlights.every((h) => typeof h === 'string' && h.trim().length > 0) &&
          areNumbersGrounded(parsed.highlights.join(' '), payload)
        ) {
          return {
            highlights: parsed.highlights.map((h) => h.trim()),
            source: llm.source,
          };
        }
      } catch {
        // Use fallback
      }
    }
  }

  return { highlights: fallbackHighlights, source: 'fallback' };
}

export { REFUSAL_MESSAGE };
