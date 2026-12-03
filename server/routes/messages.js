const express = require('express');
const messageController = require('../controllers/messageController');
const { authenticate } = require('../middleware/auth');
const rateLimit = require('express-rate-limit');

const router = express.Router();

const messageLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 60,
  message: { error: 'Too many messages sent in a short time. Please slow down.' },
  skip: () => process.env.NODE_ENV === 'test',
});

router.use(authenticate);

// Only marketplace transaction conversations are accessible; no arbitrary conversation creation endpoint exists
router.get('/conversations', messageController.listConversations);
router.get('/conversations/:id', messageController.getMessages);
router.post('/conversations/:id/block', messageController.toggleBlock);
router.post('/send', messageLimiter, messageController.sendMessage);
router.post('/report', messageController.reportMessage);

module.exports = router;
