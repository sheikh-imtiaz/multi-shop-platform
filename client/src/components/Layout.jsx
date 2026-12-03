// Page frame in the shop theme:
//   top bar (small, dark) -> main header (dark: logo, support, search, account, cart)
//   -> white menu bar (uppercase links) -> page -> features strip -> dark footer -> copyright bar
// Dashboard pages (/admin, /owner, /account, /profile) also get the side menu for that role.
// Week 10: owners and staff get a new-order alert (badge + short sound), checked every 30 seconds.
// Week 11: platform name, contact details and footer links come from admin settings and static pages.
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { homeApi, ownerOrdersApi, pagesApi } from '../api';
import { getSite } from '../lib/site';
import { identify, trackPage } from '../lib/analytics';
import { NotificationBell } from './Notifications';
import CookieNotice from './CookieNotice';
import { errorMessage } from '../api/client';
import { useToast } from './Toast';
import { Icon } from './icons';

// Side menu items for each role (dashboard pages only)
const MENUS = {
  admin: [
    { to: '/admin', label: 'Dashboard', end: true },
    { to: '/admin/shops', label: 'Shops' },
    { to: '/admin/orders', label: 'Orders' },
    { to: '/admin/users', label: 'Users' },
    { to: '/admin/categories', label: 'Categories' },
    { to: '/admin/catalogue', label: 'Shared catalogue' },
    { to: '/admin/bulk', label: 'Bulk upload' },
    { to: '/admin/units', label: 'Units' },
    { to: '/admin/reports', label: 'Reports' },
    { to: '/admin/homepage', label: 'Homepage' },
    { to: '/admin/pages', label: 'Pages' },
    { to: '/admin/settings', label: 'Settings' },
    { to: '/admin/activity', label: 'Activity log' },
    { to: '/notifications', label: 'Notifications' },
  ],
  owner: [
    { to: '/owner', label: 'Dashboard', end: true },
    { to: '/owner/orders', label: 'Orders', alert: true },
    { to: '/owner/products', label: 'Products' },
    { to: '/owner/categories', label: 'Categories' },
    { to: '/owner/catalogue', label: 'Shared catalogue' },
    { to: '/owner/bulk', label: 'Bulk upload' },
    { to: '/owner/reports', label: 'Reports' },
    { to: '/owner/promotions', label: 'Promotions' },
    { to: '/owner/shop', label: 'My shop' },
    { to: '/owner/staff', label: 'Staff' },
    { to: '/notifications', label: 'Notifications' },
  ],
  staff: [
    { to: '/owner/orders', label: 'Orders', alert: true },
    { to: '/owner/products', label: 'Products' },
    { to: '/owner/categories', label: 'Categories' },
    { to: '/owner/catalogue', label: 'Shared catalogue' },
    { to: '/owner/bulk', label: 'Bulk upload' },
    { to: '/notifications', label: 'Notifications' },
  ],
  buyer: [
    { to: '/account/orders', label: 'My orders' },
    { to: '/account/addresses', label: 'My addresses' },
    { to: '/notifications', label: 'Notifications' },
    { to: '/profile', label: 'Profile' },
  ],
};
const DASHBOARD_HOME = { admin: '/admin', owner: '/owner', staff: '/owner/orders', buyer: '/account/orders' };

// Logo text in two colours: "ShopHub" -> "Shop" (white) + "Hub" (red)
export function Logo({ name = 'ShopHub', className = '' }) {
  const capitals = [...name].map((c, i) => (i > 0 && c >= 'A' && c <= 'Z' ? i : -1)).filter((i) => i > 0);
  const cut = capitals.length ? capitals[capitals.length - 1] : Math.max(1, name.length - 3);
  return (
    <span className={`text-3xl font-bold tracking-tight ${className}`}>
      <span className="text-white">{name.slice(0, cut)}</span>
      <span className="text-brand-600">{name.slice(cut)}</span>
      <span className="text-brand-600">.</span>
    </span>
  );
}

// Short "ding" made in the browser (no sound file needed)
function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    /* some browsers block sound until the user clicks the page; the badge still shows */
  }
}

// Polls for new orders while an owner / staff member with an active shop is logged in
function useNewOrderAlert(enabled) {
  const [waiting, setWaiting] = useState(0);
  const since = useRef(new Date().toISOString());

  useEffect(() => {
    if (!enabled) return undefined;
    let stopped = false;
    const check = async () => {
      try {
        const d = await ownerOrdersApi.alerts(since.current);
        if (stopped) return;
        since.current = d.now;
        setWaiting(d.waiting);
        if (d.newOrders > 0) {
          beep();
          const oldTitle = document.title;
          document.title = `(${d.newOrders}) New order!`;
          setTimeout(() => {
            document.title = oldTitle;
          }, 10000);
        }
      } catch {
        /* ignore network blips; try again next time */
      }
    };
    check();
    const id = setInterval(check, 30000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [enabled]);
  return waiting;
}

function TopBar({ site }) {
  return (
    <div className="border-b border-white/10 bg-ink-900 text-xs text-gray-300">
      <div className="container-x flex h-9 items-center justify-between gap-4">
        <span className="hidden italic text-sky-400 sm:inline">{site.contactEmail}</span>
        <span className="truncate text-white">Free store pickup at every shop · Order online, collect when it suits you</span>
        <Link to="/track" className="whitespace-nowrap hover:text-white">Track order ⌄</Link>
      </div>
    </div>
  );
}

function MainHeader({ site, user, onLogout }) {
  const navigate = useNavigate();
  const { slug, cart } = useCart();
  const [q, setQ] = useState('');

  // The header search finds shops (the shop page has its own product search)
  const search = (e) => {
    e.preventDefault();
    navigate(q.trim() ? `/?q=${encodeURIComponent(q.trim())}#shops` : '/#shops');
  };

  return (
    <div className="bg-ink-900 text-white">
      <div className="container-x flex flex-wrap items-center gap-x-8 gap-y-3 py-5">
        <Link to="/" aria-label="Home"><Logo name={site.platformName} /></Link>

        {site.contactPhone && (
          <div className="hidden items-center gap-2 lg:flex">
            <Icon name="headset" className="h-8 w-8 text-white" />
            <div className="leading-tight">
              <p className="text-xs text-gray-300">Customer Support</p>
              <a href={`tel:${site.contactPhone}`} className="text-lg text-brand-500">{site.contactPhone}</a>
            </div>
          </div>
        )}

        <form onSubmit={search} className="order-last flex w-full md:order-none md:w-auto md:flex-1">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search shops here..."
            className="min-w-0 flex-1 border-2 border-white bg-white px-4 py-2.5 text-sm text-gray-800 outline-none"
          />
          <button className="bg-brand-600 px-6 text-sm font-medium hover:bg-brand-700 md:px-8">Search</button>
        </form>

        <div className="ml-auto flex items-center gap-6">
          <div className="flex items-center gap-2">
            <Icon name="user" className="h-8 w-8" />
            <div className="text-sm leading-tight">
              {user ? (
                <>
                  <Link to={DASHBOARD_HOME[user.role] || '/profile'} className="block max-w-[9rem] truncate hover:text-brand-500">{user.name}</Link>
                  <button onClick={onLogout} className="text-brand-500 hover:underline">Logout</button>
                </>
              ) : (
                <>
                  <Link to="/register" className="block hover:text-brand-500">Register</Link>
                  <span className="text-gray-300">or </span>
                  <Link to="/login" className="text-brand-500 hover:underline">Sign in</Link>
                </>
              )}
            </div>
          </div>

          {/* Bell: order updates, new orders, shop approvals ... */}
          {user && <NotificationBell />}

          {/* Cart of the shop the buyer is looking at */}
          <Link to={slug ? `/shop/${slug}/cart` : '/#shops'} className="flex items-center gap-2">
            <span className="relative">
              <Icon name="bag" className="h-8 w-8" />
              <span className="absolute -right-2 -top-1 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-brand-600 px-1 text-[11px]">{cart.itemCount}</span>
            </span>
            <span className="text-sm leading-tight">
              My Cart
              <span className="block text-brand-500">${Number(cart.subtotal || 0).toFixed(2)}</span>
            </span>
          </Link>
        </div>
      </div>
    </div>
  );
}

function MenuBar({ user, pages }) {
  const link = ({ isActive }) => `whitespace-nowrap py-4 text-sm font-medium uppercase ${isActive ? 'text-brand-600' : 'text-gray-900 hover:text-brand-600'}`;
  return (
    <nav className="border-b border-gray-200 bg-white">
      <div className="container-x flex items-center gap-8 overflow-x-auto">
        <NavLink to="/" end className={link}>Home</NavLink>
        <NavLink to="/products" className={link}>Shop</NavLink>
        <a href="/#shops" className="whitespace-nowrap py-4 text-sm font-medium uppercase text-gray-900 hover:text-brand-600">All shops</a>
        <NavLink to="/products?onSale=true" className="whitespace-nowrap py-4 text-sm font-medium uppercase text-gray-900 hover:text-brand-600">Deals</NavLink>
        <NavLink to="/blog" className={link}>Blog</NavLink>
        <NavLink to="/track" className={link}>Track order</NavLink>
        {pages.slice(0, 1).map((p) => (
          <NavLink key={p.slug} to={`/page/${p.slug}`} className={link}>{p.title}</NavLink>
        ))}
        {user && DASHBOARD_HOME[user.role] && (
          <NavLink to={DASHBOARD_HOME[user.role]} className={link}>
            {user.role === 'buyer' ? 'My account' : 'Dashboard'}
          </NavLink>
        )}
        {!user && (
          <NavLink to="/register" className="ml-auto whitespace-nowrap py-4 text-sm uppercase text-gray-400 hover:text-brand-600">Sell with us ⌄</NavLink>
        )}
      </div>
    </nav>
  );
}

const FEATURES = [
  { icon: 'store', title: 'Free store pickup', text: 'Choose a pickup time that suits you' },
  { icon: 'truck', title: 'Local delivery', text: 'Many shops deliver to your door' },
  { icon: 'shield', title: 'Pay when you collect', text: 'Pay at pickup or on delivery' },
  { icon: 'headset', title: 'Friendly support', text: 'Shops reply by phone or email' },
];

// Newsletter sign-up bar (subscribers are listed in Admin > Homepage > Subscribers)
function Newsletter() {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await homeApi.subscribe(email);
      toast.success(res.message);
      setEmail('');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="bg-brand-600 text-white">
      <form onSubmit={submit} className="container-x flex flex-wrap items-center gap-4 py-6">
        <p className="text-xl">Sign up for deals from local shops</p>
        <div className="flex min-w-[16rem] flex-1 sm:max-w-md">
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email address" className="min-w-0 flex-1 px-4 py-2.5 text-sm text-gray-800 outline-none" />
          <button disabled={busy} className="bg-ink-900 px-6 text-sm font-medium uppercase hover:bg-black disabled:opacity-60">Sign up →</button>
        </div>
      </form>
    </div>
  );
}

function Footer({ site, pages }) {
  return (
    <footer className="mt-16 bg-ink-900 text-gray-300">
      <Newsletter />
      {/* Features strip */}
      <div className="border-b border-white/10">
        <div className="container-x grid gap-6 py-8 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <div key={f.title} className="flex items-center gap-3">
              <Icon name={f.icon} className="h-9 w-9 shrink-0 text-white" />
              <div>
                <p className="text-sm font-medium uppercase text-white">{f.title}</p>
                <p className="text-xs">{f.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="container-x grid gap-10 py-12 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Logo name={site.platformName} />
          {site.contactPhone && (
            <p className="mt-5 flex items-center gap-2 text-xl text-white">
              <Icon name="headset" className="h-8 w-8 text-brand-600" /> {site.contactPhone}
            </p>
          )}
          <p className="mt-4 leading-relaxed text-white">Local shops in one place. Order online and pick up in store, or get it delivered.</p>
        </div>
        <div>
          <p className="mb-4 font-medium uppercase text-white">Shop</p>
          <ul className="space-y-2.5">
            <li><Link to="/" className="hover:text-white">Home</Link></li>
            <li><Link to="/products" className="hover:text-white">All products</Link></li>
            <li><a href="/#shops" className="hover:text-white">All shops</a></li>
            <li><Link to="/products?onSale=true" className="hover:text-white">Deals</Link></li>
            <li><Link to="/blog" className="hover:text-white">Blog</Link></li>
            <li><Link to="/track" className="hover:text-white">Track an order</Link></li>
            <li><Link to="/register" className="hover:text-white">Open your shop</Link></li>
          </ul>
        </div>
        <div>
          <p className="mb-4 font-medium uppercase text-white">Information</p>
          <ul className="space-y-2.5">
            {pages.map((p) => (
              <li key={p.slug}><Link to={`/page/${p.slug}`} className="hover:text-white">{p.title}</Link></li>
            ))}
            <li><Link to="/login" className="hover:text-white">Sign in</Link></li>
          </ul>
        </div>
        <div>
          <p className="mb-4 font-medium uppercase text-white">Get in touch</p>
          <ul className="space-y-2.5">
            {site.contactPhone && <li>Phone: <a href={`tel:${site.contactPhone}`} className="hover:text-white">{site.contactPhone}</a></li>}
            {site.contactEmail && <li>Email: <a href={`mailto:${site.contactEmail}`} className="hover:text-white">{site.contactEmail}</a></li>}
          </ul>
          <p className="mb-2 mt-6 font-medium uppercase text-white">Opening time</p>
          <p>Each shop sets its own hours. See them on the shop page.</p>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="container-x py-5 text-sm">
          Copyright © {new Date().getFullYear()} <span className="text-brand-500">{site.platformName}</span>. All rights reserved.
        </div>
      </div>
    </footer>
  );
}

export default function Layout() {
  const { user, shop, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [site, setSite] = useState({ platformName: 'ShopHub', contactEmail: '', contactPhone: '' });
  const [pages, setPages] = useState([]);
  const waiting = useNewOrderAlert(Boolean(user && ['owner', 'staff'].includes(user.role) && shop?.status === 'active'));

  // Side menu only on dashboard pages; shop pages use the full width
  const isDashboard = ['/admin', '/owner', '/account', '/profile', '/notifications'].some((p) => pathname.startsWith(p));
  const menu = user && isDashboard ? MENUS[user.role] : null;

  useEffect(() => {
    getSite().then((d) => setSite((s) => ({ ...s, ...d.settings })));
    pagesApi.publicList().then((d) => setPages(d.items)).catch(() => {});
  }, []);

  // Analytics: one page_view per route change, and who is logged in (id + role only)
  useEffect(() => {
    trackPage(pathname);
  }, [pathname]);
  useEffect(() => {
    identify(user);
  }, [user]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const linkLabel = (m) => (
    <>
      {m.label}
      {m.alert && waiting > 0 && <span className="ml-2 rounded-full bg-brand-600 px-2 text-xs text-white">{waiting}</span>}
    </>
  );

  return (
    <div className="flex min-h-screen flex-col">
      <TopBar site={site} />
      <MainHeader site={site} user={user} onLogout={handleLogout} />
      <MenuBar user={user} pages={pages} />

      <div className="container-x flex flex-1 gap-8 py-8">
        {menu && (
          <aside className="hidden w-52 shrink-0 md:block">
            <p className="mb-3 border-b-2 border-brand-600 pb-2 text-sm font-medium uppercase">{user.role === 'buyer' ? 'My account' : 'Dashboard'}</p>
            <ul className="space-y-0.5">
              {menu.map((m) => (
                <li key={m.to}>
                  <NavLink
                    to={m.to}
                    end={m.end}
                    className={({ isActive }) => `block px-3 py-2 text-sm ${isActive ? 'bg-gray-100 font-medium text-brand-600' : 'text-gray-700 hover:text-brand-600'}`}
                  >
                    {linkLabel(m)}
                  </NavLink>
                </li>
              ))}
            </ul>
          </aside>
        )}
        <main className="min-w-0 flex-1">
          {/* Mobile: dashboard menu as a row of links */}
          {menu && (
            <div className="mb-4 flex gap-2 overflow-x-auto md:hidden">
              {menu.map((m) => (
                <NavLink key={m.to} to={m.to} end={m.end} className="whitespace-nowrap border bg-white px-3 py-1 text-sm">
                  {linkLabel(m)}
                </NavLink>
              ))}
            </div>
          )}
          <Outlet />
        </main>
      </div>

      <Footer site={site} pages={pages} />
      <CookieNotice />
    </div>
  );
}
