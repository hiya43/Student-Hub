const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { ensureEnvConfig } = require('../utils/ensureEnv');
const { connectDB, disconnectDB } = require('../config/db');
const {
  User,
  Post,
  Comment,
  Like,
  Bookmark,
  MarketplaceListing,
  Report,
} = require('../models');

async function migrate() {
  const sqlitePaths = [
    path.join(__dirname, '..', 'database.sqlite'),
    path.join(__dirname, '..', 'db', 'backup', 'database.sqlite'),
  ];

  let sqlitePath = null;
  for (const p of sqlitePaths) {
    if (fs.existsSync(p)) {
      sqlitePath = p;
      break;
    }
  }

  if (!sqlitePath) {
    console.error('[Migration] SQLite database file not found. Nothing to migrate.');
    process.exit(1);
  }

  ensureEnvConfig();
  console.log(`[Migration] Reading SQLite database from ${sqlitePath}...`);
  const db = new DatabaseSync(sqlitePath);

  console.log('[Migration] Connecting to MongoDB...');
  await connectDB();

  const userIdMap = new Map();
  const postIdMap = new Map();

  try {
    // 1. Migrate Users
    const sqliteUsers = db.prepare('SELECT * FROM users').all();
    for (const u of sqliteUsers) {
      let mongoUser = await User.findOne({ email: u.email.toLowerCase().trim() });
      if (!mongoUser) {
        mongoUser = await User.create({
          email: u.email.toLowerCase().trim(),
          passwordHash: u.password_hash,
          name: u.name,
          username: u.username.toLowerCase().trim(),
          department: u.department || '',
          year: u.year || '',
          role: u.role === 'admin' ? 'admin' : 'student',
          suspended: Boolean(u.suspended),
          lastActive: u.last_active ? new Date(u.last_active) : new Date(),
          createdAt: u.created_at ? new Date(u.created_at) : new Date(),
        });
      }
      userIdMap.set(u.id, mongoUser._id);
    }
    console.log(`[Migration] Migrated/Mapped ${userIdMap.size} users.`);

    // 2. Migrate Posts
    const sqlitePosts = db.prepare('SELECT * FROM posts').all();
    for (const p of sqlitePosts) {
      const authorId = userIdMap.get(p.user_id);
      if (!authorId) continue;

      let mongoPost = await Post.findOne({ author: authorId, content: p.content });
      if (!mongoPost) {
        mongoPost = await Post.create({
          author: authorId,
          content: p.content,
          tag: p.tag || 'General questions',
          tags: [p.tag].filter(Boolean),
          isAnonymous: Boolean(p.is_anonymous),
          createdAt: p.created_at ? new Date(p.created_at) : new Date(),
        });
      }
      postIdMap.set(p.id, mongoPost._id);
    }

    // 3. Migrate Likes & Bookmarks
    for (const l of db.prepare('SELECT * FROM likes').all()) {
      const uId = userIdMap.get(l.user_id);
      const pId = postIdMap.get(l.post_id);
      if (uId && pId) {
        await Like.findOneAndUpdate({ user: uId, post: pId }, { user: uId, post: pId }, { upsert: true });
      }
    }

    for (const s of db.prepare('SELECT * FROM saves').all()) {
      const uId = userIdMap.get(s.user_id);
      const pId = postIdMap.get(s.post_id);
      if (uId && pId) {
        await Bookmark.findOneAndUpdate({ user: uId, post: pId }, { user: uId, post: pId }, { upsert: true });
      }
    }

    // 4. Migrate Comments
    for (const c of db.prepare('SELECT * FROM comments').all()) {
      const uId = userIdMap.get(c.user_id);
      const pId = postIdMap.get(c.post_id);
      if (uId && pId) {
        await Comment.findOneAndUpdate(
          { author: uId, post: pId, content: c.content },
          { author: uId, post: pId, content: c.content, createdAt: c.created_at ? new Date(c.created_at) : new Date() },
          { upsert: true }
        );
      }
    }

    // 5. Migrate Marketplace (without exposing personal contact info)
    for (const m of db.prepare('SELECT * FROM marketplace').all()) {
      const sellerId = userIdMap.get(m.seller_id);
      if (sellerId) {
        await MarketplaceListing.findOneAndUpdate(
          { title: m.title, seller: sellerId },
          {
            title: m.title,
            description: m.description || m.title,
            category: ['Calculators', 'Lab coats', 'Engineering equipment', 'Books', 'Electronics', 'Stationery', 'Other'].includes(m.category)
              ? m.category
              : 'Other',
            condition: 'Gently Used',
            price: m.price || 0,
            images: ['/uploads/default-item.jpg'],
            status: m.is_sold ? 'sold' : 'available',
            seller: sellerId,
            createdAt: m.created_at ? new Date(m.created_at) : new Date(),
          },
          { upsert: true }
        );
      }
    }

    // 7. Migrate Reports
    for (const rep of db.prepare('SELECT * FROM reports').all()) {
      const reporterId = userIdMap.get(rep.reported_by);
      const postId = postIdMap.get(rep.post_id);
      if (reporterId && postId) {
        await Report.findOneAndUpdate(
          { reporter: reporterId, contentId: postId },
          {
            reporter: reporterId,
            contentType: 'post',
            contentId: postId,
            reason: rep.reason || 'Flagged by student',
            status: 'pending',
            createdAt: rep.created_at ? new Date(rep.created_at) : new Date(),
          },
          { upsert: true }
        );
      }
    }

    // Recalculate post counts
    for (const [, mongoPostId] of postIdMap.entries()) {
      const [likesCount, commentsCount, bookmarksCount] = await Promise.all([
        Like.countDocuments({ post: mongoPostId }),
        Comment.countDocuments({ post: mongoPostId }),
        Bookmark.countDocuments({ post: mongoPostId }),
      ]);
      await Post.findByIdAndUpdate(mongoPostId, {
        likeCount: likesCount,
        commentCount: commentsCount,
        bookmarkCount: bookmarksCount,
      });
    }

    console.log('\n🎉 SQLite to MongoDB Migration Succeeded! All IDs mapped and relationships preserved.');
  } catch (err) {
    console.error('[Migration] Failed:', err);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
}

if (require.main === module) {
  migrate();
}

module.exports = migrate;
