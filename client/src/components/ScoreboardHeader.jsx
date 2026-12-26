import { Bell, BellOff, LogOut, MapPin, Moon, Radio, RefreshCw, Sun, User, WifiOff } from 'lucide-react';

function StatusBadge({ status }) {
  if (status === 'live') {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shadow-sm"
        title="Connected via WebSocket"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse-live" />
        LIVE
      </span>
    );
  }
  if (status === 'offline') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
        <WifiOff className="h-3 w-3" />
        OFFLINE
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
      <RefreshCw className="h-3 w-3 animate-spin" />
      SYNCING
    </span>
  );
}

function teamBadgeStyle(code, color) {
  if (color) return { backgroundColor: color };
  if (code === 'IND') return { backgroundColor: '#1a66cc' };
  if (code === 'AUS') return { backgroundColor: '#d99a00' };
  return { backgroundColor: '#007a5e' };
}

export function ScoreboardHeader({
  match,
  matches = [],
  matchId,
  onSelectMatch,
  scorecard,
  wsStatus,
  serverId,
  isOfflineCache,
  momentFlash,
  user,
  onOpenAuth,
  onLogout,
  pushEnabled,
  onTogglePush,
  darkMode,
  onToggleTheme,
}) {
  const battingCode = scorecard?.battingTeamCode || match?.teamA?.code || 'IND';
  const bowlingCode = scorecard?.bowlingTeamCode || match?.teamB?.code || 'AUS';
  const battingName = scorecard?.battingTeam || match?.teamA?.name || 'India';
  const bowlingName = scorecard?.bowlingTeam || match?.teamB?.name || 'Australia';
  const battingColor =
    match?.teamA?.code === battingCode ? match?.teamA?.color : match?.teamB?.color;
  const bowlingColor =
    match?.teamA?.code === bowlingCode ? match?.teamA?.color : match?.teamB?.color;

  const runs = scorecard?.runs ?? 0;
  const wickets = scorecard?.wickets ?? 0;
  const overs = scorecard?.overs ?? '0.0';
  const runRate = scorecard?.runRate ?? 0;
  const target = scorecard?.target;
  const runsNeeded = scorecard?.runsNeeded;
  const ballsRemaining = scorecard?.ballsRemaining;
  const rrr = scorecard?.requiredRunRate;
  const result = scorecard?.result;
  const currentInnings = scorecard?.currentInnings ?? scorecard?.innings ?? 1;
  const oversPerInnings = scorecard?.oversPerInnings || match?.oversPerInnings || 5;
  const inn1Summary = scorecard?.inningsList?.[0];

  const projectedScore =
    currentInnings === 1 && runRate > 0 ? Math.round(runRate * oversPerInnings) : null;

  const chaseProgress =
    target && target > 0 ? Math.min(100, Math.round((runs / target) * 100)) : null;

  // Derive active crease batters & current bowler from full scorecard
  const activeInn = scorecard?.currentInningsData;
  const activeBatters = (activeInn?.batting || []).filter((b) => !b.out).slice(-2);
  const lastBall = activeInn?.lastBall;
  const activeBowler = lastBall?.bowler
    ? (activeInn?.bowling || []).find((bw) => bw.name === lastBall.bowler)
    : activeInn?.bowling?.[activeInn.bowling.length - 1];

  return (
    <header className="sticky top-0 z-30">
      {/* Iconic cricket-emerald broadcast masthead with subtle pitch stripe texture */}
      <div className="masthead-texture bg-pitch-600 text-white shadow-header dark:bg-[#006e55]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-pitch-700 shadow-sm">
              <Radio className="h-4 w-4 stroke-[2.5]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base font-extrabold tracking-tight text-white">
                  krikbuzz<span className="font-medium text-pitch-100">.live</span>
                </h1>
                <StatusBadge status={wsStatus} />
              </div>
              {serverId && (
                <p className="hidden truncate text-[10px] font-medium text-pitch-100/90 sm:block">
                  Node: {serverId} · Real-time WebSocket hub
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {matches.length > 1 && onSelectMatch && (
              <select
                aria-label="Select match"
                value={matchId}
                onChange={(e) => onSelectMatch(e.target.value)}
                className="hidden rounded-lg border border-white/25 bg-pitch-700 px-2.5 py-1.5 text-xs font-semibold text-white focus:border-white focus:outline-none sm:block"
              >
                {matches.map((m) => (
                  <option key={m.matchId} value={m.matchId} className="bg-white text-slate-900">
                    {m.title}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkMode ? 'Light mode' : 'Dark mode'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/25 bg-black/15 text-white transition hover:bg-black/25"
            >
              {darkMode ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onTogglePush}
              aria-label={pushEnabled ? 'Wicket alerts enabled' : 'Enable wicket push notifications'}
              title={pushEnabled ? 'Wicket alerts active' : 'Enable wicket alerts'}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border transition ${
                pushEnabled
                  ? 'border-white/70 bg-white text-pitch-700 shadow-sm'
                  : 'border-white/25 bg-black/15 text-white hover:bg-black/25'
              }`}
            >
              {pushEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            </button>

            {user ? (
              <div className="flex items-center gap-1.5">
                <span className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-black/15 px-2.5 py-1.5 text-xs font-semibold text-white">
                  <User className="h-3.5 w-3.5 text-pitch-100" />
                  <span className="max-w-[96px] truncate">{user.name}</span>
                  {user.role === 'admin' && (
                    <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black uppercase text-slate-900">
                      Admin
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Sign out"
                  title="Sign out"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/25 bg-black/15 text-white hover:bg-rose-600 hover:border-rose-500 transition"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-bold text-pitch-700 shadow-sm hover:bg-pitch-50 transition sm:px-3.5"
              >
                <User className="h-3.5 w-3.5" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Crisp Elevated Score Hero Strip */}
      <div className="relative border-b border-slate-200 bg-white shadow-card dark:border-slate-800 dark:bg-[#131b24]">
        <div className="mx-auto max-w-6xl px-4 py-2.5">
          {/* Match meta row */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-2 min-w-0">
              <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                {match?.title || 'Loading live match…'}
              </span>
              <span className="hidden text-slate-300 dark:text-slate-600 sm:inline">•</span>
              <span className="hidden items-center gap-1 text-slate-500 dark:text-slate-400 sm:inline-flex">
                <MapPin className="h-3 w-3" />
                {match?.venue || 'Stadium'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {oversPerInnings} Overs · Inn {currentInnings}
              </span>
              {scorecard?.cycle > 1 && (
                <span className="rounded bg-pitch-50 px-1.5 py-0.5 text-[10px] font-bold text-pitch-700 ring-1 ring-pitch-200 dark:bg-pitch-900/50 dark:text-pitch-200 dark:ring-pitch-700/60">
                  Cycle #{scorecard.cycle}
                </span>
              )}
              {isOfflineCache && (
                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200 dark:bg-amber-900/40 dark:text-amber-200 dark:ring-amber-700/60">
                  Offline Cache
                </span>
              )}
            </div>
          </div>

          {/* Primary Score Row */}
          <div
            className="mt-1.5 flex flex-wrap items-center justify-between gap-2"
            aria-live="polite"
            aria-atomic="true"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-black tracking-tight text-white shadow-sm ring-2 ring-white dark:ring-slate-800"
                style={teamBadgeStyle(battingCode, battingColor)}
              >
                {battingCode}
              </div>

              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-black tracking-tight text-slate-900 tabular-nums dark:text-white sm:text-3xl">
                    {runs}/{wickets}
                  </span>
                  <span className="text-sm font-bold text-slate-500 tabular-nums dark:text-slate-400">
                    ({overs} ov)
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">{battingName}</span>
                  <span>vs</span>
                  <span className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={teamBadgeStyle(bowlingCode, bowlingColor)}
                    />
                    {bowlingName}
                  </span>
                  {currentInnings === 2 && inn1Summary && (
                    <span className="hidden text-slate-400 tabular-nums dark:text-slate-500 md:inline">
                      · {inn1Summary.battingTeamCode} {inn1Summary.runs}/{inn1Summary.wickets} ({inn1Summary.overs})
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Right Metrics & Status */}
            <div className="flex flex-col items-end text-right">
              <div className="flex items-center gap-1.5 text-xs tabular-nums">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  CRR <strong className="font-extrabold text-slate-900 dark:text-white">{runRate.toFixed(2)}</strong>
                </span>
                {rrr !== null && rrr !== undefined ? (
                  <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 ring-1 ring-amber-200/80 dark:bg-amber-900/35 dark:text-amber-300 dark:ring-amber-700/50">
                    RRR <strong className="font-extrabold">{rrr.toFixed(2)}</strong>
                  </span>
                ) : (
                  projectedScore !== null && (
                    <span className="hidden rounded-md bg-pitch-50 px-2 py-0.5 font-semibold text-pitch-800 ring-1 ring-pitch-200/80 dark:bg-pitch-900/40 dark:text-pitch-200 dark:ring-pitch-700/50 sm:inline-block">
                      Proj <strong className="font-extrabold">{projectedScore}</strong>
                    </span>
                  )
                )}
              </div>

              {result ? (
                <p className="mt-0.5 text-xs font-bold text-pitch-700 dark:text-pitch-400">{result}</p>
              ) : target !== null && target !== undefined ? (
                <p className="mt-0.5 text-xs font-semibold text-rose-700 tabular-nums dark:text-rose-400">
                  Need {runsNeeded} run{runsNeeded === 1 ? '' : 's'} in {ballsRemaining} ball{ballsRemaining === 1 ? '' : 's'}
                  <span className="ml-1 font-medium text-slate-400 dark:text-slate-500">(Target {target})</span>
                </p>
              ) : (
                <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  1st innings in progress · Live ball-by-ball
                </p>
              )}
            </div>
          </div>

          {/* Live Crease Mini-Strip (Batters & Bowler) */}
          {(activeBatters.length > 0 || activeBowler) && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-slate-100 pt-1.5 text-[11px] tabular-nums dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {activeBatters.map((b) => {
                  const onStrike = lastBall?.batter === b.name;
                  return (
                    <div key={b.name} className="inline-flex items-center gap-1.5">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          onStrike ? 'bg-pitch-600 dark:bg-pitch-400' : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      />
                      <span
                        className={
                          onStrike
                            ? 'font-bold text-slate-900 dark:text-white'
                            : 'font-medium text-slate-600 dark:text-slate-400'
                        }
                      >
                        {b.name}
                        {onStrike ? '*' : ''}
                      </span>
                      <span className="font-extrabold text-slate-900 dark:text-white">{b.runs}</span>
                      <span className="text-slate-400 dark:text-slate-500">({b.balls})</span>
                    </div>
                  );
                })}
              </div>

              {activeBowler && (
                <div className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                  <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">
                    Bowl
                  </span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{activeBowler.name}</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {activeBowler.wickets}/{activeBowler.runsConceded}
                  </span>
                  <span className="text-slate-400 dark:text-slate-500">({activeBowler.overs})</span>
                </div>
              )}
            </div>
          )}

          {/* Chase progress bar (2nd innings) */}
          {chaseProgress !== null && (
            <div className="mt-1.5 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-pitch-600 transition-all duration-500 dark:bg-pitch-500"
                  style={{ width: `${chaseProgress}%` }}
                />
              </div>
              <span className="text-[10px] font-bold text-slate-500 tabular-nums dark:text-slate-400">
                {chaseProgress}%
              </span>
            </div>
          )}
        </div>

        {/* Floating Moment Flash Badge (overlay only — ZERO layout shift / screen jump!) */}
        {momentFlash && (
          <div className="pointer-events-none absolute inset-x-0 top-full z-20 flex justify-center px-4 pt-2">
            <div
              className={`animate-slide-in rounded-full px-4 py-1 text-[11px] font-black uppercase tracking-[0.14em] text-white shadow-elevated ${
                momentFlash.kind === 'wicket'
                  ? 'bg-cricket-wicket'
                  : momentFlash.kind === 'six'
                    ? 'bg-cricket-six'
                    : 'bg-pitch-700'
              }`}
            >
              {momentFlash.text}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
