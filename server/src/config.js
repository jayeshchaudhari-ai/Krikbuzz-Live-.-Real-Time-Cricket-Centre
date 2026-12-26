import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

export const config = {
  port: Number(process.env.PORT || 4000),
  serverId: process.env.SERVER_ID || `server-${process.pid}`,
  corsOrigin: process.env.CORS_ORIGIN || '*',
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/krikbuzz',
  redisUrl: process.env.REDIS_URL || '',
  jwtSecret: process.env.JWT_SECRET || 'dev-krikbuzz-jwt-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  adminName: process.env.ADMIN_NAME || 'Match Admin',
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || 'AdminPass123!',
  simulatorEnabled: process.env.SIMULATOR_ENABLED !== 'false',
  simulatorIntervalMs: Number(process.env.SIMULATOR_INTERVAL_MS || 2500),
  demoOversPerInnings: Number(process.env.DEMO_OVERS_PER_INNINGS || 5),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  geminiMaxRpm: Number(process.env.GEMINI_MAX_RPM || 12),
  geminiCommentaryMaxRpm: Number(process.env.GEMINI_COMMENTARY_MAX_RPM || 8),
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
  groqMaxRpm: Number(process.env.GROQ_MAX_RPM || 18),
  groqCommentaryMaxRpm: Number(process.env.GROQ_COMMENTARY_MAX_RPM || 10),
  aiCommentaryEnabled: process.env.AI_COMMENTARY_ENABLED === 'true',
  aiInningsSummaryEnabled: process.env.AI_INNINGS_SUMMARY_ENABLED === 'true',
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || '',
  vapidSubject: process.env.VAPID_SUBJECT || 'mailto:admin@krikbuzz.live',
  rateLimitMax: 5,
  rateLimitWindowMs: 10_000,
};

if (process.env.NODE_ENV === 'production') {
  if (config.jwtSecret === 'dev-krikbuzz-jwt-secret-change-me') {
    console.warn('[config] WARNING: Using default JWT_SECRET in production. Set JWT_SECRET env var.');
  }
  if (config.adminPassword === 'AdminPass123!') {
    console.warn('[config] WARNING: Using default ADMIN_PASSWORD in production. Set ADMIN_PASSWORD env var.');
  }
}
