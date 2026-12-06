const express = require('express');
const authController = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimiter');
const { uploadAvatarImage, validateUploadedAvatarSignature } = require('../middleware/upload');

const router = express.Router();

router.post('/register', authLimiter, authController.register);
router.post('/login', authLimiter, authController.login);
router.post('/admin-login', authLimiter, authController.adminLogin);
router.post('/logout', authController.logout);
router.get('/me', authenticate, authController.getMe);
router.put('/me', authenticate, authController.updateProfile);
router.post(
  '/me/avatar',
  authenticate,
  uploadAvatarImage.single('avatar'),
  validateUploadedAvatarSignature,
  authController.uploadAvatar
);

module.exports = router;
