// Page frame: header, side menu (by role), main area and footer.
// Week 10: owners and staff get a new-order alert (badge + short sound), checked every 30 seconds.
// Week 11: platform name and footer links come from the admin settings and static pages.
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ownerOrdersApi, pagesApi, settingsApi } from '../api';

// Side menu items for each role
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
    { to: '/admin/pages', label: 'Pages' },
    { to: '/admin/settings', label: 'Settings' },
    { to: '/admin/activity', label: 'Activity log' },
  ],
  owner: [
    { to: '/owner', label: 'Dashboard', end: true },
    { to: '/owner/orders', label: 'Orders', alert: true },
    { to: '/owner/products', label: 'Products' },
    { to: '/owner/categories', label: 'Categories' },
    { to: '/owner/catalogue', label: 'Shared catalogue' },
    { to: '/owner/bulk', label: 'Bulk upload' },
    { to: '/owner/reports', label: 'Reports' },
    { to: '/owner/shop', label: 'My shop' },
    { to: '/owner/staff', label: 'Staff' },
  ],
  staff: [
    { to: '/owner/orders', label: 'Orders', alert: true },
    { to: '/owner/products', label: 'Products' },
    { to: '/owner/categories', label: 'Categories' },
    { to: '/owner/catalogue', label: 'Shared catalogue' },
    { to: '/owner/bulk', label: 'Bulk upload' },
  ],
};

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

export default function Layout() {
  const { user, shop, logout } = useAuth();
  const navigate = useNavigate();
  const menu = user ? MENUS[user.role] : null;
  const [site, setSite] = useState({ platformName: 'ShopHub', contactEmail: '' });
  const [pages, setPages] = useState([]);
  const waiting = useNewOrderAlert(Boolean(user && ['owner', 'staff'].includes(user.role) && shop?.status === 'active'));

  useEffect(() => {
    settingsApi.public().then((d) => setSite(d.settings)).catch(() => {});
    pagesApi.publicList().then((d) => setPages(d.items)).catch(() => {});
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const linkLabel = (m) => (
    <>
      {m.label}
      {m.alert && waiting > 0 && <span className="ml-2 rounded-full bg-red-600 px-2 text-xs text-white">{waiting}</span>}
    </>
  );

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold text-brand-700">
            {site.logo && <img src={site.logo} alt="" className="h-8" />}
            {site.platformName}
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link to="/track" className="hidden text-gray-700 hover:text-brand-700 sm:inline">Track order</Link>
            {user ? (
              <>
                {user.role === 'buyer' && (
                  <>
                    <Link to="/account/orders" className="text-gray-700 hover:text-brand-700">My orders</Link>
                    <Link to="/account/addresses" className="hidden text-gray-700 hover:text-brand-700 sm:inline">My addresses</Link>
                  </>
                )}
                <Link to="/profile" className="text-gray-700 hover:text-brand-700">
                  {user.name} <span className="text-gray-400">({user.role})</span>
                </Link>
                <button onClick={handleLogout} className="text-gray-500 hover:text-red-600">Logout</button>
              </>
            ) : (
              <>
                <Link to="/login" className="text-gray-700 hover:text-brand-700">Login</Link>
                <Link to="/register" className="rounded-md bg-brand-600 px-3 py-1.5 text-white hover:bg-brand-700">Sign up</Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-6 px-4 py-6">
        {menu && (
          <aside className="hidden w-52 shrink-0 md:block">
            <ul className="space-y-1">
              {menu.map((m) => (
                <li key={m.to}>
                  <NavLink
                    to={m.to}
                    end={m.end}
                    className={({ isActive }) => `block rounded-md px-3 py-2 text-sm ${isActive ? 'bg-brand-50 font-medium text-brand-700' : 'text-gray-700 hover:bg-gray-100'}`}
                  >
                    {linkLabel(m)}
                  </NavLink>
                </li>
              ))}
            </ul>
          </aside>
        )}
        <main className="min-w-0 flex-1">
          {/* Mobile menu: simple row of links */}
          {menu && (
            <div className="mb-4 flex gap-2 overflow-x-auto md:hidden">
              {menu.map((m) => (
                <NavLink key={m.to} to={m.to} end={m.end} className="whitespace-nowrap rounded-full border bg-white px-3 py-1 text-sm">
                  {linkLabel(m)}
                </NavLink>
              ))}
            </div>
          )}
          <Outlet />
        </main>
      </div>

      <footer className="border-t bg-white py-4 text-center text-xs text-gray-500">
        <div className="mb-2 flex flex-wrap justify-center gap-4">
          {pages.map((p) => (
            <Link key={p.slug} to={`/page/${p.slug}`} className="hover:text-brand-700">{p.title}</Link>
          ))}
          <Link to="/track" className="hover:text-brand-700">Track an order</Link>
          {site.contactEmail && <a href={`mailto:${site.contactEmail}`} className="hover:text-brand-700">Contact us</a>}
        </div>
        © {new Date().getFullYear()} {site.platformName}
      </footer>
    </div>
  );
}
