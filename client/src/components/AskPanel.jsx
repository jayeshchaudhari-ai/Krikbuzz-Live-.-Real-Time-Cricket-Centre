import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Sparkles, ShieldCheck } from 'lucide-react';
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
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [history.length, loading]);

  useEffect(() => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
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

    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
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
    <div className="flex h-[480px] flex-col rounded-xl border border-slate-800 bg-stadium-900 overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-violet-400" />
          <h2 className="text-sm font-bold text-white">Ask the Match</h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
          <ShieldCheck className="h-3 w-3" />
          Data-grounded
        </span>
      </div>

      {/* Answer area */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {history.length === 0 ? (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-slate-400">
              Ask anything about this live match. Every answer is grounded strictly in stored ball-by-ball stats — if the data can&apos;t answer it, I&apos;ll say so.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => ask(s)}
                  className="rounded-full border border-slate-700/80 bg-stadium-800 px-3 py-1.5 text-[11px] font-medium text-slate-200 transition hover:border-violet-400/60 hover:text-violet-200"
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
                <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-violet-600/85 px-3 py-2 text-xs font-medium text-white">
                  {item.q}
                </p>
              </div>
              <div className="flex justify-start">
                <div className="max-w-[90%] rounded-2xl rounded-bl-sm border border-slate-800 bg-stadium-800 px-3 py-2 text-xs leading-relaxed text-slate-100">
                  {item.loading ? (
                    <span className="inline-flex items-center gap-1.5 text-slate-400">
                      <Sparkles className="h-3.5 w-3.5 animate-pulse text-violet-400" />
                      Checking match scorecard…
                    </span>
                  ) : item.error ? (
                    <span className="text-rose-300">{item.error}</span>
                  ) : (
                    <>
                      <p>{item.answer}</p>
                      <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-500">
                        <span>
                          {item.source === 'gemini'
                            ? 'Gemini AI'
                            : item.source === 'groq'
                              ? 'Groq AI'
                              : 'Verified stats engine'}
                        </span>
                        {item.refused && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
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
        <div ref={endRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
        className="flex items-center gap-2 border-t border-slate-800 bg-stadium-950/60 p-2.5"
      >
        {voiceSupported && (
          <button
            type="button"
            onClick={toggleVoice}
            aria-label={listening ? 'Stop voice input' : 'Ask with your voice'}
            title={listening ? 'Listening…' : 'Voice Ask'}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
              listening
                ? 'border-rose-400 bg-rose-500/20 text-rose-300 animate-pulse'
                : 'border-slate-700/80 bg-stadium-900 text-slate-300 hover:border-violet-400 hover:text-violet-300'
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
          className="flex-1 rounded-xl border border-slate-700/80 bg-stadium-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-violet-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Submit question"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500 text-white transition hover:bg-violet-400 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
