import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { api } from '../lib/api.js';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'What is the run rate?',
  'Last over summary?',
  "What's the weather in Mumbai?",
];

export function AskPanel({ matchId }) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const recognitionRef = useRef(null);
  const listRef = useRef(null);

  // Scroll only the internal answer pane — never jump the browser window
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [history.length, loading]);

  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      setVoiceSupported(true);
    }
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const ask = async (rawQ) => {
    const q = String(rawQ || '').trim();
    if (!q || loading) return;

    setLoading(true);
    setQuestion('');
    const id = `${Date.now()}-${Math.random()}`;
    setHistory((prev) => [...prev, { id, q, answer: null, loading: true }]);

    try {
      const res = await api.askMatch(matchId, q);
      setHistory((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                loading: false,
                answer: res.answer,
                source: res.source,
                refused: res.refused,
              }
            : item
        )
      );
    } catch (err) {
      setHistory((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                loading: false,
                error: err.message || 'Unable to query match analyst.',
              }
            : item
        )
      );
    } finally {
      setLoading(false);
    }
  };

  // Bonus: Voice "Ask the match" using Web Speech API
  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const rec = new SpeechRecognition();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setQuestion(transcript);
        ask(transcript);
      }
    };

    recognitionRef.current = rec;
    rec.start();
  };

  return (
    <div className="kb-card flex h-[calc(100dvh-285px)] min-h-[340px] max-h-[540px] flex-col overflow-hidden lg:h-[calc(100dvh-250px)]">
      <div className="flex shrink-0 items-center justify-between border-b border-violet-100 bg-gradient-to-r from-violet-50 to-slate-50 px-4 py-2.5 dark:border-slate-800 dark:from-violet-950/40 dark:to-slate-900/60">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-cricket-six dark:text-violet-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Ask the Match</h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-pitch-100 px-2 py-0.5 text-[10px] font-bold text-pitch-800 dark:bg-pitch-900/50 dark:text-pitch-200">
          <ShieldCheck className="h-3 w-3" />
          Data-grounded
        </span>
      </div>

      {/* Answer area */}
      <div
        ref={listRef}
        className="flex-1 space-y-3 overflow-y-auto bg-slate-50/40 p-3.5 dark:bg-[#0e151d]"
      >
        {history.length === 0 ? (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Ask anything about this live match. Every answer is grounded strictly in stored
              ball-by-ball stats — if the data can&apos;t answer it, I&apos;ll say so.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => ask(s)}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 shadow-sm transition hover:border-cricket-six/50 hover:bg-violet-50 hover:text-cricket-six dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-violet-400/60 dark:hover:bg-violet-900/30 dark:hover:text-violet-300"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          history.map((item) => (
            <div key={item.id} className="space-y-1.5">
              <div className="flex justify-end">
                <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-cricket-six px-3.5 py-2 text-xs font-medium text-white shadow-sm">
                  {item.q}
                </p>
              </div>
              <div className="flex justify-start">
                <div className="max-w-[90%] rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-slate-800 shadow-sm dark:border-slate-700 dark:bg-[#1a2430] dark:text-slate-100">
                  {item.loading ? (
                    <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                      <Sparkles className="h-3.5 w-3.5 animate-pulse text-cricket-six dark:text-violet-400" />
                      Checking match scorecard…
                    </span>
                  ) : item.error ? (
                    <span className="font-medium text-rose-700 dark:text-rose-300">{item.error}</span>
                  ) : (
                    <>
                      <p>{item.answer}</p>
                      <div className="mt-1.5 flex items-center gap-2 text-[10px] font-medium text-slate-400 dark:text-slate-500">
                        <span>
                          {item.source === 'gemini'
                            ? 'Gemini AI'
                            : item.source === 'groq'
                              ? 'Groq AI'
                              : 'Verified stats engine'}
                        </span>
                        {item.refused && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                            Out of scope
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
        className="flex shrink-0 items-center gap-2 border-t border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#131b24]"
      >
        {voiceSupported && (
          <button
            type="button"
            onClick={toggleVoice}
            aria-label={listening ? 'Stop voice input' : 'Ask with your voice'}
            title={listening ? 'Listening…' : 'Voice Ask'}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition ${
              listening
                ? 'border-rose-400 bg-rose-50 text-rose-600 animate-pulse dark:bg-rose-900/40 dark:text-rose-300'
                : 'border-slate-300 bg-slate-50 text-slate-600 hover:border-cricket-six hover:text-cricket-six dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-violet-400 dark:hover:text-violet-300'
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
        )}
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={listening ? 'Listening… speak now' : 'Ask who is top scorer…'}
          aria-label="Ask a question about the match"
          className="flex-1 rounded-full border border-slate-300 bg-slate-50 px-4 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-cricket-six focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder-slate-500 dark:focus:border-violet-400"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Submit question"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cricket-six text-white shadow-sm transition hover:bg-violet-800 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
