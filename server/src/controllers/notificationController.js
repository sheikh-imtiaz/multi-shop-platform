// In-app notifications (the bell in the header). Each user only ever sees their own.
const { Op } = require('sequelize');
const { Notification } = require('../models');
const { AppError, asyncHandler, ok, getPagination, paged } = require('../utils/helpers');

// GET /api/notifications?unread=true&page=
exports.list = asyncHandler(async (req, res) => {
  const { page, limit, offset } = getPagination({ ...req.query, limit: req.query.limit || 15 });
  const where = { userId: req.user.id };
  if (req.query.unread === 'true') where.readAt = null;
  const result = await Notification.findAndCountAll({ where, order: [['createdAt', 'DESC'], ['id', 'DESC']], limit, offset });
  const unread = await Notification.count({ where: { userId: req.user.id, readAt: null } });
  ok(res, { ...paged(result, page, limit), unread });
});

// GET /api/notifications/unread-count  (checked every 30 seconds by the bell)
exports.unreadCount = asyncHandler(async (req, res) => {
  ok(res, { unread: await Notification.count({ where: { userId: req.user.id, readAt: null } }) });
});

// PATCH /api/notifications/:id/read
exports.markRead = asyncHandler(async (req, res) => {
  const n = await Notification.findOne({ where: { id: req.params.id, userId: req.user.id } });
  if (!n) throw new AppError('Notification not found', 404);
  if (!n.readAt) await n.update({ readAt: new Date() });
  ok(res, { notification: n });
});

// POST /api/notifications/read-all
exports.markAllRead = asyncHandler(async (req, res) => {
  await Notification.update({ readAt: new Date() }, { where: { userId: req.user.id, readAt: null } });
  ok(res, null, 'All marked as read');
});

// DELETE /api/notifications/old  -> remove read notifications older than 30 days
exports.clearOld = asyncHandler(async (req, res) => {
  const count = await Notification.destroy({ where: { userId: req.user.id, readAt: { [Op.ne]: null }, createdAt: { [Op.lt]: new Date(Date.now() - 30 * 86400000) } } });
  ok(res, { removed: count }, `${count} old notification(s) removed`);
});
