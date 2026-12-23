export function ScorecardPanel({ scorecard }) {
  if (!scorecard || !scorecard.inningsList?.length) {
    return (
      <div className="rounded-xl border border-slate-800 bg-stadium-900 p-8 text-center text-sm text-slate-400">
        Scorecard will populate as deliveries arrive.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {scorecard.inningsList.map((inn) => (
        <section
          key={inn.innings}
          className="rounded-xl border border-slate-800 bg-stadium-900 overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-slate-800 bg-stadium-800/70 px-4 py-2.5">
            <h2 className="text-sm font-bold text-white">
              {inn.battingTeam} <span className="text-xs font-medium text-slate-400">· Innings {inn.innings}</span>
            </h2>
            <span className="text-sm font-black text-emerald-300 tabular-nums">
              {inn.runs}/{inn.wickets} <span className="text-xs font-semibold text-slate-300">({inn.overs})</span>
            </span>
          </div>

          {/* Batting table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800/70 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2 pl-4 pr-2 font-semibold">Batter</th>
                  <th className="px-2 py-2 text-right font-semibold">R</th>
                  <th className="px-2 py-2 text-right font-semibold">B</th>
                  <th className="px-2 py-2 text-right font-semibold">4s</th>
                  <th className="px-2 py-2 text-right font-semibold">6s</th>
                  <th className="py-2 pl-2 pr-4 text-right font-semibold">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 tabular-nums">
                {inn.batting.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-slate-500">
                      Yet to bat
                    </td>
                  </tr>
                ) : (
                  inn.batting.map((b) => (
                    <tr key={b.name} className="hover:bg-slate-800/30">
                      <td className="py-2 pl-4 pr-2">
                        <div className="font-semibold text-slate-100">
                          {b.name}
                          {!b.out && <span className="ml-1 text-emerald-400">*</span>}
                        </div>
                        <div className="text-[10px] text-slate-500">{b.dismissal}</div>
                      </td>
                      <td className="px-2 py-2 text-right font-bold text-white">{b.runs}</td>
                      <td className="px-2 py-2 text-right text-slate-300">{b.balls}</td>
                      <td className="px-2 py-2 text-right text-slate-400">{b.fours}</td>
                      <td className="px-2 py-2 text-right text-slate-400">{b.sixes}</td>
                      <td className="py-2 pl-2 pr-4 text-right text-slate-300">{b.strikeRate}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Extras */}
          <div className="flex items-center justify-between border-t border-slate-800/70 bg-stadium-950/40 px-4 py-2 text-[11px] text-slate-400 tabular-nums">
            <span>
              Extras: <strong className="text-slate-200">{inn.extras?.total || 0}</strong>{' '}
              (w {inn.extras?.wides || 0}, nb {inn.extras?.noballs || 0}, b {inn.extras?.byes || 0}, lb {inn.extras?.legbyes || 0})
            </span>
            <span>
              RR <strong className="text-emerald-300">{inn.runRate?.toFixed(2) || '0.00'}</strong>
            </span>
          </div>

          {/* Bowling table */}
          {inn.bowling.length > 0 && (
            <div className="border-t border-slate-800 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800/70 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-2 pl-4 pr-2 font-semibold">Bowler</th>
                    <th className="px-2 py-2 text-right font-semibold">O</th>
                    <th className="px-2 py-2 text-right font-semibold">R</th>
                    <th className="px-2 py-2 text-right font-semibold">W</th>
                    <th className="py-2 pl-2 pr-4 text-right font-semibold">Econ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 tabular-nums">
                  {inn.bowling.map((bw) => (
                    <tr key={bw.name} className="hover:bg-slate-800/30">
                      <td className="py-2 pl-4 pr-2 font-semibold text-slate-200">{bw.name}</td>
                      <td className="px-2 py-2 text-right text-slate-300">{bw.overs}</td>
                      <td className="px-2 py-2 text-right text-slate-300">{bw.runsConceded}</td>
                      <td className="px-2 py-2 text-right font-bold text-rose-300">{bw.wickets}</td>
                      <td className="py-2 pl-2 pr-4 text-right text-slate-300">{bw.economy.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Fall of wickets */}
          {inn.fallOfWickets?.length > 0 && (
            <div className="border-t border-slate-800/70 px-4 py-2 text-[11px] text-slate-400">
              <span className="font-semibold text-slate-300">Fall of wickets: </span>
              {inn.fallOfWickets
                .map((f) => `${f.wicketNumber}-${f.score} (${f.batter}, ${f.over})`)
                .join(' · ')}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
