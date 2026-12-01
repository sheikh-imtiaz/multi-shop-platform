// One Axios instance for the whole app.
// It adds the access token to every request and refreshes it automatically when it expires.
import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || '/api';

// Server address for images (e.g. "/uploads/images/a.jpg" -> full URL in production)
export const assetUrl = (path) => {
  if (!path) return '';
  if (path.startsWith('http')) return path;
  const base = API_URL.startsWith('http') ? API_URL.replace(/\/api\/?$/, '') : '';
  return `${base}${path}`;
};

// Tokens are kept in localStorage so the user stays logged in after a refresh
export const tokenStore = {
  get access() {
    return localStorage.getItem('accessToken');
  },
  get refresh() {
    return localStorage.getItem('refreshToken');
  },
  save({ accessToken, refreshToken }) {
    if (accessToken) localStorage.setItem('accessToken', accessToken);
    if (refreshToken) localStorage.setItem('refreshToken', refreshToken);
  },
  clear() {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
  },
};

const api = axios.create({ baseURL: API_URL });

// Guest cart id (week 7): a random id saved in the browser, sent as "X-Cart-Session".
// The server uses it to find a guest's cart. After login the cart is merged into the account.
export function cartSessionId() {
  let id = localStorage.getItem('cartSession');
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9-]/g, '');
    localStorage.setItem('cartSession', id);
  }
  return id;
}

// 1. Before each request: attach "Authorization: Bearer <token>" and the cart session id
api.interceptors.request.use((config) => {
  if (tokenStore.access) config.headers.Authorization = `Bearer ${tokenStore.access}`;
  config.headers['X-Cart-Session'] = cartSessionId();
  return config;
});

// Download a file from a protected URL (template, export, error report) and save it
export async function downloadFile(url, params, fallbackName = 'download') {
  const res = await api.get(url, { params, responseType: 'blob' });
  const disposition = res.headers['content-disposition'] || '';
  const name = (disposition.match(/filename="?([^"]+)"?/) || [])[1] || fallbackName;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(res.data);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

// 2. After each response: if we get 401, try ONE refresh, then repeat the original request
let refreshing = null; // shared promise so 5 failed requests cause only 1 refresh call

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const isAuthCall = original?.url?.includes('/auth/');
    if (error.response?.status === 401 && !original._retry && !isAuthCall && tokenStore.refresh) {
      original._retry = true;
      try {
        refreshing =
          refreshing ||
          axios.post(`${API_URL}/auth/refresh`, { refreshToken: tokenStore.refresh }).finally(() => {
            refreshing = null;
          });
        const { data } = await refreshing;
        tokenStore.save(data.data);
        original.headers.Authorization = `Bearer ${data.data.accessToken}`;
        return api(original);
      } catch (refreshError) {
        // Refresh failed: log out and send to login page
        tokenStore.clear();
        window.location.href = '/login';
        return Promise.reject(refreshError);
      }
    }
    return Promise.reject(error);
  }
);

// Turn any API error into a simple message for toasts
export function errorMessage(err) {
  const body = err?.response?.data;
  if (body?.details?.length) return `${body.message}: ${body.details.map((d) => d.message).join(', ')}`;
  return body?.message || err?.message || 'Something went wrong';
}

export default api;
