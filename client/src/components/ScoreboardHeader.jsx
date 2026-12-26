import { Bell, BellOff, LogOut, Radio, User, WifiOff, RefreshCw } from 'lucide-react';

function StatusBadge({ status }) {
  if (status === 'live') {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30"
        title="Connected via WebSocket"
      >
        <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse-live" />
        LIVE
      </span>
    );
  }
  if (status === 'offline') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/30">
        <WifiOff className="h-3 w-3" />
        OFFLINE
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-semibold text-sky-300 ring-1 ring-sky-500/30">
      <RefreshCw className="h-3 w-3 animate-spin" />
      SYNCING
    </span>
  );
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
  user,
  onOpenAuth,
  onLogout,
  pushEnabled,
  onTogglePush,
}) {
  const battingCode = scorecard?.battingTeamCode || match?.teamA?.code || 'IND';
  const bowlingCode = scorecard?.bowlingTeamCode || match?.teamB?.code || 'AUS';
  const runs = scorecard?.runs ?? 0;
  const wickets = scorecard?.wickets ?? 0;
  const overs = scorecard?.overs ?? '0.0';
  const runRate = scorecard?.runRate ?? 0;
  const target = scorecard?.target;
  const runsNeeded = scorecard?.runsNeeded;
  const ballsRemaining = scorecard?.ballsRemaining;
  const rrr = scorecard?.requiredRunRate;
  const result = scorecard?.result;
  const currentInnings = scorecard?.currentInnings ?? 1;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-stadium-950/90 backdrop-blur-xl">
      <div className="mx-auto max-w-6xl px-4 py-3">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-400 text-stadium-950 font-black shadow-lg shadow-emerald-500/20">
              <Radio className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-bold tracking-tight text-white sm:text-base">
                  Krikbuzz Live
                </h1>
                <StatusBadge status={wsStatus} />
              </div>
              <p className="truncate text-[11px] text-slate-400">
                {match?.title || 'Loading match…'}
                {serverId ? ` · ${serverId}` : ''}
              </p>
              {matches.length > 1 && onSelectMatch && (
                <select
                  aria-label="Select match"
                  value={matchId}
                  onChange={(e) => onSelectMatch(e.target.value)}
                  className="mt-1 rounded border border-slate-700 bg-stadium-900 px-1.5 py-0.5 text-[11px] text-slate-200 focus:border-emerald-400 focus:outline-none"
                >
                  {matches.map((m) => (
                    <option key={m.matchId} value={m.matchId}>
                      {m.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onTogglePush}
              aria-label={pushEnabled ? 'Wicket alerts enabled' : 'Enable wicket push notifications'}
              title={pushEnabled ? 'Wicket alerts active' : 'Enable wicket alerts'}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border transition ${
                pushEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700/80 bg-stadium-900 text-slate-300 hover:border-slate-600'
              }`}
            >
              {pushEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            </button>

            {user ? (
              <div className="flex items-center gap-1.5">
                <span className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-stadium-900 px-2.5 py-1.5 text-xs font-medium text-slate-200">
                  <User className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="max-w-[90px] truncate">{user.name}</span>
                  {user.role === 'admin' && (
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                      Admin
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Sign out"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700/80 bg-stadium-900 text-slate-300 hover:border-rose-500/40 hover:text-rose-300 transition"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-stadium-950 hover:bg-emerald-400 transition"
              >
                <User className="h-3.5 w-3.5" />
                Sign in
              </button>
            )}
          </div>
        </div>

        {/* Live Score Strip */}
        <div
          className="mt-2.5 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-800 bg-gradient-to-r from-stadium-900 via-stadium-800/80 to-stadium-900 px-3.5 py-2.5"
          aria-live="polite"
          aria-atomic="true"
        >
          <div className="flex items-baseline gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-400">
                <span className="text-slate-200">{battingCode}</span>
                <span>vs {bowlingCode}</span>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                  Inn {currentInnings}
                </span>
                {scorecard?.cycle > 1 && (
                  <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                    Cycle #{scorecard.cycle}
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-black tracking-tight text-white tabular-nums">
                  {runs}/{wickets}
                </span>
                <span className="text-sm font-semibold text-slate-300 tabular-nums">
                  ({overs} ov)
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-end text-right">
            <div className="flex items-center gap-3 text-xs tabular-nums">
              <span className="text-slate-400">
                CRR <strong className="text-emerald-300 font-bold">{runRate.toFixed(2)}</strong>
              </span>
              {rrr !== null && rrr !== undefined && (
                <span className="text-slate-400">
                  RRR <strong className="text-amber-300 font-bold">{rrr.toFixed(2)}</strong>
                </span>
              )}
            </div>
            {result ? (
              <p className="mt-0.5 text-xs font-bold text-emerald-300">{result}</p>
            ) : target !== null && target !== undefined ? (
              <p className="mt-0.5 text-xs font-medium text-amber-200 tabular-nums">
                Target {target} · Need {runsNeeded} off {ballsRemaining}
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-slate-400">
                {isOfflineCache ? 'Showing cached offline scorecard' : match?.venue || '1st innings in progress'}
              </p>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
