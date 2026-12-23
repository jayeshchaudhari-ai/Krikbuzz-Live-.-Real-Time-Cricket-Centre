import mongoose from 'mongoose';

const ballSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      index: true,
    },
    seq: {
      type: Number,
      required: true,
    },
    cycle: {
      type: Number,
      default: 1,
    },
    innings: {
      type: Number,
      required: true,
      enum: [1, 2],
    },
   
    over: {
      type: Number,
      required: true,
      min: 1,
    },
   
    ballInOver: {
      type: Number,
      required: true,
      min: 1,
    },
    overDisplay: {
      type: String,
      required: true,
    },
    isLegal: {
      type: Boolean,
      required: true,
      default: true,
    },
    extraType: {
      type: String,
      enum: [null, 'wide', 'noball', 'bye', 'legbye'],
      default: null,
    },
    runsOffBat: {
      type: Number,
      default: 0,
      min: 0,
    },
    extraRuns: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalRuns: {
      type: Number,
      required: true,
      min: 0,
    },
    isWicket: {
      type: Boolean,
      default: false,
    },
    wicketType: {
      type: String,
      default: null,
    },
    dismissedBatter: {
      type: String,
      default: null,
    },
    batter: {
      type: String,
      required: true,
    },
    nonStriker: {
      type: String,
      default: null,
    },
    bowler: {
      type: String,
      required: true,
    },
    label: {
      type: String,
      required: true,
    },
    commentary: {
      type: String,
      default: null,
    },
    commentarySource: {
      type: String,
      enum: [null, 'gemini', 'fallback'],
      default: null,
    },
    scoreboard: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
    externalId: { type: String, default: undefined }
  },
  { versionKey: false }
);


ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1 });
ballSchema.index({ matchId: 1, externalId: 1 }, { unique: true, sparse: true });

export const Ball = mongoose.model('Ball', ballSchema);
