const express = require('express');
const adminController = require('../controllers/adminController');
const { authenticate, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// Require authentication and admin role for all endpoints
router.use(authenticate, requireAdmin);

router.get('/stats', adminController.getStats);
router.get('/analytics', adminController.getAnalytics);
router.get('/analytics/csv', adminController.exportAnalyticsCsv);

router.get('/users', adminController.listUsers);
router.put('/users/:id/suspend', adminController.setUserSuspension);
router.post('/users/:id/warn', adminController.warnUser);

router.get('/reports', adminController.listReports);
router.put('/reports/:id', adminController.updateReport);
router.post('/unmask-author', adminController.unmaskAnonymousAuthor);

router.get('/community', adminController.listCommunityPosts);
router.get('/marketplace', adminController.listMarketplaceItems);

router.post('/announcements', adminController.createAnnouncement);
router.get('/audit-logs', adminController.listAuditLogs);
router.get('/system-health', adminController.getSystemHealth);

module.exports = router;
