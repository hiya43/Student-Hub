const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: [true, 'Password is required'],
    },
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
    },
    username: {
      type: String,
      required: [true, 'Username is required'],
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    role: {
      type: String,
      enum: ['student', 'admin'],
      default: 'student',
      index: true,
    },
    department: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    year: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    bio: {
      type: String,
      trim: true,
      default: '',
    },
    avatarUrl: {
      type: String,
      default: '',
    },
    skills: {
      type: [String],
      default: [],
      index: true,
    },
    interests: {
      type: [String],
      default: [],
      index: true,
    },
    suspended: {
      type: Boolean,
      default: false,
      index: true,
    },
    suspensionReason: {
      type: String,
      default: '',
    },
    warningCount: {
      type: Number,
      default: 0,
    },
    warningHistory: [
      {
        reason: { type: String, required: true },
        date: { type: Date, default: Date.now },
        issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      },
    ],
    lastActive: {
      type: Date,
      default: Date.now,
    },
    notificationPreferences: {
      discussionComments: { type: Boolean, default: true },
      marketplaceMessages: { type: Boolean, default: true },
      announcements: { type: Boolean, default: true },
    },
  },
  {
    timestamps: true,
  }
);

// Helper to return public profile (excludes private fields)
UserSchema.methods.toPublicProfile = function () {
  return {
    id: this._id,
    _id: this._id,
    name: this.name,
    username: this.username,
    department: this.department,
    year: this.year,
    bio: this.bio,
    avatarUrl: this.avatarUrl,
    skills: this.skills,
    interests: this.interests,
    role: this.role,
    createdAt: this.createdAt,
    lastActive: this.lastActive,
  };
};

// Helper for session/self profile
UserSchema.methods.toAuthUser = function () {
  return {
    id: this._id,
    _id: this._id,
    email: this.email,
    name: this.name,
    username: this.username,
    role: this.role,
    department: this.department,
    year: this.year,
    bio: this.bio,
    avatarUrl: this.avatarUrl,
    skills: this.skills,
    interests: this.interests,
    suspended: this.suspended,
    notificationPreferences: {
      discussionComments: this.notificationPreferences?.discussionComments !== false,
      marketplaceMessages: this.notificationPreferences?.marketplaceMessages !== false,
      announcements: this.notificationPreferences?.announcements !== false,
    },
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('User', UserSchema);
