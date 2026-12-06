const { z } = require('zod');

function getAllowedDomains() {
  const envVal = process.env.ALLOWED_EMAIL_DOMAINS;
  if (!envVal || !envVal.trim()) {
    return [];
  }
  return envVal
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
}

function isAllowedEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const allowed = getAllowedDomains();
  if (allowed.length === 0) return true; // Domain restriction disabled
  const lower = email.toLowerCase().trim();
  return allowed.some((domain) => lower.endsWith(domain));
}

const registerSchema = z.object({
  email: z
    .string()
    .email('Invalid email address format')
    .refine(isAllowedEmail, {
      message: 'Registration requires an approved institutional email domain',
    }),
  password: z.string().min(6, 'Password must be at least 6 characters long').max(128),
  name: z.string().min(1, 'Name is required').max(100),
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username must not exceed 30 characters')
    .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores'),
  department: z.string().max(100).optional().default(''),
  year: z.string().max(50).optional().default(''),
  bio: z.string().max(500).optional().default(''),
  skills: z.array(z.string().max(50)).max(20).optional().default([]),
  interests: z.array(z.string().max(50)).max(20).optional().default([]),
});

const loginSchema = z.object({
  email: z.string().email('Invalid email address format'),
  password: z.string().min(1, 'Password is required'),
});

const profileUpdateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  username: z
    .string()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores')
    .optional(),
  bio: z.string().max(500).optional(),
  department: z.string().max(100).optional(),
  year: z.string().max(50).optional(),
  skills: z.array(z.string().max(50)).max(20).optional(),
  interests: z.array(z.string().max(50)).max(20).optional(),
  avatarUrl: z.string().max(300).optional(),
  notificationPreferences: z
    .object({
      discussionComments: z.boolean().optional(),
      marketplaceMessages: z.boolean().optional(),
      announcements: z.boolean().optional(),
    })
    .optional(),
  password: z.string().min(6).max(128).optional(),
});

module.exports = {
  getAllowedDomains,
  isAllowedEmail,
  registerSchema,
  loginSchema,
  profileUpdateSchema,
};
