import http from 'node:http';
import mongoose from 'mongoose';
import { config } from './config.js';
import { createApp } from './app.js';
import { attachWsHub } from './services/wsHub.js';
import { pubsub } from './services/pubsub.js';
import { initPush } from './services/push.js';
import { ensureSeedData } from './seed.js';
import { simulator } from './services/simulator.js';
import { Ball } from './models/Ball.js';

async function main() {
  console.log(`[boot] Starting Krikbuzz Live (${config.serverId})...`);

  await mongoose.connect(config.mongoUri);
  console.log('[boot] Connected to MongoDB');

  await pubsub.connect(config.redisUrl);
  initPush();
  await ensureSeedData();

  const app = createApp();
  const server = http.createServer(app);
  const wsHub = attachWsHub(server);

  server.listen(config.port, async () => {
    console.log(`[boot] HTTP & WS server listening on http://localhost:${config.port}`);
    console.log(`[boot] WebSocket endpoint: ws://localhost:${config.port}/ws?matchId=demo&since=0`);

    if (config.simulatorEnabled) {
      // Emit a few opening balls immediately if demo match is brand new
      const count = await Ball.countDocuments({ matchId: 'demo' });
      if (count === 0) {
        for (let i = 0; i < 3; i += 1) {
          await simulator.stepBall('demo');
        }
      }
      simulator.start('demo', config.simulatorIntervalMs);
    }
  });

  const shutdown = async () => {
    console.log('\n[boot] Shutting down gracefully...');
    simulator.stopAll();
    await wsHub.close();
    await pubsub.close();
    await mongoose.disconnect();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[boot] Fatal startup error:', err);
  process.exit(1);
});
