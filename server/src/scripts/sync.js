// Creates or updates all tables from the models.
// Run: npm run db:sync
// Note: "alter" changes existing tables to match the models. Good for development.
// Before going live, switch to Sequelize migrations so production data is safe.
const { sequelize } = require('../models');

(async () => {
  try {
    // SYNC_MODE=safe -> only create tables that do not exist (never changes existing ones)
    const safe = process.env.SYNC_MODE === 'safe';
    await sequelize.sync(safe ? {} : { alter: true });
    console.log(`All tables are ready (${safe ? 'safe mode' : 'alter mode'})`);
  } catch (err) {
    console.error('Sync failed:', err.message);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
})();
