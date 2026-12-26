import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import authRoutes from './routes/auth.js';
import matchRoutes from './routes/matches.js';
import { PushSubscription } from './models/PushSubscription.js';
import { optionalAuth } from './middleware/auth.js';
import { getPublicVapidKey, isPushConfigured } from './services/push.js';
import { pubsub } from './services/pubsub.js';
import { config } from './config.js';

export function createApp() {
  const app = express();

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin:
        config.corsOrigin === '*'
          ? true
          : config.corsOrigin.split(',').map((s) => s.trim().replace(/\/+$/, '')),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  // Required contract: GET /api/health -> { "status": "ok" }
  app.get('/api/health', (_req, res) => {
    const dbReady = mongoose.connection.readyState === 1;
    const statusCode = dbReady ? 200 : 503;
    res.status(statusCode).json({
      status: dbReady ? 'ok' : 'degraded',
      db: dbReady ? 'connected' : 'disconnected',
      serverId: config.serverId,
      redis: pubsub.usingRedis,
      gemini: Boolean(config.geminiApiKey),
      groq: Boolean(config.groqApiKey),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/matches', matchRoutes);

  // Bonus: Web Push notification endpoints
  app.get('/api/push/public-key', (_req, res) => {
    res.json({
      configured: isPushConfigured(),
      publicKey: getPublicVapidKey(),
    });
  });

  app.post('/api/push/subscribe', optionalAuth, async (req, res, next) => {
    try {
      const sub = req.body?.subscription || req.body;
      const matchId = String(req.body?.matchId || 'demo').trim();

      if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
        return res.status(400).json({ error: 'Invalid push subscription object' });
      }

      await PushSubscription.findOneAndUpdate(
        { endpoint: sub.endpoint },
        {
          matchId,
          userId: req.user?._id || null,
          endpoint: sub.endpoint,
          keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
        },
        { upsert: true, new: true }
      );

      return res.status(201).json({ subscribed: true, matchId });
    } catch (err) {
      return next(err);
    }
  });

  // 404 handler for unknown API routes
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  // Global error handler
  app.use((err, _req, res, _next) => {
    console.error('[api] Unhandled error:', err);
    const status = err.status || err.statusCode || 500;
    res.status(status).json({
      error: status >= 500 ? 'Internal server error' : err.message,
    });
  });

  return app;
}
