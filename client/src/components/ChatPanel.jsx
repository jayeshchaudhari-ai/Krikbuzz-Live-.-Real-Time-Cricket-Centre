import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, ShieldAlert } from 'lucide-react';
import { api } from '../lib/api.js';

const QUICK_REACTIONS = ['👏 Great shot!', '🔥 What a ball!', '6️⃣ Massive SIX!', '💀 WICKET!', '🏆 Let’s go!'];

const AVATAR_COLORS = [
  'bg-pitch-600',
  'bg-sky-600',
  'bg-violet-600',
  'bg-amber-600',
  'bg-rose-600',
  'bg-indigo-600',
];

function avatarColor(name = '') {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash += name.charCodeAt(i);
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function ChatPanel({ matchId, user, messages, onMessageSent, onOpenAuth }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const listRef = useRef(null);

  // Scroll only the internal chat pane — never jump the whole page window
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const sendText = async (rawText) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    const clean = String(rawText || '').trim();
    if (!clean || sending) return;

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

  const handleSubmit = async (e) => {
    e.preventDefault();
    await sendText(text);
  };

  return (
    <div className="kb-card flex h-[calc(100dvh-285px)] min-h-[340px] max-h-[540px] flex-col overflow-hidden lg:h-[calc(100dvh-250px)]">
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-pitch-600 dark:text-pitch-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Fan Chat</h2>
        </div>
        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-500 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700">
          AI moderated · 5 / 10s
        </span>
      </div>

      {/* Messages */}
      <div
        ref={listRef}
        className="flex-1 space-y-2.5 overflow-y-auto bg-slate-50/50 px-3.5 py-3 dark:bg-[#0e151d]"
        role="log"
        aria-live="polite"
        aria-label="Live fan chat messages"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400">
            <p className="font-bold text-slate-700 dark:text-slate-200">Quiet in the stands!</p>
            <p className="mt-1">Drop the first reaction to the match.</p>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = user && m.userId === user.id;
            const initial = (m.userName || '?').trim().charAt(0).toUpperCase();
            return (
              <div
                key={m.id}
                className={`flex items-end gap-2 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}
              >
                {!isMine && (
                  <div
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-black text-white shadow-sm ${avatarColor(m.userName)}`}
                    aria-hidden="true"
                  >
                    {initial}
                  </div>
                )}
                <div className={`flex max-w-[82%] flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                  <div className="mb-0.5 flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                    <span className="font-bold text-slate-700 dark:text-slate-300">{m.userName}</span>
                    {m.userRole === 'admin' && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.2 text-[9px] font-extrabold uppercase text-amber-800 ring-1 ring-amber-300/70 dark:bg-amber-900/50 dark:text-amber-300 dark:ring-amber-700/60">
                        Admin
                      </span>
                    )}
                  </div>
                  <div
                    className={`rounded-2xl px-3.5 py-2 text-xs leading-relaxed shadow-sm ${
                      isMine
                        ? 'rounded-br-sm bg-pitch-600 font-medium text-white'
                        : 'rounded-bl-sm border border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-[#1a2430] dark:text-slate-100'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Quick one-tap reactions */}
      <div className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto border-t border-slate-100 bg-slate-50 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900/60">
        {QUICK_REACTIONS.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={sending}
            onClick={() => sendText(chip)}
            className="shrink-0 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-700 transition hover:border-pitch-500 hover:bg-pitch-50 hover:text-pitch-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-pitch-500 dark:hover:bg-pitch-900/40 dark:hover:text-pitch-200"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Error banner */}
      {error && (
        <div
          role="alert"
          className={`mx-3 mb-2 flex shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
            error.kind === 'moderation'
              ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/60 dark:bg-rose-900/30 dark:text-rose-200'
              : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-900/30 dark:text-amber-200'
          }`}
        >
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{error.text}</span>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="flex shrink-0 items-center gap-2 border-t border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#131b24]"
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
          className="flex-1 rounded-full border border-slate-300 bg-slate-50 px-4 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-pitch-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder-slate-500 dark:focus:border-pitch-500 dark:focus:bg-slate-900"
        />
        <button
          type="submit"
          disabled={sending || (user && !text.trim())}
          aria-label="Send message"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-pitch-600 text-white shadow-sm transition hover:bg-pitch-700 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
