import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ClipboardList,
  MessageSquare,
  Sparkles,
  Target,
} from 'lucide-react';
import {
  api,
  clearSession,
  getStoredUser,
  loadOfflineMatchCache,
  saveOfflineMatchCache,
  setSession,
} from './lib/api.js';
import { useMatchSocket } from './lib/useMatchSocket.js';
import { ScoreboardHeader } from './components/ScoreboardHeader.jsx';
import { BallFeed } from './components/BallFeed.jsx';
import { ScorecardPanel } from './components/ScorecardPanel.jsx';
import { PredictionsPanel } from './components/PredictionsPanel.jsx';
import { ChatPanel } from './components/ChatPanel.jsx';
import { AskPanel } from './components/AskPanel.jsx';
import { AuthModal } from './components/AuthModal.jsx';
import { AdminBar } from './components/AdminBar.jsx';

const MATCH_ID = 'demo';

const MOBILE_TABS = [
  { id: 'feed', label: 'Feed', icon: Activity },
  { id: 'scorecard', label: 'Card', icon: ClipboardList },
  { id: 'predict', label: 'Predict', icon: Target },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', icon: Sparkles },
];

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

export default function App() {
  const [user, setUser] = useState(() => getStoredUser());
  const [authOpen, setAuthOpen] = useState(false);

  const [match, setMatch] = useState(null);
  const [scorecard, setScorecard] = useState(null);
  const [balls, setBalls] = useState([]);
  const [inningsSummaries, setInningsSummaries] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [myPredictions, setMyPredictions] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isOfflineCache, setIsOfflineCache] = useState(false);
  const [activeTab, setActiveTab] = useState('feed');
  const [rightTab, setRightTab] = useState('predict');
  const [leftTab, setLeftTab] = useState('feed');
  const [pushEnabled, setPushEnabled] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((text) => {
    setToast(text);
    setTimeout(() => setToast((curr) => (curr === text ? null : curr)), 3500);
  }, []);

  const refreshMatch = useCallback(async () => {
    try {
      const data = await api.getMatch(MATCH_ID);
      setMatch(data);
      setScorecard(data.scorecard);
      setInningsSummaries(data.inningsSummaries || []);
      setIsOfflineCache(false);
      saveOfflineMatchCache(MATCH_ID, {
        match: data,
        scorecard: data.scorecard,
        inningsSummaries: data.inningsSummaries || [],
      });
    } catch (err) {
      const cached = loadOfflineMatchCache(MATCH_ID);
      if (cached) {
        setMatch(cached.match);
        setScorecard(cached.scorecard);
        setInningsSummaries(cached.inningsSummaries || []);
        setIsOfflineCache(true);
      } else {
        setError(err.message || 'Unable to load match data');
      }
    }
  }, []);

  const refreshLeaderboard = useCallback(async () => {
    try {
      const data = await api.getLeaderboard(MATCH_ID);
      setLeaderboard(data.leaderboard || []);
    } catch {
      // ignore offline
    }
  }, []);

  const refreshMyPredictions = useCallback(async () => {
    if (!getStoredUser()) {
      setMyPredictions([]);
      return;
    }
    try {
      const data = await api.getMyPredictions(MATCH_ID);
      setMyPredictions(data.predictions || []);
    } catch {
      // ignore
    }
  }, []);

  // Initial load
  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      await Promise.all([
        refreshMatch(),
        refreshLeaderboard(),
        refreshMyPredictions(),
        api
          .getChat(MATCH_ID)
          .then((d) => mounted && setChatMessages(d.messages || []))
          .catch(() => {}),
      ]);
      if (mounted) setLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, [refreshMatch, refreshLeaderboard, refreshMyPredictions]);

  // WebSocket hub with gap-free replay
  const { status: wsStatus, serverId } = useMatchSocket(MATCH_ID, {
    onBall: (ball) => {
      setBalls((prev) => {
        if (prev.some((b) => b.seq === ball.seq)) return prev;
        const next = [...prev, ball].sort((a, b) => a.seq - b.seq);
        return next.slice(-150);
      });
      if (ball.scoreboard) {
        setScorecard((prev) => {
          const merged = { ...(prev || {}), ...ball.scoreboard };
          saveOfflineMatchCache(MATCH_ID, {
            match,
            scorecard: merged,
            inningsSummaries,
          });
          return merged;
        });
      }
      // Refresh full batting/bowling tables when over completes or wicket falls
      if (ball.isWicket || (ball.isLegal && ball.scoreboard?.legalBalls % 6 === 0)) {
        refreshMatch();
        refreshMyPredictions();
      }
    },
    onCommentary: (evt) => {
      setBalls((prev) =>
        prev.map((b) =>
          b.seq === evt.seq
            ? { ...b, commentary: evt.commentary, commentarySource: evt.source }
            : b
        )
      );
    },
    onChat: (msg) => {
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg].slice(-100);
      });
    },
    onLeaderboard: (evt) => {
      if (evt.leaderboard) {
        setLeaderboard(evt.leaderboard);
      } else {
        refreshLeaderboard();
      }
      refreshMyPredictions();
      showToast(`Over ${evt.over} scored (${evt.actualRuns} runs)! Leaderboard updated.`);
    },
    onInningsSummary: (evt) => {
      setInningsSummaries((prev) => [...prev.slice(-9), evt]);
      refreshMatch();
    },
    onMatchCycle: (evt) => {
      showToast(evt.message || `New match cycle #${evt.cycle} started!`);
      refreshMatch();
      refreshMyPredictions();
    },
  });

  const handleAuthSuccess = (token, newUser) => {
    setSession(token, newUser);
    setUser(newUser);
    showToast(`Welcome, ${newUser.name}!`);
    refreshMyPredictions();
  };

  const handleLogout = () => {
    clearSession();
    setUser(null);
    setMyPredictions([]);
    showToast('Signed out');
  };

  const handleTogglePush = async () => {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      showToast('Push notifications are not supported in this browser.');
      return;
    }

    try {
      const keyData = await api.getPushPublicKey();
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        showToast('Notification permission denied.');
        return;
      }

      if (!keyData.configured || !keyData.publicKey) {
        setPushEnabled(true);
        showToast('Wicket alerts enabled (configure VAPID keys on server for background push).');
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      });

      await api.subscribePush({ matchId: MATCH_ID, subscription: sub.toJSON() });
      setPushEnabled(true);
      showToast('Wicket push notifications enabled!');
    } catch (err) {
      showToast(err.message || 'Could not enable push alerts.');
    }
  };

  const handlePredictionCreated = (pred) => {
    setMyPredictions((prev) => [pred, ...prev]);
  };

  const handleChatSent = (msg) => {
    setChatMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg];
    });
  };

  return (
    <div className="min-h-screen bg-stadium-950 text-slate-100 pb-20 lg:pb-8">
      <ScoreboardHeader
        match={match}
        scorecard={scorecard}
        wsStatus={wsStatus}
        serverId={serverId}
        isOfflineCache={isOfflineCache}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
        pushEnabled={pushEnabled}
        onTogglePush={handleTogglePush}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-40 -translate-x-1/2 rounded-full border border-emerald-500/40 bg-stadium-900/95 px-4 py-2 text-xs font-semibold text-emerald-200 shadow-xl backdrop-blur lg:bottom-6"
        >
          {toast}
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 pt-4">
        {user?.role === 'admin' && (
          <AdminBar
            matchId={MATCH_ID}
            isRunning={Boolean(match?.simulatorRunning)}
            onActionDone={(action, res) => {
              if (action === 'start' || action === 'stop') {
                setMatch((prev) =>
                  prev ? { ...prev, simulatorRunning: res.simulatorRunning } : prev
                );
              }
              refreshMatch();
            }}
          />
        )}

        {/* Mobile single-column tabbed view */}
        <div className="lg:hidden">
          {activeTab === 'feed' && (
            <BallFeed
              balls={balls}
              inningsSummaries={inningsSummaries}
              loading={loading}
              error={error}
            />
          )}
          {activeTab === 'scorecard' && <ScorecardPanel scorecard={scorecard} />}
          {activeTab === 'predict' && (
            <PredictionsPanel
              matchId={MATCH_ID}
              scorecard={scorecard}
              user={user}
              myPredictions={myPredictions}
              leaderboard={leaderboard}
              onPredictionCreated={handlePredictionCreated}
              onOpenAuth={() => setAuthOpen(true)}
            />
          )}
          {activeTab === 'chat' && (
            <ChatPanel
              matchId={MATCH_ID}
              user={user}
              messages={chatMessages}
              onMessageSent={handleChatSent}
              onOpenAuth={() => setAuthOpen(true)}
            />
          )}
          {activeTab === 'ask' && <AskPanel matchId={MATCH_ID} />}
        </div>

        {/* Desktop 2-column stadium command centre */}
        <div className="hidden lg:grid lg:grid-cols-12 lg:gap-5">
          <div className="col-span-7 space-y-3">
            <div className="inline-flex rounded-xl border border-slate-800 bg-stadium-900 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setLeftTab('feed')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${
                  leftTab === 'feed'
                    ? 'bg-emerald-500 text-stadium-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Activity className="h-3.5 w-3.5" />
                Live Ball-by-Ball
              </button>
              <button
                type="button"
                onClick={() => setLeftTab('scorecard')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${
                  leftTab === 'scorecard'
                    ? 'bg-emerald-500 text-stadium-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ClipboardList className="h-3.5 w-3.5" />
                Full Scorecard
              </button>
            </div>

            {leftTab === 'feed' ? (
              <BallFeed
                balls={balls}
                inningsSummaries={inningsSummaries}
                loading={loading}
                error={error}
              />
            ) : (
              <ScorecardPanel scorecard={scorecard} />
            )}
          </div>

          <div className="col-span-5 space-y-3">
            <div className="grid grid-cols-3 rounded-xl border border-slate-800 bg-stadium-900 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setRightTab('predict')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                  rightTab === 'predict'
                    ? 'bg-emerald-500 text-stadium-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Target className="h-3.5 w-3.5" />
                Predict
              </button>
              <button
                type="button"
                onClick={() => setRightTab('chat')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                  rightTab === 'chat'
                    ? 'bg-emerald-500 text-stadium-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Chat
              </button>
              <button
                type="button"
                onClick={() => setRightTab('ask')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                  rightTab === 'ask'
                    ? 'bg-violet-500 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Ask AI
              </button>
            </div>

            <div className="sticky top-36">
              {rightTab === 'predict' && (
                <PredictionsPanel
                  matchId={MATCH_ID}
                  scorecard={scorecard}
                  user={user}
                  myPredictions={myPredictions}
                  leaderboard={leaderboard}
                  onPredictionCreated={handlePredictionCreated}
                  onOpenAuth={() => setAuthOpen(true)}
                />
              )}
              {rightTab === 'chat' && (
                <ChatPanel
                  matchId={MATCH_ID}
                  user={user}
                  messages={chatMessages}
                  onMessageSent={handleChatSent}
                  onOpenAuth={() => setAuthOpen(true)}
                />
              )}
              {rightTab === 'ask' && <AskPanel matchId={MATCH_ID} />}
            </div>
          </div>
        </div>
      </main>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Match centre navigation"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-stadium-950/95 backdrop-blur-xl lg:hidden"
      >
        <div className="grid grid-cols-5">
          {MOBILE_TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-semibold transition ${
                  active
                    ? id === 'ask'
                      ? 'text-violet-300'
                      : 'text-emerald-400'
                    : 'text-slate-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />
    </div>
  );
}
