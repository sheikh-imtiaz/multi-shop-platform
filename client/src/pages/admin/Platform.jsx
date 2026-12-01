// Weeks 9-10 - Admin: dashboard, platform report (orders and sales per shop), all orders (read only)
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminOrdersApi, reportsApi } from '../../api';
import { downloadFile, errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Button, Input, Modal, Pagination, Select, Table } from '../../components/ui';
import { FulfilmentLine, ItemsTable, STATUS_LABELS, StatusBadge, Timeline, dateTime, money } from '../../components/orders';

function Stat({ label, value, sub, to }) {
  const card = (
    <div className="card h-full">
      <p className="text-sm text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {sub && <p className="text-xs text-gray-500">{sub}</p>}
    </div>
  );
  return to ? <Link to={to}>{card}</Link> : card;
}

export function AdminDashboard() {
  const toast = useToast();
  const [d, setD] = useState(null);
  useEffect(() => {
    reportsApi.adminDashboard().then(setD).catch((err) => toast.error(errorMessage(err)));
  }, [toast]);
  if (!d) return <p className="text-gray-500">Loading...</p>;
  return (
    <div className="space-y-5">
      <h1 className="page-title">Platform dashboard</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Active shops" value={d.shops.active} sub={`${d.shops.total} in total`} to="/admin/shops" />
        <Stat label="Shops waiting for approval" value={d.shops.pending} to="/admin/shops" />
        <Stat label="Orders today" value={d.orders.today} to="/admin/orders" />
        <Stat label="Sales this month" value={money(d.orders.salesThisMonth)} sub={`${d.orders.thisMonth} orders`} to="/admin/reports" />
        <Stat label="Buyers" value={d.users.buyers} to="/admin/users" />
        <Stat label="Shop owners" value={d.users.owners} to="/admin/users" />
        <Stat label="New sign-ups this month" value={d.users.newThisMonth} />
      </div>
    </div>
  );
}

const iso = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

export function PlatformReport() {
  const toast = useToast();
  const [filters, setFilters] = useState({ from: iso(29), to: iso(0) });
  const [data, setData] = useState(null);
  useEffect(() => {
    reportsApi.platform(filters).then(setData).catch((err) => toast.error(errorMessage(err)));
  }, [filters, toast]);

  return (
    <div className="space-y-5">
      <h1 className="page-title">Platform report</h1>
      <div className="card grid items-end gap-3 sm:grid-cols-3">
        <Input label="From" type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
        <Input label="To" type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
        <Button variant="secondary" onClick={() => downloadFile('/admin/reports/shops', { ...filters, format: 'csv' }, 'platform-report.csv').catch((err) => toast.error(errorMessage(err)))}>Export CSV</Button>
      </div>
      {data && (
        <>
          <p className="text-sm text-gray-600">{data.totals.orders} orders · {money(data.totals.sales)} in sales (rejected and cancelled orders not counted)</p>
          <Table
            rows={data.rows.map((r) => ({ ...r, id: r.shopId }))}
            columns={[
              { key: 'shop', title: 'Shop' },
              { key: 'status', title: 'Status' },
              { key: 'orders', title: 'Orders' },
              { key: 'sales', title: 'Sales', render: (r) => money(r.sales) },
            ]}
          />
        </>
      )}
    </div>
  );
}

export function AdminOrders() {
  const toast = useToast();
  const [filters, setFilters] = useState({ q: '', status: '', from: '', to: '', page: 1 });
  const [data, setData] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);
  const [viewing, setViewing] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    const t = setTimeout(() => {
      adminOrdersApi
        .list(filters)
        .then(setData)
        .catch((err) => toast.error(errorMessage(err)))
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [filters, toast]);
  useEffect(() => load(), [load]);

  const open = async (id) => {
    try {
      setViewing((await adminOrdersApi.view(id)).order);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const set = (k) => (e) => setFilters({ ...filters, [k]: e.target.value, page: 1 });

  return (
    <div>
      <h1 className="page-title">All orders</h1>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Input placeholder="Order number or customer" value={filters.q} onChange={set('q')} />
        <Select placeholder="All status" value={filters.status} onChange={set('status')} options={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))} />
        <Input type="date" value={filters.from} onChange={set('from')} />
        <Input type="date" value={filters.to} onChange={set('to')} />
      </div>
      <Table
        loading={loading}
        rows={data.items}
        columns={[
          { key: 'orderNumber', title: 'Order', render: (o) => <button className="font-medium text-brand-700" onClick={() => open(o.id)}>{o.orderNumber}</button> },
          { key: 'shop', title: 'Shop', render: (o) => o.shop?.name },
          { key: 'customerName', title: 'Customer' },
          { key: 'createdAt', title: 'Date', render: (o) => dateTime(o.createdAt) },
          { key: 'total', title: 'Total', render: (o) => money(o.total) },
          { key: 'status', title: 'Status', render: (o) => <StatusBadge status={o.status} /> },
        ]}
      />
      <Pagination pagination={data.pagination} onPage={(page) => setFilters({ ...filters, page })} />

      <Modal open={!!viewing} title={viewing?.orderNumber} onClose={() => setViewing(null)}>
        {viewing && (
          <div className="space-y-4 text-sm">
            <p>{viewing.shop.name} · {viewing.customer.name} ({viewing.customer.email}) · <StatusBadge status={viewing.status} /></p>
            <p><FulfilmentLine order={viewing} /></p>
            <ItemsTable order={viewing} />
            <Timeline order={viewing} />
          </div>
        )}
      </Modal>
    </div>
  );
}
