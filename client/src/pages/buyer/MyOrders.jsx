// Weeks 9-10 - Buyer: my orders, order detail with timeline, cancel, reorder; public order tracking
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { myOrdersApi, trackApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Button, Input, Pagination, Table, confirmAction } from '../../components/ui';
import { FulfilmentLine, ItemsTable, StatusBadge, Timeline, dateTime, money } from '../../components/orders';

export function MyOrders() {
  const toast = useToast();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    myOrdersApi
      .list({ page })
      .then(setData)
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [page, toast]);

  return (
    <div className="max-w-4xl">
      <h1 className="page-title">My orders</h1>
      <Table
        loading={loading}
        rows={data.items}
        empty="You have no orders yet."
        columns={[
          { key: 'orderNumber', title: 'Order', render: (o) => <button className="font-medium text-brand-700" onClick={() => navigate(`/account/orders/${o.orderNumber}`)}>{o.orderNumber}</button> },
          { key: 'shop', title: 'Shop', render: (o) => o.shop?.name },
          { key: 'createdAt', title: 'Date', render: (o) => dateTime(o.createdAt) },
          { key: 'total', title: 'Total', render: (o) => money(o.total) },
          { key: 'status', title: 'Status', render: (o) => <StatusBadge status={o.status} /> },
        ]}
      />
      <Pagination pagination={data.pagination} onPage={setPage} />
    </div>
  );
}

export function MyOrderDetail() {
  const { orderNumber } = useParams();
  const toast = useToast();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);

  const load = useCallback(() => {
    myOrdersApi.view(orderNumber).then((d) => setOrder(d.order)).catch((err) => toast.error(errorMessage(err)));
  }, [orderNumber, toast]);
  useEffect(() => load(), [load]);

  const cancel = async () => {
    if (!confirmAction('Cancel this order?')) return;
    try {
      const res = await myOrdersApi.cancel(orderNumber);
      toast.success(res.message);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const reorder = async () => {
    try {
      const res = await myOrdersApi.reorder(orderNumber);
      toast.success(res.message);
      if (res.data.missing.length) toast.error(`Not available now: ${res.data.missing.join(', ')}`);
      if (res.data.added.length) navigate(`/shop/${res.data.shopSlug}/cart`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (!order) return <p className="text-gray-500">Loading...</p>;
  return (
    <div className="max-w-3xl space-y-5">
      <Link to="/account/orders" className="text-sm text-brand-700">← My orders</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{order.orderNumber}</h1>
          <p className="text-sm text-gray-500">{order.shop.name} · {dateTime(order.createdAt)}</p>
        </div>
        <div className="flex gap-2">
          {order.canCancel && <Button variant="secondary" className="text-red-600" onClick={cancel}>Cancel order</Button>}
          <Button variant="secondary" onClick={reorder}>Order again</Button>
        </div>
      </div>
      <div className="card"><Timeline order={order} /></div>
      <div className="card space-y-2 text-sm">
        <p><FulfilmentLine order={order} /></p>
        {order.fulfilment === 'pickup' && order.shop.address && <p>Shop address: {order.shop.address}</p>}
        {order.shop.phone && <p>Shop phone: <a className="text-brand-700" href={`tel:${order.shop.phone}`}>{order.shop.phone}</a></p>}
        <p>Payment: {order.paymentMethod.replace(/_/g, ' ')} ({order.paymentStatus})</p>
      </div>
      <div className="card"><ItemsTable order={order} /></div>
    </div>
  );
}

// Day 46 - Public tracking page for guests: order number + email (also linked from status emails)
export function TrackOrder() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [form, setForm] = useState({ orderNumber: params.get('order') || '', email: params.get('email') || '' });
  const [order, setOrder] = useState(null);
  const [busy, setBusy] = useState(false);

  const find = useCallback(
    async (values) => {
      setBusy(true);
      try {
        const d = await trackApi(values.orderNumber, values.email);
        setOrder(d.order);
      } catch (err) {
        setOrder(null);
        toast.error(errorMessage(err));
      } finally {
        setBusy(false);
      }
    },
    [toast]
  );

  // Opened from an email link: search straight away
  useEffect(() => {
    if (params.get('order') && params.get('email')) find({ orderNumber: params.get('order'), email: params.get('email') });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (e) => {
    e.preventDefault();
    setParams({ order: form.orderNumber, email: form.email });
    find(form);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="page-title">Track your order</h1>
      <form onSubmit={submit} className="card grid items-end gap-3 sm:grid-cols-3">
        <Input label="Order number" placeholder="SH-261130-ABCDE" required value={form.orderNumber} onChange={(e) => setForm({ ...form, orderNumber: e.target.value })} />
        <Input label="Email used for the order" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Button type="submit" loading={busy}>Track</Button>
      </form>
      {order && (
        <>
          <div className="card space-y-3">
            <div className="flex items-center justify-between">
              <p className="font-semibold">{order.orderNumber} · {order.shop.name}</p>
              <StatusBadge status={order.status} />
            </div>
            <Timeline order={order} />
          </div>
          <div className="card space-y-2 text-sm">
            <p><FulfilmentLine order={order} /></p>
            {order.shop.phone && <p>Questions? Call the shop: <a className="text-brand-700" href={`tel:${order.shop.phone}`}>{order.shop.phone}</a></p>}
          </div>
          <div className="card"><ItemsTable order={order} /></div>
        </>
      )}
    </div>
  );
}
