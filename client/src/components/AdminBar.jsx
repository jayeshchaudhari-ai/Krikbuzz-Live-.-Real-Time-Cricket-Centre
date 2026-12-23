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
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-3.5 py-2 text-xs">
      <div className="flex items-center gap-2 font-semibold text-amber-300">
        <Shield className="h-4 w-4" />
        <span>Admin Simulator Controls</span>
        {msg && <span className="font-normal text-amber-100/80">· {msg}</span>}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => runAction('step')}
          className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 font-bold text-stadium-950 hover:bg-amber-400 disabled:opacity-50"
        >
          <FastForward className="h-3.5 w-3.5" />
          Step Ball
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => runAction(isRunning ? 'stop' : 'start')}
          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-stadium-900 px-2.5 py-1.5 font-semibold text-amber-200 hover:bg-stadium-800 disabled:opacity-50"
        >
          {isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {isRunning ? 'Pause' : 'Start'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => runAction('reset')}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-stadium-900 px-2.5 py-1.5 font-semibold text-slate-300 hover:text-white disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          New Cycle
        </button>
      </div>
    </div>
  );
}
