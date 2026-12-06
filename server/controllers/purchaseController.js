const mongoose = require('mongoose');
const { PurchaseRequest, MarketplaceListing, Conversation, Message } = require('../models');
const { createNotification } = require('../services/notificationService');

function isTransientTransactionError(err) {
  if (!err) return false;
  if (typeof err.hasErrorLabel === 'function' && err.hasErrorLabel('TransientTransactionError')) {
    return true;
  }
  if (Array.isArray(err.errorLabels) && err.errorLabels.includes('TransientTransactionError')) {
    return true;
  }
  return err.code === 112;
}

exports.createRequest = async (req, res) => {
  try {
    const { listingId, message } = req.body;
    const buyerId = req.user._id;

    if (!listingId || !mongoose.Types.ObjectId.isValid(listingId)) {
      return res.status(400).json({ error: 'Valid listing ID is required.' });
    }

    const listing = await MarketplaceListing.findOne({ _id: listingId, isDeleted: false })
      .populate('seller', 'name username department year');

    if (!listing) {
      return res.status(404).json({ error: 'Marketplace listing not found.' });
    }

    if (listing.seller._id.toString() === buyerId.toString()) {
      return res.status(400).json({ error: 'You cannot request to buy your own listing.' });
    }

    if (listing.status !== 'available') {
      return res.status(400).json({
        error: `This item is currently ${listing.status} and cannot accept purchase requests.`,
      });
    }

    const existing = await PurchaseRequest.findOne({
      listing: listingId,
      buyer: buyerId,
      status: { $in: ['pending', 'approved'] },
    });

    if (existing) {
      return res.status(400).json({
        error: `You already have an active ${existing.status === 'approved' ? 'accepted' : existing.status} request for this item.`,
      });
    }

    // Write the listing in the same transaction to serialize requests against approval.
    const gate = await MarketplaceListing.updateOne(
      { _id: listingId, status: 'available', isDeleted: false },
      { $set: { updatedAt: new Date() } }
    );
    if (!gate.matchedCount) {
      return res.status(409).json({ error: 'Listing is no longer available.' });
    }

    const request = await PurchaseRequest.create({
      listing: listingId,
      buyer: buyerId,
      seller: listing.seller._id,
      message: (message || '').trim().slice(0, 500),
      status: 'pending',
      statusHistory: [
        {
          status: 'pending',
          changedAt: new Date(),
          changedBy: buyerId,
          note: 'Request created by buyer',
        },
      ],
    });

    await createNotification({
      recipient: listing.seller._id,
      sender: buyerId,
      type: 'purchase_request',
      title: 'New Purchase Request',
      message: `${req.user.name} requested to buy "${listing.title}" (₹${listing.price}).`,
      groupedTitle: (count) => `${count} Pending Purchase Requests`,
      groupedMessage: (count) => `You have ${count} pending purchase requests for "${listing.title}".`,
      link: '/app/marketplace?tab=requests&section=incoming',
      relatedResourceId: request._id,
      relatedResourceType: 'purchase_request',
      dedupeKey: `pr:${request._id}:pending`,
      groupKey: `listing_requests:${listing._id}`,
      metadata: { requestId: request._id, listingId: listing._id },
      throwOnError: true,
    });

    return res.status(201).json({
      message: 'Purchase request submitted to the seller.',
      request,
    });
  } catch (err) {
    if (isTransientTransactionError(err)) throw err;
    if (err.code === 11000) {
      return res.status(400).json({ error: 'You already have an active request for this item.' });
    }
    console.error('[PurchaseController.createRequest] Error:', err);
    return res.status(500).json({ error: 'Failed to create purchase request.' });
  }
};

exports.getSellerRequests = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const skip = (page - 1) * limit;

    const [total, requests] = await Promise.all([
      PurchaseRequest.countDocuments({ seller: req.user._id }),
      PurchaseRequest.find({ seller: req.user._id })
        .populate('listing', 'title price category condition images status')
        .populate('buyer', 'name username department year avatarUrl bio skills interests')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    const reqIds = requests.map((r) => r._id);
    const conversations = await Conversation.find({ purchaseRequest: { $in: reqIds } }).select('_id purchaseRequest status');
    const convMap = new Map(conversations.map((c) => [c.purchaseRequest.toString(), { id: c._id, status: c.status }]));

    const enriched = requests.map((r) => {
      const obj = r.toObject();
      const conv = convMap.get(r._id.toString());
      obj.conversationId = conv ? conv.id : null;
      obj.conversationStatus = conv ? conv.status : null;
      return obj;
    });

    return res.json({
      requests: enriched,
      pagination: { total, page, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to retrieve incoming purchase requests.' });
  }
};

exports.getBuyerRequests = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const skip = (page - 1) * limit;

    const [total, requests] = await Promise.all([
      PurchaseRequest.countDocuments({ buyer: req.user._id }),
      PurchaseRequest.find({ buyer: req.user._id })
        .populate('listing', 'title price category condition images status seller buyerApproved additionalInfo')
        .populate('seller', 'name username department year avatarUrl bio')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    const reqIds = requests.map((r) => r._id);
    const conversations = await Conversation.find({ purchaseRequest: { $in: reqIds } }).select('_id purchaseRequest status');
    const convMap = new Map(conversations.map((c) => [c.purchaseRequest.toString(), { id: c._id, status: c.status }]));

    const results = requests.map((reqDoc) => {
      const obj = reqDoc.toObject();
      if (reqDoc.listing) {
        obj.listing = reqDoc.listing.toSafeObject(req.user._id);
      }
      const conv = convMap.get(reqDoc._id.toString());
      obj.conversationId = conv ? conv.id : null;
      obj.conversationStatus = conv ? conv.status : null;
      return obj;
    });

    return res.json({
      requests: results,
      pagination: { total, page, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to retrieve your purchase requests.' });
  }
};

/**
 * Atomic approval inside MongoDB transaction:
 * 1. Atomically transitions listing from 'available' -> 'reserved' for this buyer
 * 2. Atomically transitions request from 'pending' -> 'approved'
 * 3. Closes competing pending requests consistently
 * 4. Creates exactly one Conversation linked to this purchaseRequest
 * 5. Inserts immutable system-generated message with transaction details
 * 6. Persists transaction-bound notifications for buyer, seller, and closed buyers
 */
exports.approveRequest = async (req, res) => {
  try {
    const requestId = req.params.id;
    const sellerId = req.user._id;

    if (!mongoose.Types.ObjectId.isValid(requestId)) {
      return res.status(400).json({ error: 'Invalid purchase request ID.' });
    }

    const request = await PurchaseRequest.findById(requestId)
      .populate('buyer', 'name username department year');

    if (!request) {
      return res.status(404).json({ error: 'Purchase request not found.' });
    }

    if (request.seller.toString() !== sellerId.toString()) {
      return res.status(403).json({ error: 'You are not the seller of this listing.' });
    }

    if (request.status !== 'pending') {
      return res.status(409).json({ error: `Request cannot be approved. Current status: ${request.status}` });
    }

    const reservedListing = await MarketplaceListing.findOneAndUpdate(
      {
        _id: request.listing,
        seller: sellerId,
        status: 'available',
        isDeleted: false,
      },
      {
        $set: {
          status: 'reserved',
          buyerApproved: request.buyer._id,
        },
      },
      { new: true }
    );

    if (!reservedListing) {
      return res.status(409).json({
        error: 'This listing is no longer available or has already been reserved for another buyer.',
      });
    }

    const approvedRequest = await PurchaseRequest.findOneAndUpdate(
      {
        _id: request._id,
        seller: sellerId,
        status: 'pending',
      },
      {
        $set: { status: 'approved' },
        $push: {
          statusHistory: {
            status: 'approved',
            changedAt: new Date(),
            changedBy: sellerId,
            note: 'Seller approved purchase request',
          },
        },
      },
      { new: true }
    ).populate('buyer', 'name username department year');

    if (!approvedRequest) {
      return res.status(409).json({ error: 'Purchase request is no longer pending.' });
    }

    const competingRequests = await PurchaseRequest.find({
      listing: reservedListing._id,
      _id: { $ne: approvedRequest._id },
      status: 'pending',
    });

    if (competingRequests.length > 0) {
      await PurchaseRequest.updateMany(
        {
          listing: reservedListing._id,
          _id: { $ne: approvedRequest._id },
          status: 'pending',
        },
        {
          $set: { status: 'rejected' },
          $push: {
            statusHistory: {
              status: 'rejected',
              changedAt: new Date(),
              changedBy: sellerId,
              note: 'Listing was reserved for another buyer',
            },
          },
        }
      );

      for (const comp of competingRequests) {
        await createNotification({
          recipient: comp.buyer,
          sender: sellerId,
          type: 'purchase_rejected',
          title: 'Purchase Request Closed',
          message: `Your request for "${reservedListing.title}" was closed because the seller approved another buyer.`,
          link: '/app/marketplace?tab=requests&section=outgoing',
          relatedResourceId: comp._id,
          relatedResourceType: 'purchase_request',
          dedupeKey: `pr:${comp._id}:closed`,
          metadata: { requestId: comp._id, listingId: reservedListing._id },
          throwOnError: true,
        });
      }
    }

    let conversation = await Conversation.findOne({ purchaseRequest: approvedRequest._id });
    if (!conversation) {
      conversation = await Conversation.create({
        listing: reservedListing._id,
        purchaseRequest: approvedRequest._id,
        seller: sellerId,
        buyer: approvedRequest.buyer._id,
        participants: [sellerId, approvedRequest.buyer._id],
        status: 'active',
        lastMessageAt: new Date(),
      });

      const systemText = [
        `PURCHASE ACCEPTED — TRANSACTION #${approvedRequest._id.toString().slice(-6).toUpperCase()}`,
        `Item: ${reservedListing.title}`,
        `Accepted Price: ₹${reservedListing.price}`,
        `Buyer: ${approvedRequest.buyer.name} (@${approvedRequest.buyer.username})`,
        `Seller: ${req.user.name} (@${req.user.username})`,
        `Safety Reminder: Coordinate payment and handover through this transaction chat, and always meet in a safe, well-lit public campus location during daytime hours.`,
      ].join('\n');

      const sysMsg = await Message.create({
        conversation: conversation._id,
        sender: null,
        recipient: null,
        isSystemMessage: true,
        systemMeta: {
          event: 'purchase_approved',
          listingId: reservedListing._id,
          productTitle: reservedListing.title,
          productImage: reservedListing.images?.[0] || null,
          price: reservedListing.price,
          purchaseRequestId: approvedRequest._id,
        },
        content: systemText,
      });

      conversation.lastMessage = sysMsg._id;
      conversation.lastMessageAt = sysMsg.createdAt;
      await conversation.save();
    }

    await createNotification({
      recipient: approvedRequest.buyer._id,
      sender: sellerId,
      type: 'purchase_approved',
      title: 'Purchase Request Accepted!',
      message: `Your request for "${reservedListing.title}" (₹${reservedListing.price}) was accepted! Coordinate pickup in Transactions.`,
      link: `/app/marketplace?tab=transactions&conversation=${conversation._id}`,
      relatedResourceId: conversation._id,
      relatedResourceType: 'conversation',
      dedupeKey: `pr:${approvedRequest._id}:approved:buyer`,
      metadata: {
        requestId: approvedRequest._id,
        listingId: reservedListing._id,
        conversationId: conversation._id,
      },
      throwOnError: true,
    });

    await createNotification({
      recipient: sellerId,
      sender: approvedRequest.buyer._id,
      type: 'purchase_approved',
      title: 'Transaction Chat Ready',
      message: `You accepted ${approvedRequest.buyer.name}'s request for "${reservedListing.title}". Open Transactions to arrange handover.`,
      link: `/app/marketplace?tab=transactions&conversation=${conversation._id}`,
      relatedResourceId: conversation._id,
      relatedResourceType: 'conversation',
      dedupeKey: `pr:${approvedRequest._id}:approved:seller`,
      metadata: {
        requestId: approvedRequest._id,
        listingId: reservedListing._id,
        conversationId: conversation._id,
      },
      throwOnError: true,
    });

    return res.json({
      message: 'Purchase request accepted! Listing reserved and transaction chat created.',
      request: approvedRequest,
      listing: reservedListing.toSafeObject(sellerId),
      conversationId: conversation._id,
    });
  } catch (err) {
    if (isTransientTransactionError(err)) throw err;
    console.error('[PurchaseController.approveRequest] Error:', err);
    return res.status(500).json({ error: 'Failed to approve purchase request.' });
  }
};

exports.rejectRequest = async (req, res) => {
  try {
    const requestId = req.params.id;
    const sellerId = req.user._id;
    const { reason } = req.body;

    if (!mongoose.Types.ObjectId.isValid(requestId)) {
      return res.status(400).json({ error: 'Invalid purchase request ID.' });
    }

    const request = await PurchaseRequest.findById(requestId).populate('listing', 'title');
    if (!request) {
      return res.status(404).json({ error: 'Purchase request not found.' });
    }

    if (request.seller.toString() !== sellerId.toString()) {
      return res.status(403).json({ error: 'Not authorized.' });
    }

    if (request.status === 'rejected') {
      return res.json({ message: 'Purchase request rejected.', request });
    }

    if (request.status !== 'pending') {
      return res.status(400).json({ error: `Cannot reject request with status: ${request.status}` });
    }

    request.status = 'rejected';
    request.statusHistory.push({
      status: 'rejected',
      changedAt: new Date(),
      changedBy: sellerId,
      note: (reason || 'Declined by seller').trim(),
    });
    await request.save();

    await createNotification({
      recipient: request.buyer,
      sender: sellerId,
      type: 'purchase_rejected',
      title: 'Purchase Request Declined',
      message: `Your purchase request for "${request.listing ? request.listing.title : 'item'}" was declined by the seller.`,
      link: '/app/marketplace?tab=requests&section=outgoing',
      relatedResourceId: request._id,
      relatedResourceType: 'purchase_request',
      dedupeKey: `pr:${request._id}:rejected`,
      metadata: { requestId: request._id, listingId: request.listing?._id || null },
      throwOnError: true,
    });

    return res.json({ message: 'Purchase request rejected.', request });
  } catch (err) {
    if (isTransientTransactionError(err)) throw err;
    return res.status(500).json({ error: 'Failed to reject purchase request.' });
  }
};

exports.completeRequest = async (req, res) => {
  try {
    const requestId = req.params.id;
    const sellerId = req.user._id;

    if (!mongoose.Types.ObjectId.isValid(requestId)) {
      return res.status(400).json({ error: 'Invalid purchase request ID.' });
    }

    const request = await PurchaseRequest.findById(requestId).populate('listing');
    if (!request) {
      return res.status(404).json({ error: 'Purchase request not found.' });
    }

    if (request.seller.toString() !== sellerId.toString()) {
      return res.status(403).json({ error: 'Only the seller can mark this transaction completed.' });
    }

    if (request.status === 'completed') {
      return res.json({
        message: 'Transaction marked as completed. Item is now sold and conversation is read-only.',
        request,
      });
    }

    if (request.status !== 'approved') {
      return res.status(400).json({ error: `Only accepted requests can be marked completed. Current status: ${request.status}` });
    }

    request.status = 'completed';
    request.statusHistory.push({
      status: 'completed',
      changedAt: new Date(),
      changedBy: sellerId,
      note: 'Transaction completed between buyer and seller',
    });
    await request.save();

    if (request.listing) {
      const soldListing = await MarketplaceListing.findOneAndUpdate(
        { _id: request.listing._id, status: 'reserved', buyerApproved: request.buyer },
        { $set: { status: 'sold' } },
        { new: true }
      );
      if (!soldListing) {
        return res.status(409).json({
          error: 'Listing state is inconsistent or no longer reserved for this buyer.',
        });
      }
    }

    const conv = await Conversation.findOne({ purchaseRequest: request._id });
    if (conv && conv.status !== 'readonly') {
      conv.status = 'readonly';
      const sysMsg = await Message.create({
        conversation: conv._id,
        sender: null,
        recipient: null,
        isSystemMessage: true,
        systemMeta: { event: 'purchase_completed', purchaseRequestId: request._id },
        content: 'TRANSACTION COMPLETED — Item marked as SOLD. This marketplace conversation is now archived as read-only.',
      });
      conv.lastMessage = sysMsg._id;
      conv.lastMessageAt = sysMsg.createdAt;
      await conv.save();
    }

    await createNotification({
      recipient: request.buyer,
      sender: sellerId,
      type: 'purchase_completed',
      title: 'Purchase Transaction Completed',
      message: `The seller marked your purchase of "${request.listing ? request.listing.title : 'item'}" as completed.`,
      link: conv ? `/app/marketplace?tab=transactions&conversation=${conv._id}` : '/app/marketplace?tab=transactions',
      relatedResourceId: conv ? conv._id : request._id,
      relatedResourceType: conv ? 'conversation' : 'purchase_request',
      dedupeKey: `pr:${request._id}:completed`,
      metadata: { requestId: request._id, conversationId: conv?._id || null },
      throwOnError: true,
    });

    return res.json({
      message: 'Transaction marked as completed. Item is now sold and conversation is read-only.',
      request,
    });
  } catch (err) {
    if (isTransientTransactionError(err)) throw err;
    console.error('[PurchaseController.completeRequest] Error:', err);
    return res.status(500).json({ error: 'Failed to complete transaction.' });
  }
};

exports.cancelRequest = async (req, res) => {
  try {
    const requestId = req.params.id;
    const userId = req.user._id;

    if (!mongoose.Types.ObjectId.isValid(requestId)) {
      return res.status(400).json({ error: 'Invalid purchase request ID.' });
    }

    const request = await PurchaseRequest.findById(requestId).populate('listing');
    if (!request) {
      return res.status(404).json({ error: 'Purchase request not found.' });
    }

    const isBuyer = request.buyer.toString() === userId.toString();
    const isSeller = request.seller.toString() === userId.toString();

    if (!isBuyer && !isSeller) {
      return res.status(403).json({ error: 'Not authorized.' });
    }

    if (request.status === 'cancelled') {
      return res.json({ message: 'Purchase request cancelled and reservation released.', request });
    }

    if (!['pending', 'approved'].includes(request.status)) {
      return res.status(400).json({
        error: `Cannot cancel request in current status: ${request.status}`,
      });
    }

    const wasApproved = request.status === 'approved';
    request.status = 'cancelled';
    request.statusHistory.push({
      status: 'cancelled',
      changedAt: new Date(),
      changedBy: userId,
      note: isBuyer ? 'Cancelled by buyer' : 'Cancelled by seller',
    });
    await request.save();

    if (
      wasApproved &&
      request.listing &&
      request.listing.buyerApproved &&
      request.listing.buyerApproved.toString() === request.buyer.toString()
    ) {
      await MarketplaceListing.findOneAndUpdate(
        { _id: request.listing._id, status: 'reserved' },
        { $set: { status: 'available', buyerApproved: null } }
      );
    }

    const conv = await Conversation.findOne({ purchaseRequest: request._id });
    if (conv && conv.status !== 'readonly') {
      conv.status = 'readonly';
      const sysMsg = await Message.create({
        conversation: conv._id,
        sender: null,
        recipient: null,
        isSystemMessage: true,
        systemMeta: { event: 'purchase_cancelled', purchaseRequestId: request._id },
        content: `TRANSACTION CANCELLED by ${isBuyer ? 'Buyer' : 'Seller'}. Listing reservation released and conversation is now read-only.`,
      });
      conv.lastMessage = sysMsg._id;
      conv.lastMessageAt = sysMsg.createdAt;
      await conv.save();
    }

    const otherPartyId = isBuyer ? request.seller : request.buyer;
    await createNotification({
      recipient: otherPartyId,
      sender: userId,
      type: 'purchase_cancelled',
      title: 'Purchase Request Cancelled',
      message: `The purchase request for "${request.listing ? request.listing.title : 'item'}" was cancelled by the ${isBuyer ? 'buyer' : 'seller'}.`,
      link: conv ? `/app/marketplace?tab=transactions&conversation=${conv._id}` : '/app/marketplace?tab=requests',
      relatedResourceId: conv ? conv._id : request._id,
      relatedResourceType: conv ? 'conversation' : 'purchase_request',
      dedupeKey: `pr:${request._id}:cancelled:${otherPartyId}`,
      metadata: { requestId: request._id, conversationId: conv?._id || null },
      throwOnError: true,
    });

    return res.json({ message: 'Purchase request cancelled and reservation released.', request });
  } catch (err) {
    if (isTransientTransactionError(err)) throw err;
    return res.status(500).json({ error: 'Failed to cancel request.' });
  }
};

// Keep multi-document purchase state changes and notifications atomic.
// Atlas/replica set required. Buffer HTTP response until the transaction commits.
mongoose.set('transactionAsyncLocalStorage', true);
for (const name of ['approveRequest', 'completeRequest', 'cancelRequest', 'rejectRequest', 'createRequest']) {
  const handler = exports[name];
  exports[name] = async (req, res) => {
    let status = 200;
    let body;
    const aborted = new Error('Purchase operation rejected');

    try {
      await mongoose.connection.transaction(async () => {
        status = 200;
        body = undefined;
        const buffered = {
          status(code) {
            status = code;
            return this;
          },
          json(value) {
            body = value;
            return this;
          },
        };
        await handler(req, buffered);
        if (status >= 400) throw aborted;
        if (body === undefined) throw new Error('Missing purchase response');
      });

      return res.status(status).json(body);
    } catch (err) {
      if (err === aborted) return res.status(status).json(body);
      if (isTransientTransactionError(err)) {
        return res.status(409).json({
          error: 'Concurrent transaction conflict: this listing or request was just updated. Please refresh and try again.',
        });
      }
      console.error('[Purchase] Transaction failed:', err.name, err.message);
      return res.status(503).json({
        error: 'Purchase operation could not be committed. Retry or check MongoDB replica set configuration.',
      });
    }
  };
}
