import { useMemo, useState } from 'react';
import { Sparkles, Trophy } from 'lucide-react';

function ballBadgeClass(ball) {
  if (ball.isWicket) return 'bg-cricket-wicket text-white shadow-sm';
  if (ball.runsOffBat === 6) return 'bg-cricket-six text-white shadow-sm';
  if (ball.runsOffBat === 4) return 'bg-cricket-four text-white shadow-sm';
  if (ball.extraType === 'wide' || ball.extraType === 'noball')
    return 'bg-amber-100 text-amber-800 ring-1 ring-amber-300 dark:bg-amber-900/50 dark:text-amber-200 dark:ring-amber-700/60';
  if (ball.totalRuns === 0)
    return 'bg-slate-100 text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700';
  return 'bg-sky-100 text-sky-800 ring-1 ring-sky-200 dark:bg-sky-900/50 dark:text-sky-200 dark:ring-sky-700/60';
}

function ballAccentBorder(ball) {
  if (ball.isWicket) return 'border-l-4 border-l-cricket-wicket bg-rose-50/45 dark:bg-rose-950/25';
  if (ball.runsOffBat === 6) return 'border-l-4 border-l-cricket-six bg-violet-50/35 dark:bg-violet-950/25';
  if (ball.runsOffBat === 4) return 'border-l-4 border-l-cricket-four bg-emerald-50/35 dark:bg-emerald-950/20';
  return 'border-l-4 border-l-transparent';
}

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'wickets', label: 'Wickets' },
  { id: 'boundaries', label: '4s & 6s' },
  { id: 'extras', label: 'Extras' },
];

const DEFAULT_VISIBLE_BALLS = 12;

export function BallFeed({ balls, inningsSummaries, loading, error }) {
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState(false);

  const counts = useMemo(() => {
    let wickets = 0;
    let boundaries = 0;
    let extras = 0;
    for (const b of balls) {
      if (b.isWicket) wickets += 1;
      if (b.runsOffBat === 4 || b.runsOffBat === 6) boundaries += 1;
      if (b.extraType) extras += 1;
    }
    return { all: balls.length, wickets, boundaries, extras };
  }, [balls]);

  const filteredBalls = useMemo(() => {
    if (filter === 'wickets') return balls.filter((b) => b.isWicket);
    if (filter === 'boundaries') return balls.filter((b) => b.runsOffBat === 4 || b.runsOffBat === 6);
    if (filter === 'extras') return balls.filter((b) => Boolean(b.extraType));
    return balls;
  }, [balls, filter]);

  if (loading && balls.length === 0) {
    return (
      <div className="space-y-3" aria-busy="true">
        <div className="h-16 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131b24]" />
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131b24]" />
        ))}
      </div>
    );
  }

  if (error && balls.length === 0) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
        {error}
      </div>
    );
  }

  if (balls.length === 0) {
    return (
      <div className="kb-card p-10 text-center">
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Waiting for the first delivery…</p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Live balls appear automatically every few seconds.</p>
      </div>
    );
  }

  const allMatching = [...filteredBalls].reverse();
  const hasMore = allMatching.length > DEFAULT_VISIBLE_BALLS;
  const recentBalls = expanded
    ? allMatching
    : allMatching.slice(0, DEFAULT_VISIBLE_BALLS);
  const latestSummary =
    inningsSummaries && inningsSummaries.length > 0
      ? inningsSummaries[inningsSummaries.length - 1]
      : null;

  const strip = balls.slice(-12);

  const overTotals = new Map();
  for (const b of balls) {
    const key = `${b.cycle || 1}-${b.innings}-${b.over}`;
    const curr = overTotals.get(key) || { runs: 0, wickets: 0, labels: [] };
    curr.runs += b.totalRuns || 0;
    if (b.isWicket) curr.wickets += 1;
    curr.labels.push(b);
    overTotals.set(key, curr);
  }

  return (
    <div className="space-y-3">
      {/* Recent balls broadcast ticker */}
      <div className="kb-card px-3.5 py-3">
        <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <span>This Match · Recent Deliveries</span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 tabular-nums dark:bg-slate-800 dark:text-slate-300">
            Seq #{balls[balls.length - 1]?.seq}
          </span>
        </div>
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {strip.map((b, i) => (
            <div
              key={b.seq}
              title={`Over ${b.overDisplay}: ${b.batter} vs ${b.bowler}`}
              className={`flex h-8 min-w-[2rem] shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-extrabold tabular-nums transition ${ballBadgeClass(b)} ${
                i === strip.length - 1 ? 'ring-2 ring-pitch-500/50 ring-offset-1 dark:ring-offset-[#131b24]' : ''
              }`}
            >
              {b.label}
            </div>
          ))}
        </div>
      </div>

      {/* G2: AI Innings Summary Card (3 highlights) */}
      {latestSummary && (
        <div className="overflow-hidden rounded-xl border border-pitch-200 bg-white shadow-card dark:border-pitch-800 dark:bg-[#131b24]">
          <div className="flex items-center gap-2 bg-pitch-600 px-4 py-2 text-xs font-bold text-white dark:bg-[#006e55]">
            <Trophy className="h-4 w-4 text-amber-300" />
            <span>
              Innings {latestSummary.innings} Summary · {latestSummary.battingTeam}{' '}
              {latestSummary.runs}/{latestSummary.wickets} ({latestSummary.overs})
            </span>
            <span className="ml-auto rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold text-white">
              {latestSummary.source === 'gemini'
                ? 'Gemini AI'
                : latestSummary.source === 'groq'
                  ? 'Groq AI'
                  : 'Key Highlights'}
            </span>
          </div>
          <ul className="space-y-1.5 px-4 py-3 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
            {(latestSummary.highlights || []).map((h, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-pitch-600 dark:bg-pitch-400" />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Interactive Filter Chips */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter commentary">
        {FILTERS.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setFilter(f.id);
                setExpanded(false);
              }}
              aria-pressed={active}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition ${
                active
                  ? f.id === 'wickets'
                    ? 'bg-cricket-wicket text-white shadow-sm'
                    : 'bg-slate-900 text-white shadow-sm dark:bg-pitch-600'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-[#131b24] dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white'
              }`}
            >
              <span>{f.label}</span>
              <span
                className={`rounded-full px-1.5 text-[10px] tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {counts[f.id]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Ball-by-ball commentary list with Over Summary dividers */}
      <div
        className="kb-card overflow-hidden divide-y divide-slate-100 dark:divide-slate-800"
        role="region"
        aria-label="Ball by ball commentary feed"
      >
        {recentBalls.length === 0 ? (
          <div className="p-8 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
            No deliveries match this filter yet.
          </div>
        ) : (
          recentBalls.map((ball, idx) => {
            const prev = recentBalls[idx + 1];
            const isNewOverBanner =
              filter === 'all' &&
              idx > 0 &&
              prev &&
              (prev.over !== ball.over ||
                prev.innings !== ball.innings ||
                (prev.cycle || 1) !== (ball.cycle || 1));

            const prevOverKey = prev
              ? `${prev.cycle || 1}-${prev.innings}-${prev.over}`
              : null;
            const prevOverStats = prevOverKey ? overTotals.get(prevOverKey) : null;

            return (
              <div key={ball.seq}>
                {isNewOverBanner && prevOverStats && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-y border-slate-200 bg-slate-100 px-4 py-2 text-[11px] font-bold text-slate-700 tabular-nums dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-white dark:bg-slate-950">
                        Over {prev.over}
                      </span>
                      <span className="text-slate-700 dark:text-slate-300">
                        Inn {prev.innings} · {prevOverStats.runs} run{prevOverStats.runs === 1 ? '' : 's'}
                        {prevOverStats.wickets > 0
                          ? `, ${prevOverStats.wickets} wkt${prevOverStats.wickets === 1 ? '' : 's'}`
                          : ''}
                      </span>
                      <div className="hidden items-center gap-1 sm:flex">
                        {prevOverStats.labels.map((lb) => (
                          <span
                            key={lb.seq}
                            className={`flex h-5 min-w-[1.25rem] items-center justify-center rounded-full px-1 text-[9px] font-extrabold ${ballBadgeClass(lb)}`}
                          >
                            {lb.label}
                          </span>
                        ))}
                      </div>
                    </div>
                    {prev.scoreboard && (
                      <span className="text-slate-900 dark:text-white">
                        {prev.scoreboard.battingTeamCode} {prev.scoreboard.runs}/{prev.scoreboard.wickets}
                      </span>
                    )}
                  </div>
                )}

                <article
                  className={`px-4 py-3 transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                    idx === 0 && filter === 'all' ? 'animate-slide-in ' : ''
                  }${ballAccentBorder(ball)}`}
                >
                  <div className="flex items-start gap-3">
                    <div className="flex w-11 shrink-0 flex-col items-center">
                      <span className="text-[11px] font-bold text-slate-500 tabular-nums dark:text-slate-400">
                        {ball.overDisplay}
                      </span>
                      <div
                        className={`mt-1 flex h-8 min-w-[2rem] items-center justify-center rounded-full px-1.5 text-xs font-extrabold tabular-nums ${ballBadgeClass(ball)}`}
                      >
                        {ball.label}
                      </div>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {ball.bowler} <span className="font-medium text-slate-400">to</span> {ball.batter}
                        </p>
                        {ball.scoreboard && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 tabular-nums dark:bg-slate-800 dark:text-slate-300">
                            {ball.scoreboard.battingTeamCode} {ball.scoreboard.runs}/{ball.scoreboard.wickets}
                          </span>
                        )}
                      </div>

                      {ball.commentary ? (
                        <p className="mt-1 text-[13px] leading-snug text-slate-700 dark:text-slate-300">
                          {ball.commentary}
                          {(ball.commentarySource === 'gemini' || ball.commentarySource === 'groq') && (
                            <span
                              className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-violet-100 px-1.5 py-0.5 text-[9px] font-bold text-violet-700 align-middle dark:bg-violet-900/50 dark:text-violet-300"
                              title={ball.commentarySource === 'groq' ? 'Generated by Groq AI' : 'Generated by Gemini AI'}
                            >
                              <Sparkles className="h-2.5 w-2.5" />
                              AI
                            </span>
                          )}
                        </p>
                      ) : (
                        <p className="mt-1 flex items-center gap-1.5 text-xs italic text-slate-400">
                          <Sparkles className="h-3 w-3 animate-pulse text-pitch-600 dark:text-pitch-400" />
                          Updating commentary…
                        </p>
                      )}
                    </div>
                  </div>
                </article>
              </div>
            );
          })
        )}

        {/* Compact wrap footer toggle (default 12 balls, expandable to full loaded history) */}
        {hasMore && (
          <div className="flex items-center justify-between bg-slate-50 px-4 py-2.5 text-xs dark:bg-slate-900/60">
            <span className="text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
              Showing {recentBalls.length} of {allMatching.length} deliveries
            </span>
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="rounded-full border border-slate-300 bg-white px-3 py-1 text-[11px] font-bold text-slate-700 transition hover:border-pitch-500 hover:text-pitch-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-pitch-400 dark:hover:text-pitch-300"
            >
              {expanded
                ? `Show latest ${DEFAULT_VISIBLE_BALLS}`
                : `Show all ${allMatching.length}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
