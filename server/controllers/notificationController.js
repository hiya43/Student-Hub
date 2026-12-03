const mongoose = require('mongoose');
const { Notification } = require('../models');
const { getNotificationSummary } = require('../services/notificationService');

exports.listNotifications = async (req, res) => {
  try {
    const userId = req.user._id;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const [total, notifications, summary] = await Promise.all([
      Notification.countDocuments({ recipient: userId }),
      Notification.find({ recipient: userId })
        .populate('sender', 'name username avatarUrl')
        .sort({ createdAt: -1 })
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
        pages: Math.ceil(total / limit),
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
