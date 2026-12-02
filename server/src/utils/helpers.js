// Small helpers used across the app

// 1. AppError: an error with an HTTP status code.
//    Throw it anywhere; the error handler turns it into a JSON response.
class AppError extends Error {
  constructor(message, statusCode = 400, details) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

// 2. asyncHandler: wraps async route functions so thrown errors reach the error handler
//    (Express 4 does not catch errors from async functions by itself).
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// 3. ok: one standard success response format for the whole API.
const ok = (res, data = null, message = 'OK', status = 200) =>
  res.status(status).json({ success: true, message, data });

// 4. Pagination: read ?page and ?limit from the query string with safe limits.
function getPagination(query) {
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || 10, 1), 100);
  return { page, limit, offset: (page - 1) * limit };
}

// Build the response body for a paged list (from Sequelize findAndCountAll).
function paged({ rows, count }, page, limit) {
  return {
    items: rows,
    pagination: { page, limit, total: count, totalPages: Math.ceil(count / limit) || 1 },
  };
}

// 5. slugify: "Fresh Mart Ltd!" -> "fresh-mart-ltd" (used for shop URLs)
function slugify(text) {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-') // anything that is not a letter or number becomes a dash
    .replace(/^-+|-+$/g, ''); // remove dashes at the start and end
}

// 6. pick: copy only allowed fields from req.body (stops users setting fields like role or status)
function pick(obj, keys) {
  const out = {};
  keys.forEach((k) => {
    if (obj[k] !== undefined) out[k] = obj[k];
  });
  return out;
}

// 7. cleanEmail: " Imti.H@Gmail.com " -> "imti.h@gmail.com"
//    Only trims and lowercases. (express-validator's normalizeEmail also removed dots from Gmail
//    addresses, so an email saved with dots could never log in.)
const cleanEmail = (value) => String(value || '').trim().toLowerCase();

module.exports = { AppError, asyncHandler, ok, getPagination, paged, slugify, pick, cleanEmail };
