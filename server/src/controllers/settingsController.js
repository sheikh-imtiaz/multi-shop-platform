// Week 11 - Platform settings, email templates, static pages, activity log (S14)
const { Op } = require('sequelize');
const { Page, ActivityLog, User } = require('../models');
const { AppError, asyncHandler, ok, getPagination, paged, pick, slugify } = require('../utils/helpers');
const { getSettings, getPublicSettings, saveSettings, DEFAULT_SETTINGS } = require('../services/notify');

/* ===== Settings ===== */
exports.publicSettings = asyncHandler(async (req, res) => {
  const e = process.env;
  ok(res, {
    settings: await getPublicSettings(),
    integrations: {
      // Cloudflare Turnstile widget key (public). Empty = no captcha.
      captchaSiteKey: e.TURNSTILE_SECRET_KEY ? e.TURNSTILE_SITE_KEY || '' : '',
      // Firebase web config is public by design (it identifies the project; security is in Firebase rules).
      // Set in Render's Environment, so no rebuild is needed to turn analytics on.
      firebase: e.FIREBASE_API_KEY && e.FIREBASE_MEASUREMENT_ID
        ? { apiKey: e.FIREBASE_API_KEY, authDomain: e.FIREBASE_AUTH_DOMAIN, projectId: e.FIREBASE_PROJECT_ID, appId: e.FIREBASE_APP_ID, measurementId: e.FIREBASE_MEASUREMENT_ID }
        : null,
    },
  });
});
exports.getAll = asyncHandler(async (req, res) => ok(res, { settings: await getSettings(), defaults: DEFAULT_SETTINGS }));
exports.save = asyncHandler(async (req, res) => ok(res, { settings: await saveSettings(req.body || {}) }, 'Settings saved'));

/* ===== Static pages ===== */
async function findPage(id) {
  const page = await Page.findByPk(id);
  if (!page) throw new AppError('Page not found', 404);
  return page;
}

exports.pages = {
  // Public: GET /api/pages  (published titles for the footer) and GET /api/pages/:slug
  publicList: asyncHandler(async (req, res) => {
    ok(res, { items: await Page.findAll({ where: { isPublished: true }, attributes: ['slug', 'title'], order: [['title', 'ASC']] }) });
  }),
  publicView: asyncHandler(async (req, res) => {
    const page = await Page.findOne({ where: { slug: req.params.slug, isPublished: true } });
    if (!page) throw new AppError('Page not found', 404);
    ok(res, { page });
  }),
  // Admin
  list: asyncHandler(async (req, res) => ok(res, { items: await Page.findAll({ order: [['title', 'ASC']] }) })),
  create: asyncHandler(async (req, res) => {
    const data = pick(req.body, ['title', 'content', 'isPublished']);
    data.slug = slugify(req.body.slug || req.body.title);
    if (!data.slug) throw new AppError('Page URL is not valid', 400);
    ok(res, { page: await Page.create(data) }, 'Page created', 201);
  }),
  update: asyncHandler(async (req, res) => {
    const page = await findPage(req.params.id);
    const data = pick(req.body, ['title', 'content', 'isPublished']);
    if (req.body.slug) data.slug = slugify(req.body.slug);
    await page.update(data);
    ok(res, { page }, 'Page saved');
  }),
  remove: asyncHandler(async (req, res) => {
    await (await findPage(req.params.id)).destroy();
    ok(res, null, 'Page deleted');
  }),
};

/* ===== Activity log ===== */
// GET /api/admin/activity?userId=&q=&from=&to=&page=
exports.activity = asyncHandler(async (req, res) => {
  const { page, limit, offset } = getPagination({ ...req.query, limit: req.query.limit || 30 });
  const where = {};
  if (req.query.userId) where.userId = req.query.userId;
  if (req.query.q) where.action = { [Op.like]: `%${req.query.q}%` };
  if (req.query.from || req.query.to) {
    where.createdAt = {};
    if (req.query.from) where.createdAt[Op.gte] = new Date(`${req.query.from}T00:00:00`);
    if (req.query.to) where.createdAt[Op.lte] = new Date(`${req.query.to}T23:59:59`);
  }
  const result = await ActivityLog.findAndCountAll({
    where,
    include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email'], paranoid: false }],
    order: [['createdAt', 'DESC']],
    limit,
    offset,
  });
  ok(res, paged(result, page, limit));
});

exports.activityView = asyncHandler(async (req, res) => {
  const log = await ActivityLog.findByPk(req.params.id, { include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email'], paranoid: false }] });
  if (!log) throw new AppError('Log entry not found', 404);
  ok(res, { log });
});
