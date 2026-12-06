const mongoose = require('mongoose');
const { Conversation, Message, PurchaseRequest, MarketplaceListing, User, Report, Notification } = require('../models');
const { createNotification, notifyAdminsOfReport } = require('../services/notificationService');

/**
 * Helper to validate conversation authorization & transaction integrity
 */
async function validateConversationAccess(conversationId, userId) {
  if (!mongoose.Types.ObjectId.isValid(conversationId)) {
    return { error: 'Invalid conversation ID.', status: 400 };
  }

  const conversation = await Conversation.findById(conversationId)
    .populate('listing', 'title price images status category condition seller buyerApproved isDeleted')
    .populate('purchaseRequest', 'status buyer seller listing createdAt')
    .populate('buyer', 'name username department year avatarUrl suspended')
    .populate('seller', 'name username department year avatarUrl suspended');

  if (!conversation) {
    return { error: 'Marketplace conversation not found.', status: 404 };
  }

  // Must be authenticated buyer or seller of this exact conversation
  const isBuyer = conversation.buyer && conversation.buyer._id.toString() === userId.toString();
  const isSeller = conversation.seller && conversation.seller._id.toString() === userId.toString();

  if (!isBuyer && !isSeller) {
    return { error: 'Access denied. Only the approved buyer and seller may access this conversation.', status: 403 };
  }

  // Verify transaction integrity (listing & purchaseRequest match participants)
  if (!conversation.purchaseRequest || !conversation.listing) {
    return { error: 'Conversation transaction integrity check failed.', status: 403 };
  }

  const pr = conversation.purchaseRequest;
  if (!['approved', 'completed', 'cancelled'].includes(pr.status)) return { error: 'Conversation is not authorized for this purchase status.', status: 403 };
  if (
    pr.buyer.toString() !== conversation.buyer._id.toString() ||
    pr.seller.toString() !== conversation.seller._id.toString() ||
    pr.listing.toString() !== conversation.listing._id.toString()
  ) {
    return { error: 'Transaction participant mismatch.', status: 403 };
  }

  return { conversation, isBuyer, isSeller };
}

exports.listConversations = async (req, res) => {
  try {
    const currentUserId = req.user._id;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const skip = (page - 1) * limit;

    const filter = { $or: [{ buyer: currentUserId }, { seller: currentUserId }] };
    const [total, conversations] = await Promise.all([
      Conversation.countDocuments(filter),
      Conversation.find(filter)
        .populate('listing', 'title price images status category')
        .populate('purchaseRequest', 'status')
        .populate('buyer', 'name username department year avatarUrl')
        .populate('seller', 'name username department year avatarUrl')
        .populate('lastMessage')
        .sort({ lastMessageAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    const results = await Promise.all(
      conversations.map(async (conv) => {
        const isSeller = conv.seller && conv.seller._id.toString() === currentUserId.toString();
        const partner = isSeller ? conv.buyer : conv.seller;

        const unreadCount = await Message.countDocuments({
          conversation: conv._id,
          recipient: currentUserId,
          isRead: false,
          isDeleted: false,
        });

        return {
          id: conv._id,
          _id: conv._id,
          listing: conv.listing,
          purchaseRequest: conv.purchaseRequest,
          status: conv.status,
          myRole: isSeller ? 'seller' : 'buyer',
          partner,
          buyer: conv.buyer,
          seller: conv.seller,
          lastMessage: conv.lastMessage,
          lastMessageAt: conv.lastMessageAt,
          unreadCount,
          blockedByMe: conv.blockedBy?.some((id) => id.toString() === currentUserId.toString()),
          isBlocked: (conv.blockedBy?.length || 0) > 0,
        };
      })
    );

    return res.json({
      conversations: results,
      pagination: { total, page, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    console.error('[MessageController.listConversations] Error:', err);
    return res.status(500).json({ error: 'Failed to load marketplace chats.' });
  }
};

exports.getMessages = async (req, res) => {
  try {
    const currentUserId = req.user._id;
    const validation = await validateConversationAccess(req.params.id, currentUserId);
    if (validation.error) {
      return res.status(validation.status).json({ error: validation.error });
    }

    const { conversation, isSeller } = validation;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 100));
    const skip = (page - 1) * limit;

    const msgFilter = {
      conversation: conversation._id,
      isDeleted: false,
    };

    const [totalMessages, messages] = await Promise.all([
      Message.countDocuments(msgFilter),
      Message.find(msgFilter)
        .populate('sender', 'name username avatarUrl')
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit),
    ]);

    // Mark unread messages addressed to current user as read
    const readAt = new Date();
    await Promise.all([
      Message.updateMany(
        {
          conversation: conversation._id,
          recipient: currentUserId,
          isRead: false,
        },
        {
          $set: { isRead: true, readAt },
        }
      ),
      Notification.updateMany(
        {
          recipient: currentUserId,
          isRead: false,
          type: 'message',
          $or: [
            { relatedResourceId: conversation._id },
            { 'metadata.conversationId': conversation._id },
          ],
        },
        {
          $set: { isRead: true, readAt },
        }
      ),
    ]);

    const partner = isSeller ? conversation.buyer : conversation.seller;
    const isBlocked = (conversation.blockedBy?.length || 0) > 0;
    const partnerSuspended = Boolean(partner?.suspended);
    const canSend =
      conversation.status === 'active' &&
      conversation.purchaseRequest.status === 'approved' &&
      conversation.listing.status === 'reserved' &&
      !isBlocked &&
      !partnerSuspended &&
      !req.user.suspended;

    return res.json({
      conversation: {
        id: conversation._id,
        _id: conversation._id,
        status: conversation.status,
        listing: conversation.listing,
        purchaseRequest: conversation.purchaseRequest,
        buyer: conversation.buyer,
        seller: conversation.seller,
        myRole: isSeller ? 'seller' : 'buyer',
        partner,
        canSend,
        isBlocked,
        blockedByMe: conversation.blockedBy?.some((id) => id.toString() === currentUserId.toString()),
        restrictionReason: conversation.restrictionReason,
      },
      messages,
      pagination: {
        total: totalMessages,
        page,
        pages: Math.ceil(totalMessages / limit),
      },
    });
  } catch (err) {
    console.error('[MessageController.getMessages] Error:', err);
    return res.status(500).json({ error: 'Failed to load marketplace chat history.' });
  }
};

exports.sendMessage = async (req, res) => {
  try {
    const senderId = req.user._id;
    const { conversationId, content, clientMessageId } = req.body;

    if (!conversationId) {
      return res.status(400).json({ error: 'Conversation ID is required. Conversations are created automatically upon purchase approval.' });
    }

    if (!content || typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({ error: 'Message content cannot be empty.' });
    }

    if (content.trim().length > 2000) {
      return res.status(400).json({ error: 'Message content cannot exceed 2000 characters.' });
    }

    const cleanClientMsgId =
      typeof clientMessageId === 'string' && clientMessageId.trim()
        ? clientMessageId.trim().slice(0, 100)
        : undefined;

    const validation = await validateConversationAccess(conversationId, senderId);
    if (validation.error) {
      return res.status(validation.status).json({ error: validation.error });
    }

    const { conversation, isSeller } = validation;

    // Idempotent retry check
    if (cleanClientMsgId) {
      const existingMsg = await Message.findOne({
        conversation: conversation._id,
        clientMessageId: cleanClientMsgId,
      }).populate('sender', 'name username avatarUrl');
      if (existingMsg) {
        return res.status(200).json({
          message: 'Message already delivered.',
          data: existingMsg,
          conversationId: conversation._id,
          duplicate: true,
        });
      }
    }

    if (conversation.status === 'restricted') {
      return res.status(403).json({
        error: `This conversation has been restricted by moderation. ${conversation.restrictionReason || ''}`,
      });
    }

    if (conversation.status !== 'active') {
      return res.status(403).json({
        error: 'This marketplace conversation is read-only because the transaction is no longer active.',
      });
    }

    if (conversation.purchaseRequest.status !== 'approved') {
      return res.status(403).json({
        error: `Messaging is not permitted for ${conversation.purchaseRequest.status} purchase requests.`,
      });
    }

    if (conversation.listing.status !== 'reserved') {
      return res.status(403).json({
        error: `Messaging is closed because the listing status is ${conversation.listing.status}.`,
      });
    }

    if ((conversation.blockedBy?.length || 0) > 0) {
      return res.status(403).json({
        error: 'Messaging is disabled because one of the participants has blocked this conversation.',
      });
    }

    const recipient = isSeller ? conversation.buyer : conversation.seller;
    if (!recipient || recipient.suspended) {
      return res.status(403).json({ error: 'Recipient account is suspended or unavailable.' });
    }

    // Never allow client to spoof system messages
    const msgDoc = {
      conversation: conversation._id,
      sender: senderId,
      recipient: recipient._id,
      isSystemMessage: false,
      content: content.trim(),
    };
    if (cleanClientMsgId) msgDoc.clientMessageId = cleanClientMsgId;

    const message = await Message.create(msgDoc);

    conversation.lastMessage = message._id;
    conversation.lastMessageAt = message.createdAt;
    await conversation.save();

    await message.populate('sender', 'name username avatarUrl');

    await createNotification({
      recipient: recipient._id,
      sender: senderId,
      type: 'message',
      title: `Transaction Chat: ${conversation.listing.title}`,
      message: `${req.user.name}: "${content.trim().slice(0, 60)}${content.trim().length > 60 ? '...' : ''}"`,
      groupedTitle: (count) => `Transaction Chat: ${conversation.listing.title}`,
      groupedMessage: (count) => `You have ${count} new marketplace messages for "${conversation.listing.title}".`,
      link: `/app/marketplace?tab=transactions&conversation=${conversation._id}`,
      relatedResourceId: conversation._id,
      relatedResourceType: 'conversation',
      dedupeKey: `msg:${message._id}`,
      groupKey: `conv_messages:${conversation._id}`,
      metadata: {
        conversationId: conversation._id,
        messageId: message._id,
        listingId: conversation.listing._id,
      },
    });

    return res.status(201).json({
      message: 'Message delivered.',
      data: message,
      conversationId: conversation._id,
    });
  } catch (err) {
    console.error('[MessageController.sendMessage] Error:', err);
    return res.status(500).json({ error: 'Failed to send marketplace message.' });
  }
};

exports.toggleBlock = async (req, res) => {
  try {
    const userId = req.user._id;
    const validation = await validateConversationAccess(req.params.id, userId);
    if (validation.error) {
      return res.status(validation.status).json({ error: validation.error });
    }

    const { conversation } = validation;
    const alreadyBlocked = conversation.blockedBy.some((id) => id.toString() === userId.toString());

    if (alreadyBlocked) {
      conversation.blockedBy = conversation.blockedBy.filter((id) => id.toString() !== userId.toString());
    } else {
      conversation.blockedBy.push(userId);
    }

    await conversation.save();

    return res.json({
      message: alreadyBlocked ? 'Conversation unblocked.' : 'Conversation blocked. New messages are prevented.',
      blockedByMe: !alreadyBlocked,
      isBlocked: conversation.blockedBy.length > 0,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update block status.' });
  }
};

exports.reportMessage = async (req, res) => {
  try {
    const { messageId, reason, explanation } = req.body;
    if (!messageId || !reason || !reason.trim()) {
      return res.status(400).json({ error: 'Message ID and reason are required.' });
    }

    if (!mongoose.Types.ObjectId.isValid(messageId)) {
      return res.status(400).json({ error: 'Invalid message ID.' });
    }

    const message = await Message.findById(messageId);
    if (!message || message.isSystemMessage) {
      return res.status(404).json({ error: 'Message not found or cannot be reported.' });
    }

    // Only authorized conversation participants may report the message
    const conv = await Conversation.findById(message.conversation);
    if (
      !conv ||
      (conv.buyer.toString() !== req.user._id.toString() &&
        conv.seller.toString() !== req.user._id.toString())
    ) {
      return res.status(403).json({ error: 'Not authorized to report this message.' });
    }

    const report = await Report.create({
      reporter: req.user._id,
      contentType: 'message',
      contentId: message._id,
      reason: reason.trim(),
      explanation: (explanation || '').trim(),
      status: 'pending',
    });

    await notifyAdminsOfReport({
      report,
      reporter: req.user,
      resourceLabel: 'marketplace transaction message',
    });

    return res.status(201).json({ message: 'Message reported for moderation review.', reportId: report._id });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to report message.' });
  }
};
