const mongoose = require('mongoose');

/**
 * Durable event log used to guarantee at-most-once notification delivery
 * even if a user later deletes the corresponding Notification document.
 */
const NotificationEventSchema = new mongoose.Schema(
  {
    eventKey: {
      type: String,
      required: true,
      unique: true,
    },
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      required: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

module.exports = mongoose.model('NotificationEvent', NotificationEventSchema);
