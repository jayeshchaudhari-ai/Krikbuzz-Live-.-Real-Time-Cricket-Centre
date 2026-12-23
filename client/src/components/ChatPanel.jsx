import { useEffect, useRef, useState } from 'react';
import { Send, ShieldAlert, MessageSquare } from 'lucide-react';
import { api } from '../lib/api.js';

export function ChatPanel({ matchId, user, messages, onMessageSent, onOpenAuth }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    const clean = text.trim();
    if (!clean) return;

    setSending(true);
    setError(null);
    try {
      const data = await api.sendChat(matchId, clean);
      setText('');
      onMessageSent?.(data.message);
    } catch (err) {
      if (err.status === 422) {
        setError({
          kind: 'moderation',
          text: err.message || 'Blocked by AI moderation.',
        });
      } else if (err.status === 429) {
        setError({
          kind: 'ratelimit',
          text: err.message || 'Slow down! Max 5 messages per 10 seconds.',
        });
      } else {
        setError({ kind: 'general', text: err.message });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-[480px] flex-col rounded-xl border border-slate-800 bg-stadium-900 overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-bold text-white">Fan Chat</h2>
        </div>
        <span className="text-[10px] font-medium text-slate-500">
          AI moderated · 5 msgs / 10s
        </span>
      </div>

      {/* Messages */}
      <div
        className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5"
        role="log"
        aria-live="polite"
        aria-label="Live fan chat messages"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500">
            <p className="font-medium text-slate-400">Quiet in the stands!</p>
            <p className="mt-1">Drop the first reaction to the match.</p>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = user && m.userId === user.id;
            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span className="font-semibold text-slate-300">{m.userName}</span>
                  {m.userRole === 'admin' && (
                    <span className="rounded bg-amber-500/20 px-1 py-0.2 text-[9px] font-bold uppercase text-amber-300">
                      Admin
                    </span>
                  )}
                </div>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                    isMine
                      ? 'rounded-br-sm bg-emerald-500 text-stadium-950 font-medium'
                      : 'rounded-bl-sm bg-stadium-800 text-slate-100'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Error banner */}
      {error && (
        <div
          role="alert"
          className={`mx-3 mb-2 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
            error.kind === 'moderation'
              ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
              : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
          }`}
        >
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{error.text}</span>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-slate-800 bg-stadium-950/60 p-2.5"
      >
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={400}
          placeholder={user ? 'Cheer, react, banter cleanly…' : 'Sign in to join fan chat'}
          aria-label="Fan chat message"
          onFocus={() => {
            if (!user) onOpenAuth();
          }}
          className="flex-1 rounded-xl border border-slate-700/80 bg-stadium-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || (user && !text.trim())}
          aria-label="Send message"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-stadium-950 transition hover:bg-emerald-400 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
