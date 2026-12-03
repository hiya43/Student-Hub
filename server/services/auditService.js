const { AuditLog } = require('../models');

async function logAuditAction({
  actor = null,
  action,
  targetType,
  targetId = null,
  details = {},
  req = null,
}) {
  try {
    let ipAddress = '';
    let userAgent = '';

    if (req) {
      ipAddress = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
      userAgent = req.headers['user-agent'] || '';
    }

    await AuditLog.create({
      actor: actor ? (actor._id || actor) : null,
      action,
      targetType,
      targetId,
      details,
      ipAddress,
      userAgent,
      timestamp: new Date(),
    });
  } catch (err) {
    console.error('[AuditService] Failed to record audit log:', err.message);
  }
}

module.exports = {
  logAuditAction,
};
