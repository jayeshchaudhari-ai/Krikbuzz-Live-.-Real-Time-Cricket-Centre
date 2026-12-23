import bcrypt from 'bcryptjs';
import { User } from './models/User.js';
import { Match } from './models/Match.js';
import { config } from './config.js';

export const DEMO_MATCH_TEMPLATE = {
  matchId: 'demo',
  title: 'IND vs AUS · Live T5 Thriller',
  venue: 'Wankhede Stadium, Mumbai',
  format: 'T5 Demo',
  oversPerInnings: config.demoOversPerInnings,
  battingFirst: 'A',
  status: 'live',
  simulatorRunning: true,
  loopForever: true,
  cycle: 1,
  currentInnings: 1,
  target: null,
  lastSeq: 0,
  teamA: {
    code: 'IND',
    name: 'India',
    color: '#3b82f6',
    batters: [
      'Rohit Sharma',
      'Shubman Gill',
      'Virat Kohli',
      'Suryakumar Yadav',
      'Hardik Pandya',
      'Rishabh Pant',
      'Ravindra Jadeja',
      'Axar Patel',
      'Jasprit Bumrah',
      'Mohammed Siraj',
      'Arshdeep Singh',
    ],
    bowlers: ['Jasprit Bumrah', 'Arshdeep Singh', 'Hardik Pandya', 'Ravindra Jadeja'],
  },
  teamB: {
    code: 'AUS',
    name: 'Australia',
    color: '#eab308',
    batters: [
      'Travis Head',
      'Mitchell Marsh',
      'Steve Smith',
      'Glenn Maxwell',
      'Marcus Stoinis',
      'Josh Inglis',
      'Tim David',
      'Pat Cummins',
      'Mitchell Starc',
      'Adam Zampa',
      'Josh Hazlewood',
    ],
    bowlers: ['Pat Cummins', 'Mitchell Starc', 'Adam Zampa', 'Josh Hazlewood'],
  },
};

export async function ensureSeedData() {
  // Seed admin user idempotently (signup always creates 'fan')
  const existingAdmin = await User.findOne({ email: config.adminEmail });
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(config.adminPassword, 10);
    await User.create({
      name: config.adminName,
      email: config.adminEmail,
      passwordHash,
      role: 'admin',
    });
    console.log(`[seed] Created admin user: ${config.adminEmail}`);
  }

  // Seed always-live demo match
  const existingDemo = await Match.findOne({ matchId: 'demo' });
  if (!existingDemo) {
    await Match.create({
      ...DEMO_MATCH_TEMPLATE,
      oversPerInnings: config.demoOversPerInnings,
    });
    console.log('[seed] Created always-live "demo" match');
  }
}
