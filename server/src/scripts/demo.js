// Demo data so a customer can try the platform straight away.
// Creates 10 approved shops, each with its own owner, categories and 100 products, plus one demo buyer.
//
// Run: npm run db:demo   (only runs when DEMO_DATA=true, so it is safe to keep in the start command)
// Safe to run again: a shop that already exists is not created twice, and a shop with fewer than
// 100 products is topped up. So adding this file to a live demo just adds what is missing.
// All demo accounts use the password in DEMO_PASSWORD (default Demo@12345).
const bcrypt = require('bcryptjs');
const { sequelize, User, Shop, Category, Product, Unit } = require('../models');

const PRODUCTS_PER_SHOP = 100;
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

// Opening hours helper: same hours every day, optional closed days
const hours = (open, close, closedDays = []) =>
  Object.fromEntries(DAYS.map((d) => [d, { open, close, closed: closedDays.includes(d) }]));

// The 10 demo shops. The first one keeps the old slug and owner, so an existing demo keeps working.
const SHOPS = [
  { name: 'Kiwi Fresh Mart', slug: 'kiwi-fresh-mart', owner: ['owner@demo.nz', 'Olivia Owner'], address: '12 Queen Street, Auckland CBD', phone: '09 123 4567', openingHours: hours('07:00', '22:00'), deliveryEnabled: true, deliveryFee: 5, minOrder: 10, deliveryArea: 'Auckland CBD, Ponsonby, Parnell, Grey Lynn' },
  { name: 'Ponsonby Corner Dairy', slug: 'ponsonby-corner-dairy', owner: ['owner2@demo.nz', 'Raj Patel'], address: '210 Ponsonby Road, Ponsonby', phone: '09 360 1122', openingHours: hours('06:30', '23:00'), deliveryEnabled: false, deliveryFee: 0, minOrder: 0, deliveryArea: '' },
  { name: 'Newmarket Organics', slug: 'newmarket-organics', owner: ['owner3@demo.nz', 'Grace Lee'], address: '45 Broadway, Newmarket', phone: '09 520 3344', openingHours: hours('08:00', '19:00', ['sun']), deliveryEnabled: true, deliveryFee: 7.5, minOrder: 30, deliveryArea: 'Newmarket, Remuera, Epsom, Parnell' },
  { name: 'Mt Eden Village Grocer', slug: 'mt-eden-village-grocer', owner: ['owner4@demo.nz', 'Tom Wilson'], address: '470 Mt Eden Road, Mt Eden', phone: '09 630 5566', openingHours: hours('07:30', '20:00'), deliveryEnabled: true, deliveryFee: 6, minOrder: 20, deliveryArea: 'Mt Eden, Kingsland, Sandringham' },
  { name: 'Onehunga Family Supermarket', slug: 'onehunga-family-supermarket', owner: ['owner5@demo.nz', 'Mele Tupou'], address: '150 Onehunga Mall, Onehunga', phone: '09 634 7788', openingHours: hours('07:00', '21:00'), deliveryEnabled: true, deliveryFee: 5, minOrder: 25, deliveryArea: 'Onehunga, Royal Oak, Penrose, Ellerslie' },
  { name: 'Takapuna Beach Store', slug: 'takapuna-beach-store', owner: ['owner6@demo.nz', 'Sophie Brown'], address: '8 Hurstmere Road, Takapuna', phone: '09 489 9900', openingHours: hours('07:00', '21:00'), deliveryEnabled: true, deliveryFee: 6.5, minOrder: 20, deliveryArea: 'Takapuna, Milford, Devonport' },
  { name: 'Dominion Road Asian Market', slug: 'dominion-road-asian-market', owner: ['owner7@demo.nz', 'Wei Zhang'], address: '620 Dominion Road, Balmoral', phone: '09 623 1199', openingHours: hours('09:00', '21:00'), deliveryEnabled: true, deliveryFee: 4, minOrder: 15, deliveryArea: 'Balmoral, Mt Roskill, Sandringham, Mt Eden' },
  { name: 'Henderson Halal Foods', slug: 'henderson-halal-foods', owner: ['owner8@demo.nz', 'Aisha Rahman'], address: '33 Great North Road, Henderson', phone: '09 836 4455', openingHours: hours('08:30', '20:30'), deliveryEnabled: true, deliveryFee: 5, minOrder: 20, deliveryArea: 'Henderson, Te Atatu, Glen Eden', exclude: ['Pork', 'Bacon'] },
  { name: 'Parnell Gourmet Pantry', slug: 'parnell-gourmet-pantry', owner: ['owner9@demo.nz', 'James Carter'], address: '301 Parnell Road, Parnell', phone: '09 377 6677', openingHours: hours('08:00', '18:00', ['mon']), deliveryEnabled: true, deliveryFee: 9, minOrder: 40, deliveryArea: 'Parnell, Newmarket, Auckland CBD' },
  { name: 'Manukau Value Mart', slug: 'manukau-value-mart', owner: ['owner10@demo.nz', 'Sione Faleolo'], address: '12 Cavendish Drive, Manukau', phone: '09 262 8800', openingHours: hours('07:00', '22:00'), deliveryEnabled: false, deliveryFee: 0, minOrder: 0, deliveryArea: '' },
];

// Product pool: [name, brand, base price, unit code, sizes]
// Each size becomes its own product ("Blue Milk 1L", "Blue Milk 2L"), so the pool has well over 100 items.
// A size is [label, price multiplier].
const POOL = {
  'Fruit & Vegetables': [
    ['Bananas', 'Fresh', 3.49, 'kg'], ['Royal Gala Apples', 'NZ Grown', 4.99, 'kg'], ['Kiwifruit Green', 'Zespri', 5.99, 'kg'],
    ['Kiwifruit Gold', 'Zespri', 7.99, 'kg'], ['Oranges', 'Fresh', 4.49, 'kg'], ['Avocado', 'NZ Grown', 1.99, 'ea'],
    ['Broccoli', 'Fresh', 2.5, 'ea'], ['Carrots', 'NZ Grown', 2.99, 'kg'], ['Potatoes Agria', 'NZ Grown', 6.99, 'pk', [['2kg', 1], ['5kg', 2.2]]],
    ['Kumara Red', 'NZ Grown', 5.99, 'kg'], ['Onions Brown', 'NZ Grown', 2.49, 'kg'], ['Tomatoes', 'Fresh', 7.99, 'kg'],
    ['Lettuce Iceberg', 'Fresh', 2.99, 'ea'], ['Cucumber Telegraph', 'Fresh', 2.49, 'ea'], ['Capsicum Red', 'Fresh', 1.99, 'ea'],
    ['Mushrooms White', 'Meadow', 4.5, 'pk'], ['Spinach Baby', 'Fresh', 3.99, 'pk'], ['Garlic', 'Fresh', 1.5, 'ea'],
  ],
  'Dairy & Eggs': [
    ['Blue Milk', 'Anchor', 3.2, 'ea', [['1L', 1], ['2L', 1.5], ['3L', 2.1]]], ['Lite Milk', 'Meadow Fresh', 3.0, 'ea', [['1L', 1], ['2L', 1.5]]],
    ['Free Range Eggs', 'Woodland', 5.5, 'pk', [['6pk', 1], ['12pk', 1.75]]], ['Tasty Cheese', 'Mainland', 8.99, 'ea', [['500g', 1], ['1kg', 1.7]]],
    ['Butter Salted 500g', 'Anchor', 6.5, 'ea'], ['Greek Yoghurt 1kg', 'Fresh n Fruity', 6.99, 'ea'], ['Cream 300ml', 'Anchor', 3.8, 'ea'],
    ['Sour Cream 250g', 'Meadow Fresh', 2.99, 'ea'], ['Cottage Cheese 250g', 'Anchor', 3.49, 'ea'],
  ],
  Bakery: [
    ['White Toast Bread', 'Vogels', 5.2, 'ea'], ['Wholemeal Bread', 'Molenberg', 4.8, 'ea'], ['Sourdough Loaf', 'Bakery', 6.5, 'ea'],
    ['Croissants 4pk', 'Bakery', 6.5, 'pk'], ['Burger Buns 6pk', 'Tip Top', 4.2, 'pk'], ['Wraps 8pk', 'Mission', 5.49, 'pk'],
    ['Hot Cross Buns 6pk', 'Bakery', 5.99, 'pk'], ['Bagels 4pk', 'Bakery', 4.99, 'pk'],
  ],
  'Meat & Seafood': [
    ['Chicken Breast', 'Tegel', 13.99, 'kg'], ['Beef Mince', 'Fresh', 15.99, 'kg'], ['Lamb Chops', 'NZ Lamb', 22.99, 'kg'],
    ['Pork Sausages 500g', 'Hellers', 7.99, 'pk'], ['Bacon Middle 500g', 'Hellers', 9.99, 'pk'], ['Salmon Fillet', 'Regal', 39.99, 'kg'],
    ['Hoki Fillets 1kg', 'Sealord', 12.99, 'pk'], ['Chicken Thighs', 'Tegel', 11.99, 'kg'],
  ],
  Pantry: [
    ['Jasmine Rice', 'SunRice', 4.5, 'pk', [['1kg', 1], ['5kg', 4]]], ['Basmati Rice', 'Tilda', 5.99, 'pk', [['1kg', 1], ['5kg', 4]]],
    ['Spaghetti 500g', 'San Remo', 2.29, 'pk'], ['Penne 500g', 'Barilla', 2.79, 'pk'], ['Canned Tomatoes 400g', 'Wattie\'s', 1.6, 'ea'],
    ['Baked Beans 420g', 'Wattie\'s', 2.2, 'ea'], ['Tuna in Springwater 185g', 'Sealord', 2.99, 'ea'], ['Olive Oil 1L', 'Village Press', 14.99, 'ea'],
    ['Canola Oil 2L', 'Alfa One', 9.99, 'ea'], ['Plain Flour 1.5kg', 'Edmonds', 3.49, 'pk'], ['White Sugar 1.5kg', 'Chelsea', 3.79, 'pk'],
    ['Peanut Butter 375g', 'Pic\'s', 6.99, 'ea'], ['Marmite 250g', 'Sanitarium', 6.49, 'ea'], ['Honey 500g', 'Airborne', 11.99, 'ea'],
    ['Weet-Bix 1.2kg', 'Sanitarium', 7.49, 'pk'], ['Rolled Oats 1kg', 'Harraways', 4.29, 'pk'], ['Tomato Sauce 560g', 'Wattie\'s', 3.99, 'ea'],
    ['Soy Sauce 500ml', 'Kikkoman', 5.49, 'ea'], ['Instant Noodles 5pk', 'Maggi', 3.99, 'pk'], ['Red Lentils 500g', 'Pams', 3.29, 'pk'],
  ],
  Drinks: [
    ['Orange Juice', 'Charlie\'s', 3.99, 'ea', [['1L', 1], ['2L', 1.6]]], ['Apple Juice 1L', 'Just Juice', 3.49, 'ea'],
    ['Sparkling Water 1.25L', 'Pump', 2.4, 'ea'], ['Cola 1.5L', 'Coca-Cola', 3.99, 'ea'], ['Lemonade 1.5L', 'L&P', 3.79, 'ea'],
    ['Instant Coffee 180g', 'Greggs', 8.99, 'ea'], ['Ground Coffee 200g', 'Havana', 10.99, 'pk'], ['Black Tea 100 bags', 'Dilmah', 7.49, 'pk'],
    ['Green Tea 25 bags', 'Twinings', 4.99, 'pk'], ['Milo 750g', 'Nestle', 10.49, 'ea'], ['Energy Drink 250ml', 'V', 3.49, 'ea'],
  ],
  Snacks: [
    ['Potato Chips 150g', 'Bluebird', 3.49, 'pk'], ['Corn Chips 230g', 'Doritos', 4.49, 'pk'], ['Chocolate Block 250g', 'Whittaker\'s', 5.99, 'ea'],
    ['Chocolate Biscuits', 'Griffin\'s', 3.29, 'pk'], ['Crackers 250g', 'Arnott\'s', 3.19, 'pk'], ['Mixed Nuts 400g', 'Pams', 9.99, 'pk'],
    ['Muesli Bars 6pk', 'Nice & Natural', 4.49, 'pk'], ['Popcorn 3pk', 'Cobs', 4.99, 'pk'], ['Lollies 280g', 'Pascall', 3.99, 'pk'],
  ],
  Frozen: [
    ['Frozen Peas 1kg', 'Wattie\'s', 3.99, 'pk'], ['Mixed Vegetables 1kg', 'Wattie\'s', 4.49, 'pk'], ['Hash Browns 1kg', 'McCain', 5.99, 'pk'],
    ['Ice Cream 2L', 'Tip Top', 7.99, 'ea'], ['Frozen Pizza', 'McCain', 6.99, 'ea'], ['Fish Fingers 20pk', 'Sealord', 7.49, 'pk'],
    ['Frozen Berries 500g', 'Pams', 6.49, 'pk'], ['Dumplings 1kg', 'Mamas', 12.99, 'pk'],
  ],
  Household: [
    ['Dishwashing Liquid 500ml', 'Sunlight', 3.49, 'ea'], ['Laundry Powder 2kg', 'Persil', 17.99, 'pk'], ['Toilet Paper 12pk', 'Purex', 11.99, 'pk'],
    ['Paper Towels 2pk', 'Handee', 5.49, 'pk'], ['Rubbish Bags 20pk', 'Glad', 6.99, 'pk'], ['Spray Cleaner 500ml', 'Jif', 5.99, 'ea'],
    ['Aluminium Foil 20m', 'Glad', 4.99, 'ea'], ['Dishwasher Tablets 30pk', 'Finish', 14.99, 'pk'],
  ],
  'Personal Care': [
    ['Shampoo 400ml', 'Pantene', 8.99, 'ea'], ['Conditioner 400ml', 'Pantene', 8.99, 'ea'], ['Body Wash 1L', 'Palmolive', 9.49, 'ea'],
    ['Toothpaste 110g', 'Colgate', 3.99, 'ea'], ['Toothbrush 2pk', 'Colgate', 5.49, 'pk'], ['Deodorant 150ml', 'Rexona', 6.99, 'ea'],
    ['Hand Soap 250ml', 'Dettol', 4.49, 'ea'], ['Sunscreen SPF50 200ml', 'Banana Boat', 16.99, 'ea'],
  ],
};

// Flatten the pool into one list of { category, name, brand, price, unit }
const ALL_PRODUCTS = [];
for (const [category, items] of Object.entries(POOL)) {
  for (const [name, brand, price, unit, sizes] of items) {
    if (sizes) sizes.forEach(([label, mult]) => ALL_PRODUCTS.push({ category, name: `${name} ${label}`, brand, price: price * mult, unit }));
    else ALL_PRODUCTS.push({ category, name, brand, price, unit });
  }
}

// Seeded random numbers: the same shop always gets the same products and prices,
// so running the script again gives the same result (not new random data each time).
function seededRandom(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}
const round = (n) => Math.round(n * 100) / 100;

// Choose 100 products for one shop, with its own prices, stock and sales.
// exclude = words a shop must not sell (e.g. a halal shop: no pork or bacon)
function productsForShop(shopIndex, exclude = []) {
  const rand = seededRandom(shopIndex + 7);
  const allowed = ALL_PRODUCTS.filter((p) => !exclude.some((word) => p.name.includes(word)));
  // Shuffle the allowed products, then take the first 100
  const list = allowed.sort(() => rand() - 0.5).slice(0, PRODUCTS_PER_SHOP);
  return list.map((p) => {
    const price = round(p.price * (0.9 + rand() * 0.25)); // each shop prices a little differently
    const r = rand();
    // About 5% out of stock, 10% low stock, the rest in stock
    const stock = r < 0.05 ? 0 : r < 0.15 ? 1 + Math.floor(rand() * 4) : 10 + Math.floor(rand() * 90);
    // About 15% on sale at 10-25% off
    const salePrice = rand() < 0.15 ? round(price * (0.75 + rand() * 0.15)) : null;
    return { ...p, price, stock, salePrice };
  });
}

(async () => {
  if (process.env.DEMO_DATA !== 'true') {
    console.log('Demo data skipped (set DEMO_DATA=true to add it)');
    return;
  }
  try {
    await sequelize.sync();
    const passwordHash = await bcrypt.hash(process.env.DEMO_PASSWORD || 'Demo@12345', 10);
    const units = new Map((await Unit.findAll()).map((u) => [u.code, u.id]));

    // Find a user by email, or create it
    const user = (email, name, role, t) =>
      User.findOrCreate({ where: { email }, defaults: { name, role, passwordHash, emailVerified: true }, transaction: t }).then(([u]) => u);

    await user('buyer@demo.nz', 'Ben Buyer', 'buyer');

    let createdShops = 0;
    let addedProducts = 0;
    for (const [index, data] of SHOPS.entries()) {
      // One transaction per shop: if one shop fails, the shops before it are still saved
      await sequelize.transaction(async (t) => {
        const { owner: [email, ownerName], exclude, ...shopData } = data;
        const owner = await user(email, ownerName, 'owner', t);

        let shop = await Shop.findOne({ where: { slug: shopData.slug }, transaction: t });
        if (!shop) {
          shop = await Shop.create({ ...shopData, ownerId: owner.id, status: 'active', pickupEnabled: true, isOpen: true }, { transaction: t });
          createdShops += 1;
        }

        // Top up to 100 products, skipping names the shop already has
        const existing = await Product.findAll({ where: { shopId: shop.id }, attributes: ['name'], transaction: t });
        if (existing.length >= PRODUCTS_PER_SHOP) return;
        const have = new Set(existing.map((p) => p.name));
        const toAdd = productsForShop(index, exclude)
          .filter((p) => !have.has(p.name))
          .slice(0, PRODUCTS_PER_SHOP - existing.length);

        // Make the shop's categories (only the ones its products need)
        const categoryIds = new Map(
          (await Category.findAll({ where: { shopId: shop.id }, transaction: t })).map((c) => [c.name, c.id])
        );
        let sortOrder = categoryIds.size + 1;
        for (const name of Object.keys(POOL)) {
          if (!categoryIds.has(name) && toAdd.some((p) => p.category === name)) {
            const cat = await Category.create({ shopId: shop.id, name, sortOrder: sortOrder++ }, { transaction: t });
            categoryIds.set(name, cat.id);
          }
        }

        await Product.bulkCreate(
          toAdd.map((p) => ({
            shopId: shop.id,
            categoryId: categoryIds.get(p.category),
            unitId: units.get(p.unit) || null,
            name: p.name,
            brand: p.brand,
            price: p.price,
            salePrice: p.salePrice,
            stock: p.stock,
            lowStockLevel: 5,
            images: [],
          })),
          { transaction: t }
        );
        addedProducts += toAdd.length;
      });
    }
    console.log(`Demo data ready: ${createdShops} new shop(s), ${addedProducts} new product(s). ${SHOPS.length} demo shops in total.`);
  } catch (err) {
    console.error('Demo data failed:', err.message);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
})();
