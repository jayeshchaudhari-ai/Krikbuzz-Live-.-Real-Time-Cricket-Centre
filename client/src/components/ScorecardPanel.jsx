export function ScorecardPanel({ scorecard }) {
  if (!scorecard || !scorecard.inningsList?.length) {
    return (
      <div className="kb-card p-10 text-center text-sm font-medium text-slate-500 dark:text-slate-400">
        Scorecard will populate as deliveries arrive.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {scorecard.inningsList.map((inn) => (
        <section key={inn.innings} className="kb-card overflow-hidden">
          <div className="flex items-center justify-between bg-slate-800 px-4 py-2.5 text-white dark:bg-slate-900">
            <h2 className="text-sm font-bold">
              {inn.battingTeam}{' '}
              <span className="text-xs font-medium text-slate-300">· Innings {inn.innings}</span>
            </h2>
            <span className="text-sm font-black tabular-nums">
              {inn.runs}/{inn.wickets}{' '}
              <span className="text-xs font-semibold text-slate-300">({inn.overs})</span>
            </span>
          </div>

          {/* Batting table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                <tr>
                  <th className="py-2 pl-4 pr-2">Batter</th>
                  <th className="px-2 py-2 text-right">R</th>
                  <th className="px-2 py-2 text-right">B</th>
                  <th className="px-2 py-2 text-right">4s</th>
                  <th className="px-2 py-2 text-right">6s</th>
                  <th className="py-2 pl-2 pr-4 text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800/80">
                {inn.batting.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-5 text-center text-slate-400 dark:text-slate-500">
                      Yet to bat
                    </td>
                  </tr>
                ) : (
                  inn.batting.map((b) => (
                    <tr
                      key={b.name}
                      className={`transition hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                        !b.out ? 'bg-pitch-50/35 dark:bg-pitch-950/25' : ''
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {b.name}
                          {!b.out && (
                            <span className="ml-1 inline-block font-black text-pitch-600 dark:text-pitch-400">*</span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">{b.dismissal}</div>
                      </td>
                      <td className="px-2 py-2.5 text-right font-extrabold text-slate-900 dark:text-white">{b.runs}</td>
                      <td className="px-2 py-2.5 text-right text-slate-600 dark:text-slate-300">{b.balls}</td>
                      <td className="px-2 py-2.5 text-right text-slate-500 dark:text-slate-400">{b.fours}</td>
                      <td className="px-2 py-2.5 text-right text-slate-500 dark:text-slate-400">{b.sixes}</td>
                      <td className="py-2.5 pl-2 pr-4 text-right font-medium text-slate-700 dark:text-slate-300">
                        {b.strikeRate}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Extras */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-y border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-600 tabular-nums dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
            <span>
              <strong className="text-slate-800 dark:text-slate-200">Extras:</strong>{' '}
              <strong className="text-slate-900 dark:text-white">{inn.extras?.total || 0}</strong> (w{' '}
              {inn.extras?.wides || 0}, nb {inn.extras?.noballs || 0}, b {inn.extras?.byes || 0}, lb{' '}
              {inn.extras?.legbyes || 0})
            </span>
            <span>
              Run Rate{' '}
              <strong className="text-pitch-700 dark:text-pitch-400">
                {inn.runRate?.toFixed(2) || '0.00'}
              </strong>
            </span>
          </div>

          {/* Bowling table */}
          {inn.bowling.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                  <tr>
                    <th className="py-2 pl-4 pr-2">Bowler</th>
                    <th className="px-2 py-2 text-right">O</th>
                    <th className="px-2 py-2 text-right">R</th>
                    <th className="px-2 py-2 text-right">W</th>
                    <th className="py-2 pl-2 pr-4 text-right">Econ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800/80">
                  {inn.bowling.map((bw) => (
                    <tr key={bw.name} className="transition hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pl-4 pr-2 font-semibold text-slate-900 dark:text-slate-100">{bw.name}</td>
                      <td className="px-2 py-2.5 text-right text-slate-600 dark:text-slate-300">{bw.overs}</td>
                      <td className="px-2 py-2.5 text-right text-slate-600 dark:text-slate-300">{bw.runsConceded}</td>
                      <td className="px-2 py-2.5 text-right font-extrabold text-cricket-wicket dark:text-rose-400">
                        {bw.wickets}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right font-medium text-slate-700 dark:text-slate-300">
                        {bw.economy.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Fall of wickets */}
          {inn.fallOfWickets?.length > 0 && (
            <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/40">
              <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Fall of Wickets
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] tabular-nums">
                {inn.fallOfWickets.map((f) => (
                  <span
                    key={f.wicketNumber}
                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    <strong className="text-slate-900 dark:text-white">
                      {f.wicketNumber}-{f.score}
                    </strong>{' '}
                    ({f.batter}, {f.over})
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
