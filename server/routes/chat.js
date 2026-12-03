const express = require('express');
const chatController = require('../controllers/chatController');
const { authenticate } = require('../middleware/auth');
const { aiLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.use(authenticate);

router.get('/status', chatController.getChatStatus);
router.get('/sessions', chatController.listSessions);
router.post('/sessions', chatController.createSession);
router.get('/sessions/:id', chatController.getSession);
router.delete('/sessions/:id', chatController.deleteSession);
router.post('/sessions/:sessionId/messages/:messageId/retry', aiLimiter, chatController.retryMessage);
router.post('/message', aiLimiter, chatController.sendMessage);
// Backward compatibility for simple POST /
router.post('/', aiLimiter, chatController.sendMessage);

module.exports = router;
