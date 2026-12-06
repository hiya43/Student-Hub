const mongoose = require('mongoose');

const ChatMessageSchema = new mongoose.Schema(
  {
    session: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ChatSession',
      required: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ['user', 'assistant', 'system'],
      required: true,
    },
    replyTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ChatMessage',
      default: null,
      index: true,
    },
    content: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['pending', 'completed', 'failed'],
      default: 'completed',
      index: true,
    },
    error: {
      type: String,
      default: '',
    },
    sources: [
      {
        title: String,
        type: { type: String },
        url: String,
      },
    ],
    clientRequestId: {
      type: String,
      default: undefined,
    },
  },
  {
    timestamps: true,
  }
);

ChatMessageSchema.index({ session: 1, createdAt: 1 });
ChatMessageSchema.index(
  { session: 1, clientRequestId: 1 },
  { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } }
);

module.exports = mongoose.model('ChatMessage', ChatMessageSchema);
