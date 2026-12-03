// All API calls in one place, grouped by module.
// Each function returns the "data" part of the server response.
import api from './client';

const get = (url, params) => api.get(url, { params }).then((r) => r.data.data);
const post = (url, body) => api.post(url, body).then((r) => r.data);
const put = (url, body) => api.put(url, body).then((r) => r.data);
const patch = (url, body) => api.patch(url, body).then((r) => r.data);
const del = (url) => api.delete(url).then((r) => r.data);

// Build multipart form data when a form has a file (logo, image ...)
export function toFormData(values) {
  const fd = new FormData();
  Object.entries(values).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    if (value instanceof File) fd.append(key, value);
    else if (typeof value === 'object') fd.append(key, JSON.stringify(value));
    else fd.append(key, value);
  });
  return fd;
}

export const authApi = {
  register: (body) => post('/auth/register', body),
  verifyEmail: (token) => post('/auth/verify-email', { token }),
  login: (body) => post('/auth/login', body),
  logout: () => post('/auth/logout'),
  forgotPassword: (email, captchaToken) => post('/auth/forgot-password', { email, captchaToken }),
  resetPassword: (token, password) => post('/auth/reset-password', { token, password }),
  changePassword: (body) => post('/auth/change-password', body),
};

export const profileApi = {
  me: () => get('/profile/me'),
  update: (body) => put('/profile/me', body),
  remove: () => del('/profile/me'),
};

export const usersApi = {
  list: (params) => get('/admin/users', params),
  view: (id) => get(`/admin/users/${id}`),
  create: (body) => post('/admin/users', body),
  update: (id, body) => put(`/admin/users/${id}`, body),
  setStatus: (id, status) => patch(`/admin/users/${id}/status`, { status }),
  remove: (id) => del(`/admin/users/${id}`),
};

export const adminShopsApi = {
  list: (params) => get('/admin/shops', params),
  view: (id) => get(`/admin/shops/${id}`),
  approve: (id) => patch(`/admin/shops/${id}/approve`),
  reject: (id, reason) => patch(`/admin/shops/${id}/reject`, { reason }),
  suspend: (id) => patch(`/admin/shops/${id}/suspend`),
  remove: (id) => del(`/admin/shops/${id}`),
};

export const publicShopsApi = {
  list: (params) => get('/shops', params),
  bySlug: (slug) => get(`/shops/${slug}`),
  checkSlug: (slug) => get('/shops/check-slug', { slug }),
};

export const myShopApi = {
  get: () => get('/owner/shop'),
  create: (values) => post('/owner/shop', toFormData(values)),
  update: (values) => put('/owner/shop', toFormData(values)),
  saveSettings: (body) => put('/owner/shop/settings', body),
  setOpen: (isOpen) => patch('/owner/shop/open', { isOpen }),
};

export const staffApi = {
  list: () => get('/owner/staff'),
  create: (body) => post('/owner/staff', body),
  update: (id, body) => put(`/owner/staff/${id}`, body),
  remove: (id) => del(`/owner/staff/${id}`),
};

// scope = 'admin' (global categories) or 'owner' (my shop's categories)
export const categoriesApi = (scope) => {
  const base = `/${scope}/categories`;
  return {
    list: (params) => get(base, params),
    view: (id) => get(`${base}/${id}`),
    create: (values) => post(base, toFormData(values)),
    update: (id, values) => put(`${base}/${id}`, toFormData(values)),
    setActive: (id, isActive) => patch(`${base}/${id}/status`, { isActive }),
    remove: (id) => del(`${base}/${id}`),
    reorder: (items) => put(`${base}/reorder`, { items }),
  };
};

export const unitsApi = {
  list: () => get('/units'),
  create: (body) => post('/admin/units', body),
  update: (id, body) => put(`/admin/units/${id}`, body),
  remove: (id) => del(`/admin/units/${id}`),
};

export const catalogueApi = {
  list: (params) => get('/catalogue', params),
  brands: () => get('/catalogue/brands'),
  view: (id) => get(`/catalogue/${id}`),
  create: (values) => post('/admin/catalogue', toFormData(values)),
  update: (id, values) => put(`/admin/catalogue/${id}`, toFormData(values)),
  remove: (id) => del(`/admin/catalogue/${id}`),
};

/* ===== Week 5: shop products ===== */
export const productsApi = {
  list: (params) => get('/owner/products', params),
  lowStockCount: () => get('/owner/products/low-stock-count'),
  catalogueIds: () => get('/owner/products/catalogue-ids'),
  view: (id) => get(`/owner/products/${id}`),
  // Images: "images" = new files (array), "keepImages" = existing image paths to keep
  create: (values) => post('/owner/products', productForm(values)),
  update: (id, values) => put(`/owner/products/${id}`, productForm(values)),
  setActive: (id, isActive) => patch(`/owner/products/${id}/status`, { isActive }),
  setStock: (id, body) => patch(`/owner/products/${id}/stock`, body),
  remove: (id) => del(`/owner/products/${id}`),
  addFromCatalogue: (body) => post('/owner/products/from-catalogue', body),
};

function productForm({ images = [], keepImages, ...rest }) {
  const fd = toFormData(rest);
  images.forEach((file) => fd.append('images', file));
  if (keepImages) fd.append('keepImages', JSON.stringify(keepImages));
  return fd;
}

/* ===== Week 6: bulk upload (scope 'admin' = catalogue, 'owner' = my shop) ===== */
export const bulkApi = (scope) => ({
  history: (params) => get(`/${scope}/bulk`, params),
  view: (id) => get(`/${scope}/bulk/${id}`),
  upload: ({ file, mode, updateExisting }) => post(`/${scope}/bulk/upload`, toFormData({ file, mode, updateExisting })),
  import: (id) => post(`/${scope}/bulk/${id}/import`),
  cancel: (id) => post(`/${scope}/bulk/${id}/cancel`),
  templateUrl: `/${scope}/bulk/template`,
  errorsUrl: (id) => `/${scope}/bulk/${id}/errors`,
  exportUrl: scope === 'admin' ? '/admin/catalogue-export' : '/owner/products/export',
});

/* ===== Week 7: storefront and cart ===== */
export const storefrontApi = {
  categories: (slug) => get(`/shops/${slug}/categories`),
  products: (slug, params) => get(`/shops/${slug}/products`, params),
  product: (slug, id) => get(`/shops/${slug}/products/${id}`),
  checkoutOptions: (slug) => get(`/shops/${slug}/checkout-options`),
  deals: (params) => get('/deals', params),
};

export const cartApi = {
  view: (slug) => get(`/cart/${slug}`),
  add: (slug, productId, quantity = 1) => post(`/cart/${slug}/items`, { productId, quantity }),
  update: (slug, itemId, quantity) => put(`/cart/${slug}/items/${itemId}`, { quantity }),
  remove: (slug, itemId) => del(`/cart/${slug}/items/${itemId}`),
  clear: (slug) => del(`/cart/${slug}`),
  merge: (sessionId) => post('/cart/merge', { sessionId }),
};

/* ===== Week 8: addresses and checkout ===== */
export const addressesApi = {
  list: () => get('/addresses'),
  create: (body) => post('/addresses', body),
  update: (id, body) => put(`/addresses/${id}`, body),
  remove: (id) => del(`/addresses/${id}`),
};

export const checkoutApi = {
  quote: (slug, body) => post(`/checkout/${slug}/quote`, body).then((r) => r.data),
  place: (slug, body) => post(`/checkout/${slug}/place`, body),
};

/* ===== Week 9: orders ===== */
export const ownerOrdersApi = {
  list: (params) => get('/owner/orders', params),
  alerts: (since) => get('/owner/orders/alerts', { since }),
  view: (id) => get(`/owner/orders/${id}`),
  // code = the buyer's 6-digit completion code (needed only for 'completed')
  setStatus: (id, status, note, code) => patch(`/owner/orders/${id}/status`, { status, note, code }),
  editItems: (id, items) => put(`/owner/orders/${id}/items`, { items }),
  setPaid: (id, paid) => patch(`/owner/orders/${id}/paid`, { paid }),
};

export const adminOrdersApi = {
  list: (params) => get('/admin/orders', params),
  view: (id) => get(`/admin/orders/${id}`),
};

export const myOrdersApi = {
  list: (params) => get('/orders/my', params),
  view: (orderNumber) => get(`/orders/my/${orderNumber}`),
  cancel: (orderNumber, reason) => post(`/orders/my/${orderNumber}/cancel`, { reason }),
  reorder: (orderNumber) => post(`/orders/my/${orderNumber}/reorder`),
};

/* ===== Week 10: tracking, dashboards, reports ===== */
export const trackApi = (orderNumber, email) => get('/track', { orderNumber, email });

export const reportsApi = {
  shopDashboard: () => get('/owner/dashboard'),
  shopSales: (params) => get('/owner/reports/sales', params),
  adminDashboard: () => get('/admin/dashboard'),
  platform: (params) => get('/admin/reports/shops', params),
};

/* ===== Week 11: settings, pages, activity log ===== */
export const settingsApi = {
  public: () => get('/settings/public'),
  all: () => get('/admin/settings'),
  save: (values) => put('/admin/settings', values),
};

export const pagesApi = {
  publicList: () => get('/pages'),
  publicView: (slug) => get(`/pages/${slug}`),
  list: () => get('/admin/pages'),
  create: (body) => post('/admin/pages', body),
  update: (id, body) => put(`/admin/pages/${id}`, body),
  remove: (id) => del(`/admin/pages/${id}`),
};

export const activityApi = {
  list: (params) => get('/admin/activity', params),
};

/* ===== Home page content, all products, blog, newsletter ===== */
export const homeApi = {
  get: () => get('/home'),
  products: (params) => get('/products', params),
  blogList: (params) => get('/blog', params),
  blogPost: (slug) => get(`/blog/${slug}`),
  subscribe: (email) => post('/newsletter', { email }),
  shopBanners: (slug) => get(`/shops/${slug}/banners`),
};

// Same list / create / update / delete calls for every content type
// base: '/admin/banners', '/admin/home-sections', '/admin/blog', '/admin/brands', '/owner/banners'
export const contentApi = (base) => ({
  list: (params) => get(base, params),
  create: (values) => post(base, toFormData(values)),
  update: (id, values) => put(`${base}/${id}`, toFormData(values)),
  remove: (id) => del(`${base}/${id}`),
});

export const subscribersApi = {
  list: () => get('/admin/subscribers'),
  remove: (id) => del(`/admin/subscribers/${id}`),
};

export const featureProduct = (id, isFeatured) => patch(`/owner/products/${id}/featured`, { isFeatured });

/* ===== Notifications (bell) ===== */
export const notificationsApi = {
  list: (params) => get('/notifications', params),
  unread: () => get('/notifications/unread-count'),
  read: (id) => patch(`/notifications/${id}/read`),
  readAll: () => post('/notifications/read-all'),
  clearOld: () => del('/notifications/old'),
};
