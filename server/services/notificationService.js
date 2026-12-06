const mongoose = require('mongoose');
const { Notification, NotificationEvent, PurchaseRequest, User } = require('../models');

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

const OPTIONAL_PREFERENCE_BY_TYPE = {
  comment: 'discussionComments',
  reply: 'discussionComments',
  message: 'marketplaceMessages',
  announcement: 'announcements',
};

async function isNotificationAllowedByPreference(recipientId, type) {
  const prefKey = OPTIONAL_PREFERENCE_BY_TYPE[type];
  if (!prefKey) return true; // Essential transaction and moderation notifications stay enabled
  const user = await User.findById(recipientId).select('notificationPreferences').lean();
  if (!user) return false;
  return user.notificationPreferences?.[prefKey] !== false;
}

/**
 * Persists a meaningful, deduplicated, optionally grouped notification in MongoDB.
 * - Uses NotificationEvent for durable event deduplication (deleted notifications are never recreated).
 * - Uses partial unique index on (recipient, groupKey) where isRead=false for atomic unread grouping.
 * - Propagates errors when throwOnError=true inside MongoDB transactions.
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
  groupKey = undefined,
  groupedTitle = null,
  groupedMessage = null,
  metadata = {},
  throwOnError = false,
}) {
  try {
    if (!recipient) return null;
    if (sender && sender.toString() === recipient.toString()) return null;
    if (type === 'like') return null; // Trivial like notifications are permanently disabled

    const allowed = await isNotificationAllowedByPreference(recipient, type);
    if (!allowed) return null;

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

    // Durable event deduplication check (survives notification deletion)
    if (dedupeKey) {
      const existingEvent = await NotificationEvent.findOne({ eventKey: dedupeKey });
      if (existingEvent) {
        return groupKey
          ? Notification.findOne({ recipient, groupKey, isRead: false })
          : Notification.findOne({ dedupeKey });
      }
      await NotificationEvent.create({
        eventKey: dedupeKey,
        recipient,
        type,
      });
    }

    // Group into an existing unread notification if groupKey is provided
    if (groupKey) {
      const existingUnread = await Notification.findOne({
        recipient,
        groupKey,
        isRead: false,
      });

      if (existingUnread) {
        const nextCount = (existingUnread.groupCount || 1) + 1;
        existingUnread.groupCount = nextCount;
        existingUnread.sender = sender;
        existingUnread.link = link || existingUnread.link;
        existingUnread.lastEventAt = new Date();
        existingUnread.title =
          typeof groupedTitle === 'function' ? groupedTitle(nextCount) : groupedTitle || title;
        existingUnread.message =
          typeof groupedMessage === 'function' ? groupedMessage(nextCount) : groupedMessage || message;
        existingUnread.metadata = {
          ...(existingUnread.metadata || {}),
          ...metadata,
          groupCount: nextCount,
        };
        await existingUnread.save();
        return existingUnread;
      }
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
      groupCount: 1,
      lastEventAt: new Date(),
      metadata,
    };
    if (dedupeKey && !groupKey) doc.dedupeKey = dedupeKey;
    if (groupKey) doc.groupKey = groupKey;

    const notif = await Notification.create(doc);
    return notif;
  } catch (err) {
    if (err.code === 11000) {
      // Handle race condition on concurrent groupKey or dedupeKey inserts outside transactions
      if (groupKey) {
        const existingUnread = await Notification.findOne({ recipient, groupKey, isRead: false });
        if (existingUnread) {
          const nextCount = (existingUnread.groupCount || 1) + 1;
          existingUnread.groupCount = nextCount;
          existingUnread.lastEventAt = new Date();
          existingUnread.title =
            typeof groupedTitle === 'function' ? groupedTitle(nextCount) : groupedTitle || title;
          existingUnread.message =
            typeof groupedMessage === 'function' ? groupedMessage(nextCount) : groupedMessage || message;
          await existingUnread.save();
          return existingUnread;
        }
      }
      if (dedupeKey) {
        return Notification.findOne({ dedupeKey });
      }
      return null;
    }
    console.error('[NotificationService] Failed to create notification:', err.message);
    if (throwOnError) {
      throw err;
    }
    return null;
  }
}

/**
 * Notify active administrators when a new moderation report is submitted, grouped by reported resource.
 */
async function notifyAdminsOfReport({ report, reporter, resourceLabel }) {
  try {
    const admins = await User.find({ role: 'admin', suspended: false }).select('_id');
    const reporterName = reporter?.name || 'A student';
    for (const admin of admins) {
      await createNotification({
        recipient: admin._id,
        sender: reporter?._id || null,
        type: 'moderation',
        title: `New ${report.contentType} Report`,
        message: `${reporterName} reported ${resourceLabel}: "${report.reason}"`,
        groupedTitle: (count) => `${count} Reports on ${report.contentType}`,
        groupedMessage: (count) => `${count} moderation reports submitted for ${resourceLabel}.`,
        link: '/app/admin',
        relatedResourceId: report.contentId,
        relatedResourceType: report.contentType,
        dedupeKey: `report:${report._id}:admin:${admin._id}`,
        groupKey: `admin_report:${report.contentType}:${report.contentId}`,
        metadata: { reportId: report._id, contentType: report.contentType, contentId: report.contentId },
      });
    }
  } catch (err) {
    console.warn('[NotificationService] Admin report notification warning:', err.message);
  }
}

async function getNotificationSummary(userId) {
  const userObjId = new mongoose.Types.ObjectId(userId);
  const [totalUnread, requestsUnread, transactionsUnread, pendingIncomingAgg] = await Promise.all([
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
    PurchaseRequest.aggregate([
      { $match: { seller: userObjId, status: 'pending' } },
      {
        $lookup: {
          from: 'marketplacelistings',
          localField: 'listing',
          foreignField: '_id',
          as: 'listingDoc',
        },
      },
      { $unwind: '$listingDoc' },
      { $match: { 'listingDoc.isDeleted': false, 'listingDoc.status': 'available' } },
      { $count: 'count' },
    ]),
  ]);

  const safeTotal = Math.max(0, totalUnread);
  const safeReq = Math.max(0, requestsUnread);
  const safeTx = Math.max(0, transactionsUnread);
  const safePending = Math.max(0, pendingIncomingAgg[0]?.count || 0);

  return {
    totalUnread: safeTotal,
    marketplaceUnread: safeReq + safeTx,
    requestsUnread: safeReq,
    transactionsUnread: safeTx,
    pendingIncomingRequests: safePending,
  };
}

module.exports = {
  createNotification,
  notifyAdminsOfReport,
  getNotificationSummary,
  REQUEST_NOTIFICATION_TYPES,
  TRANSACTION_NOTIFICATION_TYPES,
  MARKETPLACE_NOTIFICATION_TYPES,
};
