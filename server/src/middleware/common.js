// Common middleware: validation result check, 404 and error handler
const { validationResult } = require('express-validator');
const multer = require('multer');
const { ValidationError, UniqueConstraintError, ForeignKeyConstraintError } = require('sequelize');
const { AppError } = require('../utils/helpers');

// Run after express-validator rules. Sends all field errors in one response.
function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const details = errors.array().map((e) => ({ field: e.path, message: e.msg }));
    return next(new AppError('Please check the form', 422, details));
  }
  next();
}

// Unknown route
function notFound(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

// One place that turns every error into a clean JSON response
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status = err.statusCode || 500;
  let message = err.message || 'Something went wrong';
  let details = err.details;

  // Database errors -> friendly messages
  if (err instanceof UniqueConstraintError) {
    status = 409;
    message = 'This value already exists';
    details = err.errors.map((e) => ({ field: e.path, message: `${e.path} must be unique` }));
  } else if (err instanceof ValidationError) {
    status = 422;
    message = 'Invalid data';
    details = err.errors.map((e) => ({ field: e.path, message: e.message }));
  } else if (err instanceof ForeignKeyConstraintError) {
    status = 400;
    message = 'Linked record not found';
  } else if (err instanceof multer.MulterError) {
    status = 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : err.message;
  }

  // Hide internal error text from users in production
  if (status === 500) {
    console.error(err);
    if (process.env.NODE_ENV === 'production') message = 'Something went wrong';
  }

  res.status(status).json({ success: false, message, details });
}

module.exports = { validate, notFound, errorHandler };
