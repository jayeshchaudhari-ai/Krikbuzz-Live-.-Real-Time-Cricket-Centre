import { useEffect, useRef, useState } from 'react';

/**
 * Native WebSocket hook with automatic reconnect, jittered backoff,
 * and gap-free replay via /ws?matchId=<id>&since=<lastSeq>.
 */
export function useMatchSocket(matchId, handlers = {}) {
  const [status, setStatus] = useState('connecting'); // connecting | live | reconnecting | offline
  const [lastSeq, setLastSeq] = useState(0);
  const [serverId, setServerId] = useState(null);

  const lastSeqRef = useRef(0);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    let active = true;
    let socket = null;
    let retryTimer = null;
    let attempt = 0;

    // Reset sequence only when switching matchId
    lastSeqRef.current = 0;
    setLastSeq(0);

    const buildWsUrl = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(
        matchId
      )}&since=${lastSeqRef.current}`;
    };

    const connect = () => {
      if (!active) return;
      if (!navigator.onLine) {
        setStatus('offline');
        retryTimer = setTimeout(connect, 3000);
        return;
      }

      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      try {
        socket = new WebSocket(buildWsUrl());
      } catch {
        scheduleReconnect();
        return;
      }

      socket.onopen = () => {
        if (!active) return;
        attempt = 0;
        setStatus('live');
      };

      socket.onmessage = (evt) => {
        if (!active) return;
        let msg;
        try {
          msg = JSON.parse(evt.data);
        } catch {
          return;
        }

        if (msg.type === 'connected') {
          if (msg.serverId) setServerId(msg.serverId);
          return;
        }

        if (msg.type === 'ball' && Number.isInteger(msg.seq)) {
          if (msg.seq <= lastSeqRef.current) return; // client-side dedup safety
          lastSeqRef.current = msg.seq;
          setLastSeq(msg.seq);
          handlersRef.current.onBall?.(msg);
          return;
        }

        if (msg.type === 'commentary') {
          handlersRef.current.onCommentary?.(msg);
        } else if (msg.type === 'chat') {
          handlersRef.current.onChat?.(msg);
        } else if (msg.type === 'leaderboard_update') {
          handlersRef.current.onLeaderboard?.(msg);
        } else if (msg.type === 'innings_summary') {
          handlersRef.current.onInningsSummary?.(msg);
        } else if (msg.type === 'match_cycle') {
          handlersRef.current.onMatchCycle?.(msg);
        }
      };

      socket.onclose = () => {
        if (!active) return;
        scheduleReconnect();
      };

      socket.onerror = () => {
        // Close event handles reconnect
      };
    };

    const scheduleReconnect = () => {
      if (!active) return;
      attempt += 1;
      setStatus(navigator.onLine ? 'reconnecting' : 'offline');
      // Exponential backoff with jitter (capped at 10s)
      const baseDelay = Math.min(10000, 600 * 2 ** Math.min(attempt, 4));
      const jitter = Math.random() * 400;
      retryTimer = setTimeout(connect, baseDelay + jitter);
    };

    const handleOnline = () => {
      if (retryTimer) clearTimeout(retryTimer);
      attempt = 0;
      connect();
    };
    const handleOffline = () => {
      setStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    connect();

    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (retryTimer) clearTimeout(retryTimer);
      if (socket) {
        socket.onclose = null;
        socket.close();
      }
    };
  }, [matchId]);

  return { status, lastSeq, serverId };
}
