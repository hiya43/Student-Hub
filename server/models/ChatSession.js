const mongoose = require('mongoose');

const ChatSessionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      default: 'New Chat',
      trim: true,
    },
    legacyMigrated: {
      type: Boolean,
      default: false,
    },
    messages: [
      {
        role: {
          type: String,
          enum: ['user', 'assistant', 'system'],
          required: true,
        },
        content: {
          type: String,
          required: true,
        },
        timestamp: {
          type: Date,
          default: Date.now,
        },
        sources: [
          {
            title: String,
            type: { type: String },
            url: String,
          },
        ],
      },
    ],
  },
  {
    timestamps: true,
  }
);

ChatSessionSchema.index({ user: 1, updatedAt: -1 });

module.exports = mongoose.model('ChatSession', ChatSessionSchema);
