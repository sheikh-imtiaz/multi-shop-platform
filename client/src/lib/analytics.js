// Firebase (Google Analytics 4) for the website.
// - Turned on only when the server sends a Firebase config (Render environment variables)
//   AND the visitor clicked "Accept" on the cookie notice.
// - The Firebase code is loaded only then (dynamic import), so visitors who decline download nothing.
// - Never send personal details (names, emails, addresses) to analytics: only ids, amounts and names of products.
import { getSite } from './site';

const CONSENT_KEY = 'analyticsConsent'; // 'yes' | 'no'
let analytics = null; // Firebase Analytics instance once ready
let fb = null; // the firebase/analytics module
const queue = []; // events sent before Firebase finished loading

export const consent = {
  get: () => {
    try {
      return localStorage.getItem(CONSENT_KEY);
    } catch {
      return null;
    }
  },
  set: (value) => {
    try {
      localStorage.setItem(CONSENT_KEY, value);
    } catch {
      /* storage blocked: we simply ask again next time */
    }
    if (value === 'yes') initAnalytics();
  },
};

export async function initAnalytics() {
  if (analytics || consent.get() !== 'yes') return;
  const { integrations } = await getSite();
  const config = integrations?.firebase;
  if (!config) return; // Firebase not set up on the server

  const [{ initializeApp }, mod] = await Promise.all([import('firebase/app'), import('firebase/analytics')]);
  if (!(await mod.isSupported())) return; // some privacy browsers block analytics
  fb = mod;
  analytics = mod.getAnalytics(initializeApp(config));
  queue.splice(0).forEach(([name, params]) => fb.logEvent(analytics, name, params));
}

// track('add_to_cart', { ... }) — standard GA4 event names where they exist
export function track(name, params = {}) {
  if (consent.get() !== 'yes') return;
  if (!analytics) {
    if (queue.length < 50) queue.push([name, params]);
    return;
  }
  fb.logEvent(analytics, name, params);
}

export function trackPage(path) {
  track('page_view', { page_path: path, page_location: window.location.href, page_title: document.title });
}

// Link events to a logged-in user by their id and role only (no name or email)
export function identify(user) {
  if (!analytics || !fb) return;
  fb.setUserId(analytics, user ? String(user.id) : null);
  fb.setUserProperties(analytics, { user_role: user ? user.role : 'guest' });
}

// GA4 "items" format for e-commerce events
export const toItem = (p, quantity = 1) => ({
  item_id: String(p.productId || p.id),
  item_name: p.name,
  item_brand: p.brand || undefined,
  item_category: p.categoryName || undefined,
  affiliation: p.shop?.name || p.shopName || undefined,
  price: Number(p.finalPrice ?? p.unitPrice ?? p.price ?? 0),
  quantity,
});
