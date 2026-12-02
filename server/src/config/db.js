// Database connection (MySQL through Sequelize ORM)
// We load .env here so any file that needs the DB also gets the settings.
require('dotenv').config();
const { Sequelize } = require('sequelize');

// Optional: DB_DIALECT=sqlite runs on a local file (handy for quick tests with no MySQL).
// Needs "npm install sqlite3". Production always uses MySQL.
const sequelize = process.env.DB_DIALECT === 'sqlite'
  ? new Sequelize({ dialect: 'sqlite', storage: process.env.DB_STORAGE || ':memory:', logging: false })
  : new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASS,
  {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    dialect: 'mysql',
    // Cloud databases such as TiDB Cloud require an encrypted (TLS) connection: set DB_SSL=true
    dialectOptions: {
      ...(process.env.DB_SSL === 'true' ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } } : {}),
      // Free cloud databases "sleep" when idle and can take longer than the 10 s default to wake up
      connectTimeout: 30000,
    },
    // Turn SQL logging off to keep the console clean. Set to console.log to debug queries.
    logging: false,
    define: {
      // createdAt / updatedAt columns on every table
      timestamps: true,
      underscored: false,
    },
  }
);

module.exports = sequelize;
