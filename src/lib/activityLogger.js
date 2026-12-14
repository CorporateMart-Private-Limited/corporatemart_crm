const prisma = require('./prisma');

function getClientIp(req) {
  if (!req) return null;
  const xff = req.headers?.['x-forwarded-for'];
  if (xff) {
    return String(xff).split(',')[0].trim();
  }
  const realIp = req.headers?.['x-real-ip'];
  if (realIp) return String(realIp).trim();
  return req.ip || req.socket?.remoteAddress || null;
}

async function logActivity({ req, user, action, module, details, targetId = null }) {
  try {
    const actor = user || req?.user || {};
    await prisma.activityLog.create({
      data: {
        userId: actor.id || actor.userId || null,
        userName: actor.fullName || actor.email || 'Unknown',
        userEmail: actor.email || null,
        userRole: actor.role || null,
        action: String(action || 'ACTION').toUpperCase(),
        module: String(module || 'SYSTEM').toUpperCase(),
        details: String(details || ''),
        targetId: targetId ? String(targetId) : null,
        ipAddress: getClientIp(req),
        userAgent: req?.headers?.['user-agent'] ? String(req.headers['user-agent']).slice(0, 500) : null,
      },
    });
  } catch (err) {
    // Never break primary API flow if activity logging fails
    console.error('[ActivityLog] Failed to write log:', err.message);
  }
}

module.exports = { logActivity, getClientIp };
