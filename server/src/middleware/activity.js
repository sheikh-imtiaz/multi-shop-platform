// Week 11 Day 52 - Activity log middleware.
// After every successful change (POST / PUT / PATCH / DELETE) by a logged-in user, save one row:
// who, which action (route pattern), which record, from which IP. The request body is NOT saved,
// so passwords and personal details never end up in the log.
const { ActivityLog } = require('../models');

const SKIP = ['/api/auth/refresh', '/api/cart/', '/api/checkout/'];

function activityLogger(req, res, next) {
  if (req.method === 'GET' || req.method === 'OPTIONS') return next();
  res.on('finish', () => {
    if (!req.user || res.statusCode >= 400) return;
    if (SKIP.some((p) => req.originalUrl.startsWith(p))) return;
    // Turn ids in the URL into ":id" so the same action groups nicely:
    // "/api/admin/shops/12/approve" -> "/api/admin/shops/:id/approve"
    const path = req.originalUrl.split('?')[0];
    const pattern = path.replace(/\/\d+(?=\/|$)/g, '/:id');
    const firstId = (path.match(/\/(\d+)(?=\/|$)/) || [])[1] || null;
    ActivityLog.create({
      userId: req.user.id,
      role: req.user.role,
      shopId: req.shop ? req.shop.id : null,
      action: `${req.method} ${pattern}`.slice(0, 150),
      entityId: firstId,
      ip: req.ip,
    }).catch((err) => console.error('Activity log failed:', err.message)); // never break the request
  });
  next();
}

module.exports = { activityLogger };
