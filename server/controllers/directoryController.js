const mongoose = require('mongoose');
const { User, Report } = require('../models');
const { notifyAdminsOfReport } = require('../services/notificationService');

exports.discoverStudents = async (req, res) => {
  try {
    const { search, department, year, skill, interest, seniorOnly, page = 1, limit = 30 } = req.query;
    const currentUserId = req.user._id;

    const filter = {
      _id: { $ne: currentUserId },
      role: 'student',
      suspended: false,
    };

    if (department && department !== 'All') {
      filter.department = department;
    }

    if (year && year !== 'All') {
      filter.year = year;
    }

    if (seniorOnly === 'true') {
      filter.year = { $in: ['3rd Year', '4th Year', 'Alumni', 'Senior', '5th Year', 'Masters'] };
    }

    if (skill && skill.trim()) {
      const safeSkill = skill.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.skills = new RegExp(safeSkill, 'i');
    }

    if (interest && interest.trim()) {
      const safeInterest = interest.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.interests = new RegExp(safeInterest, 'i');
    }

    if (search && search.trim()) {
      const safeSearch = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const s = new RegExp(safeSearch, 'i');
      filter.$or = [
        { name: s },
        { username: s },
        { bio: s },
        { department: s },
        { skills: s },
        { interests: s },
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 30));
    const skip = (pageNum - 1) * limitNum;

    const total = await User.countDocuments(filter);
    const students = await User.find(filter)
      .select('name username department year bio avatarUrl skills interests createdAt')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum);

    const result = students.map((s) => s.toPublicProfile());

    return res.json({
      students: result,
      pagination: {
        total,
        page: pageNum,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (err) {
    console.error('[DirectoryController.discoverStudents] Error:', err);
    return res.status(500).json({ error: 'Failed to load student directory.' });
  }
};

exports.getStudentProfile = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }
    const student = await User.findOne({
      _id: req.params.id,
      role: 'student',
      suspended: false,
    }).select('name username department year bio avatarUrl skills interests createdAt');

    if (!student) {
      return res.status(404).json({ error: 'Student profile not found.' });
    }

    return res.json({ student: student.toPublicProfile() });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load student profile.' });
  }
};

exports.reportUser = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }
    const { reason, explanation } = req.body;
    if (!reason || !reason.trim()) {
      return res.status(400).json({ error: 'Report reason is required.' });
    }

    if (req.params.id.toString() === req.user._id.toString()) {
      return res.status(400).json({ error: 'You cannot report yourself.' });
    }

    const target = await User.findOne({ _id: req.params.id, role: 'student' });
    if (!target) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const report = await Report.create({
      reporter: req.user._id,
      contentType: 'user',
      contentId: target._id,
      reason: reason.trim(),
      explanation: (explanation || '').trim(),
      status: 'pending',
    });

    await notifyAdminsOfReport({
      report,
      reporter: req.user,
      resourceLabel: `student profile @${target.username}`,
    });

    return res.status(201).json({
      message: 'User profile reported for moderation review.',
      reportId: report._id,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to submit user report.' });
  }
};
