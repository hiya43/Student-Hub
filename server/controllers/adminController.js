const mongoose = require('mongoose');
const {
  User,
  Post,
  Comment,
  MarketplaceListing,
  PurchaseRequest,
  Report,
  ChatSession,
  Notification,
  AuditLog,
  Message,
} = require('../models');
const { logAuditAction } = require('../services/auditService');
const { getAiStatus } = require('../services/aiService');
const { createNotification } = require('../services/notificationService');
const { moderateRemoveListing } = require('../services/marketplaceModerationService');
const { cleanupUploadedFiles } = require('../middleware/upload');

function getDateFilter(range) {
  const now = new Date();
  if (range === '7d') return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  if (range === '30d') return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  if (range === '90d') return new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  return null;
}

exports.getStats = async (req, res) => {
  try {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const totalUsers = await User.countDocuments({ role: 'student' });
    // Active student definition: non-suspended student with lastActive within the past 7 days
    const activeUsers = await User.countDocuments({
      role: 'student',
      suspended: false,
      lastActive: { $gte: sevenDaysAgo },
    });
    const newRegistrations = await User.countDocuments({
      role: 'student',
      createdAt: { $gte: thirtyDaysAgo },
    });
    const suspendedUsers = await User.countDocuments({ suspended: true });

    const totalPosts = await Post.countDocuments({ isDeleted: false });
    const anonymousPosts = await Post.countDocuments({ isDeleted: false, isAnonymous: true });
    const totalComments = await Comment.countDocuments({ isDeleted: false });
    const pendingReports = await Report.countDocuments({ status: 'pending' });

    const totalListings = await MarketplaceListing.countDocuments({ isDeleted: false });
    const availableListings = await MarketplaceListing.countDocuments({ isDeleted: false, status: 'available' });
    const reservedListings = await MarketplaceListing.countDocuments({ isDeleted: false, status: 'reserved' });
    const soldListings = await MarketplaceListing.countDocuments({ isDeleted: false, status: 'sold' });

    const pendingPurchaseRequests = await PurchaseRequest.countDocuments({ status: 'pending' });
    const approvedPurchaseRequests = await PurchaseRequest.countDocuments({ status: 'approved' });
    const completedTransactions = await PurchaseRequest.countDocuments({ status: 'completed' });

    const totalChatSessions = await ChatSession.countDocuments();

    return res.json({
      stats: {
        total_users: totalUsers,
        active_users: activeUsers,
        active_definition: 'Non-suspended students active in the last 7 days',
        new_registrations: newRegistrations,
        suspended_users: suspendedUsers,
        total_posts: totalPosts,
        anonymous_posts: anonymousPosts,
        total_comments: totalComments,
        pending_reports: pendingReports,
        total_marketplace_items: totalListings,
        available_listings: availableListings,
        reserved_listings: reservedListings,
        sold_listings: soldListings,
        pending_purchase_requests: pendingPurchaseRequests,
        approved_purchase_requests: approvedPurchaseRequests,
        completed_transactions: completedTransactions,
        ai_chatbot_usage: totalChatSessions,
      },
    });
  } catch (err) {
    console.error('[AdminController.getStats] Error:', err);
    return res.status(500).json({ error: 'Failed to compute administrative statistics.' });
  }
};

exports.getAnalytics = async (req, res) => {
  try {
    const { range = '30d' } = req.query;
    const sinceDate = getDateFilter(range);
    const dateMatch = sinceDate ? { createdAt: { $gte: sinceDate } } : {};

    const [
      userGrowth,
      discussionActivity,
      postsByCategory,
      marketplaceByCategory,
      purchaseStatusBreakdown,
      completedTransactionsTrend,
      reportTrends,
      aiUsage,
    ] = await Promise.all([
      User.aggregate([
        { $match: { role: 'student', ...dateMatch } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { date: '$_id', count: 1, _id: 0 } },
      ]),
      Post.aggregate([
        { $match: { isDeleted: false, ...dateMatch } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, posts: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { date: '$_id', posts: 1, _id: 0 } },
      ]),
      Post.aggregate([
        { $match: { isDeleted: false, ...dateMatch } },
        { $group: { _id: '$tag', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $project: { name: '$_id', value: '$count', _id: 0 } },
      ]),
      MarketplaceListing.aggregate([
        { $match: { isDeleted: false, ...dateMatch } },
        { $group: { _id: '$category', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $project: { name: '$_id', value: '$count', _id: 0 } },
      ]),
      PurchaseRequest.aggregate([
        { $match: dateMatch },
        { $group: { _id: '$status', count: { $sum: 1 } } },
        { $project: { name: '$_id', value: '$count', _id: 0 } },
      ]),
      PurchaseRequest.aggregate([
        { $match: { status: 'completed', ...dateMatch } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$updatedAt' } }, completed: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { date: '$_id', completed: 1, _id: 0 } },
      ]),
      Report.aggregate([
        { $match: dateMatch },
        { $group: { _id: '$status', count: { $sum: 1 } } },
        { $project: { name: '$_id', value: '$count', _id: 0 } },
      ]),
      ChatSession.aggregate([
        { $match: dateMatch },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, sessions: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { date: '$_id', sessions: 1, _id: 0 } },
      ]),
    ]);

    return res.json({
      analytics: {
        range,
        userGrowth,
        discussionActivity,
        postsByCategory,
        marketplaceByCategory,
        purchaseStatusBreakdown,
        completedTransactionsTrend,
        reportTrends,
        aiUsage,
      },
    });
  } catch (err) {
    console.error('[AdminController.getAnalytics] Error:', err);
    return res.status(500).json({ error: 'Failed to generate analytics data.' });
  }
};

exports.listUsers = async (req, res) => {
  try {
    const { search, department, year, status } = req.query;
    const filter = {};

    if (department && department !== 'All') filter.department = department;
    if (year && year !== 'All') filter.year = year;
    if (status === 'suspended') filter.suspended = true;
    if (status === 'active') filter.suspended = false;

    if (search && search.trim()) {
      const safeSearch = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const s = new RegExp(safeSearch, 'i');
      filter.$or = [{ name: s }, { username: s }, { email: s }];
    }

    const users = await User.find(filter)
      .select('-passwordHash')
      .sort({ createdAt: -1 });

    const formatted = await Promise.all(
      users.map(async (u) => {
        const [postCount, commentCount, listingCount, reportsAgainst] = await Promise.all([
          Post.countDocuments({ author: u._id, isDeleted: false }),
          Comment.countDocuments({ author: u._id, isDeleted: false }),
          MarketplaceListing.countDocuments({ seller: u._id, isDeleted: false }),
          Report.countDocuments({ contentType: 'user', contentId: u._id }),
        ]);
        return {
          id: u._id,
          _id: u._id,
          name: u.name,
          username: u.username,
          email: u.email,
          role: u.role,
          department: u.department,
          year: u.year,
          suspended: u.suspended,
          suspensionReason: u.suspensionReason,
          warningCount: u.warningCount,
          warningHistory: u.warningHistory,
          lastActive: u.lastActive,
          createdAt: u.createdAt,
          postCount,
          commentCount,
          listingCount,
          reportsAgainst,
        };
      })
    );

    return res.json({ users: formatted });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to retrieve users.' });
  }
};

exports.setUserSuspension = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const { suspended, reason } = req.body;
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    if (user.role === 'admin') {
      return res.status(403).json({ error: 'Administrator accounts cannot be suspended.' });
    }

    user.suspended = Boolean(suspended);
    user.suspensionReason = suspended ? (reason || 'Violated campus community guidelines').trim() : '';
    await user.save();

    await createNotification({
      recipient: user._id,
      sender: req.user._id,
      type: 'moderation',
      title: suspended ? 'Account Suspended' : 'Account Restored',
      message: suspended
        ? `Your account was suspended by administration. Reason: ${user.suspensionReason}`
        : 'Your Student Hub account has been restored.',
      link: '/app/notifications',
    });

    await logAuditAction({
      actor: req.user,
      action: suspended ? 'SUSPEND_USER' : 'RESTORE_USER',
      targetType: 'user',
      targetId: user._id,
      details: { username: user.username, reason: user.suspensionReason },
      req,
    });

    return res.json({
      message: `User ${user.name} has been ${suspended ? 'suspended' : 'restored'}.`,
      user: user.toPublicProfile(),
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update user suspension status.' });
  }
};

exports.warnUser = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const { reason } = req.body;
    if (!reason || !reason.trim()) {
      return res.status(400).json({ error: 'Warning reason is required.' });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    user.warningCount += 1;
    user.warningHistory.push({
      reason: reason.trim(),
      date: new Date(),
      issuedBy: req.user._id,
    });
    await user.save();

    await createNotification({
      recipient: user._id,
      sender: req.user._id,
      type: 'moderation',
      title: 'Formal Conduct Warning',
      message: `You received a formal warning from campus moderation: "${reason.trim()}".`,
      link: '/app/notifications',
    });

    await logAuditAction({
      actor: req.user,
      action: 'WARN_USER',
      targetType: 'user',
      targetId: user._id,
      details: { warningCount: user.warningCount, reason: reason.trim() },
      req,
    });

    return res.json({
      message: `Warning issued to ${user.name}. Total warnings: ${user.warningCount}`,
      warningCount: user.warningCount,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to issue warning.' });
  }
};

exports.listReports = async (req, res) => {
  try {
    const { status } = req.query;
    const filter = {};
    if (status && status !== 'All') {
      filter.status = status;
    }

    const reports = await Report.find(filter)
      .populate('reporter', 'name username email')
      .populate('reviewedBy', 'name username')
      .sort({ createdAt: -1 });

    const formatted = await Promise.all(
      reports.map(async (r) => {
        let contentDetails = null;

        if (r.contentType === 'post') {
          const post = await Post.findById(r.contentId).populate('author', 'name username');
          if (post) {
            contentDetails = {
              title: post.title,
              content: post.content,
              tag: post.tag,
              isAnonymous: post.isAnonymous,
              isDeleted: post.isDeleted,
              authorName: post.isAnonymous ? 'Anonymous' : (post.author ? post.author.name : 'Unknown'),
              authorId: post.isAnonymous ? null : (post.author ? post.author._id : null),
            };
          }
        } else if (r.contentType === 'comment') {
          const comment = await Comment.findById(r.contentId).populate('author', 'name username');
          if (comment) {
            contentDetails = {
              content: comment.content,
              isAnonymous: comment.isAnonymous,
              isDeleted: comment.isDeleted,
              authorName: comment.isAnonymous ? 'Anonymous' : (comment.author ? comment.author.name : 'Unknown'),
            };
          }
        } else if (r.contentType === 'marketplace') {
          const item = await MarketplaceListing.findById(r.contentId).populate('seller', 'name username');
          if (item) {
            contentDetails = {
              title: item.title,
              price: item.price,
              category: item.category,
              isDeleted: item.isDeleted,
              authorName: item.seller ? item.seller.name : 'Unknown',
            };
          }
        } else if (r.contentType === 'resource') {
          contentDetails = {
            title: 'Legacy Library Resource (Removed Feature)',
            isDeleted: true,
          };
        } else if (r.contentType === 'user') {
          const targetUser = await User.findById(r.contentId).select('name username department year suspended');
          if (targetUser) {
            contentDetails = {
              title: `${targetUser.name} (@${targetUser.username})`,
              content: `${targetUser.department || 'General'} • ${targetUser.year || ''}`,
              suspended: targetUser.suspended,
            };
          }
        } else if (r.contentType === 'message') {
          // Expose ONLY the specifically reported marketplace message, never the rest of the private conversation
          const msg = await Message.findById(r.contentId).populate('sender', 'name username');
          if (msg) {
            contentDetails = {
              content: msg.content,
              isDeleted: msg.isDeleted,
              authorName: msg.sender ? `${msg.sender.name} (@${msg.sender.username})` : 'User',
              conversationId: msg.conversation,
            };
          }
        }

        return {
          id: r._id,
          _id: r._id,
          report_id: r._id,
          contentType: r.contentType,
          contentId: r.contentId,
          reason: r.reason,
          explanation: r.explanation,
          status: r.status,
          reviewNotes: r.reviewNotes,
          actionTaken: r.actionTaken,
          createdAt: r.createdAt,
          reported_at: r.createdAt,
          reporter: r.reporter,
          reporter_name: r.reporter ? r.reporter.name : 'Unknown',
          reviewedBy: r.reviewedBy,
          reviewedAt: r.reviewedAt,
          contentDetails,
        };
      })
    );

    return res.json({ reports: formatted });
  } catch (err) {
    console.error('[AdminController.listReports] Error:', err);
    return res.status(500).json({ error: 'Failed to retrieve reports.' });
  }
};

exports.updateReport = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid report ID.' });
    }
    const { status, reviewNotes, removeContent } = req.body;
    const report = await Report.findById(req.params.id);

    if (!report) {
      return res.status(404).json({ error: 'Report not found.' });
    }

    if (!['pending', 'under_review', 'upheld', 'dismissed'].includes(status)) {
      return res.status(400).json({ error: 'Invalid report status.' });
    }

    const prevStatus = report.status;
    report.status = status;
    report.reviewNotes = (reviewNotes || '').trim();
    report.reviewedBy = req.user._id;
    report.reviewedAt = new Date();

    let marketplaceImagesToCleanup = [];
    if (removeContent) {
      report.actionTaken = 'Report upheld and reported content removed';
      if (report.contentType === 'post') {
        await Post.findByIdAndUpdate(report.contentId, {
          isDeleted: true,
          deletionReason: `Removed via moderation: ${reviewNotes || 'Policy violation'}`,
        });
      } else if (report.contentType === 'comment') {
        await Comment.findByIdAndUpdate(report.contentId, { isDeleted: true });
      } else if (report.contentType === 'marketplace') {
        await mongoose.connection.transaction(async () => {
          const result = await moderateRemoveListing({
            listingId: report.contentId,
            moderator: req.user,
            reason: reviewNotes || report.reason || 'Policy violation',
            req,
          });
          if (result) marketplaceImagesToCleanup = result.imagesToCleanup || [];
        });
        if (marketplaceImagesToCleanup.length > 0) {
          await cleanupUploadedFiles(marketplaceImagesToCleanup);
        }
      } else if (report.contentType === 'message') {
        await Message.findByIdAndUpdate(report.contentId, { isDeleted: true });
      }
    } else if (status === 'upheld') {
      report.actionTaken = 'Report upheld (content kept with notice)';
    } else if (status === 'dismissed') {
      report.actionTaken = 'Report dismissed (content approved)';
    }

    await report.save();

    // Only notify reporter on meaningful final moderation decision transitions
    if (prevStatus !== status && ['upheld', 'dismissed'].includes(status)) {
      await createNotification({
        recipient: report.reporter,
        sender: req.user._id,
        type: 'moderation',
        title: 'Moderation Report Resolved',
        message: `Your ${report.contentType} report was ${status}. ${report.actionTaken}`,
        link: '/app/notifications',
        relatedResourceId: report._id,
        relatedResourceType: 'report',
        dedupeKey: `report:${report._id}:decision:${status}`,
      });
    }

    await logAuditAction({
      actor: req.user,
      action: 'RESOLVE_REPORT',
      targetType: 'report',
      targetId: report._id,
      details: { status, actionTaken: report.actionTaken, removeContent: Boolean(removeContent) },
      req,
    });

    return res.json({ message: `Report marked as ${status}.`, report });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update report.' });
  }
};

exports.unmaskAnonymousAuthor = async (req, res) => {
  try {
    const { postId, reason } = req.body;
    if (!postId || !mongoose.Types.ObjectId.isValid(postId) || !reason || !reason.trim()) {
      return res.status(400).json({
        error: 'Valid Post ID and moderation reason are required to inspect anonymous author.',
      });
    }

    const post = await Post.findById(postId).populate('author', 'name username email department year');
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    await logAuditAction({
      actor: req.user,
      action: 'UNMASK_ANONYMOUS_POST',
      targetType: 'post',
      targetId: post._id,
      details: {
        reason: reason.trim(),
        revealedAuthorId: post.author ? post.author._id : null,
        revealedUsername: post.author ? post.author.username : null,
      },
      req,
    });

    return res.json({
      message: 'Anonymous author revealed for moderation purposes. Action recorded in audit log.',
      author: post.author,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to unmask author.' });
  }
};

exports.listCommunityPosts = async (req, res) => {
  try {
    const posts = await Post.find()
      .populate('author', 'name username department')
      .sort({ createdAt: -1 })
      .limit(100);

    const safe = posts.map((p) => ({
      id: p._id,
      _id: p._id,
      title: p.title,
      content: p.content,
      tag: p.tag,
      isAnonymous: p.isAnonymous,
      isDeleted: p.isDeleted,
      likeCount: p.likeCount,
      commentCount: p.commentCount,
      createdAt: p.createdAt,
      authorDisplay: p.isAnonymous ? 'Anonymous Student (Protected)' : (p.author ? `${p.author.name} (@${p.author.username})` : 'Unknown'),
    }));

    return res.json({ posts: safe });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to list community posts.' });
  }
};

exports.listMarketplaceItems = async (req, res) => {
  try {
    const items = await MarketplaceListing.find()
      .populate('seller', 'name username')
      .populate('buyerApproved', 'name username')
      .sort({ createdAt: -1 })
      .limit(100);

    const itemIds = items.map((i) => i._id);
    const requests = await PurchaseRequest.find({ listing: { $in: itemIds } })
      .select('listing status buyer createdAt')
      .populate('buyer', 'name username');

    const reqMap = new Map();
    for (const r of requests) {
      const lid = r.listing.toString();
      if (!reqMap.has(lid)) reqMap.set(lid, []);
      reqMap.get(lid).push(r);
    }

    const enriched = items.map((item) => {
      const obj = item.toObject();
      const itemReqs = reqMap.get(item._id.toString()) || [];
      const activeTx = itemReqs.find((r) => r.status === 'approved' || r.status === 'completed');
      obj.pendingRequestCount = itemReqs.filter((r) => r.status === 'pending').length;
      obj.totalRequestCount = itemReqs.length;
      obj.transactionMeta = activeTx
        ? {
            requestId: activeTx._id,
            status: activeTx.status,
            buyerName: activeTx.buyer?.name || 'Student',
            buyerUsername: activeTx.buyer?.username || '',
          }
        : null;
      return obj;
    });

    return res.json({ items: enriched });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to list marketplace items.' });
  }
};

exports.createAnnouncement = async (req, res) => {
  try {
    const { title, message } = req.body;
    if (!title || !message) {
      return res.status(400).json({ error: 'Title and message are required.' });
    }

    const announcementId = new mongoose.Types.ObjectId();
    const students = await User.find({ role: 'student', suspended: false }).select('_id');
    let sentCount = 0;

    for (const s of students) {
      const notif = await createNotification({
        recipient: s._id,
        sender: req.user._id,
        type: 'announcement',
        title: `Announcement: ${title.trim()}`,
        message: message.trim(),
        link: '/app/home',
        relatedResourceId: announcementId,
        relatedResourceType: 'announcement',
        dedupeKey: `announcement:${announcementId}:${s._id}`,
      });
      if (notif) sentCount += 1;
    }

    await logAuditAction({
      actor: req.user,
      action: 'BROADCAST_ANNOUNCEMENT',
      targetType: 'system',
      targetId: announcementId,
      details: { title, recipientCount: sentCount },
      req,
    });

    return res.status(201).json({
      message: `Announcement broadcast successfully to ${sentCount} students.`,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to broadcast announcement.' });
  }
};

exports.listAuditLogs = async (req, res) => {
  try {
    const logs = await AuditLog.find()
      .populate('actor', 'name username email role')
      .sort({ timestamp: -1 })
      .limit(100);

    return res.json({ logs });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to retrieve audit logs.' });
  }
};

exports.getSystemHealth = async (req, res) => {
  try {
    const mongoState = mongoose.connection.readyState;
    const mongoStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
    const aiStatus = await getAiStatus();

    return res.json({
      health: {
        database: {
          status: mongoState === 1 ? 'healthy' : 'unhealthy',
          state: mongoStates[mongoState] || 'unknown',
          host: mongoose.connection.host || 'local',
          name: mongoose.connection.name || 'student_hub',
        },
        ai: aiStatus,
        ollama: aiStatus,
        server: {
          uptimeSeconds: Math.floor(process.uptime()),
          nodeVersion: process.version,
          memoryUsageMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
          platform: process.platform,
        },
      },
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to assess system health.' });
  }
};

exports.exportAnalyticsCsv = async (req, res) => {
  try {
    const [posts, listings, requests] = await Promise.all([
      Post.aggregate([
        { $match: { isDeleted: false } },
        { $group: { _id: '$tag', count: { $sum: 1 }, totalLikes: { $sum: '$likeCount' } } },
      ]),
      MarketplaceListing.aggregate([
        { $match: { isDeleted: false } },
        { $group: { _id: '$category', count: { $sum: 1 }, avgPrice: { $avg: '$price' } } },
      ]),
      PurchaseRequest.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

    let csv = 'STUDENT HUB AGGREGATE PLATFORM ANALYTICS (NON-SENSITIVE)\n';
    csv += `Exported At,${new Date().toISOString()}\n\n`;
    csv += '--- DISCUSSION TOPICS ---\n';
    csv += 'Tag,Post Count,Total Likes\n';
    posts.forEach((p) => {
      csv += `"${p._id}",${p.count},${p.totalLikes}\n`;
    });

    csv += '\n--- MARKETPLACE CATEGORIES ---\n';
    csv += 'Category,Listing Count,Average Price (INR)\n';
    listings.forEach((l) => {
      csv += `"${l._id}",${l.count},${Math.round(l.avgPrice || 0)}\n`;
    });

    csv += '\n--- PURCHASE REQUEST STATUSES ---\n';
    csv += 'Status,Count\n';
    requests.forEach((r) => {
      csv += `"${r._id}",${r.count}\n`;
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="student_hub_analytics.csv"');
    return res.send(csv);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to export analytics CSV.' });
  }
};
