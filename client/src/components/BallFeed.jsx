import { Sparkles, Trophy } from 'lucide-react';

function ballBadgeClass(ball) {
  if (ball.isWicket) return 'bg-rose-500 text-white shadow-sm shadow-rose-500/40';
  if (ball.runsOffBat === 6) return 'bg-violet-500 text-white shadow-sm shadow-violet-500/40';
  if (ball.runsOffBat === 4) return 'bg-emerald-500 text-stadium-950 font-black shadow-sm shadow-emerald-500/30';
  if (ball.extraType === 'wide' || ball.extraType === 'noball')
    return 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40';
  if (ball.totalRuns === 0) return 'bg-slate-800 text-slate-400';
  return 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-500/30';
}

export function BallFeed({ balls, inningsSummaries, loading, error }) {
  if (loading && balls.length === 0) {
    return (
      <div className="space-y-3" aria-busy="true">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl bg-stadium-900 border border-slate-800/80" />
        ))}
      </div>
    );
  }

  if (error && balls.length === 0) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
        {error}
      </div>
    );
  }

  if (balls.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-stadium-900 p-8 text-center">
        <p className="text-sm font-medium text-slate-300">Waiting for the first delivery…</p>
        <p className="mt-1 text-xs text-slate-500">Live balls appear automatically every few seconds.</p>
      </div>
    );
  }

  // Show newest balls first for easy thumb scrolling
  const recentBalls = [...balls].reverse();
  const latestSummary =
    inningsSummaries && inningsSummaries.length > 0
      ? inningsSummaries[inningsSummaries.length - 1]
      : null;

  // Quick strip of the latest 12 balls
  const strip = balls.slice(-12);

  return (
    <div className="space-y-3">
      {/* Recent balls pill strip */}
      <div className="rounded-xl border border-slate-800 bg-stadium-900/80 p-3">
        <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <span>Recent Balls</span>
          <span className="tabular-nums text-slate-500">Seq #{balls[balls.length - 1]?.seq}</span>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {strip.map((b) => (
            <div
              key={b.seq}
              title={`Over ${b.overDisplay}: ${b.batter} vs ${b.bowler}`}
              className={`flex h-8 min-w-[2rem] shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-bold tabular-nums ${ballBadgeClass(b)}`}
            >
              {b.label}
            </div>
          ))}
        </div>
      </div>

      {/* G2: AI Innings Summary Card (3 highlights) */}
      {latestSummary && (
        <div className="rounded-xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 to-stadium-900 p-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
            <Trophy className="h-4 w-4" />
            Innings {latestSummary.innings} Summary · {latestSummary.battingTeam} {latestSummary.runs}/{latestSummary.wickets} ({latestSummary.overs})
            <span className="ml-auto rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
              {latestSummary.source === 'gemini'
                ? 'Gemini AI'
                : latestSummary.source === 'groq'
                  ? 'Groq AI'
                  : 'AI Highlights'}
            </span>
          </div>
          <ul className="mt-2.5 space-y-1.5 text-xs text-slate-200">
            {(latestSummary.highlights || []).map((h, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Ball-by-ball cards */}
      <ul className="space-y-2.5" aria-label="Ball by ball commentary feed">
        {recentBalls.map((ball, idx) => {
          const prev = recentBalls[idx + 1];
          const isNewOverStart =
            idx === 0 || (prev && (prev.over !== ball.over || prev.innings !== ball.innings));
          return (
            <li
              key={ball.seq}
              className={`rounded-xl border bg-stadium-900 p-3.5 transition ${
                idx === 0 ? 'animate-slide-in ' : ''
              }${
                ball.isWicket
                  ? 'border-rose-500/40 bg-rose-500/[0.04]'
                  : ball.runsOffBat === 6
                    ? 'border-violet-500/35'
                    : ball.runsOffBat === 4
                      ? 'border-emerald-500/35'
                      : 'border-slate-800/90'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="flex flex-col items-center shrink-0">
                  <span className="text-[11px] font-bold text-slate-400 tabular-nums">
                    {ball.overDisplay}
                  </span>
                  <div
                    className={`mt-1 flex h-9 min-w-[2.25rem] items-center justify-center rounded-lg px-2 text-xs font-extrabold tabular-nums ${ballBadgeClass(ball)}`}
                  >
                    {ball.label}
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <p className="text-xs font-semibold text-slate-200">
                      {ball.bowler} <span className="text-slate-500">to</span> {ball.batter}
                    </p>
                    <div className="flex items-center gap-1.5">
                      {isNewOverStart && (
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
                          Inn {ball.innings} · Ov {ball.over}
                        </span>
                      )}
                      {ball.scoreboard && (
                        <span className="text-[11px] font-bold text-slate-300 tabular-nums">
                          {ball.scoreboard.runs}/{ball.scoreboard.wickets}
                        </span>
                      )}
                    </div>
                  </div>

                  {ball.commentary ? (
                    <p className="mt-1.5 text-sm leading-snug text-slate-200">
                      {ball.commentary}
                      {(ball.commentarySource === 'gemini' || ball.commentarySource === 'groq') && (
                        <span
                          className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-indigo-300 align-middle"
                          title={ball.commentarySource === 'groq' ? 'Generated by Groq AI' : 'Generated by Gemini AI'}
                        >
                          <Sparkles className="h-2.5 w-2.5" />
                          AI
                        </span>
                      )}
                    </p>
                  ) : (
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs italic text-slate-500">
                      <Sparkles className="h-3 w-3 animate-pulse text-emerald-400" />
                      Generating commentary…
                    </p>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
