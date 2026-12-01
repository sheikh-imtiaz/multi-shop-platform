// Week 10 Days 48-49 - Shop dashboard and sales reports (S13)
import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { reportsApi } from '../../api';
import { downloadFile, errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Button, Input, Select, Table } from '../../components/ui';
import { BarChart, StatusBadge, dateTime, money } from '../../components/orders';

function StatCard({ label, value, sub, to }) {
  const body = (
    <div className="card h-full">
      <p className="text-sm text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {sub && <p className="text-xs text-gray-500">{sub}</p>}
    </div>
  );
  return to ? <Link to={to} className="hover:opacity-80">{body}</Link> : body;
}

export function ShopDashboard() {
  const toast = useToast();
  const { shop } = useAuth();
  const [d, setD] = useState(null);
  useEffect(() => {
    if (shop) reportsApi.shopDashboard().then(setD).catch((err) => toast.error(errorMessage(err)));
  }, [shop, toast]);
  // A new owner has no shop yet: send them to create it
  if (!shop) return <Navigate to="/owner/shop" replace />;
  if (!d) return <p className="text-gray-500">Loading...</p>;

  return (
    <div className="space-y-5">
      <h1 className="page-title">Dashboard</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="New orders waiting" value={d.pending} sub="Need accepting" to="/owner/orders" />
        <StatCard label="In progress" value={d.inProgress} to="/owner/orders" />
        <StatCard label="Sales today" value={money(d.today.sales)} sub={`${d.today.orders} orders`} />
        <StatCard label="Sales this month" value={money(d.thisMonth.sales)} sub={`${d.thisMonth.orders} orders`} to="/owner/reports" />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card">
          <h2 className="mb-3 font-semibold">Recent orders</h2>
          {d.recent.length === 0 && <p className="text-sm text-gray-500">No orders yet.</p>}
          <ul className="divide-y text-sm">
            {d.recent.map((o) => (
              <li key={o.id} className="flex items-center justify-between py-2">
                <Link to={`/owner/orders/${o.id}`} className="text-brand-700">{o.orderNumber}</Link>
                <span className="text-gray-500">{o.customerName}</span>
                <span>{money(o.total)}</span>
                <StatusBadge status={o.status} />
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <h2 className="mb-3 font-semibold">Low stock</h2>
          {d.lowStock.length === 0 && <p className="text-sm text-gray-500">All good.</p>}
          <ul className="divide-y text-sm">
            {d.lowStock.map((p) => (
              <li key={p.id} className="flex justify-between py-2">
                <span>{p.name}</span>
                <span className={p.stock === 0 ? 'text-red-600' : 'text-orange-700'}>{p.stock} left</span>
              </li>
            ))}
          </ul>
          {d.lowStock.length > 0 && <Link to="/owner/products" className="mt-2 inline-block text-sm text-brand-700">Update stock</Link>}
        </div>
      </div>
    </div>
  );
}

const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

export function ShopReports() {
  const toast = useToast();
  const [filters, setFilters] = useState({ from: daysAgo(29), to: today(), by: 'day' });
  const [data, setData] = useState(null);

  useEffect(() => {
    reportsApi.shopSales(filters).then(setData).catch((err) => toast.error(errorMessage(err)));
  }, [filters, toast]);

  const csv = (url, name) => downloadFile(url, { ...filters, format: 'csv' }, name).catch((err) => toast.error(errorMessage(err)));
  const set = (k) => (e) => setFilters({ ...filters, [k]: e.target.value });

  return (
    <div className="space-y-5">
      <h1 className="page-title">Sales reports</h1>
      <div className="card grid items-end gap-3 sm:grid-cols-5">
        <Input label="From" type="date" value={filters.from} onChange={set('from')} />
        <Input label="To" type="date" value={filters.to} onChange={set('to')} />
        <Select label="Group by" value={filters.by} onChange={set('by')} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />
        <Button variant="secondary" onClick={() => csv('/owner/reports/sales', 'sales.csv')}>Export sales CSV</Button>
        <Button variant="secondary" onClick={() => csv('/owner/reports/top-products', 'top-products.csv')}>Export products CSV</Button>
      </div>
      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Total sales" value={money(data.totals.sales)} />
            <StatCard label="Orders" value={data.totals.orders} />
            <StatCard label="Average order" value={money(data.totals.average)} />
          </div>
          <div className="card">
            <h2 className="mb-3 font-semibold">Sales by {filters.by}</h2>
            <BarChart rows={data.rows.map((r) => ({ label: r.period, value: r.sales }))} format={money} />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Table rows={data.rows.map((r) => ({ ...r, id: r.period }))} columns={[{ key: 'period', title: 'Period' }, { key: 'orders', title: 'Orders' }, { key: 'sales', title: 'Sales', render: (r) => money(r.sales) }]} />
            <div>
              <h2 className="mb-2 font-semibold">Top products</h2>
              <Table rows={data.top.map((r, i) => ({ ...r, id: i }))} columns={[{ key: 'name', title: 'Product' }, { key: 'quantity', title: 'Sold' }, { key: 'sales', title: 'Sales', render: (r) => money(r.sales) }]} />
            </div>
          </div>
          <p className="text-xs text-gray-500">Sales include every order except rejected and cancelled ones. Updated {dateTime(new Date())}.</p>
        </>
      )}
    </div>
  );
}
