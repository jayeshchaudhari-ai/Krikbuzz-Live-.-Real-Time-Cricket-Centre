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

  const innings = scorecard?.currentInnings || 1;
  const nextOver = scorecard?.nextPredictOver;
  const cycle = scorecard?.cycle || 1;

  const alreadyPredictedNext =
    nextOver &&
    myPredictions.some(
      (p) =>
        p.cycle === cycle &&
        p.innings === innings &&
        p.over === nextOver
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
    <div className="space-y-4">
      {/* Prediction Card */}
      <div className="rounded-xl border border-slate-800 bg-stadium-900 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-white">Predict Next Over</h2>
          </div>
          {nextOver ? (
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 tabular-nums">
              Inn {innings} · Over {nextOver}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-400">
              <Lock className="h-3 w-3" />
              All overs started
            </span>
          )}
        </div>

        <p className="mt-1 text-xs text-slate-400">
          Exact bucket: <strong className="text-emerald-300">10 pts</strong> · Adjacent: <strong className="text-sky-300">3 pts</strong>. Locked once the over begins.
        </p>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {BUCKETS.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setSelectedBucket(b.id)}
              disabled={!nextOver || alreadyPredictedNext || submitting}
              className={`rounded-xl border px-2 py-3 text-center transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                selectedBucket === b.id
                  ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-700/80 bg-stadium-800/70 text-slate-300 hover:border-slate-600'
              } disabled:opacity-50`}
            >
              <div className="text-base font-black tabular-nums">{b.label}</div>
              <div className="mt-0.5 text-[10px] text-slate-400">{b.desc}</div>
            </button>
          ))}
        </div>

        {feedback && (
          <div
            role="status"
            className={`mt-3 rounded-lg px-3 py-2 text-xs font-medium ${
              feedback.type === 'success'
                ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/30'
                : 'bg-rose-500/15 text-rose-200 border border-rose-500/30'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <button
          type="button"
          onClick={handlePredict}
          disabled={!nextOver || alreadyPredictedNext || submitting}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-stadium-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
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

      {/* My Recent Predictions */}
      {user && myPredictions.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-stadium-900 p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Your Picks
          </h3>
          <ul className="mt-2.5 space-y-2">
            {myPredictions.slice(0, 6).map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-stadium-800/40 px-3 py-2 text-xs tabular-nums"
              >
                <div>
                  <span className="font-semibold text-slate-200">
                    Inn {p.innings} · Ov {p.over}
                  </span>
                  <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                    Pick: {p.bucket}
                  </span>
                  {p.status === 'scored' && (
                    <span className="ml-1.5 text-[10px] text-slate-400">
                      Actual: {p.actualRuns} ({p.actualBucket})
                    </span>
                  )}
                </div>
                {p.status === 'scored' ? (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      p.points === 10
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : p.points === 3
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    +{p.points}
                  </span>
                ) : (
                  <span className="text-[10px] font-medium text-amber-300">Pending</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Live Leaderboard */}
      <div className="rounded-xl border border-slate-800 bg-stadium-900 p-4">
        <div className="flex items-center gap-2">
          <Award className="h-4 w-4 text-amber-400" />
          <h3 className="text-sm font-bold text-white">Leaderboard</h3>
        </div>
        {leaderboard.length === 0 ? (
          <p className="mt-3 text-center text-xs text-slate-500">
            No scored predictions yet. Make a pick for the next over to top the board!
          </p>
        ) : (
          <ol className="mt-3 divide-y divide-slate-800/80">
            {leaderboard.map((entry) => (
              <li
                key={entry.userId}
                className="flex items-center justify-between py-2 text-xs tabular-nums"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
                      entry.rank === 1
                        ? 'bg-amber-400 text-stadium-950'
                        : entry.rank === 2
                          ? 'bg-slate-300 text-stadium-950'
                          : entry.rank === 3
                            ? 'bg-amber-700 text-white'
                            : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {entry.rank}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-100">
                      {entry.userName}
                      {user && user.id === entry.userId && (
                        <span className="ml-1.5 text-[10px] text-emerald-400">(you)</span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {entry.exactHits} exact · {entry.nearHits} near
                    </div>
                  </div>
                </div>
                <span className="text-sm font-black text-emerald-300">{entry.points}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
