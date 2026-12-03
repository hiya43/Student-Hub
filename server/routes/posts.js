const express = require('express');
const postController = require('../controllers/postController');
const { authenticate, optionalAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/', optionalAuth, postController.listPosts);
router.get('/saved', authenticate, postController.listSavedPosts);
router.get('/:id', optionalAuth, postController.getPostById);
router.post('/', authenticate, postController.createPost);
router.put('/:id', authenticate, postController.updatePost);
router.delete('/:id', authenticate, postController.deletePost);

router.post('/:id/like', authenticate, postController.toggleLike);
router.post('/:id/bookmark', authenticate, postController.toggleBookmark);
router.post('/:id/resolve', authenticate, postController.toggleResolved);

router.post('/:id/comments', authenticate, postController.addComment);
router.put('/:id/comments/:commentId', authenticate, postController.updateComment);
router.delete('/:id/comments/:commentId', authenticate, postController.deleteComment);
router.post('/:id/comments/:commentId/helpful', authenticate, postController.markHelpful);

router.post('/:id/report', authenticate, postController.reportPost);
router.post('/:id/comments/:commentId/report', authenticate, postController.reportComment);

module.exports = router;
