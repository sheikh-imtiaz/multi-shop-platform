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

// New versions of the app can add columns (e.g. products.isFeatured).
// Compare each model with its table and add only the columns that are missing.
async function addMissingColumns() {
  const qi = sequelize.getQueryInterface();
  for (const model of Object.values(sequelize.models)) {
    const table = model.getTableName();
    const existing = await qi.describeTable(table);
    for (const [name, attr] of Object.entries(model.getAttributes())) {
      const column = attr.field || name;
      if (existing[column]) continue;
      // allowNull true while adding, so old rows do not break; the default value fills them in
      await qi.addColumn(table, column, { type: attr.type, allowNull: true, defaultValue: attr.defaultValue });
      console.log(`Added column ${table}.${column}`);
    }
  }
}

(async () => {
  try {
    await connectWithRetry();
    // SYNC_MODE=safe -> create missing tables, then add missing columns.
    // It never changes or drops an existing column, so live data is safe.
    const safe = process.env.SYNC_MODE === 'safe';
    await sequelize.sync(safe ? {} : { alter: true });
    if (safe) await addMissingColumns();
    console.log(`All tables are ready (${safe ? 'safe mode' : 'alter mode'})`);
  } catch (err) {
    console.error('Sync failed:', err.message);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
})();
