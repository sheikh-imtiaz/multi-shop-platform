// Week 9 - Order management for shop owners and staff (S11)
// List with status tabs, order detail with next-status buttons, edit items, mark as paid, print slip
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ownerOrdersApi } from '../../api';
import { errorMessage } from '../../api/client';
import { track } from '../../lib/analytics';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { Button, Input, Modal, Pagination, Table, Textarea } from '../../components/ui';
import { FulfilmentLine, ItemsTable, STATUS_LABELS, StatusBadge, Timeline, dateTime, money } from '../../components/orders';

const TABS = [
  { value: 'open', label: 'Open' },
  { value: 'placed', label: 'New' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'packed', label: 'Packed' },
  { value: 'ready', label: 'Ready' },
  { value: 'out_for_delivery', label: 'Out for delivery' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'rejected', label: 'Rejected' },
  { value: '', label: 'All' },
];
const OPEN = ['placed', 'accepted', 'packed', 'ready', 'out_for_delivery'];

export function OrdersList() {
  const toast = useToast();
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ status: 'open', q: '', from: '', to: '', page: 1 });
  const [data, setData] = useState({ items: [], pagination: null, counts: {} });
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    const t = setTimeout(() => {
      ownerOrdersApi
        .list(filters)
        .then(setData)
        .catch((err) => toast.error(errorMessage(err)))
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [filters, toast]);

  useEffect(() => load(), [load]);
  // Refresh the list every 30 seconds so new orders appear without reloading
  useEffect(() => {
    const id = setInterval(load, 30000);
    return () => clearInterval(id);
  }, [load]);

  const count = (tab) => {
    const c = data.counts || {};
    if (tab === 'open') return OPEN.reduce((s, k) => s + (c[k] || 0), 0);
    if (tab === '') return Object.values(c).reduce((s, v) => s + v, 0);
    return c[tab] || 0;
  };

  return (
    <div>
      <h1 className="page-title">Orders</h1>
      <div className="mb-4 flex gap-1 overflow-x-auto border-b">
        {TABS.map((t) => (
          <button
            key={t.value}
            onClick={() => setFilters({ ...filters, status: t.value, page: 1 })}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${filters.status === t.value ? 'border-brand-600 font-medium text-brand-700' : 'border-transparent text-gray-600'}`}
          >
            {t.label} <span className="text-xs text-gray-400">{count(t.value)}</span>
          </button>
        ))}
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Input placeholder="Order number or customer" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value, page: 1 })} />
        <Input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value, page: 1 })} />
        <Input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value, page: 1 })} />
      </div>
      <Table
        loading={loading}
        rows={data.items}
        empty="No orders here"
        columns={[
          { key: 'orderNumber', title: 'Order', render: (o) => <button className="font-medium text-brand-700" onClick={() => navigate(`/owner/orders/${o.id}`)}>{o.orderNumber}</button> },
          { key: 'createdAt', title: 'Placed', render: (o) => dateTime(o.createdAt) },
          { key: 'customerName', title: 'Customer' },
          { key: 'fulfilment', title: 'Type', render: (o) => (o.fulfilment === 'pickup' ? `Pickup ${dateTime(o.pickupTime)}` : 'Delivery') },
          { key: 'total', title: 'Total', render: (o) => money(o.total) },
          { key: 'paymentStatus', title: 'Paid', render: (o) => (o.paymentStatus === 'paid' ? '✓' : '') },
          { key: 'status', title: 'Status', render: (o) => <StatusBadge status={o.status} /> },
        ]}
      />
      <Pagination pagination={data.pagination} onPage={(page) => setFilters({ ...filters, page })} />
    </div>
  );
}

// Change item quantities (lower only) or remove items that are out of stock
function EditItemsModal({ order, onClose, onSaved }) {
  const toast = useToast();
  const [qty, setQty] = useState(() => Object.fromEntries(order.items.map((i) => [i.id, i.quantity])));
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const items = order.items.filter((i) => Number(qty[i.id]) !== i.quantity).map((i) => ({ id: i.id, quantity: Number(qty[i.id]) }));
    if (!items.length) return onClose();
    setSaving(true);
    try {
      const res = await ownerOrdersApi.editItems(order.id, items);
      toast.success(res.message);
      onSaved(res.data.order);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open title="Change items" onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={saving} onClick={save}>Save and tell the buyer</Button></>}>
      <p className="mb-3 text-sm text-gray-600">Lower a quantity or set it to 0 if an item is out of stock. Stock is returned and the total is updated.</p>
      <div className="space-y-2">
        {order.items.map((i) => (
          <div key={i.id} className="flex items-center justify-between gap-3 text-sm">
            <span className="flex-1">{i.name}</span>
            <span className="text-gray-500">ordered {i.quantity}</span>
            <input className="field w-20" type="number" min="0" max={i.quantity} value={qty[i.id]} onChange={(e) => setQty({ ...qty, [i.id]: Math.max(0, Math.min(i.quantity, Number(e.target.value))) })} />
            <Button variant="link" className="text-red-600" onClick={() => setQty({ ...qty, [i.id]: 0 })}>Out of stock</Button>
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function OrderDetail() {
  const { id } = useParams();
  const toast = useToast();
  const [order, setOrder] = useState(null);
  const [asking, setAsking] = useState(null); // status that needs a reason (reject / cancel)
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  // Completing an order needs the code the buyer shows at pickup / delivery
  const [codeOpen, setCodeOpen] = useState(false);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');

  const load = useCallback(() => {
    ownerOrdersApi.view(id).then((d) => setOrder(d.order)).catch((err) => toast.error(errorMessage(err)));
  }, [id, toast]);
  useEffect(() => load(), [load]);

  const setStatus = async (status, note) => {
    // "Completed" never goes straight to the server: ask for the buyer's code first
    if (status === 'completed' && !codeOpen) {
      setCode('');
      setCodeError('');
      setCodeOpen(true);
      return;
    }
    setBusy(true);
    try {
      const res = await ownerOrdersApi.setStatus(order.id, status, note, status === 'completed' ? code : undefined);
      setOrder(res.data.order);
      toast.success(res.message);
      track(status === 'completed' ? 'order_completed' : 'order_status_change', { order_status: status, value: Number(order.total), currency: 'NZD' });
      setAsking(null);
      setReason('');
      setCodeOpen(false);
    } catch (err) {
      if (status === 'completed') {
        setCodeError(errorMessage(err)); // wrong code / tries left / locked, shown inside the box
        load(); // refresh tries left
      } else toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const togglePaid = async () => {
    try {
      const res = await ownerOrdersApi.setPaid(order.id, order.paymentStatus !== 'paid');
      setOrder({ ...order, paymentStatus: res.data.order.paymentStatus });
      toast.success(res.message);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (!order) return <p className="text-gray-500">Loading...</p>;
  const forward = order.nextStatuses.filter((s) => !['rejected', 'cancelled'].includes(s));
  const closed = ['completed', 'rejected', 'cancelled'].includes(order.status);

  return (
    <div className="max-w-4xl space-y-5">
      <Link to="/owner/orders" className="text-sm text-brand-700">← All orders</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{order.orderNumber}</h1>
          <p className="text-sm text-gray-500">Placed {dateTime(order.createdAt)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={order.status} />
          <Link to={`/owner/orders/${order.id}/print`} target="_blank"><Button variant="secondary">Print slip</Button></Link>
        </div>
      </div>

      {/* Main actions */}
      {!closed && (
        <div className="card flex flex-wrap items-center gap-2">
          {forward.map((s) => (
            <Button key={s} loading={busy} onClick={() => setStatus(s)}>
              {s === 'accepted' ? 'Accept order' : s === 'completed' ? 'Complete with buyer code' : `Mark as ${STATUS_LABELS[s].toLowerCase()}`}
            </Button>
          ))}
          {order.canEditItems && <Button variant="secondary" onClick={() => setEditing(true)}>Change items</Button>}
          {order.nextStatuses.includes('rejected') && <Button variant="danger" onClick={() => setAsking('rejected')}>Reject</Button>}
          {order.nextStatuses.includes('cancelled') && !order.nextStatuses.includes('rejected') && (
            <Button variant="secondary" className="text-red-600" onClick={() => setAsking('cancelled')}>Cancel order</Button>
          )}
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <div className="card space-y-1 text-sm">
          <h2 className="mb-2 font-semibold">Customer</h2>
          <p>{order.customer.name} {!order.buyer && <span className="text-xs text-gray-400">(guest)</span>}</p>
          <p><a className="text-brand-700" href={`mailto:${order.customer.email}`}>{order.customer.email}</a></p>
          {order.customer.phone && <p><a className="text-brand-700" href={`tel:${order.customer.phone}`}>{order.customer.phone}</a></p>}
          <p className="pt-2"><FulfilmentLine order={order} /></p>
          {order.notes && <p className="rounded bg-yellow-50 p-2">Note: {order.notes}</p>}
        </div>
        <div className="card space-y-2 text-sm">
          <h2 className="font-semibold">Payment</h2>
          <p>{order.paymentMethod.replace(/_/g, ' ')} · <b>{money(order.total)}</b></p>
          <p className={order.paymentStatus === 'paid' ? 'text-green-700' : 'text-orange-700'}>{order.paymentStatus === 'paid' ? 'Paid' : 'Not paid yet'}</p>
          {!['rejected', 'cancelled'].includes(order.status) && (
            <Button variant="secondary" onClick={togglePaid}>{order.paymentStatus === 'paid' ? 'Mark as unpaid' : 'Mark as paid'}</Button>
          )}
        </div>
      </div>

      <div className="card"><ItemsTable order={order} /></div>
      <div className="card"><h2 className="mb-3 font-semibold">Status history</h2><Timeline order={order} /></div>

      <Modal open={!!asking} title={asking === 'rejected' ? 'Reject order' : 'Cancel order'} onClose={() => setAsking(null)}>
        <form onSubmit={(e) => { e.preventDefault(); setStatus(asking, reason); }} className="space-y-3">
          <Textarea label="Reason (sent to the buyer)" required value={reason} onChange={(e) => setReason(e.target.value)} />
          <p className="text-xs text-gray-500">Stock for these items will be returned.</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAsking(null)}>Back</Button>
            <Button type="submit" variant="danger" loading={busy}>{asking === 'rejected' ? 'Reject order' : 'Cancel order'}</Button>
          </div>
        </form>
      </Modal>
      <Modal open={codeOpen} title="Enter the buyer's code" onClose={() => setCodeOpen(false)}>
        <form onSubmit={(e) => { e.preventDefault(); setStatus('completed'); }} className="space-y-3">
          <p className="text-sm text-gray-600">
            Ask the buyer for the 6-digit code from their order page or email. Hand over the order only when the code is accepted.
          </p>
          <input
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            disabled={order.codeLocked}
            className="w-full border-2 px-4 py-3 text-center font-mono text-3xl tracking-[0.5em] outline-none focus:border-brand-600"
            placeholder="000000"
            aria-label="6-digit code"
          />
          {codeError && <p className="text-sm text-red-600">{codeError}</p>}
          <p className="text-xs text-gray-500">
            {order.codeLocked ? 'Too many wrong codes. Locked for 15 minutes.' : `${order.codeTriesLeft} tries left before a 15-minute lock.`}
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCodeOpen(false)}>Back</Button>
            <Button type="submit" loading={busy} disabled={code.length !== 6 || order.codeLocked}>Complete order</Button>
          </div>
        </form>
      </Modal>
      {editing && <EditItemsModal order={order} onClose={() => setEditing(false)} onSaved={(o) => { setOrder(o); setEditing(false); }} />}
    </div>
  );
}

// Day 45 - Packing slip / receipt. Opens in a new tab without the site layout, then shows the print dialog.
export function PrintOrder() {
  const { id } = useParams();
  const { shop } = useAuth();
  const [order, setOrder] = useState(null);

  useEffect(() => {
    ownerOrdersApi.view(id).then((d) => setOrder(d.order)).catch(() => {});
  }, [id]);
  useEffect(() => {
    if (order) setTimeout(() => window.print(), 300);
  }, [order]);

  if (!order) return <p className="p-6">Loading...</p>;
  return (
    <div className="mx-auto max-w-2xl bg-white p-8 text-sm text-black">
      <div className="mb-6 flex justify-between">
        <div>
          <h1 className="text-xl font-bold">{shop?.name}</h1>
          <p>{shop?.address}</p>
          <p>{shop?.phone}</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold">{order.orderNumber}</p>
          <p>{dateTime(order.createdAt)}</p>
          <p>{STATUS_LABELS[order.status]}</p>
        </div>
      </div>
      <div className="mb-4">
        <p><b>Customer:</b> {order.customer.name} · {order.customer.phone || order.customer.email}</p>
        <p><FulfilmentLine order={order} /></p>
        {order.notes && <p><b>Note:</b> {order.notes}</p>}
        <p><b>Payment:</b> {order.paymentMethod.replace(/_/g, ' ')} ({order.paymentStatus})</p>
      </div>
      <ItemsTable order={order} />
      <p className="mt-8 text-center text-xs">Thank you for shopping with us!</p>
      <div className="mt-6 text-center print:hidden">
        <Button onClick={() => window.print()}>Print</Button>
      </div>
    </div>
  );
}
