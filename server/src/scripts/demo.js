// Demo data so a customer can try the platform straight away.
// Creates 10 approved shops, each with its own owner, categories and 100 products, plus one demo buyer.
//
// Run: npm run db:demo   (only runs when DEMO_DATA=true, so it is safe to keep in the start command)
// Safe to run again: a shop that already exists is not created twice, and a shop with fewer than
// 100 products is topped up. So adding this file to a live demo just adds what is missing.
// All demo accounts use the password in DEMO_PASSWORD (default Demo@12345).
const bcrypt = require('bcryptjs');
const { sequelize, User, Shop, Category, Product, Unit, Banner, HomeSection, BlogPost, Brand } = require('../models');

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


/* ===================== Home page demo content ===================== */
// Banners use colour themes + emoji, so they look good without uploading pictures
// (uploads on the free Render plan disappear when the service restarts).
const BANNERS = [
  { placement: 'hero', title: 'Super Sale Vegetables', subtitle: 'Fresh this week', text: 'Up to 30% off fresh fruit and vegetables from local shops', buttonText: 'Shop now', link: '/products?category=Fruit%20%26%20Vegetables', theme: 'green', emoji: '🥬🥕🍅' },
  { placement: 'hero', title: 'Bakery Fresh Daily', subtitle: 'Baked this morning', text: 'Sourdough, croissants and bagels from your neighbourhood bakery', buttonText: 'Shop bakery', link: '/products?category=Bakery', theme: 'orange', emoji: '🥖🥐🥯' },
  { placement: 'hero', title: 'Pick Up In Store', subtitle: 'No queues', text: 'Order online, choose a time and collect. Pay when you pick up.', buttonText: 'Find a shop', link: '/#shops', theme: 'dark', emoji: '🛍️🏪' },
  { placement: 'side', title: 'Bread Basket', buttonText: 'Shop it!', link: '/products?category=Bakery', theme: 'orange', emoji: '🍞' },
  { placement: 'side', title: 'Fruits', priceText: 'From $1.99', buttonText: 'Shop it!', link: '/products?category=Fruit%20%26%20Vegetables', theme: 'red', emoji: '🍓' },
  { placement: 'side', title: 'Sale 30% off', buttonText: 'Shop it!', link: '/products?onSale=true', theme: 'teal', emoji: '🧺' },
  { placement: 'wide', title: 'New arrivals in dairy', subtitle: 'Just in', text: 'Milk, cheese, yoghurt and free range eggs, restocked every morning.', buttonText: 'Read more', link: '/products?category=Dairy%20%26%20Eggs', theme: 'blue', emoji: '🥛🧀' },
  { placement: 'wide', title: 'Exclusive local brands', subtitle: 'Shop local', text: 'Discover NZ-made pantry favourites from small producers.', buttonText: 'Read more', link: '/products?category=Pantry', theme: 'purple', emoji: '🍯🫙' },
  { placement: 'big', title: 'ShopHub', subtitle: 'New arrivals', text: 'Every shop in your neighbourhood, open 24/7 online.', buttonText: 'Browse all products', link: '/products', theme: 'yellow', emoji: '🧺🥦🍎🧀' },
  { placement: 'offer', title: 'Fresh salad box', priceText: 'Price: $12.99', buttonText: 'Shop now', link: '/products?category=Fruit%20%26%20Vegetables', theme: 'green', emoji: '🥗' },
  { placement: 'offer', title: 'Coffee lovers pack', priceText: 'Price: $18.50', buttonText: 'Shop now', link: '/products?category=Drinks', theme: 'dark', emoji: '☕' },
  { placement: 'offer', title: 'Weekend BBQ', priceText: 'Price: $29.99', buttonText: 'Shop now', link: '/products?category=Meat%20%26%20Seafood', theme: 'red', emoji: '🍖' },
  { placement: 'offer', title: 'Family snacks', priceText: 'Price: $9.99', buttonText: 'Shop now', link: '/products?category=Snacks', theme: 'yellow', emoji: '🍿' },
];

const SECTIONS = [
  { type: 'tabs', title: 'Fruit & Veg', categoryName: 'Fruit & Vegetables', productLimit: 8 },
  { type: 'tabs', title: 'Dairy', categoryName: 'Dairy & Eggs', productLimit: 8 },
  { type: 'tabs', title: 'Personal Care', categoryName: 'Personal Care', productLimit: 8 },
  { type: 'row', title: 'Fruits & Vegetables', categoryName: 'Fruit & Vegetables', badgeText: 'Sale -30%', theme: 'green', emoji: '🍑', productLimit: 5 },
  { type: 'row', title: 'Pantry', categoryName: 'Pantry', badgeText: 'Sale -25%', theme: 'orange', emoji: '🫙', productLimit: 5 },
  { type: 'row', title: 'Breads', categoryName: 'Bakery', badgeText: 'Sale -20%', theme: 'dark', emoji: '🥐', productLimit: 5 },
];

const day = (n) => new Date(Date.now() - n * 86400000);
const BLOG = [
  { title: 'How to keep vegetables fresh for longer', emoji: '🥬', theme: 'green', author: 'ShopHub team', publishedAt: day(2),
    excerpt: 'Simple storage tips that stop food going to waste and save you money every week.',
    content: 'Most vegetables last longer in the fridge crisper drawer, but not all of them.\n\nKeep potatoes, onions, kumara and garlic somewhere cool, dark and dry, and keep onions away from potatoes. Wrap leafy greens in a damp paper towel inside a container. Store herbs like flowers: stems in a glass of water.\n\nBuying smaller amounts more often from a local shop near you is another easy way to waste less. With store pickup, you can grab what you need on the way home.' },
  { title: 'Five pantry staples every kitchen needs', emoji: '🫙', theme: 'orange', author: 'ShopHub team', publishedAt: day(6),
    excerpt: 'Rice, pasta, tinned tomatoes, lentils and a good oil: quick dinners start here.',
    content: 'A well-stocked pantry means dinner is never far away.\n\n1. Rice: jasmine or basmati goes with almost anything.\n2. Pasta: keep one long and one short shape.\n3. Tinned tomatoes: the base of sauces, soups and curries.\n4. Red lentils: cheap, quick and full of protein.\n5. A good oil: olive oil for flavour, canola for high heat.\n\nAdd soy sauce, honey and a few spices and you can cook a different meal every night.' },
  { title: 'Why shop local? Five reasons', emoji: '🏪', theme: 'red', author: 'ShopHub team', publishedAt: day(11),
    excerpt: 'Supporting the shops in your neighbourhood helps your community in more ways than you think.',
    content: 'Local shops know their customers by name, stock products for the area, and keep money in the community.\n\nThey also employ local people, support local growers and makers, and make neighbourhoods feel alive. Ordering online with store pickup gives you the convenience of online shopping with the benefits of buying local.' },
  { title: 'Quick weeknight dinners under $20', emoji: '🍝', theme: 'purple', author: 'Grace Lee', publishedAt: day(15),
    excerpt: 'Three easy meals for a family of four, made from everyday ingredients.',
    content: 'Tomato and lentil pasta: spaghetti, tinned tomatoes, red lentils, garlic and onion.\n\nChicken thigh stir-fry: chicken thighs, mixed frozen vegetables, soy sauce and rice.\n\nLoaded baked potatoes: Agria potatoes, cheese, sour cream and a simple salad.\n\nOrder the ingredients from one shop and pick them up on your way home.' },
  { title: 'Seasonal fruit guide for New Zealand', emoji: '🥝', theme: 'teal', author: 'Tom Wilson', publishedAt: day(21),
    excerpt: 'Kiwifruit, apples, citrus and berries: what is best when, and how to choose it.',
    content: 'Autumn brings apples and kiwifruit, winter is citrus season, and summer is the time for berries and stone fruit.\n\nChoose kiwifruit that gives a little when pressed, apples that are firm and heavy for their size, and oranges with smooth, bright skin.' },
  { title: 'Meet the shops: Dominion Road Asian Market', emoji: '🥟', theme: 'yellow', author: 'ShopHub team', publishedAt: day(28),
    excerpt: 'Dumplings, noodles and sauces: a family business that has served Balmoral for years.',
    content: 'Wei Zhang opened the market to bring the flavours of home to the neighbourhood.\n\nToday the shop stocks hundreds of products, from frozen dumplings to fresh greens, and now takes orders online for pickup and local delivery.' },
];

const BRANDS = ['Anchor', 'Whittaker\'s', 'Wattie\'s', 'Sanitarium', 'Zespri', 'Pic\'s'].map((name, i) => ({ name, sortOrder: i + 1 }));

// Owner promotions on two shop pages
const SHOP_BANNERS = {
  'kiwi-fresh-mart': { title: 'Weekend fruit sale', subtitle: 'This weekend only', text: 'Up to 25% off fresh fruit. Pick up in store, free.', theme: 'green', emoji: '🍎🍌', buttonText: 'Shop fruit' },
  'parnell-gourmet-pantry': { title: 'Gourmet gift boxes', subtitle: 'New', text: 'Cheese, honey and chocolate boxes, made to order.', theme: 'purple', emoji: '🎁', buttonText: 'See products' },
};

// Adds each kind of content only if that table is still empty, so the admin's own edits are never overwritten
async function seedContent() {
  if ((await Banner.count({ where: { shopId: null } })) === 0) {
    await Banner.bulkCreate(BANNERS.map((b, i) => ({ ...b, sortOrder: i + 1 })));
    console.log(`Added ${BANNERS.length} home page banners`);
  }
  if ((await HomeSection.count()) === 0) {
    await HomeSection.bulkCreate(SECTIONS.map((s, i) => ({ ...s, sortOrder: i + 1 })));
    console.log(`Added ${SECTIONS.length} home page sections`);
  }
  if ((await BlogPost.count()) === 0) {
    const { slugify } = require('../utils/helpers');
    await BlogPost.bulkCreate(BLOG.map((b) => ({ ...b, slug: slugify(b.title) })));
    console.log(`Added ${BLOG.length} blog posts`);
  }
  if ((await Brand.count()) === 0) {
    await Brand.bulkCreate(BRANDS);
    console.log(`Added ${BRANDS.length} brands`);
  }
  // Featured products: 4 per shop (on-sale items first), only for shops with none featured yet
  for (const shop of await Shop.findAll({ where: { slug: SHOPS.map((x) => x.slug) } })) {
    if ((await Product.count({ where: { shopId: shop.id, isFeatured: true } })) === 0) {
      const picks = await Product.findAll({ where: { shopId: shop.id, isActive: true }, order: [['salePrice', 'DESC'], ['stock', 'DESC']], limit: 4 });
      await Product.update({ isFeatured: true }, { where: { id: picks.map((p) => p.id) } });
    }
    const promo = SHOP_BANNERS[shop.slug];
    if (promo && (await Banner.count({ where: { shopId: shop.id } })) === 0) {
      await Banner.create({ ...promo, placement: 'shop', shopId: shop.id, link: `/shop/${shop.slug}` });
    }
  }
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
    await seedContent();
  } catch (err) {
    console.error('Demo data failed:', err.message);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
})();
