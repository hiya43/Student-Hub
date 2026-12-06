const express = require('express');
const notificationController = require('../controllers/notificationController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', notificationController.listNotifications);
router.get('/summary', notificationController.getSummary);
router.put('/preferences', notificationController.updatePreferences);
router.put('/read-all', notificationController.markAllAsRead);
router.put('/:id/read', notificationController.markAsRead);
router.delete('/read', notificationController.clearReadNotifications);
router.delete('/:id', notificationController.deleteNotification);

module.exports = router;
