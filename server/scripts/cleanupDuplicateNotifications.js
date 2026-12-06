const path = require('path');
const fs = require('fs');

const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  require('dotenv').config({ path: envPath, override: false });
}

if (process.env.DNS_SERVERS && process.env.DNS_SERVERS.trim()) {
  const servers = process.env.DNS_SERVERS.split(',').map((s) => s.trim()).filter(Boolean);
  if (servers.length > 0) require('dns').setServers(servers);
}

const { connectDB, disconnectDB } = require('../config/db');
const { Notification } = require('../models');

async function cleanupDuplicateNotifications({ apply = false } = {}) {
  await connectDB();

  const summary = {
    mode: apply ? 'APPLY' : 'DRY_RUN',
    trivialLikeNotifications: 0,
    duplicateDedupeKeys: 0,
    duplicateUnreadGroups: 0,
    removedCount: 0,
  };

  try {
    // 1. Identify trivial 'like' notifications
    const likeCount = await Notification.countDocuments({ type: 'like' });
    summary.trivialLikeNotifications = likeCount;
    if (apply && likeCount > 0) {
      const res = await Notification.deleteMany({ type: 'like' });
      summary.removedCount += res.deletedCount || 0;
    }

    // 2. Deduplicate identical dedupeKey values (keep oldest or read-preserved record)
    const dedupeGroups = await Notification.aggregate([
      { $match: { dedupeKey: { $type: 'string' } } },
      { $sort: { isRead: -1, createdAt: 1 } },
      { $group: { _id: '$dedupeKey', ids: { $push: '$_id' }, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
    ]);

    for (const grp of dedupeGroups) {
      const [, ...dups] = grp.ids;
      summary.duplicateDedupeKeys += dups.length;
      if (apply && dups.length > 0) {
        const res = await Notification.deleteMany({ _id: { $in: dups } });
        summary.removedCount += res.deletedCount || 0;
      }
    }

    // 3. Consolidate duplicate unread notifications sharing the same (recipient, groupKey)
    const unreadGroups = await Notification.aggregate([
      { $match: { isRead: false, groupKey: { $type: 'string' } } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: { recipient: '$recipient', groupKey: '$groupKey' },
          ids: { $push: '$_id' },
          totalGroupCount: { $sum: { $ifNull: ['$groupCount', 1] } },
          count: { $sum: 1 },
        },
      },
      { $match: { count: { $gt: 1 } } },
    ]);

    for (const grp of unreadGroups) {
      const [keepId, ...dups] = grp.ids;
      summary.duplicateUnreadGroups += dups.length;
      if (apply && dups.length > 0) {
        await Notification.updateOne(
          { _id: keepId },
          { $set: { groupCount: grp.totalGroupCount, lastEventAt: new Date() } }
        );
        const res = await Notification.deleteMany({ _id: { $in: dups } });
        summary.removedCount += res.deletedCount || 0;
      }
    }

    console.log('\n=== Notification Cleanup Summary ===');
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  } finally {
    await disconnectDB();
  }
}

if (require.main === module) {
  const apply = process.argv.includes('--apply');
  cleanupDuplicateNotifications({ apply })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[CleanupNotifications] Failed:', err.message);
      process.exit(1);
    });
}

module.exports = { cleanupDuplicateNotifications };
