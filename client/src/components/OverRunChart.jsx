import { BarChart3 } from 'lucide-react';

/**
 * Compact broadcast SVG chart showing runs per over with wicket markers
 * and color coding mapped to prediction buckets (0-5, 6-10, 11+).
 */
export function OverRunChart({ scorecard }) {
  const inn = scorecard?.currentInningsData;
  const overs = inn?.overSummaries || [];

  if (!overs.length) return null;

  const maxRuns = Math.max(12, ...overs.map((o) => o.runs));
  const avgRuns =
    overs.reduce((sum, o) => sum + o.runs, 0) / Math.max(1, overs.length);
  const avgPct = Math.min(100, Math.round((avgRuns / maxRuns) * 100));

  return (
    <div className="kb-card px-4 py-3">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
          <BarChart3 className="h-3.5 w-3.5 text-pitch-600 dark:text-pitch-400" />
          <span>Over-by-Over Runs · Inn {inn.innings}</span>
        </div>
        <div className="flex items-center gap-3 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-slate-400 dark:bg-slate-500" /> 0–5
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-pitch-600" /> 6–10
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-cricket-six" /> 11+
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-cricket-wicket" /> Wkt
          </span>
        </div>
      </div>

      <div className="relative flex h-24 items-end gap-2.5 border-b border-slate-200 px-1 pt-5 dark:border-slate-700">
        {/* Run-rate average dashed reference line */}
        <div
          className="pointer-events-none absolute inset-x-0 border-t border-dashed border-amber-500/70"
          style={{ bottom: `${Math.max(4, Math.round((avgPct / 100) * 76))}px` }}
          title={`Avg ${avgRuns.toFixed(1)} runs/over`}
        >
          <span className="absolute -top-3.5 right-0 rounded bg-amber-50 px-1 text-[9px] font-bold text-amber-700 tabular-nums dark:bg-amber-900/50 dark:text-amber-300">
            avg {avgRuns.toFixed(1)}
          </span>
        </div>

        {overs.map((o) => {
          const heightPx = Math.max(8, Math.round((o.runs / maxRuns) * 76));
          const barColor =
            o.bucket === '11+'
              ? 'bg-cricket-six'
              : o.bucket === '6-10'
                ? 'bg-pitch-600'
                : 'bg-slate-400 dark:bg-slate-600';

          return (
            <div
              key={o.over}
              className="group relative flex flex-1 flex-col items-center justify-end"
              title={`Over ${o.over}: ${o.runs} runs, ${o.wickets} wkt${o.wickets === 1 ? '' : 's'} (${o.bucket})`}
            >
              <span className="mb-1 text-[10px] font-extrabold text-slate-700 tabular-nums dark:text-slate-200">
                {o.runs}
              </span>
              {o.wickets > 0 && (
                <div className="mb-0.5 flex gap-0.5">
                  {Array.from({ length: Math.min(o.wickets, 3) }).map((_, i) => (
                    <span
                      key={i}
                      className="h-2 w-2 rounded-full bg-cricket-wicket ring-1 ring-white dark:ring-[#131b24]"
                    />
                  ))}
                </div>
              )}
              <div
                className={`w-full max-w-[38px] rounded-t-md transition-all duration-300 group-hover:brightness-110 ${barColor} ${
                  o.completed ? 'opacity-100' : 'opacity-70 ring-1 ring-inset ring-white/40'
                }`}
                style={{ height: `${heightPx}px` }}
              />
            </div>
          );
        })}
      </div>

      <div className="mt-1 flex gap-2.5 px-1">
        {overs.map((o) => (
          <div
            key={o.over}
            className="flex-1 text-center text-[10px] font-bold text-slate-500 tabular-nums dark:text-slate-400"
          >
            Ov {o.over}
          </div>
        ))}
      </div>
    </div>
  );
}
