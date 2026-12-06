const { MarketplaceListing, PurchaseRequest, Conversation, Message } = require('../models');
const { createNotification } = require('./notificationService');
const { logAuditAction } = require('./auditService');

/**
 * Consistently removes a marketplace listing via admin moderation.
 * Designed to run inside a MongoDB transaction; returns { listing, imagesToCleanup }
 * so GridFS cleanup occurs safely after transaction commit.
 */
async function moderateRemoveListing({ listingId, moderator, reason = 'Removed by campus moderation', req = null }) {
  const listing = await MarketplaceListing.findById(listingId);
  if (!listing) return null;

  const cleanReason = (reason || 'Removed by campus moderation').trim();
  const wasAlreadyDeleted = Boolean(listing.isDeleted);
  const imagesToCleanup = [...(listing.images || [])];

  listing.isDeleted = true;
  listing.status = 'removed';
  listing.buyerApproved = null;
  await listing.save();

  // Reject lingering pending requests
  const pendingRequests = await PurchaseRequest.find({
    listing: listing._id,
    status: 'pending',
  });

  if (pendingRequests.length > 0) {
    await PurchaseRequest.updateMany(
      { listing: listing._id, status: 'pending' },
      {
        $set: { status: 'rejected' },
        $push: {
          statusHistory: {
            status: 'rejected',
            changedAt: new Date(),
            changedBy: moderator?._id || null,
            note: `Listing removed by moderation: ${cleanReason}`,
          },
        },
      }
    );

    for (const pr of pendingRequests) {
      await createNotification({
        recipient: pr.buyer,
        sender: moderator?._id || null,
        type: 'moderation',
        title: 'Listing Removed by Moderation',
        message: `Your pending request for "${listing.title}" was closed because the listing was removed (${cleanReason}).`,
        link: '/app/marketplace?tab=requests',
        relatedResourceId: pr._id,
        relatedResourceType: 'purchase_request',
        dedupeKey: `mod:listing:${listing._id}:pr:${pr._id}:pending`,
        metadata: { requestId: pr._id, listingId: listing._id },
        throwOnError: true,
      });
    }
  }

  // Cancel active approved purchase requests and archive their transaction conversations
  const approvedRequests = await PurchaseRequest.find({
    listing: listing._id,
    status: 'approved',
  });

  for (const activeReq of approvedRequests) {
    activeReq.status = 'cancelled';
    activeReq.statusHistory.push({
      status: 'cancelled',
      changedAt: new Date(),
      changedBy: moderator?._id || null,
      note: `Active transaction cancelled due to listing moderation: ${cleanReason}`,
    });
    await activeReq.save();

    const conv = await Conversation.findOne({ purchaseRequest: activeReq._id });
    if (conv) {
      conv.status = 'readonly';
      conv.restrictionReason = cleanReason;
      const sysMsg = await Message.create({
        conversation: conv._id,
        sender: null,
        recipient: null,
        isSystemMessage: true,
        systemMeta: {
          event: 'moderation_removed',
          listingId: listing._id,
          purchaseRequestId: activeReq._id,
        },
        content: `TRANSACTION CLOSED BY MODERATION — This listing was removed (${cleanReason}). This conversation is now read-only.`,
      });
      conv.lastMessage = sysMsg._id;
      conv.lastMessageAt = sysMsg.createdAt;
      await conv.save();
    }

    await createNotification({
      recipient: activeReq.buyer,
      sender: moderator?._id || null,
      type: 'moderation',
      title: 'Transaction Closed by Moderation',
      message: `The active transaction for "${listing.title}" was cancelled because the listing was removed (${cleanReason}).`,
      link: conv ? `/app/marketplace?tab=transactions&conversation=${conv._id}` : '/app/marketplace?tab=requests',
      relatedResourceId: conv ? conv._id : activeReq._id,
      relatedResourceType: conv ? 'conversation' : 'purchase_request',
      dedupeKey: `mod:listing:${listing._id}:tx:${activeReq._id}:buyer`,
      metadata: { requestId: activeReq._id, listingId: listing._id, conversationId: conv?._id || null },
      throwOnError: true,
    });

    await createNotification({
      recipient: activeReq.seller,
      sender: moderator?._id || null,
      type: 'moderation',
      title: 'Listing & Active Transaction Removed',
      message: `Your listing "${listing.title}" and its active transaction were removed by moderation (${cleanReason}).`,
      link: '/app/notifications',
      relatedResourceId: listing._id,
      relatedResourceType: 'marketplace_listing',
      dedupeKey: `mod:listing:${listing._id}:tx:${activeReq._id}:seller`,
      metadata: { requestId: activeReq._id, listingId: listing._id },
      throwOnError: true,
    });
  }

  // Notify seller if no active approved transaction already notified them
  if (!wasAlreadyDeleted && approvedRequests.length === 0 && moderator && listing.seller.toString() !== moderator._id.toString()) {
    await createNotification({
      recipient: listing.seller,
      sender: moderator._id,
      type: 'moderation',
      title: 'Marketplace Listing Removed',
      message: `Your listing "${listing.title}" was removed by moderation. Reason: ${cleanReason}`,
      link: '/app/notifications',
      relatedResourceId: listing._id,
      relatedResourceType: 'marketplace_listing',
      dedupeKey: `mod:listing:${listing._id}:seller`,
      metadata: { listingId: listing._id },
      throwOnError: true,
    });
  }

  if (moderator) {
    await logAuditAction({
      actor: moderator,
      action: 'MODERATE_REMOVE_LISTING',
      targetType: 'marketplace',
      targetId: listing._id,
      details: {
        title: listing.title,
        reason: cleanReason,
        rejectedPendingCount: pendingRequests.length,
        cancelledApprovedCount: approvedRequests.length,
      },
      req,
    });
  }

  return { listing, imagesToCleanup };
}

module.exports = {
  moderateRemoveListing,
};
