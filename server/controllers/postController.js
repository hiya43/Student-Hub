const mongoose = require('mongoose');
const { Post, Comment, Like, Bookmark, User, Report } = require('../models');
const { createNotification, notifyAdminsOfReport } = require('../services/notificationService');
const { logAuditAction } = require('../services/auditService');

function maskAuthor(doc, requestingUserId) {
  const isDocOwner = requestingUserId && doc.author && (
    (doc.author._id ? doc.author._id.toString() : doc.author.toString()) === requestingUserId.toString()
  );

  if (doc.isAnonymous) {
    return {
      id: doc._id,
      _id: doc._id,
      title: doc.title,
      content: doc.content,
      tag: doc.tag,
      tags: doc.tags,
      isAnonymous: true,
      isResolved: doc.isResolved,
      helpfulAnswerId: doc.helpfulAnswerId,
      likeCount: doc.likeCount,
      commentCount: doc.commentCount,
      bookmarkCount: doc.bookmarkCount,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      isOwner: Boolean(isDocOwner),
      author: {
        _id: null,
        id: null,
        name: 'Anonymous Student',
        username: 'anonymous',
        department: null,
        year: null,
        avatarUrl: '',
      },
    };
  }

  return {
    id: doc._id,
    _id: doc._id,
    title: doc.title,
    content: doc.content,
    tag: doc.tag,
    tags: doc.tags,
    isAnonymous: false,
    isResolved: doc.isResolved,
    helpfulAnswerId: doc.helpfulAnswerId,
    likeCount: doc.likeCount,
    commentCount: doc.commentCount,
    bookmarkCount: doc.bookmarkCount,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    isOwner: Boolean(isDocOwner),
    author: doc.author
      ? {
          _id: doc.author._id || doc.author,
          id: doc.author._id || doc.author,
          name: doc.author.name,
          username: doc.author.username,
          department: doc.author.department,
          year: doc.author.year,
          avatarUrl: doc.author.avatarUrl,
        }
      : null,
  };
}

exports.listPosts = async (req, res) => {
  try {
    const { tag, search, sort = 'latest', page = 1, limit = 20 } = req.query;
    const filter = { isDeleted: false };

    if (tag && tag !== 'All') {
      filter.tag = tag;
    }

    if (search && search.trim()) {
      const safeSearch = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const searchRegex = new RegExp(safeSearch, 'i');
      filter.$or = [
        { title: searchRegex },
        { content: searchRegex },
        { tags: searchRegex },
      ];
    }

    if (sort === 'unanswered') {
      filter.commentCount = 0;
    }

    let sortOptions = { createdAt: -1 };
    if (sort === 'popular') {
      sortOptions = { likeCount: -1, createdAt: -1 };
    }

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const total = await Post.countDocuments(filter);

    const posts = await Post.find(filter)
      .populate('author', 'name username department year avatarUrl')
      .sort(sortOptions)
      .skip(skip)
      .limit(parseInt(limit, 10));

    const requestingUserId = req.user ? req.user._id : null;

    // Check user likes and bookmarks
    let likedPostIds = new Set();
    let bookmarkedPostIds = new Set();

    if (requestingUserId) {
      const postIds = posts.map((p) => p._id);
      const likes = await Like.find({ user: requestingUserId, post: { $in: postIds } });
      const bookmarks = await Bookmark.find({ user: requestingUserId, post: { $in: postIds } });
      likedPostIds = new Set(likes.map((l) => l.post.toString()));
      bookmarkedPostIds = new Set(bookmarks.map((b) => b.post.toString()));
    }

    const maskedPosts = posts.map((post) => {
      const safe = maskAuthor(post, requestingUserId);
      safe.has_liked = likedPostIds.has(post._id.toString());
      safe.has_saved = bookmarkedPostIds.has(post._id.toString());
      return safe;
    });

    return res.json({
      posts: maskedPosts,
      pagination: {
        total,
        page: parseInt(page, 10),
        pages: Math.ceil(total / parseInt(limit, 10)),
      },
    });
  } catch (err) {
    console.error('[PostController.listPosts] Error:', err);
    return res.status(500).json({ error: 'Failed to retrieve posts.' });
  }
};

exports.getPostById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }
    const post = await Post.findOne({ _id: req.params.id, isDeleted: false })
      .populate('author', 'name username department year avatarUrl');

    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const requestingUserId = req.user ? req.user._id : null;
    const safePost = maskAuthor(post, requestingUserId);

    if (requestingUserId) {
      const hasLiked = await Like.exists({ user: requestingUserId, post: post._id });
      const hasSaved = await Bookmark.exists({ user: requestingUserId, post: post._id });
      safePost.has_liked = Boolean(hasLiked);
      safePost.has_saved = Boolean(hasSaved);
    }

    // Fetch comments
    const comments = await Comment.find({ post: post._id, isDeleted: false })
      .populate('author', 'name username department year avatarUrl')
      .sort({ createdAt: 1 });

    const safeComments = comments.map((c) => {
      const isAuthor = requestingUserId && (
        (c.author._id ? c.author._id.toString() : c.author.toString()) === requestingUserId.toString()
      );
      if (c.isAnonymous) {
        return {
          id: c._id,
          _id: c._id,
          content: c.content,
          isAnonymous: true,
          parentComment: c.parentComment,
          isHelpful: c.isHelpful,
          createdAt: c.createdAt,
          isOwner: Boolean(isAuthor),
          author: {
            name: 'Anonymous Student',
            username: 'anonymous',
          },
        };
      }
      return {
        id: c._id,
        _id: c._id,
        content: c.content,
        isAnonymous: false,
        parentComment: c.parentComment,
        isHelpful: c.isHelpful,
        createdAt: c.createdAt,
        isOwner: Boolean(isAuthor),
        author: c.author,
      };
    });

    return res.json({ post: safePost, comments: safeComments });
  } catch (err) {
    console.error('[PostController.getPostById] Error:', err);
    return res.status(500).json({ error: 'Failed to retrieve post details.' });
  }
};

exports.createPost = async (req, res) => {
  try {
    const { title, content, tag, tags, isAnonymous } = req.body;

    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Post content is required.' });
    }

    const normalizedTag = (tag && tag.trim()) || 'General questions';
    const tagList = Array.isArray(tags) ? tags : [];

    const post = await Post.create({
      author: req.user._id,
      title: (title || '').trim(),
      content: content.trim(),
      tag: normalizedTag,
      tags: tagList,
      isAnonymous: Boolean(isAnonymous),
    });

    await post.populate('author', 'name username department year avatarUrl');

    return res.status(201).json({
      message: 'Post created successfully.',
      post: maskAuthor(post, req.user._id),
    });
  } catch (err) {
    console.error('[PostController.createPost] Error:', err);
    return res.status(500).json({ error: 'Failed to create post.' });
  }
};

exports.updatePost = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }
    const post = await Post.findOne({ _id: req.params.id, isDeleted: false });
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (post.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'You are not authorized to edit this post.' });
    }

    const { title, content, tag, tags } = req.body;
    if (title !== undefined) post.title = title.trim();
    if (content !== undefined) post.content = content.trim();
    if (tag !== undefined) post.tag = tag.trim();
    if (tags !== undefined && Array.isArray(tags)) post.tags = tags;

    await post.save();
    await post.populate('author', 'name username department year avatarUrl');

    return res.json({
      message: 'Post updated successfully.',
      post: maskAuthor(post, req.user._id),
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update post.' });
  }
};

exports.deletePost = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }
    const post = await Post.findById(req.params.id);
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const isOwner = post.author.toString() === req.user._id.toString();
    const isAdmin = req.user.role === 'admin';

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'Not authorized to delete this post.' });
    }

    post.isDeleted = true;
    if (isAdmin && !isOwner) {
      post.deletionReason = req.body.reason || 'Removed by moderator';
      await logAuditAction({
        actor: req.user,
        action: 'DELETE_POST_MODERATION',
        targetType: 'post',
        targetId: post._id,
        details: { reason: post.deletionReason },
        req,
      });
    }

    await post.save();
    return res.json({ message: 'Post removed successfully.' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete post.' });
  }
};

exports.toggleLike = async (req, res) => {
  try {
    const postId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }
    const post = await Post.findOne({ _id: postId, isDeleted: false });
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const existingLike = await Like.findOne({ user: req.user._id, post: postId });

    if (existingLike) {
      await Like.deleteOne({ _id: existingLike._id });
      post.likeCount = Math.max(0, post.likeCount - 1);
      await post.save();

      return res.json({ message: 'Unliked post', has_liked: false, likeCount: post.likeCount });
    } else {
      await Like.create({ user: req.user._id, post: postId });
      post.likeCount += 1;
      await post.save();

      return res.json({ message: 'Liked post', has_liked: true, likeCount: post.likeCount });
    }
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update post like.' });
  }
};

exports.toggleBookmark = async (req, res) => {
  try {
    const postId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }
    const post = await Post.findOne({ _id: postId, isDeleted: false });
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const existingBookmark = await Bookmark.findOne({ user: req.user._id, post: postId });

    if (existingBookmark) {
      await Bookmark.deleteOne({ _id: existingBookmark._id });
      post.bookmarkCount = Math.max(0, post.bookmarkCount - 1);
      await post.save();

      return res.json({ message: 'Removed from saved', has_saved: false, bookmarkCount: post.bookmarkCount });
    } else {
      await Bookmark.create({ user: req.user._id, post: postId });
      post.bookmarkCount += 1;
      await post.save();

      return res.json({ message: 'Saved post', has_saved: true, bookmarkCount: post.bookmarkCount });
    }
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update post bookmark.' });
  }
};

exports.toggleResolved = async (req, res) => {
  try {
    const post = await Post.findOne({ _id: req.params.id, isDeleted: false });
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (post.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Only the question author can mark it as resolved.' });
    }

    post.isResolved = !post.isResolved;
    await post.save();

    return res.json({ message: 'Resolution status updated', isResolved: post.isResolved });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update resolved status.' });
  }
};

exports.addComment = async (req, res) => {
  try {
    const postId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }
    const { content, isAnonymous, parentComment } = req.body;

    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Comment content is required.' });
    }

    const post = await Post.findOne({ _id: postId, isDeleted: false });
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const comment = await Comment.create({
      post: postId,
      author: req.user._id,
      content: content.trim(),
      isAnonymous: Boolean(isAnonymous),
      parentComment: parentComment || null,
    });

    post.commentCount += 1;
    await post.save();

    await comment.populate('author', 'name username department year avatarUrl');

    const commenterName = isAnonymous ? 'An anonymous student' : req.user.name;
    const postSnippet = (post.title || post.content || 'discussion').slice(0, 40);

    // Notify post author if not the commenter (grouped by discussion)
    if (post.author.toString() !== req.user._id.toString()) {
      await createNotification({
        recipient: post.author,
        sender: isAnonymous ? null : req.user._id,
        type: 'comment',
        title: 'New Comment on your discussion',
        message: `${commenterName} commented on "${postSnippet}": "${content.trim().slice(0, 50)}"`,
        groupedTitle: (count) => `${count} New Comments on Your Discussion`,
        groupedMessage: (count) => `${count} students commented on your discussion "${postSnippet}".`,
        link: `/app/home?post=${post._id}`,
        relatedResourceId: post._id,
        relatedResourceType: 'post',
        dedupeKey: `comment:${comment._id}:post`,
        groupKey: `post_comments:${post._id}`,
        metadata: { postId: post._id, commentId: comment._id },
      });
    }

    // Notify parent comment author on direct reply (grouped by parent comment, preserving anonymity)
    if (parentComment && mongoose.Types.ObjectId.isValid(parentComment)) {
      const parent = await Comment.findById(parentComment).select('author content');
      if (
        parent &&
        parent.author.toString() !== req.user._id.toString() &&
        parent.author.toString() !== post.author.toString()
      ) {
        await createNotification({
          recipient: parent.author,
          sender: isAnonymous ? null : req.user._id,
          type: 'reply',
          title: 'New Reply to your comment',
          message: `${commenterName} replied to your comment: "${content.trim().slice(0, 50)}"`,
          groupedTitle: (count) => `${count} New Replies to Your Comment`,
          groupedMessage: (count) => `${count} students replied to your comment in "${postSnippet}".`,
          link: `/app/home?post=${post._id}`,
          relatedResourceId: post._id,
          relatedResourceType: 'post',
          dedupeKey: `comment:${comment._id}:reply`,
          groupKey: `comment_replies:${parent._id}`,
          metadata: { postId: post._id, commentId: comment._id, parentCommentId: parent._id },
        });
      }
    }

    const isCommentAuthor = comment.author._id.toString() === req.user._id.toString();
    const safeComment = {
      id: comment._id,
      _id: comment._id,
      content: comment.content,
      isAnonymous: comment.isAnonymous,
      parentComment: comment.parentComment,
      isHelpful: comment.isHelpful,
      createdAt: comment.createdAt,
      isOwner: isCommentAuthor,
      author: comment.isAnonymous
        ? { name: 'Anonymous Student', username: 'anonymous' }
        : comment.author,
    };

    return res.status(201).json({ message: 'Comment added.', comment: safeComment, commentCount: post.commentCount });
  } catch (err) {
    console.error('[PostController.addComment] Error:', err);
    return res.status(500).json({ error: 'Failed to add comment.' });
  }
};

exports.markHelpful = async (req, res) => {
  try {
    const { id: postId, commentId } = req.params;
    const post = await Post.findOne({ _id: postId, isDeleted: false });
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (post.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Only the post author can mark helpful answers.' });
    }

    const comment = await Comment.findOne({ _id: commentId, post: postId, isDeleted: false });
    if (!comment) {
      return res.status(404).json({ error: 'Comment not found.' });
    }

    comment.isHelpful = !comment.isHelpful;
    await comment.save();

    if (comment.isHelpful) {
      post.helpfulAnswerId = comment._id;
      post.isResolved = true;
    } else if (post.helpfulAnswerId && post.helpfulAnswerId.toString() === comment._id.toString()) {
      post.helpfulAnswerId = null;
    }
    await post.save();

    return res.json({ message: 'Helpful answer updated', isHelpful: comment.isHelpful });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to mark answer helpful.' });
  }
};

exports.updateComment = async (req, res) => {
  try {
    const { id: postId, commentId } = req.params;
    const { content } = req.body;
    if (!mongoose.Types.ObjectId.isValid(postId) || !mongoose.Types.ObjectId.isValid(commentId)) {
      return res.status(400).json({ error: 'Invalid post or comment ID.' });
    }
    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Comment content is required.' });
    }

    const comment = await Comment.findOne({ _id: commentId, post: postId, isDeleted: false });
    if (!comment) {
      return res.status(404).json({ error: 'Comment not found.' });
    }

    if (comment.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Not authorized to edit this comment.' });
    }

    comment.content = content.trim();
    await comment.save();
    await comment.populate('author', 'name username department year avatarUrl');

    return res.json({
      message: 'Comment updated.',
      comment: {
        id: comment._id,
        _id: comment._id,
        content: comment.content,
        isAnonymous: comment.isAnonymous,
        parentComment: comment.parentComment,
        isHelpful: comment.isHelpful,
        createdAt: comment.createdAt,
        isOwner: true,
        author: comment.isAnonymous
          ? { name: 'Anonymous Student', username: 'anonymous' }
          : comment.author,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update comment.' });
  }
};

exports.deleteComment = async (req, res) => {
  try {
    const { id: postId, commentId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(postId) || !mongoose.Types.ObjectId.isValid(commentId)) {
      return res.status(400).json({ error: 'Invalid post or comment ID.' });
    }

    const comment = await Comment.findOne({ _id: commentId, post: postId, isDeleted: false });
    if (!comment) {
      return res.status(404).json({ error: 'Comment not found.' });
    }

    const isOwner = comment.author.toString() === req.user._id.toString();
    const isAdmin = req.user.role === 'admin';
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'Not authorized to delete this comment.' });
    }

    comment.isDeleted = true;
    await comment.save();

    const post = await Post.findById(postId);
    if (post) {
      post.commentCount = Math.max(0, post.commentCount - 1);
      await post.save();
    }

    return res.json({
      message: 'Comment deleted.',
      commentCount: post ? post.commentCount : 0,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete comment.' });
  }
};

exports.reportPost = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }
    const { reason, explanation } = req.body;
    if (!reason || !reason.trim()) {
      return res.status(400).json({ error: 'Report reason is required.' });
    }

    const post = await Post.findOne({ _id: req.params.id, isDeleted: false });
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const report = await Report.create({
      reporter: req.user._id,
      contentType: 'post',
      contentId: post._id,
      reason: reason.trim(),
      explanation: (explanation || '').trim(),
      status: 'pending',
    });

    await notifyAdminsOfReport({
      report,
      reporter: req.user,
      resourceLabel: `discussion "${(post.title || post.content).slice(0, 40)}"`,
    });

    return res.status(201).json({ message: 'Report submitted. Moderators will review it shortly.', reportId: report._id });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to submit report.' });
  }
};

exports.reportComment = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.commentId)) {
      return res.status(400).json({ error: 'Invalid comment ID.' });
    }
    const { reason, explanation } = req.body;
    if (!reason || !reason.trim()) {
      return res.status(400).json({ error: 'Report reason is required.' });
    }

    const comment = await Comment.findOne({ _id: req.params.commentId, isDeleted: false });
    if (!comment) {
      return res.status(404).json({ error: 'Comment not found.' });
    }

    const report = await Report.create({
      reporter: req.user._id,
      contentType: 'comment',
      contentId: comment._id,
      reason: reason.trim(),
      explanation: (explanation || '').trim(),
      status: 'pending',
    });

    await notifyAdminsOfReport({
      report,
      reporter: req.user,
      resourceLabel: `comment "${comment.content.slice(0, 40)}"`,
    });

    return res.status(201).json({ message: 'Comment reported successfully.', reportId: report._id });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to report comment.' });
  }
};

exports.listSavedPosts = async (req, res) => {
  try {
    const bookmarks = await Bookmark.find({ user: req.user._id })
      .populate({
        path: 'post',
        match: { isDeleted: false },
        populate: { path: 'author', select: 'name username department year avatarUrl' },
      })
      .sort({ createdAt: -1 });

    const validPosts = bookmarks
      .map((b) => b.post)
      .filter(Boolean)
      .map((post) => {
        const safe = maskAuthor(post, req.user._id);
        safe.has_liked = false;
        safe.has_saved = true;
        return safe;
      });

    return res.json({ posts: validPosts });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to retrieve saved posts.' });
  }
};
