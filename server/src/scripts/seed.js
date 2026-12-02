// Adds starting data: first admin, units and sample global categories.
// Run: npm run db:seed   (safe to run more than once - it skips rows that already exist)
const bcrypt = require('bcryptjs');
const { cleanEmail } = require('../utils/helpers');
const { sequelize, User, Unit, Category, Page } = require('../models');

const UNITS = [
  { name: 'Each', code: 'ea' },
  { name: 'Kilogram', code: 'kg' },
  { name: 'Gram', code: 'g' },
  { name: 'Litre', code: 'l' },
  { name: 'Millilitre', code: 'ml' },
  { name: 'Pack', code: 'pk' },
  { name: 'Dozen', code: 'dz' },
];

// Parent category -> sub-categories
const CATEGORIES = {
  'Fruit & Vegetables': ['Fruit', 'Vegetables'],
  'Dairy & Eggs': ['Milk', 'Cheese', 'Eggs'],
  Bakery: ['Bread', 'Cakes'],
  Pantry: ['Rice & Grains', 'Oil', 'Spices', 'Canned Food'],
  Drinks: ['Soft Drinks', 'Juice', 'Tea & Coffee'],
  Household: ['Cleaning', 'Laundry'],
  'Personal Care': ['Soap & Body Wash', 'Hair Care'],
};

(async () => {
  try {
    await sequelize.sync(); // make sure tables exist

    // 1. Admin user (email saved trimmed and lowercased, the same way the login form cleans it)
    const email = cleanEmail(process.env.SEED_ADMIN_EMAIL || 'admin@example.com');
    const [admin, createdAdmin] = await User.findOrCreate({
      where: { email },
      defaults: {
        name: 'Platform Admin',
        role: 'admin',
        emailVerified: true,
        passwordHash: await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD || 'Admin@12345', 10),
      },
    });
    console.log(createdAdmin ? `Admin created: ${admin.email}` : 'Admin already exists');

    // Forgot the admin password? Set RESET_ADMIN_PASSWORD=true, restart once, then remove it.
    // The admin then logs in with SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD. This also unlocks
    // the account after too many failed tries.
    if (!createdAdmin && process.env.RESET_ADMIN_PASSWORD === 'true') {
      await admin.update({
        role: 'admin',
        status: 'active',
        emailVerified: true,
        failedLogins: 0,
        lockUntil: null,
        refreshTokenHash: null,
        passwordHash: await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD || 'Admin@12345', 10),
      });
      console.log(`Admin password reset for ${admin.email}. Remove RESET_ADMIN_PASSWORD now.`);
    }

    // 2. Units
    for (const u of UNITS) await Unit.findOrCreate({ where: { code: u.code }, defaults: u });
    console.log('Units ready');

    // 3. Global categories (shopId = null)
    let parentOrder = 1;
    for (const [parentName, children] of Object.entries(CATEGORIES)) {
      const [parent] = await Category.findOrCreate({
        where: { name: parentName, shopId: null, parentId: null },
        defaults: { sortOrder: parentOrder++ },
      });
      let childOrder = 1;
      for (const childName of children) {
        await Category.findOrCreate({
          where: { name: childName, shopId: null, parentId: parent.id },
          defaults: { sortOrder: childOrder++ },
        });
      }
    }
    console.log('Global categories ready');

    // 4. Static pages (week 11) - edit the text in Admin > Pages before going live
    const PAGES = [
      { slug: 'about', title: 'About us', content: 'ShopHub helps local shops sell online. Order from your favourite shop and pick up in store or get it delivered.' },
      { slug: 'terms', title: 'Terms of use', content: 'Replace this text with your terms of use before going live.' },
      { slug: 'privacy', title: 'Privacy policy', content: 'Replace this text with your privacy policy before going live. Explain what personal information you collect, why, and how people can ask for it to be corrected or deleted (Privacy Act 2020).' },
    ];
    for (const page of PAGES) await Page.findOrCreate({ where: { slug: page.slug }, defaults: page });
    console.log('Static pages ready');
  } catch (err) {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
})();
