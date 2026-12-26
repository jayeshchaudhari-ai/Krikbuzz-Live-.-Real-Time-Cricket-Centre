import { useCallback, useEffect, useRef, useState } from 'react';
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
  getStoredToken,
  getStoredUser,
  loadOfflineMatchCache,
  saveOfflineMatchCache,
  setSession,
} from './lib/api.js';
import { useMatchSocket } from './lib/useMatchSocket.js';
import { ScoreboardHeader } from './components/ScoreboardHeader.jsx';
import { BallFeed } from './components/BallFeed.jsx';
import { OverRunChart } from './components/OverRunChart.jsx';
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

  const [matchId, setMatchId] = useState(MATCH_ID);
  const [matchesList, setMatchesList] = useState([]);
  const [match, setMatch] = useState(null);
  const [scorecard, setScorecard] = useState(null);
  const [balls, setBalls] = useState([]);
  const [inningsSummaries, setInningsSummaries] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [myPredictions, setMyPredictions] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);

  const [loading, setLoading] = useState(true);
  const [wsReady, setWsReady] = useState(false);
  const [wsInitialSince, setWsInitialSince] = useState(0);
  const [error, setError] = useState('');
  const [isOfflineCache, setIsOfflineCache] = useState(false);
  const [activeTab, setActiveTab] = useState('feed');
  const [rightTab, setRightTab] = useState('predict');
  const [leftTab, setLeftTab] = useState('feed');
  const [pushEnabled, setPushEnabled] = useState(false);
  const pushEnabledRef = useRef(false);
  pushEnabledRef.current = pushEnabled;
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('krikbuzz_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [momentFlash, setMomentFlash] = useState(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('krikbuzz_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);
  const momentTimerRef = useRef(null);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const triggerMomentFlash = useCallback((kind, text) => {
    setMomentFlash({ kind, text });
    if (momentTimerRef.current) clearTimeout(momentTimerRef.current);
    momentTimerRef.current = setTimeout(() => setMomentFlash(null), 2400);
  }, []);

  const showToast = useCallback((text) => {
    setToast(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    if (momentTimerRef.current) clearTimeout(momentTimerRef.current);
  }, []);

  const handleUnauthorized = useCallback(() => {
    clearSession();
    setUser(null);
    setMyPredictions([]);
    showToast('Session expired — please sign in again.');
  }, [showToast]);

  const refreshMatch = useCallback(async () => {
    try {
      const data = await api.getMatch(matchId);
      setMatch(data);
      setScorecard(data.scorecard);
      setInningsSummaries(data.inningsSummaries || []);
      setIsOfflineCache(false);
      saveOfflineMatchCache(matchId, {
        match: data,
        scorecard: data.scorecard,
        inningsSummaries: data.inningsSummaries || [],
      });
    } catch (err) {
      const cached = loadOfflineMatchCache(matchId);
      if (cached) {
        setMatch(cached.match);
        setScorecard(cached.scorecard);
        setInningsSummaries(cached.inningsSummaries || []);
        setIsOfflineCache(true);
      } else {
        setError(err.message || 'Unable to load match data');
      }
    }
  }, [matchId]);

  const refreshLeaderboard = useCallback(async () => {
    try {
      const data = await api.getLeaderboard(matchId);
      setLeaderboard(data.leaderboard || []);
    } catch {
      // ignore offline
    }
  }, [matchId]);

  const refreshMyPredictions = useCallback(async () => {
    if (!getStoredToken()) {
      setMyPredictions([]);
      return;
    }
    try {
      const data = await api.getMyPredictions(matchId);
      setMyPredictions(data.predictions || []);
    } catch (err) {
      if (err.status === 401) handleUnauthorized();
    }
  }, [matchId, handleUnauthorized]);

  // Verify stored session once on mount so expired JWTs log out gracefully
  useEffect(() => {
    if (!getStoredToken()) return;
    api.me()
      .then((res) => {
        if (res.user) setUser(res.user);
      })
      .catch((err) => {
        if (err.status === 401) handleUnauthorized();
      });
  }, [handleUnauthorized]);

  // Initial load & match switch: load snapshot once via REST so reload opens directly on current state
  useEffect(() => {
    let mounted = true;
    setWsReady(false);
    setWsInitialSince(0);
    setBalls([]);
    setChatMessages([]);
    setError('');
    (async () => {
      setLoading(true);
      let snapshotSeq = 0;
      await Promise.all([
        api
          .getMatch(matchId)
          .then((data) => {
            if (!mounted) return;
            setMatch(data);
            setScorecard(data.scorecard);
            setInningsSummaries(data.inningsSummaries || []);
            setIsOfflineCache(false);
            snapshotSeq = Math.max(snapshotSeq, data.scorecard?.lastSeq || 0);
            saveOfflineMatchCache(matchId, {
              match: data,
              scorecard: data.scorecard,
              inningsSummaries: data.inningsSummaries || [],
            });
          })
          .catch((err) => {
            if (!mounted) return;
            const cached = loadOfflineMatchCache(matchId);
            if (cached) {
              setMatch(cached.match);
              setScorecard(cached.scorecard);
              setInningsSummaries(cached.inningsSummaries || []);
              setIsOfflineCache(true);
              snapshotSeq = Math.max(snapshotSeq, cached.scorecard?.lastSeq || 0);
            } else {
              setError(err.message || 'Unable to load match data');
            }
          }),
        api
          .getRecentBalls(matchId, 60)
          .then((d) => {
            if (!mounted) return;
            const initialBalls = d.balls || [];
            setBalls(initialBalls);
            const newest = initialBalls[initialBalls.length - 1];
            const lastBallSeq = newest?.seq || 0;
            if (newest?.scoreboard && lastBallSeq > snapshotSeq) {
              setScorecard((prev) => ({
                ...(prev || {}),
                ...newest.scoreboard,
                currentInnings: newest.scoreboard.currentInnings ?? newest.scoreboard.innings,
                lastSeq: lastBallSeq,
              }));
            }
            snapshotSeq = Math.max(snapshotSeq, d.lastSeq || 0, lastBallSeq);
          })
          .catch(() => {}),
        refreshLeaderboard(),
        refreshMyPredictions(),
        api
          .getMatches()
          .then((d) => mounted && setMatchesList(d.matches || []))
          .catch(() => {}),
        api
          .getChat(matchId)
          .then((d) => mounted && setChatMessages(d.messages || []))
          .catch(() => {}),
      ]);
      if (mounted) {
        setWsInitialSince(snapshotSeq);
        setWsReady(true);
        setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [matchId, refreshLeaderboard, refreshMyPredictions]);

  // WebSocket hub with gap-free replay starting from the REST snapshot seq
  const { status: wsStatus, serverId } = useMatchSocket(
    matchId,
    {
      onBall: (ball) => {
        setBalls((prev) => {
          if (prev.some((b) => b.seq === ball.seq)) return prev;
          const next = [...prev, ball].sort((a, b) => a.seq - b.seq);
          return next.slice(-150);
        });
        if (ball.scoreboard) {
          setScorecard((prev) => {
            // Never let a delayed/older ball regress the displayed scoreboard
            if (prev?.lastSeq && ball.seq < prev.lastSeq) return prev;
            const merged = {
              ...(prev || {}),
              ...ball.scoreboard,
              currentInnings: ball.scoreboard.currentInnings ?? ball.scoreboard.innings,
              lastSeq: ball.seq,
            };
            saveOfflineMatchCache(matchId, {
              match,
              scorecard: merged,
              inningsSummaries,
            });
            return merged;
          });
        }
        // Trigger crisp broadcast moment flash strip for 4s, 6s, and wickets
        if (ball.isWicket) {
          triggerMomentFlash('wicket', `WICKET! ${ball.dismissedBatter || ball.batter} OUT (${ball.wicketType || 'out'})`);
        } else if (ball.runsOffBat === 6) {
          triggerMomentFlash('six', `MAXIMUM SIX! ${ball.batter} launches ${ball.bowler}`);
        } else if (ball.runsOffBat === 4) {
          triggerMomentFlash('four', `FOUR! Cracking boundary by ${ball.batter}`);
        }
        // Refresh full batting/bowling tables when over ends, wicket falls, or scorecard tab is visible
        const scorecardVisible = activeTab === 'scorecard' || leftTab === 'scorecard';
        if (
          scorecardVisible ||
          ball.isWicket ||
          (ball.isLegal && ball.scoreboard?.legalBalls % 6 === 0)
        ) {
          refreshMatch();
          refreshMyPredictions();
        }
        // Wicket alert: instant in-app toast + deduplicated OS notification when alerts are enabled
        if (ball.isWicket && pushEnabledRef.current) {
          const title = ball.scoreboard
            ? `WICKET! ${ball.scoreboard.battingTeamCode} ${ball.scoreboard.runs}/${ball.scoreboard.wickets}`
            : 'WICKET!';
          const body = `${ball.dismissedBatter || ball.batter} out (${ball.wicketType || 'wicket'}) b ${ball.bowler} — ${ball.overDisplay} ov`;
          showToast(`${title} · ${body}`);
          if ('serviceWorker' in navigator && Notification.permission === 'granted') {
            navigator.serviceWorker
              .getRegistration()
              .then((reg) =>
                reg?.showNotification(title, {
                  body,
                  icon: '/icon-192.png',
                  badge: '/icon-192.png',
                  tag: `wicket-${matchId}-${ball.seq}`,
                  renotify: true,
                })
              )
              .catch(() => {});
          }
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
        setInningsSummaries([]);
        refreshMatch();
        refreshMyPredictions();
      },
    },
    { enabled: wsReady, initialSince: wsInitialSince }
  );

  const handleCloseAuth = useCallback(() => setAuthOpen(false), []);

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

  // Restore existing push subscription state on reload
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => {
        if (sub) setPushEnabled(true);
      })
      .catch(() => {});
  }, []);

  const handleTogglePush = async () => {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      showToast('Push notifications are not supported in this browser.');
      return;
    }

    try {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error('Service worker not ready yet. Reload the page once and try again.')),
            5000
          )
        ),
      ]);

      // Toggle off cleanly if already subscribed
      const existing = await reg.pushManager.getSubscription();
      if (existing && pushEnabled) {
        await existing.unsubscribe();
        setPushEnabled(false);
        showToast('Wicket push notifications disabled.');
        return;
      }

      const keyData = await api.getPushPublicKey();
      if (!keyData.configured || !keyData.publicKey) {
        setPushEnabled(false);
        showToast('Web Push is not configured on the server yet (missing VAPID keys).');
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushEnabled(false);
        showToast('Notification permission denied in browser settings.');
        return;
      }

      // Remove stale subscription if VAPID key changed
      if (existing) {
        await existing.unsubscribe().catch(() => {});
      }

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      });

      await api.subscribePush({ matchId, subscription: sub.toJSON() });
      setPushEnabled(true);
      showToast('Wicket push notifications enabled!');
      // Immediate confirmation notification so the user can verify OS banners aren't muted
      reg
        .showNotification('Krikbuzz Live · Wicket Alerts On', {
          body: 'You will be notified immediately whenever a wicket falls!',
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: 'krikbuzz-push-enabled',
        })
        .catch(() => {});
    } catch (err) {
      setPushEnabled(false);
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

  const activeCycle = scorecard?.cycle;
  const visibleSummaries = activeCycle
    ? inningsSummaries.filter((s) => !s.cycle || s.cycle === activeCycle)
    : inningsSummaries;

  return (
    <div className="min-h-screen bg-surface text-slate-900 pb-20 dark:bg-[#0b1117] dark:text-slate-100 lg:pb-8">
      <ScoreboardHeader
        match={match}
        matches={matchesList}
        matchId={matchId}
        onSelectMatch={setMatchId}
        scorecard={scorecard}
        wsStatus={wsStatus}
        serverId={serverId}
        isOfflineCache={isOfflineCache}
        momentFlash={momentFlash}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
        pushEnabled={pushEnabled}
        onTogglePush={handleTogglePush}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
      />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 left-1/2 z-40 max-w-[92vw] -translate-x-1/2 truncate rounded-full border px-4 py-2 text-xs font-bold shadow-elevated backdrop-blur lg:bottom-6 ${
            toast.startsWith('WICKET!')
              ? 'border-rose-500 bg-cricket-wicket text-white'
              : 'border-pitch-600/20 bg-slate-900/95 text-white'
          }`}
        >
          {toast}
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 pt-4">
        {user?.role === 'admin' && (
          <AdminBar
            matchId={matchId}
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
            <div className="space-y-3">
              <OverRunChart scorecard={scorecard} />
              <BallFeed
                balls={balls}
                inningsSummaries={visibleSummaries}
                loading={loading}
                error={error}
              />
            </div>
          )}
          {activeTab === 'scorecard' && (
            <div className="space-y-3">
              <OverRunChart scorecard={scorecard} />
              <ScorecardPanel scorecard={scorecard} />
            </div>
          )}
          {activeTab === 'predict' && (
            <PredictionsPanel
              matchId={matchId}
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
              matchId={matchId}
              user={user}
              messages={chatMessages}
              onMessageSent={handleChatSent}
              onOpenAuth={() => setAuthOpen(true)}
            />
          )}
          {activeTab === 'ask' && <AskPanel matchId={matchId} />}
        </div>

        {/* Desktop 2-column match centre with Cricbuzz-style underline tabs */}
        <div className="hidden lg:grid lg:grid-cols-12 lg:gap-5">
          <div className="col-span-7 space-y-3">
            <div className="flex items-center gap-6 border-b border-slate-300/80 px-1 text-sm font-bold dark:border-slate-800">
              <button
                type="button"
                onClick={() => setLeftTab('feed')}
                className={`inline-flex items-center gap-1.5 border-b-2 pb-2.5 pt-1 transition ${
                  leftTab === 'feed'
                    ? 'border-pitch-600 text-pitch-700 dark:border-pitch-400 dark:text-pitch-400'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Activity className="h-4 w-4" />
                Live Commentary
              </button>
              <button
                type="button"
                onClick={() => setLeftTab('scorecard')}
                className={`inline-flex items-center gap-1.5 border-b-2 pb-2.5 pt-1 transition ${
                  leftTab === 'scorecard'
                    ? 'border-pitch-600 text-pitch-700 dark:border-pitch-400 dark:text-pitch-400'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <ClipboardList className="h-4 w-4" />
                Full Scorecard
              </button>
            </div>

            {leftTab === 'feed' ? (
              <div className="space-y-3">
                <OverRunChart scorecard={scorecard} />
                <BallFeed
                  balls={balls}
                  inningsSummaries={visibleSummaries}
                  loading={loading}
                  error={error}
                />
              </div>
            ) : (
              <div className="space-y-3">
                <OverRunChart scorecard={scorecard} />
                <ScorecardPanel scorecard={scorecard} />
              </div>
            )}
          </div>

          <div className="col-span-5 space-y-3">
            <div className="grid grid-cols-3 border-b border-slate-300/80 text-sm font-bold dark:border-slate-800">
              <button
                type="button"
                onClick={() => setRightTab('predict')}
                className={`inline-flex items-center justify-center gap-1.5 border-b-2 pb-2.5 pt-1 transition ${
                  rightTab === 'predict'
                    ? 'border-pitch-600 text-pitch-700 dark:border-pitch-400 dark:text-pitch-400'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Target className="h-4 w-4" />
                Predict
              </button>
              <button
                type="button"
                onClick={() => setRightTab('chat')}
                className={`inline-flex items-center justify-center gap-1.5 border-b-2 pb-2.5 pt-1 transition ${
                  rightTab === 'chat'
                    ? 'border-pitch-600 text-pitch-700 dark:border-pitch-400 dark:text-pitch-400'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <MessageSquare className="h-4 w-4" />
                Fan Chat
              </button>
              <button
                type="button"
                onClick={() => setRightTab('ask')}
                className={`inline-flex items-center justify-center gap-1.5 border-b-2 pb-2.5 pt-1 transition ${
                  rightTab === 'ask'
                    ? 'border-cricket-six text-cricket-six dark:border-violet-400 dark:text-violet-400'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Sparkles className="h-4 w-4" />
                Ask AI
              </button>
            </div>

            <div className="sticky top-[192px]">
              {rightTab === 'predict' && (
                <PredictionsPanel
                  matchId={matchId}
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
                  matchId={matchId}
                  user={user}
                  messages={chatMessages}
                  onMessageSent={handleChatSent}
                  onOpenAuth={() => setAuthOpen(true)}
                />
              )}
              {rightTab === 'ask' && <AskPanel matchId={matchId} />}
            </div>
          </div>
        </div>
      </main>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Match centre navigation"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 shadow-[0_-2px_10px_rgba(15,23,42,0.06)] backdrop-blur dark:border-slate-800 dark:bg-[#131b24]/95 lg:hidden"
      >
        <div className="grid grid-cols-5">
          {MOBILE_TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            const activeText =
              id === 'ask'
                ? 'text-cricket-six dark:text-violet-400'
                : 'text-pitch-700 dark:text-pitch-400';
            const activeBar = id === 'ask' ? 'bg-cricket-six dark:bg-violet-400' : 'bg-pitch-600 dark:bg-pitch-400';
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-bold transition ${
                  active ? activeText : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && (
                  <span className={`absolute top-0 h-0.5 w-8 rounded-full ${activeBar}`} />
                )}
                <Icon className="h-5 w-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        open={authOpen}
        onClose={handleCloseAuth}
        onAuthSuccess={handleAuthSuccess}
      />
    </div>
  );
}
