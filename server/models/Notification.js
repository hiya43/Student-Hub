const mongoose = require('mongoose');

const NotificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    type: {
      type: String,
      required: true,
      enum: [
        'like',
        'comment',
        'reply',
        'purchase_request',
        'purchase_approved',
        'purchase_rejected',
        'purchase_cancelled',
        'purchase_completed',
        'message',
        'moderation',
        'announcement',
      ],
    },
    title: {
      type: String,
      required: true,
    },
    message: {
      type: String,
      required: true,
    },
    link: {
      type: String,
      default: '',
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
    relatedResourceId: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    relatedResourceType: {
      type: String,
      default: '',
    },
    dedupeKey: {
      type: String,
      default: undefined,
    },
    groupKey: {
      type: String,
      default: undefined,
    },
    groupCount: {
      type: Number,
      default: 1,
      min: 1,
    },
    lastEventAt: {
      type: Date,
      default: Date.now,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

NotificationSchema.index({ recipient: 1, createdAt: -1 });
NotificationSchema.index({ recipient: 1, isRead: 1, type: 1 });
NotificationSchema.index(
  { dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } }
);
NotificationSchema.index(
  { recipient: 1, groupKey: 1 },
  { unique: true, partialFilterExpression: { isRead: false, groupKey: { $type: 'string' } } }
);

module.exports = mongoose.model('Notification', NotificationSchema);
