// Demo data so a customer can try the platform straight away.
// Creates (once): a shop owner, a buyer, an approved shop with categories and products.
// Run: npm run db:demo   (only does something when DEMO_DATA=true, so it is safe to keep in the start command)
// All demo accounts use the password in DEMO_PASSWORD (default Demo@12345).
const bcrypt = require('bcryptjs');
const { sequelize, User, Shop, Category, Product, Unit } = require('../models');

const SHOP = {
  name: 'Kiwi Fresh Mart',
  slug: 'kiwi-fresh-mart',
  address: '12 Queen Street, Auckland CBD',
  phone: '09 123 4567',
  // Open every day 7am-10pm so pickup times always show in a demo
  openingHours: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, { open: '07:00', close: '22:00', closed: false }])),
  status: 'active',
  pickupEnabled: true,
  deliveryEnabled: true,
  deliveryFee: 5,
  minOrder: 10,
  deliveryArea: 'Auckland CBD, Ponsonby, Parnell, Grey Lynn',
};

// category -> [name, brand, price, salePrice, stock, unit code]
const PRODUCTS = {
  'Fruit & Vegetables': [
    ['Bananas', 'Fresh', 3.49, null, 80, 'kg'],
    ['Royal Gala Apples', 'NZ Grown', 4.99, 3.99, 60, 'kg'],
    ['Broccoli', 'Fresh', 2.5, null, 25, 'ea'],
    ['Kumara Red', 'NZ Grown', 5.99, null, 3, 'kg'], // low stock, shows the warning
  ],
  'Dairy & Eggs': [
    ['Blue Milk 2L', 'Anchor', 4.8, null, 40, 'ea'],
    ['Free Range Eggs 12pk', 'Woodland', 9.5, 8.5, 30, 'pk'],
    ['Tasty Cheese 1kg', 'Mainland', 14.99, null, 15, 'ea'],
  ],
  Bakery: [
    ['White Toast Bread', 'Vogels', 5.2, null, 20, 'ea'],
    ['Croissants 4pk', 'Bakery', 6.5, null, 0, 'pk'], // out of stock
  ],
  Drinks: [
    ['Orange Juice 1L', 'Charlie\'s', 5.99, 4.99, 18, 'ea'],
    ['Sparkling Water 1.25L', 'Pump', 2.4, null, 50, 'ea'],
    ['Instant Coffee 180g', 'Greggs', 8.99, null, 22, 'ea'],
  ],
};

(async () => {
  if (process.env.DEMO_DATA !== 'true') {
    console.log('Demo data skipped (set DEMO_DATA=true to add it)');
    return;
  }
  try {
    await sequelize.sync();
    if (await Shop.findOne({ where: { slug: SHOP.slug } })) {
      console.log('Demo data already exists');
      return;
    }
    const passwordHash = await bcrypt.hash(process.env.DEMO_PASSWORD || 'Demo@12345', 10);

    await sequelize.transaction(async (t) => {
      const user = (email, name, role) =>
        User.findOrCreate({ where: { email }, defaults: { name, role, passwordHash, emailVerified: true }, transaction: t }).then(([u]) => u);
      const owner = await user('owner@demo.nz', 'Olivia Owner', 'owner');
      await user('buyer@demo.nz', 'Ben Buyer', 'buyer');

      const shop = await Shop.create({ ...SHOP, ownerId: owner.id }, { transaction: t });
      const units = new Map((await Unit.findAll({ transaction: t })).map((u) => [u.code, u.id]));

      let order = 1;
      for (const [catName, items] of Object.entries(PRODUCTS)) {
        const cat = await Category.create({ shopId: shop.id, name: catName, sortOrder: order++ }, { transaction: t });
        await Product.bulkCreate(
          items.map(([name, brand, price, salePrice, stock, unit]) => ({
            shopId: shop.id,
            categoryId: cat.id,
            unitId: units.get(unit) || null,
            name,
            brand,
            price,
            salePrice,
            stock,
            images: [],
          })),
          { transaction: t }
        );
      }
    });
    console.log('Demo data added: owner@demo.nz and buyer@demo.nz, shop /shop/kiwi-fresh-mart');
  } catch (err) {
    console.error('Demo data failed:', err.message);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
})();
