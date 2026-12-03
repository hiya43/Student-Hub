const { Notification, PurchaseRequest } = require('../models');

const REQUEST_NOTIFICATION_TYPES = [
  'purchase_request',
  'purchase_approved',
  'purchase_rejected',
  'purchase_cancelled',
];

const TRANSACTION_NOTIFICATION_TYPES = ['message', 'purchase_completed'];

const MARKETPLACE_NOTIFICATION_TYPES = [
  ...REQUEST_NOTIFICATION_TYPES,
  ...TRANSACTION_NOTIFICATION_TYPES,
];

/**
 * Persists a notification in MongoDB.
 * When called inside a transaction (throwOnError: true), errors propagate so the
 * transaction rolls back instead of silently losing notifications.
 */
async function createNotification({
  recipient,
  sender = null,
  type,
  title,
  message,
  link = '',
  relatedResourceId = null,
  relatedResourceType = '',
  dedupeKey = undefined,
  metadata = {},
  throwOnError = false,
}) {
  try {
    if (!recipient) return null;
    if (sender && sender.toString() === recipient.toString()) return null;

    const resolvedId =
      relatedResourceId ||
      metadata.conversationId ||
      metadata.requestId ||
      metadata.listingId ||
      metadata.postId ||
      null;

    const resolvedType =
      relatedResourceType ||
      (metadata.conversationId
        ? 'conversation'
        : metadata.requestId
        ? 'purchase_request'
        : metadata.listingId
        ? 'marketplace_listing'
        : metadata.postId
        ? 'post'
        : '');

    if (dedupeKey) {
      const existing = await Notification.findOne({ dedupeKey });
      if (existing) return existing;
    }

    const doc = {
      recipient,
      sender,
      type,
      title,
      message,
      link,
      relatedResourceId: resolvedId,
      relatedResourceType: resolvedType,
      metadata,
    };
    if (dedupeKey) doc.dedupeKey = dedupeKey;

    const notif = await Notification.create(doc);
    return notif;
  } catch (err) {
    if (err.code === 11000 && dedupeKey) {
      return Notification.findOne({ dedupeKey });
    }
    console.error('[NotificationService] Failed to create notification:', err.message);
    if (throwOnError) {
      throw err;
    }
    return null;
  }
}

async function getNotificationSummary(userId) {
  const [totalUnread, requestsUnread, transactionsUnread, pendingIncomingRequests] = await Promise.all([
    Notification.countDocuments({ recipient: userId, isRead: false }),
    Notification.countDocuments({
      recipient: userId,
      isRead: false,
      type: { $in: REQUEST_NOTIFICATION_TYPES },
    }),
    Notification.countDocuments({
      recipient: userId,
      isRead: false,
      type: { $in: TRANSACTION_NOTIFICATION_TYPES },
    }),
    PurchaseRequest.countDocuments({ seller: userId, status: 'pending' }),
  ]);

  return {
    totalUnread,
    marketplaceUnread: requestsUnread + transactionsUnread,
    requestsUnread,
    transactionsUnread,
    pendingIncomingRequests,
  };
}

module.exports = {
  createNotification,
  getNotificationSummary,
  REQUEST_NOTIFICATION_TYPES,
  TRANSACTION_NOTIFICATION_TYPES,
  MARKETPLACE_NOTIFICATION_TYPES,
};
