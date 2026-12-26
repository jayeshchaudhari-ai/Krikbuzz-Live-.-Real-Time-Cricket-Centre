import webpush from 'web-push';
import { config } from '../config.js';
import { PushSubscription } from '../models/PushSubscription.js';

let configured = false;

export function initPush() {
  if (config.vapidPublicKey && config.vapidPrivateKey) {
    try {
      webpush.setVapidDetails(
        config.vapidSubject,
        config.vapidPublicKey,
        config.vapidPrivateKey
      );
      configured = true;
      console.log('[push] Web Push configured with VAPID keys.');
    } catch (err) {
      console.warn('[push] Failed to configure VAPID keys:', err.message);
      configured = false;
    }
  } else {
    configured = false;
  }
}

export function getPublicVapidKey() {
  return config.vapidPublicKey || null;
}

export function isPushConfigured() {
  return configured;
}

export async function notifyWicket(matchId, ball, scoreboard) {
  if (!configured) return;

  try {
    const subs = await PushSubscription.find({ matchId }).lean();
    if (!subs.length) return;

    const payload = JSON.stringify({
      title: `WICKET! ${scoreboard.battingTeamCode} ${scoreboard.runs}/${scoreboard.wickets}`,
      body: `${ball.dismissedBatter || ball.batter} out (${ball.wicketType || 'wicket'}) b ${ball.bowler} — ${ball.overDisplay} ov`,
      tag: `wicket-${matchId}-${ball.seq}`,
      data: { matchId, seq: ball.seq },
    });

    const results = await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: sub.keys },
            payload
          );
          return true;
        } catch (err) {
          if (err.statusCode === 404 || err.statusCode === 410) {
            await PushSubscription.deleteOne({ _id: sub._id }).catch(() => {});
          } else {
            console.warn('[push] Send error:', err.statusCode || '', err.message);
          }
          throw err;
        }
      })
    );
    const sentCount = results.filter((r) => r.status === 'fulfilled').length;
    console.log(`[push] Sent wicket alert (${ball.overDisplay} ov) to ${sentCount}/${subs.length} subscriber(s).`);
  } catch (err) {
    console.warn('[push] Wicket notification failed:', err.message);
  }
}
