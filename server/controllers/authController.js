const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { User } = require('../models');
const { signToken, sendAuthCookie, clearAuthCookie } = require('../utils/jwt');
const { registerSchema, loginSchema, profileUpdateSchema } = require('../validators/authValidator');
const { logAuditAction } = require('../services/auditService');
const { cleanupUploadedFiles } = require('../middleware/upload');
const { uploadBufferToGridFS, deleteGridFsFileById, extractGridFsFileId } = require('../services/gridfsService');

const SALT_ROUNDS = 10;

exports.register = async (req, res) => {
  try {
    const parseResult = registerSchema.safeParse(req.body);
    if (!parseResult.success) {
      const firstIssue = parseResult.error.issues[0];
      return res.status(400).json({ error: firstIssue.message });
    }

    const { email, password, name, username, department, year, bio, skills, interests } = parseResult.data;

    const existingEmail = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingEmail) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const existingUsername = await User.findOne({ username: username.toLowerCase().trim() });
    if (existingUsername) {
      return res.status(409).json({ error: 'This username is already taken. Please choose another.' });
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    // Public registration strictly creates ordinary student accounts — never admin
    const user = await User.create({
      email: email.toLowerCase().trim(),
      passwordHash,
      name: name.trim(),
      username: username.toLowerCase().trim(),
      role: 'student',
      department: department.trim(),
      year: year.trim(),
      bio: bio.trim(),
      skills: skills || [],
      interests: interests || [],
    });

    const token = signToken({ id: user._id, role: user.role, username: user.username });
    sendAuthCookie(res, token);

    return res.status(201).json({
      message: 'Registration successful. Welcome to Student Hub!',
      token,
      user: user.toAuthUser(),
    });
  } catch (err) {
    console.error('[AuthController.register] Error:', err);
    return res.status(500).json({ error: 'Internal server error during registration.' });
  }
};

exports.login = async (req, res) => {
  try {
    const parseResult = loginSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.issues[0].message });
    }

    const { email, password } = parseResult.data;
    const user = await User.findOne({ email: email.toLowerCase().trim() });

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (user.suspended) {
      return res.status(403).json({
        error: `Account suspended. Reason: ${user.suspensionReason || 'Contact campus administration.'}`,
        isSuspended: true,
      });
    }

    user.lastActive = new Date();
    await user.save();

    const token = signToken({ id: user._id, role: user.role, username: user.username });
    sendAuthCookie(res, token);

    return res.json({
      message: 'Login successful.',
      token,
      user: user.toAuthUser(),
    });
  } catch (err) {
    console.error('[AuthController.login] Error:', err);
    return res.status(500).json({ error: 'Internal server error during login.' });
  }
};

exports.adminLogin = async (req, res) => {
  try {
    const parseResult = loginSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.issues[0].message });
    }

    const { email, password } = parseResult.data;
    const user = await User.findOne({ email: email.toLowerCase().trim(), role: 'admin' });

    if (!user) {
      return res.status(401).json({ error: 'Invalid admin credentials or unauthorized account.' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid admin credentials.' });
    }

    if (user.suspended) {
      return res.status(403).json({ error: 'Administrator account is suspended.' });
    }

    user.lastActive = new Date();
    await user.save();

    const token = signToken({ id: user._id, role: 'admin', username: user.username });
    sendAuthCookie(res, token);

    await logAuditAction({
      actor: user,
      action: 'ADMIN_LOGIN',
      targetType: 'system',
      targetId: null,
      details: { email: user.email },
      req,
    });

    return res.json({
      message: 'Admin authentication successful.',
      token,
      user: user.toAuthUser(),
    });
  } catch (err) {
    console.error('[AuthController.adminLogin] Error:', err);
    return res.status(500).json({ error: 'Internal server error during admin login.' });
  }
};

exports.logout = (req, res) => {
  clearAuthCookie(res);
  return res.json({ message: 'Logged out successfully.' });
};

exports.getMe = async (req, res) => {
  try {
    return res.json({ user: req.user.toAuthUser() });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch user profile.' });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    const parseResult = profileUpdateSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.issues[0].message });
    }

    const fields = parseResult.data;
    const user = req.user;

    if (fields.username !== undefined && fields.username.toLowerCase().trim() !== user.username) {
      const taken = await User.findOne({ username: fields.username.toLowerCase().trim(), _id: { $ne: user._id } });
      if (taken) {
        return res.status(409).json({ error: 'This username is already taken.' });
      }
      user.username = fields.username.toLowerCase().trim();
    }

    if (fields.name !== undefined) user.name = fields.name.trim();
    if (fields.bio !== undefined) user.bio = fields.bio.trim();
    if (fields.department !== undefined) user.department = fields.department.trim();
    if (fields.year !== undefined) user.year = fields.year.trim();
    if (fields.skills !== undefined) user.skills = fields.skills;
    if (fields.interests !== undefined) user.interests = fields.interests;
    if (fields.avatarUrl !== undefined) {
      if (fields.avatarUrl === '') {
        const oldAvatar = user.avatarUrl;
        user.avatarUrl = '';
        await user.save();
        if (oldAvatar) await cleanupUploadedFiles([oldAvatar]);
        return res.json({ message: 'Profile updated successfully.', user: user.toAuthUser() });
      }
      if (fields.avatarUrl !== user.avatarUrl) {
        return res.status(400).json({ error: 'Use the avatar upload endpoint to update your profile picture.' });
      }
    }
    if (fields.notificationPreferences !== undefined) {
      user.notificationPreferences = {
        ...user.notificationPreferences?.toObject?.() || user.notificationPreferences || {},
        ...fields.notificationPreferences,
      };
    }
    if (fields.password !== undefined) {
      user.passwordHash = await bcrypt.hash(fields.password, SALT_ROUNDS);
    }

    await user.save();

    return res.json({
      message: 'Profile updated successfully.',
      user: user.toAuthUser(),
    });
  } catch (err) {
    console.error('[AuthController.updateProfile] Error:', err);
    return res.status(500).json({ error: 'Internal server error while updating profile.' });
  }
};

exports.uploadAvatar = async (req, res) => {
  let uploadedFileId = null;
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'Please upload a valid JPEG, PNG, or WebP image.' });
    }

    const oldAvatar = req.user.avatarUrl;
    const filename = `avatar-${req.user._id}-${Date.now()}-${crypto.randomUUID()}.webp`;

    const uploaded = await uploadBufferToGridFS({
      buffer: req.file.buffer,
      filename,
      contentType: req.file.mimetype || 'image/webp',
      metadata: {
        ownerId: req.user._id.toString(),
        resourceType: 'avatar',
        resourceId: req.user._id.toString(),
      },
    });
    uploadedFileId = uploaded.fileId;

    req.user.avatarUrl = uploaded.url;
    await req.user.save();

    // Only delete old image AFTER DB update succeeded
    if (oldAvatar && oldAvatar !== uploaded.url) {
      await cleanupUploadedFiles([oldAvatar]);
    }

    return res.json({
      message: 'Profile picture updated successfully.',
      avatarUrl: req.user.avatarUrl,
      user: req.user.toAuthUser(),
    });
  } catch (err) {
    if (uploadedFileId) {
      await deleteGridFsFileById(uploadedFileId);
    }
    if (err.code === 'STORAGE_QUOTA_EXCEEDED') {
      return res.status(507).json({ error: err.message });
    }
    console.error('[AuthController.uploadAvatar] Error:', err);
    return res.status(err.statusCode || 500).json({ error: err.message || 'Failed to update profile picture.' });
  }
};
