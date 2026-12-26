import { useState } from 'react';
import { FastForward, Pause, Play, RotateCcw, Shield } from 'lucide-react';
import { api } from '../lib/api.js';

export function AdminBar({ matchId, isRunning, onActionDone }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const runAction = async (action, extra = {}) => {
    setBusy(true);
    setMsg('');
    try {
      const res = await api.simulate(matchId, { action, ...extra });
      setMsg(
        action === 'step'
          ? `Bowled #${res.ball?.seq} (${res.ball?.label})`
          : action === 'reset'
            ? `Reset to cycle #${res.cycle}`
            : `Simulator ${res.status}`
      );
      onActionDone?.(action, res);
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/80 bg-amber-50 px-3.5 py-2.5 text-xs shadow-sm dark:border-amber-700/60 dark:bg-amber-950/30">
      <div className="flex items-center gap-2 font-bold text-amber-900 dark:text-amber-200">
        <Shield className="h-4 w-4 text-amber-600 dark:text-amber-400" />
        <span>Admin Simulator Controls</span>
        {msg && <span className="font-medium text-amber-800 dark:text-amber-300/90">· {msg}</span>}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => runAction('step')}
          className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 font-bold text-white shadow-sm hover:bg-amber-600 disabled:opacity-50"
        >
          <FastForward className="h-3.5 w-3.5" />
          Step Ball
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => runAction(isRunning ? 'stop' : 'start')}
          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-950"
        >
          {isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {isRunning ? 'Pause' : 'Start'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => runAction('reset')}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          New Cycle
        </button>
      </div>
    </div>
  );
}
