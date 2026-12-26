import { useState } from 'react';
import { Award, CheckCircle2, Lock, Target } from 'lucide-react';
import { api } from '../lib/api.js';

const BUCKETS = [
  { id: '0-5', label: '0–5', desc: 'Quiet over' },
  { id: '6-10', label: '6–10', desc: 'Balanced over' },
  { id: '11+', label: '11+', desc: 'Big over!' },
];

export function PredictionsPanel({
  matchId,
  scorecard,
  user,
  myPredictions,
  leaderboard,
  onPredictionCreated,
  onOpenAuth,
}) {
  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const innings = scorecard?.currentInnings ?? scorecard?.innings ?? 1;
  const nextOver = scorecard?.nextPredictOver;
  const cycle = scorecard?.cycle || 1;

  const alreadyPredictedNext =
    nextOver &&
    myPredictions.some(
      (p) => p.cycle === cycle && p.innings === innings && p.over === nextOver
    );

  const handlePredict = async () => {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!nextOver) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      const data = await api.submitPrediction(matchId, {
        innings,
        over: nextOver,
        bucket: selectedBucket,
      });
      setFeedback({
        type: 'success',
        text: `Locked in ${selectedBucket} runs for Innings ${innings}, Over ${nextOver}!`,
      });
      onPredictionCreated?.(data.prediction);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3 lg:max-h-[calc(100dvh-250px)] lg:overflow-y-auto lg:pr-1">
      {/* Prediction Card */}
      <div className="kb-card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-pitch-600 dark:text-pitch-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Predict Next Over</h2>
          </div>
          {nextOver ? (
            <span className="rounded-full bg-pitch-100 px-2.5 py-0.5 text-[11px] font-bold text-pitch-800 tabular-nums dark:bg-pitch-900/50 dark:text-pitch-200">
              Inn {innings} · Over {nextOver}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
              <Lock className="h-3 w-3" />
              All overs started
            </span>
          )}
        </div>

        <div className="p-3.5">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Exact bucket: <strong className="text-pitch-700 dark:text-pitch-400">10 pts</strong> · Adjacent:{' '}
            <strong className="text-sky-700 dark:text-sky-400">3 pts</strong>. Locked once the over begins.
          </p>

          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {BUCKETS.map((b) => {
              const selected = selectedBucket === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedBucket(b.id)}
                  disabled={!nextOver || alreadyPredictedNext || submitting}
                  className={`rounded-xl border-2 px-2 py-2.5 text-center transition focus:outline-none focus-visible:ring-2 focus-visible:ring-pitch-500 ${
                    selected
                      ? 'border-pitch-600 bg-pitch-50 text-pitch-800 shadow-sm dark:border-pitch-400 dark:bg-pitch-900/40 dark:text-pitch-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-200 dark:hover:border-slate-600'
                  } disabled:opacity-50`}
                >
                  <div className="text-base font-black tabular-nums">{b.label}</div>
                  <div className="mt-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">{b.desc}</div>
                </button>
              );
            })}
          </div>

          {feedback && (
            <div
              role="status"
              className={`mt-2.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                feedback.type === 'success'
                  ? 'border-pitch-200 bg-pitch-50 text-pitch-800 dark:border-pitch-700/60 dark:bg-pitch-900/40 dark:text-pitch-200'
                  : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/60 dark:bg-rose-900/30 dark:text-rose-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <button
            type="button"
            onClick={handlePredict}
            disabled={!nextOver || alreadyPredictedNext || submitting}
            className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl bg-pitch-600 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-pitch-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
          >
            {alreadyPredictedNext ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                Predicted for Over {nextOver}
              </>
            ) : !user ? (
              'Sign in to Predict'
            ) : submitting ? (
              'Locking in…'
            ) : nextOver ? (
              `Lock ${selectedBucket} runs for Over ${nextOver}`
            ) : (
              'Waiting for next innings'
            )}
          </button>
        </div>
      </div>

      {/* My Recent Predictions */}
      {user && myPredictions.length > 0 && (
        <div className="kb-card p-4">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Your Picks
          </h3>
          <ul className="mt-2.5 space-y-2">
            {myPredictions.slice(0, 6).map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs tabular-nums dark:border-slate-800 dark:bg-slate-900/50"
              >
                <div>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    Inn {p.innings} · Ov {p.over}
                  </span>
                  <span className="ml-2 rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700">
                    Pick: {p.bucket}
                  </span>
                  {p.status === 'scored' && (
                    <span className="ml-1.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      Actual: {p.actualRuns} ({p.actualBucket})
                    </span>
                  )}
                </div>
                {p.status === 'scored' ? (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                      p.points === 10
                        ? 'bg-pitch-100 text-pitch-800 dark:bg-pitch-900/50 dark:text-pitch-200'
                        : p.points === 3
                          ? 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    +{p.points}
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                    Pending
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Live Leaderboard */}
      <div className="kb-card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/60">
          <Award className="h-4 w-4 text-amber-500" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Leaderboard</h3>
        </div>
        {leaderboard.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No scored predictions yet. Make a pick for the next over to top the board!
          </p>
        ) : (
          <>
            {/* Top-3 Podium Highlight */}
            <div className="grid grid-cols-3 gap-2 border-b border-slate-100 bg-gradient-to-b from-amber-50/60 to-white px-3.5 py-3 dark:border-slate-800 dark:from-amber-950/20 dark:to-[#131b24]">
              {leaderboard.slice(0, 3).map((entry) => (
                <div
                  key={entry.userId}
                  className={`rounded-xl border px-2 py-2.5 text-center ${
                    entry.rank === 1
                      ? 'border-amber-300 bg-amber-50 shadow-sm dark:border-amber-600/60 dark:bg-amber-950/35'
                      : entry.rank === 2
                        ? 'border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60'
                        : 'border-orange-200 bg-orange-50/70 dark:border-orange-800/60 dark:bg-orange-950/25'
                  }`}
                >
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    #{entry.rank}
                  </div>
                  <div className="mt-0.5 truncate text-xs font-extrabold text-slate-900 dark:text-white">
                    {entry.userName}
                  </div>
                  <div className="mt-0.5 text-sm font-black text-pitch-700 tabular-nums dark:text-pitch-400">
                    {entry.points} <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">pts</span>
                  </div>
                </div>
              ))}
            </div>

            <ol className="divide-y divide-slate-100 dark:divide-slate-800">
              {leaderboard.map((entry) => {
                const isMe = user && user.id === entry.userId;
                return (
                  <li
                    key={entry.userId}
                    className={`flex items-center justify-between px-4 py-2.5 text-xs tabular-nums ${
                      isMe ? 'bg-pitch-50/60 dark:bg-pitch-950/30' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black shadow-sm ${
                          entry.rank === 1
                            ? 'bg-amber-400 text-slate-900'
                            : entry.rank === 2
                              ? 'bg-slate-300 text-slate-800'
                              : entry.rank === 3
                                ? 'bg-amber-700 text-white'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {entry.rank}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-bold text-slate-900 dark:text-white">
                          {entry.userName}
                          {isMe && (
                            <span className="ml-1.5 text-[10px] font-bold text-pitch-700 dark:text-pitch-400">
                              (you)
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {entry.exactHits} exact · {entry.nearHits} near
                        </div>
                      </div>
                    </div>
                    <span className="text-sm font-black text-pitch-700 dark:text-pitch-400">
                      {entry.points} pts
                    </span>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </div>
    </div>
  );
}
