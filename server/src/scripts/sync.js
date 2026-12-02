// Creates or updates all tables from the models.
// Run: npm run db:sync
// Note: "alter" changes existing tables to match the models. Good for development.
// Before going live, switch to Sequelize migrations so production data is safe.
const { sequelize } = require('../models');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Try to reach the database a few times before giving up.
// A free cloud database may be waking up from sleep, so the first try can time out.
async function connectWithRetry(tries = 5) {
  for (let i = 1; i <= tries; i++) {
    try {
      await sequelize.authenticate();
      return;
    } catch (err) {
      console.log(`Database not reachable (try ${i} of ${tries}): ${err.message}`);
      if (i === tries) throw err;
      await wait(5000 * i); // wait 5 s, 10 s, 15 s ...
    }
  }
}

(async () => {
  try {
    await connectWithRetry();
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
