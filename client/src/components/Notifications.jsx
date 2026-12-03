// Bell in the header for every logged-in user + the full "Notifications" page.
// The bell checks the unread count every 30 seconds (cheap call) and loads the list only when opened.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { notificationsApi } from '../api';
import { Icon } from './icons';
import { Button, Pagination } from './ui';

const ago = (d) => {
  const s = Math.floor((Date.now() - new Date(d)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(d).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short' });
};

function Row({ n, onOpen }) {
  return (
    <button onClick={() => onOpen(n)} className={`block w-full border-b px-4 py-3 text-left text-sm hover:bg-gray-50 ${n.readAt ? '' : 'bg-brand-50/60'}`}>
      <span className="flex items-start gap-2">
        {!n.readAt && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" aria-label="unread" />}
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-gray-900">{n.title}</span>
          {n.body && <span className="block text-gray-600">{n.body}</span>}
          <span className="block text-xs text-gray-400">{ago(n.createdAt)}</span>
        </span>
      </span>
    </button>
  );
}

// Mark as read, then go to the link (order page, shop page ...)
function useOpen(after) {
  const navigate = useNavigate();
  return async (n) => {
    if (!n.readAt) await notificationsApi.read(n.id).catch(() => {});
    after?.();
    if (n.link) navigate(n.link);
  };
}

export function NotificationBell() {
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const box = useRef(null);

  const refreshCount = () => notificationsApi.unread().then((d) => setUnread(d.unread)).catch(() => {});
  useEffect(() => {
    refreshCount();
    const id = setInterval(refreshCount, 30000);
    return () => clearInterval(id);
  }, []);

  // Close the dropdown when clicking outside it
  useEffect(() => {
    const close = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const toggle = async () => {
    if (!open) notificationsApi.list({ limit: 8 }).then((d) => setItems(d.items)).catch(() => {});
    setOpen(!open);
  };
  const openOne = useOpen(() => {
    setOpen(false);
    refreshCount();
  });
  const readAll = async () => {
    await notificationsApi.readAll();
    setItems((list) => list.map((n) => ({ ...n, readAt: n.readAt || new Date().toISOString() })));
    setUnread(0);
  };

  return (
    <div ref={box} className="relative">
      <button onClick={toggle} className="relative block" aria-label={`Notifications, ${unread} unread`}>
        <Icon name="bell" className="h-8 w-8" />
        {unread > 0 && (
          <span className="absolute -right-2 -top-1 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-brand-600 px-1 text-[11px]">{unread > 99 ? '99+' : unread}</span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-3 w-80 max-w-[90vw] border bg-white text-gray-800 shadow-xl">
          <div className="flex items-center justify-between border-b px-4 py-2">
            <span className="font-medium">Notifications</span>
            {unread > 0 && <button onClick={readAll} className="text-xs text-brand-600 hover:underline">Mark all read</button>}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {items.length ? items.map((n) => <Row key={n.id} n={n} onOpen={openOne} />) : <p className="px-4 py-6 text-center text-sm text-gray-500">No notifications yet</p>}
          </div>
          <Link to="/notifications" onClick={() => setOpen(false)} className="block border-t py-2 text-center text-sm text-brand-600 hover:bg-gray-50">See all</Link>
        </div>
      )}
    </div>
  );
}

export function NotificationsPage() {
  const [data, setData] = useState({ items: [], pagination: null, unread: 0 });
  const [page, setPage] = useState(1);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const load = () => notificationsApi.list({ page, limit: 20, unread: onlyUnread || undefined }).then(setData).catch(() => {});
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, onlyUnread]);
  const openOne = useOpen(load);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-medium">Notifications</h1>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={onlyUnread} onChange={(e) => { setPage(1); setOnlyUnread(e.target.checked); }} /> Unread only
          </label>
          <Button variant="secondary" onClick={() => notificationsApi.readAll().then(load)}>Mark all read</Button>
          <Button variant="secondary" onClick={() => notificationsApi.clearOld().then(load)}>Delete read (older than 30 days)</Button>
        </div>
      </div>
      <div className="border bg-white">
        {data.items.length ? data.items.map((n) => <Row key={n.id} n={n} onOpen={openOne} />) : <p className="p-8 text-center text-gray-500">Nothing here</p>}
      </div>
      <Pagination pagination={data.pagination} onPage={setPage} />
    </div>
  );
}
