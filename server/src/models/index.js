// All database models (tables) and how they link to each other.
// Week 1: every table from the ER diagram is created now, even if its API comes later,
// so the database design is fixed early.
const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// A function (not a shared object): Sequelize changes each column definition it is given,
// so sharing one object made two money columns point at the same database column.
const money = () => ({ type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 });

// Fields that must never be sent to the browser
const SECRET_FIELDS = ['passwordHash', 'verifyTokenHash', 'resetTokenHash', 'resetExpires', 'refreshTokenHash'];

/* ---------- USERS ---------- */
const User = sequelize.define(
  'User',
  {
    name: { type: DataTypes.STRING(100), allowNull: false },
    email: { type: DataTypes.STRING(150), allowNull: false, unique: true, validate: { isEmail: true } },
    phone: DataTypes.STRING(30),
    address: DataTypes.STRING(255),
    passwordHash: { type: DataTypes.STRING, allowNull: false },
    // staff = a login that works for a shop owner
    role: { type: DataTypes.ENUM('admin', 'owner', 'staff', 'buyer'), allowNull: false, defaultValue: 'buyer' },
    status: { type: DataTypes.ENUM('active', 'inactive'), allowNull: false, defaultValue: 'active' },
    emailVerified: { type: DataTypes.BOOLEAN, defaultValue: false },
    verifyTokenHash: DataTypes.STRING,
    resetTokenHash: DataTypes.STRING,
    resetExpires: DataTypes.DATE,
    failedLogins: { type: DataTypes.INTEGER, defaultValue: 0 },
    lockUntil: DataTypes.DATE,
    refreshTokenHash: DataTypes.STRING,
    notifyEmail: { type: DataTypes.BOOLEAN, defaultValue: true }, // week 10: order emails on / off
  },
  {
    tableName: 'users',
    paranoid: true, // soft delete: sets deletedAt instead of removing the row
    // Normal queries never load password or token hashes
    defaultScope: { attributes: { exclude: SECRET_FIELDS } },
    // User.scope('withSecrets') loads everything (used only for login / token checks)
    scopes: { withSecrets: {} },
  }
);
// Extra safety: remove secret fields whenever a user is turned into JSON
User.prototype.toJSON = function toJSON() {
  const values = { ...this.get() };
  SECRET_FIELDS.forEach((f) => delete values[f]);
  return values;
};

/* ---------- SHOPS ---------- */
const Shop = sequelize.define(
  'Shop',
  {
    ownerId: { type: DataTypes.INTEGER, allowNull: false },
    name: { type: DataTypes.STRING(120), allowNull: false },
    slug: { type: DataTypes.STRING(120), allowNull: false, unique: true }, // used in the shop URL
    logo: DataTypes.STRING,
    banner: DataTypes.STRING,
    address: DataTypes.STRING(255),
    phone: DataTypes.STRING(30),
    // Example: { "mon": {"open":"08:00","close":"20:00"}, "sun": null }
    openingHours: { type: DataTypes.JSON },
    status: {
      type: DataTypes.ENUM('pending', 'active', 'rejected', 'suspended'),
      allowNull: false,
      defaultValue: 'pending',
    },
    rejectReason: DataTypes.STRING(255),
    isOpen: { type: DataTypes.BOOLEAN, defaultValue: true }, // owner can close temporarily
    pickupEnabled: { type: DataTypes.BOOLEAN, defaultValue: true }, // pickup is the default
    deliveryEnabled: { type: DataTypes.BOOLEAN, defaultValue: false }, // delivery is optional
    deliveryFee: money(),
    minOrder: money(),
    deliveryArea: DataTypes.STRING(255),
  },
  { tableName: 'shops', paranoid: true }
);

// Link table: which staff user works in which shop
const ShopStaff = sequelize.define(
  'ShopStaff',
  {
    shopId: { type: DataTypes.INTEGER, allowNull: false },
    userId: { type: DataTypes.INTEGER, allowNull: false, unique: true }, // a staff user works in one shop
  },
  { tableName: 'shop_staff' }
);

/* ---------- CATEGORIES ---------- */
// shopId = null  -> global category (admin, used by shared catalogue)
// shopId = 5     -> category that belongs to shop 5
const Category = sequelize.define(
  'Category',
  {
    shopId: { type: DataTypes.INTEGER, allowNull: true },
    parentId: { type: DataTypes.INTEGER, allowNull: true },
    name: { type: DataTypes.STRING(100), allowNull: false },
    image: DataTypes.STRING,
    sortOrder: { type: DataTypes.INTEGER, defaultValue: 0 },
    isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
  },
  { tableName: 'categories' }
);

/* ---------- UNITS (kg, pack, each ...) ---------- */
const Unit = sequelize.define(
  'Unit',
  {
    name: { type: DataTypes.STRING(50), allowNull: false },
    code: { type: DataTypes.STRING(20), allowNull: false, unique: true },
  },
  { tableName: 'units' }
);

/* ---------- SHARED CATALOGUE (admin) ---------- */
const CatalogueProduct = sequelize.define(
  'CatalogueProduct',
  {
    name: { type: DataTypes.STRING(150), allowNull: false },
    barcode: { type: DataTypes.STRING(50), unique: true },
    brand: DataTypes.STRING(100),
    unitId: DataTypes.INTEGER,
    categoryId: DataTypes.INTEGER,
    image: DataTypes.STRING,
    description: DataTypes.TEXT,
  },
  { tableName: 'catalogue_products', paranoid: true }
);

/* ---------- SHOP PRODUCTS (API in week 5) ---------- */
const Product = sequelize.define(
  'Product',
  {
    shopId: { type: DataTypes.INTEGER, allowNull: false },
    catalogueProductId: DataTypes.INTEGER, // set when copied from the shared catalogue
    categoryId: DataTypes.INTEGER,
    unitId: DataTypes.INTEGER,
    name: { type: DataTypes.STRING(150), allowNull: false },
    barcode: DataTypes.STRING(50),
    brand: DataTypes.STRING(100),
    description: DataTypes.TEXT,
    price: money(),
    salePrice: { type: DataTypes.DECIMAL(10, 2) },
    stock: { type: DataTypes.INTEGER, defaultValue: 0 },
    lowStockLevel: { type: DataTypes.INTEGER, defaultValue: 5 },
    images: { type: DataTypes.JSON }, // array of image paths
    isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
    isFeatured: { type: DataTypes.BOOLEAN, defaultValue: false }, // owner picks: shown first on the home page and shop page
  },
  {
    tableName: 'products',
    paranoid: true,
    indexes: [{ fields: ['shopId', 'isActive'] }, { fields: ['categoryId'] }, { fields: ['barcode'] }],
  }
);

/* ---------- CART (API in week 7) ---------- */
const Cart = sequelize.define(
  'Cart',
  {
    shopId: { type: DataTypes.INTEGER, allowNull: false },
    buyerId: DataTypes.INTEGER, // null for guest carts
    sessionId: DataTypes.STRING(64), // guest cart key
  },
  { tableName: 'carts' }
);

const CartItem = sequelize.define(
  'CartItem',
  {
    cartId: { type: DataTypes.INTEGER, allowNull: false },
    productId: { type: DataTypes.INTEGER, allowNull: false },
    quantity: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    priceAtAdd: money(), // used to warn the buyer if the price changes
  },
  { tableName: 'cart_items' }
);

/* ---------- ORDERS (API in weeks 8-9) ---------- */
const ORDER_STATUSES = ['placed', 'accepted', 'packed', 'ready', 'out_for_delivery', 'completed', 'rejected', 'cancelled'];

const Order = sequelize.define(
  'Order',
  {
    orderNumber: { type: DataTypes.STRING(30), allowNull: false, unique: true },
    shopId: { type: DataTypes.INTEGER, allowNull: false },
    buyerId: DataTypes.INTEGER,
    guestName: DataTypes.STRING(100),
    guestEmail: DataTypes.STRING(150),
    guestPhone: DataTypes.STRING(30),
    fulfilment: { type: DataTypes.ENUM('pickup', 'delivery'), allowNull: false, defaultValue: 'pickup' },
    pickupTime: DataTypes.DATE,
    deliveryAddress: DataTypes.STRING(255),
    notes: DataTypes.TEXT,
    subtotal: money(),
    deliveryFee: money(),
    total: money(),
    paymentMethod: { type: DataTypes.ENUM('pay_at_pickup', 'pay_on_delivery', 'online'), defaultValue: 'pay_at_pickup' },
    paymentStatus: { type: DataTypes.ENUM('unpaid', 'paid'), defaultValue: 'unpaid' },
    status: { type: DataTypes.ENUM(...ORDER_STATUSES), allowNull: false, defaultValue: 'placed' },
    // Completion code: 6 digits the buyer gives to the shop / delivery person.
    // Stored ENCRYPTED; only the buyer's own pages and emails show it. Completing needs it.
    completionCode: DataTypes.STRING(200),
    codeAttempts: { type: DataTypes.INTEGER, defaultValue: 0 }, // wrong tries in a row
    codeLockedUntil: DataTypes.DATE, // too many wrong tries -> locked for a while
    completedAt: DataTypes.DATE,
  },
  { tableName: 'orders', indexes: [{ fields: ['shopId', 'createdAt'] }, { fields: ['buyerId'] }, { fields: ['status'] }] }
);

const OrderItem = sequelize.define(
  'OrderItem',
  {
    orderId: { type: DataTypes.INTEGER, allowNull: false },
    productId: DataTypes.INTEGER,
    name: { type: DataTypes.STRING(150), allowNull: false }, // copy of the name at order time
    price: money(),
    quantity: { type: DataTypes.INTEGER, allowNull: false },
    lineTotal: money(),
  },
  { tableName: 'order_items' }
);

const OrderStatusHistory = sequelize.define(
  'OrderStatusHistory',
  {
    orderId: { type: DataTypes.INTEGER, allowNull: false },
    status: { type: DataTypes.ENUM(...ORDER_STATUSES), allowNull: false },
    note: DataTypes.STRING(255),
    changedBy: DataTypes.INTEGER,
  },
  { tableName: 'order_status_history' }
);

/* ---------- PLATFORM SETTINGS (key / value) ---------- */
const Setting = sequelize.define(
  'Setting',
  {
    key: { type: DataTypes.STRING(100), allowNull: false, unique: true },
    value: DataTypes.TEXT,
  },
  { tableName: 'settings' }
);

/* ---------- BUYER ADDRESSES (week 8) ---------- */
const Address = sequelize.define(
  'Address',
  {
    userId: { type: DataTypes.INTEGER, allowNull: false },
    label: DataTypes.STRING(50), // Home, Work ...
    line1: { type: DataTypes.STRING(150), allowNull: false },
    suburb: DataTypes.STRING(100),
    city: { type: DataTypes.STRING(100), allowNull: false },
    postcode: DataTypes.STRING(10),
    phone: DataTypes.STRING(30),
    isDefault: { type: DataTypes.BOOLEAN, defaultValue: false },
  },
  { tableName: 'addresses' }
);

/* ---------- BULK UPLOAD HISTORY (week 6) ---------- */
// One row per uploaded file. rows = parsed rows with their action and errors (used for preview + import).
const UploadBatch = sequelize.define(
  'UploadBatch',
  {
    target: { type: DataTypes.ENUM('catalogue', 'shop'), allowNull: false }, // where the rows go
    shopId: DataTypes.INTEGER, // null for catalogue uploads
    userId: { type: DataTypes.INTEGER, allowNull: false },
    fileName: DataTypes.STRING(200),
    mode: { type: DataTypes.ENUM('create', 'update'), defaultValue: 'create' }, // update = bulk price/stock change
    updateExisting: { type: DataTypes.BOOLEAN, defaultValue: false },
    status: { type: DataTypes.ENUM('preview', 'imported', 'cancelled'), defaultValue: 'preview' },
    totalRows: { type: DataTypes.INTEGER, defaultValue: 0 },
    validRows: { type: DataTypes.INTEGER, defaultValue: 0 },
    errorRows: { type: DataTypes.INTEGER, defaultValue: 0 },
    createdCount: { type: DataTypes.INTEGER, defaultValue: 0 },
    updatedCount: { type: DataTypes.INTEGER, defaultValue: 0 },
    skippedCount: { type: DataTypes.INTEGER, defaultValue: 0 },
    rows: { type: DataTypes.JSON },
  },
  { tableName: 'upload_batches' }
);

/* ---------- STATIC PAGES: About, Terms, Privacy (week 11) ---------- */
const Page = sequelize.define(
  'Page',
  {
    slug: { type: DataTypes.STRING(100), allowNull: false, unique: true },
    title: { type: DataTypes.STRING(150), allowNull: false },
    content: DataTypes.TEXT, // plain text with line breaks (shown as text, never as HTML)
    isPublished: { type: DataTypes.BOOLEAN, defaultValue: true },
  },
  { tableName: 'pages' }
);

/* ---------- ACTIVITY LOG: who did what, when (week 11) ---------- */
const ActivityLog = sequelize.define(
  'ActivityLog',
  {
    userId: DataTypes.INTEGER,
    role: DataTypes.STRING(20),
    shopId: DataTypes.INTEGER,
    action: { type: DataTypes.STRING(150), allowNull: false }, // e.g. "PATCH /api/admin/shops/:id/approve"
    entityId: DataTypes.STRING(50),
    ip: DataTypes.STRING(64),
  },
  { tableName: 'activity_logs', updatedAt: false, indexes: [{ fields: ['createdAt'] }, { fields: ['userId'] }] }
);

/* ---------- HOME PAGE CONTENT (managed by admin; shop banners by owners) ---------- */
// One table for every banner on the site. "placement" says where it shows:
//   hero = big slider, side = 3 small banners next to it, wide = 2 wide promos, big = large banner,
//   offer = small "Shop now" cards, shop = banner on one shop's page (made by that shop's owner)
const THEMES = ['red', 'dark', 'green', 'orange', 'blue', 'purple', 'yellow', 'teal'];
const Banner = sequelize.define(
  'Banner',
  {
    placement: { type: DataTypes.ENUM('hero', 'side', 'wide', 'big', 'offer', 'shop'), allowNull: false },
    shopId: DataTypes.INTEGER, // only for placement "shop"
    title: { type: DataTypes.STRING(120), allowNull: false },
    subtitle: DataTypes.STRING(120), // small text above the title
    text: DataTypes.STRING(255),
    buttonText: DataTypes.STRING(40),
    link: DataTypes.STRING(255), // where the banner goes, e.g. /products?category=Bakery
    image: DataTypes.STRING, // optional uploaded picture
    theme: { type: DataTypes.ENUM(...THEMES), defaultValue: 'red' }, // background colour when there is no picture
    emoji: DataTypes.STRING(16), // big picture made from emoji (works without uploads)
    priceText: DataTypes.STRING(40), // e.g. "From $4.99"
    sortOrder: { type: DataTypes.INTEGER, defaultValue: 0 },
    isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
    startsAt: DataTypes.DATE, // optional: show only from / until these dates
    endsAt: DataTypes.DATE,
  },
  { tableName: 'banners', indexes: [{ fields: ['placement', 'isActive'] }, { fields: ['shopId'] }] }
);

// Product groups on the home page, filled automatically with products from a category (by name, across all shops)
//   tabs = the tabbed product block, row = a row with a sale tile on the left
const HomeSection = sequelize.define(
  'HomeSection',
  {
    type: { type: DataTypes.ENUM('tabs', 'row'), allowNull: false },
    title: { type: DataTypes.STRING(80), allowNull: false },
    categoryName: { type: DataTypes.STRING(100), allowNull: false },
    badgeText: DataTypes.STRING(40), // row tile, e.g. "Sale -30%"
    theme: { type: DataTypes.ENUM(...THEMES), defaultValue: 'red' },
    emoji: DataTypes.STRING(16),
    productLimit: { type: DataTypes.INTEGER, defaultValue: 5 },
    sortOrder: { type: DataTypes.INTEGER, defaultValue: 0 },
    isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
  },
  { tableName: 'home_sections' }
);

const BlogPost = sequelize.define(
  'BlogPost',
  {
    title: { type: DataTypes.STRING(150), allowNull: false },
    slug: { type: DataTypes.STRING(160), allowNull: false, unique: true },
    excerpt: DataTypes.STRING(300),
    content: DataTypes.TEXT, // plain text (shown as text, never as HTML)
    image: DataTypes.STRING,
    emoji: DataTypes.STRING(16),
    theme: { type: DataTypes.ENUM(...THEMES), defaultValue: 'green' },
    author: DataTypes.STRING(80),
    isPublished: { type: DataTypes.BOOLEAN, defaultValue: true },
    publishedAt: DataTypes.DATE,
  },
  { tableName: 'blog_posts' }
);

const Brand = sequelize.define(
  'Brand',
  {
    name: { type: DataTypes.STRING(80), allowNull: false },
    logo: DataTypes.STRING, // optional; without a logo the name is shown as a word mark
    link: DataTypes.STRING(255),
    sortOrder: { type: DataTypes.INTEGER, defaultValue: 0 },
    isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
  },
  { tableName: 'brands' }
);

const Subscriber = sequelize.define(
  'Subscriber',
  { email: { type: DataTypes.STRING(150), allowNull: false, unique: true } },
  { tableName: 'subscribers', updatedAt: false }
);

/* ---------- IN-APP NOTIFICATIONS (bell icon) ---------- */
const Notification = sequelize.define(
  'Notification',
  {
    userId: { type: DataTypes.INTEGER, allowNull: false },
    type: { type: DataTypes.STRING(40), allowNull: false }, // order_new, order_status, shop_approved ...
    title: { type: DataTypes.STRING(150), allowNull: false },
    body: DataTypes.STRING(500),
    link: DataTypes.STRING(255), // page to open when clicked, e.g. /owner/orders/12
    readAt: DataTypes.DATE,
  },
  { tableName: 'notifications', updatedAt: false, indexes: [{ fields: ['userId', 'readAt'] }] }
);

/* ---------- RELATIONSHIPS ---------- */
User.hasMany(Notification, { foreignKey: 'userId', as: 'notifications' });
Banner.belongsTo(Shop, { foreignKey: 'shopId', as: 'shop' });
ActivityLog.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasMany(Address, { foreignKey: 'userId', as: 'addresses' });
UploadBatch.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasOne(Shop, { foreignKey: 'ownerId', as: 'ownedShop' });
Shop.belongsTo(User, { foreignKey: 'ownerId', as: 'owner' });

Shop.hasMany(ShopStaff, { foreignKey: 'shopId', as: 'staffLinks' });
ShopStaff.belongsTo(Shop, { foreignKey: 'shopId', as: 'shop' });
ShopStaff.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasOne(ShopStaff, { foreignKey: 'userId', as: 'staffLink' });

Category.belongsTo(Category, { foreignKey: 'parentId', as: 'parent' });
Category.hasMany(Category, { foreignKey: 'parentId', as: 'children' });
Shop.hasMany(Category, { foreignKey: 'shopId', as: 'categories' });
Category.belongsTo(Shop, { foreignKey: 'shopId', as: 'shop' });

CatalogueProduct.belongsTo(Category, { foreignKey: 'categoryId', as: 'category' });
CatalogueProduct.belongsTo(Unit, { foreignKey: 'unitId', as: 'unit' });

Shop.hasMany(Product, { foreignKey: 'shopId', as: 'products' });
Product.belongsTo(Shop, { foreignKey: 'shopId', as: 'shop' });
Product.belongsTo(Category, { foreignKey: 'categoryId', as: 'category' });
Product.belongsTo(Unit, { foreignKey: 'unitId', as: 'unit' });
Product.belongsTo(CatalogueProduct, { foreignKey: 'catalogueProductId', as: 'catalogueProduct' });

Cart.hasMany(CartItem, { foreignKey: 'cartId', as: 'items', onDelete: 'CASCADE' });
CartItem.belongsTo(Product, { foreignKey: 'productId', as: 'product' });

Order.hasMany(OrderItem, { foreignKey: 'orderId', as: 'items', onDelete: 'CASCADE' });
Order.hasMany(OrderStatusHistory, { foreignKey: 'orderId', as: 'history', onDelete: 'CASCADE' });
Order.belongsTo(Shop, { foreignKey: 'shopId', as: 'shop' });
Order.belongsTo(User, { foreignKey: 'buyerId', as: 'buyer' });
User.hasMany(Order, { foreignKey: 'buyerId', as: 'orders' });

module.exports = {
  sequelize,
  User,
  Shop,
  ShopStaff,
  Category,
  Unit,
  CatalogueProduct,
  Product,
  Cart,
  CartItem,
  Order,
  OrderItem,
  OrderStatusHistory,
  Setting,
  Address,
  UploadBatch,
  Page,
  ActivityLog,
  Banner,
  HomeSection,
  BlogPost,
  Brand,
  Subscriber,
  Notification,
  THEMES,
  ORDER_STATUSES,
};
