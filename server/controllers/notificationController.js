const mongoose = require('mongoose');
const { Notification, User } = require('../models');
const { getNotificationSummary } = require('../services/notificationService');

exports.listNotifications = async (req, res) => {
  try {
    const userId = req.user._id;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;
    const filterMode = req.query.filter === 'unread' ? 'unread' : 'all';

    const query = { recipient: userId };
    if (filterMode === 'unread') {
      query.isRead = false;
    }

    const [total, notifications, summary] = await Promise.all([
      Notification.countDocuments(query),
      Notification.find(query)
        .populate('sender', 'name username avatarUrl')
        .sort({ lastEventAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit),
      getNotificationSummary(userId),
    ]);

    const formatted = notifications.map((n) => ({
      id: n._id,
      _id: n._id,
      type: n.type,
      title: n.title,
      message: n.message,
      link: n.link,
      relatedResourceId: n.relatedResourceId,
      relatedResourceType: n.relatedResourceType,
      groupCount: n.groupCount || 1,
      lastEventAt: n.lastEventAt || n.createdAt,
      metadata: n.metadata || {},
      is_read: n.isRead,
      isRead: n.isRead,
      readAt: n.readAt,
      created_at: n.createdAt,
      createdAt: n.createdAt,
      actor_name: n.sender ? n.sender.name : 'Campus System',
      actor_username: n.sender ? n.sender.username : 'system',
    }));

    return res.json({
      notifications: formatted,
      unread_count: summary.totalUnread,
      unreadCount: summary.totalUnread,
      summary,
      pagination: {
        total,
        page,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    console.error('[NotificationController.listNotifications] Error:', err);
    return res.status(500).json({ error: 'Failed to retrieve notifications.' });
  }
};

exports.getSummary = async (req, res) => {
  try {
    const summary = await getNotificationSummary(req.user._id);
    return res.json({ summary });
  } catch (err) {
    console.error('[NotificationController.getSummary] Error:', err);
    return res.status(500).json({ error: 'Failed to retrieve notification summary.' });
  }
};

exports.markAsRead = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid notification ID.' });
    }

    const notification = await Notification.findOne({
      _id: req.params.id,
      recipient: req.user._id,
    });

    if (!notification) {
      return res.status(404).json({ error: 'Notification not found.' });
    }

    if (!notification.isRead) {
      notification.isRead = true;
      notification.readAt = new Date();
      await notification.save();
    }

    const summary = await getNotificationSummary(req.user._id);
    return res.json({ message: 'Notification marked as read.', summary });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update notification.' });
  }
};

exports.markAllAsRead = async (req, res) => {
  try {
    await Notification.updateMany(
      { recipient: req.user._id, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );

    const summary = await getNotificationSummary(req.user._id);
    return res.json({ message: 'All notifications marked as read.', summary });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to mark all notifications as read.' });
  }
};

exports.deleteNotification = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid notification ID.' });
    }

    const deleted = await Notification.findOneAndDelete({
      _id: req.params.id,
      recipient: req.user._id,
    });

    if (!deleted) {
      return res.status(404).json({ error: 'Notification not found.' });
    }

    const summary = await getNotificationSummary(req.user._id);
    return res.json({ message: 'Notification deleted.', summary });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete notification.' });
  }
};

exports.clearReadNotifications = async (req, res) => {
  try {
    const result = await Notification.deleteMany({
      recipient: req.user._id,
      isRead: true,
    });

    const summary = await getNotificationSummary(req.user._id);
    return res.json({
      message: 'Cleared read notifications.',
      deletedCount: result.deletedCount || 0,
      summary,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to clear read notifications.' });
  }
};

exports.updatePreferences = async (req, res) => {
  try {
    const { discussionComments, marketplaceMessages, announcements } = req.body || {};
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const current = user.notificationPreferences || {};
    user.notificationPreferences = {
      discussionComments:
        typeof discussionComments === 'boolean' ? discussionComments : current.discussionComments !== false,
      marketplaceMessages:
        typeof marketplaceMessages === 'boolean' ? marketplaceMessages : current.marketplaceMessages !== false,
      announcements:
        typeof announcements === 'boolean' ? announcements : current.announcements !== false,
    };

    await user.save();
    return res.json({
      message: 'Notification preferences updated.',
      notificationPreferences: user.toAuthUser().notificationPreferences,
      user: user.toAuthUser(),
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update notification preferences.' });
  }
};
