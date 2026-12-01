// Express app setup (kept separate from server.js so tests can import the app without starting it)
require('dotenv').config();
// Run the server in the shops' time zone so pickup slots and dates use NZ time
process.env.TZ = process.env.APP_TIMEZONE || 'Pacific/Auckland';
// On Render, RENDER_EXTERNAL_URL is the site's public address (used for CORS and links in emails)
if (!process.env.CLIENT_URL && process.env.RENDER_EXTERNAL_URL) process.env.CLIENT_URL = process.env.RENDER_EXTERNAL_URL;
const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/common');
const { activityLogger } = require('./middleware/activity');

const app = express();
const isTest = process.env.NODE_ENV === 'test';

// Shared hosting puts a proxy (Apache / Passenger) in front of Node. This makes req.ip the real visitor IP,
// which the rate limiter and activity log need.
app.set('trust proxy', 1);

// Security headers. crossOriginResourcePolicy is relaxed so the React app can show uploaded images.
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// Week 11: gzip responses (smaller and faster pages)
app.use(compression());

// Allow the React app (different port in development) to call the API
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173', credentials: true }));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

if (!isTest) app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Week 11: rate limits (turned off in tests)
// - login / register / password reset: 20 tries per 15 minutes per IP (slows down password guessing)
// - whole API: 300 requests per minute per IP
if (!isTest) {
  const limitMessage = { success: false, message: 'Too many requests. Please wait a moment and try again.' };
  app.use(
    ['/api/auth/login', '/api/auth/register', '/api/auth/forgot-password', '/api/auth/reset-password', '/api/track'],
    rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: limitMessage })
  );
  app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false, message: limitMessage }));
}

// Week 11: record changes made by logged-in users
app.use('/api', activityLogger);

// Uploaded images are public files (cached by the browser for 7 days)
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads'), { maxAge: '7d' }));

app.use('/api', routes);
app.use('/api', notFound); // unknown API routes -> JSON 404

// Week 12: optional - serve the built React app from the same Node app (one app on cPanel).
// Set SERVE_CLIENT=true and build the client into client/dist.
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (process.env.SERVE_CLIENT === 'true' && fs.existsSync(clientDist)) {
  app.use(express.static(clientDist, { maxAge: '1h', index: false }));
  // Any other path is a React page: send index.html and let React Router show it
  app.get('*', (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

// These two must be last
app.use(notFound);
app.use(errorHandler);

module.exports = app;
