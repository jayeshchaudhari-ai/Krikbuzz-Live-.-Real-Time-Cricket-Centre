import mongoose from 'mongoose';

const teamSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    name: { type: String, required: true },
    color: { type: String, default: '#10b981' },
    batters: [{ type: String }],
    bowlers: [{ type: String }],
  },
  { _id: false }
);

const inningsSummarySchema = new mongoose.Schema(
  {
    cycle: { type: Number, required: true },
    innings: { type: Number, required: true },
    battingTeam: { type: String, required: true },
    runs: { type: Number, required: true },
    wickets: { type: Number, required: true },
    overs: { type: String, required: true },
    runRate: { type: Number, required: true },
    highlights: [{ type: String }],
    source: { type: String, enum: ['gemini', 'groq', 'fallback'], default: 'fallback' },
    generatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    title: { type: String, required: true },
    venue: { type: String, default: 'Wankhede Stadium, Mumbai' },
    format: { type: String, default: 'T20' },
    oversPerInnings: { type: Number, default: 10 },
    teamA: { type: teamSchema, required: true },
    teamB: { type: teamSchema, required: true },
    battingFirst: { type: String, enum: ['A', 'B'], default: 'A' },
    status: {
      type: String,
      enum: ['live', 'paused', 'completed'],
      default: 'live',
    },
    simulatorRunning: { type: Boolean, default: true },
    loopForever: { type: Boolean, default: true },
    cycle: { type: Number, default: 1 },
    currentInnings: { type: Number, default: 1 },
    target: { type: Number, default: null },
    // Strictly monotonically increasing sequence counter across cycles
    lastSeq: { type: Number, default: 0 },
    inningsSummaries: [inningsSummarySchema],
  },
  { timestamps: true }
);

export const Match = mongoose.model('Match', matchSchema);
