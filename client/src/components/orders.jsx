// Shared order pieces (weeks 9-10): status badge, status timeline, items table, money and date format
export const money = (n) => `$${Number(n || 0).toFixed(2)}`;
export const dateTime = (d) => (d ? new Date(d).toLocaleString('en-NZ', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '-');

export const STATUS_LABELS = {
  placed: 'Placed',
  accepted: 'Accepted',
  packed: 'Packed',
  ready: 'Ready for pickup',
  out_for_delivery: 'Out for delivery',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

const STATUS_STYLE = {
  placed: 'bg-yellow-100 text-yellow-800',
  accepted: 'bg-blue-100 text-blue-800',
  packed: 'bg-indigo-100 text-indigo-800',
  ready: 'bg-purple-100 text-purple-800',
  out_for_delivery: 'bg-purple-100 text-purple-800',
  completed: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-800',
  cancelled: 'bg-gray-200 text-gray-700',
};

export function StatusBadge({ status }) {
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status] || ''}`}>{STATUS_LABELS[status] || status}</span>;
}

// Steps the order goes through. Done steps are green; a rejected / cancelled order shows where it stopped.
export function Timeline({ order }) {
  const path = ['placed', 'accepted', 'packed', order.fulfilment === 'delivery' ? 'out_for_delivery' : 'ready', 'completed'];
  const history = order.history || [];
  const doneAt = (s) => history.find((h) => h.status === s)?.createdAt;
  const stopped = ['rejected', 'cancelled'].includes(order.status);

  return (
    <div>
      {!stopped && (
        <ol className="mb-4 flex flex-wrap gap-2">
          {path.map((s) => {
            const at = doneAt(s);
            return (
              <li key={s} className={`flex-1 rounded-md border px-3 py-2 text-center text-xs ${at ? 'border-green-300 bg-green-50 text-green-800' : 'text-gray-400'}`}>
                <div className="font-medium">{STATUS_LABELS[s]}</div>
                <div>{at ? dateTime(at) : ' '}</div>
              </li>
            );
          })}
        </ol>
      )}
      {/* Full history with notes (reasons, item changes) */}
      <ul className="space-y-1 text-sm">
        {history.map((h, i) => (
          <li key={i} className="flex gap-3">
            <span className="w-32 shrink-0 text-gray-500">{dateTime(h.createdAt)}</span>
            <span>
              <StatusBadge status={h.status} />
              {h.note && <span className="ml-2 text-gray-700">{h.note}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ItemsTable({ order }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-left text-gray-500">
          <th className="py-2">Item</th>
          <th className="py-2 text-right">Price</th>
          <th className="py-2 text-right">Qty</th>
          <th className="py-2 text-right">Total</th>
        </tr>
      </thead>
      <tbody>
        {order.items.map((i, idx) => (
          <tr key={i.id || idx} className="border-b">
            <td className="py-2">{i.name}</td>
            <td className="py-2 text-right">{i.price !== undefined ? money(i.price) : ''}</td>
            <td className="py-2 text-right">{i.quantity}</td>
            <td className="py-2 text-right">{money(i.lineTotal)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr><td colSpan={3} className="pt-2 text-right">Subtotal</td><td className="pt-2 text-right">{money(order.subtotal)}</td></tr>
        {Number(order.deliveryFee) > 0 && <tr><td colSpan={3} className="text-right">Delivery</td><td className="text-right">{money(order.deliveryFee)}</td></tr>}
        <tr className="font-semibold"><td colSpan={3} className="text-right">Total</td><td className="text-right">{money(order.total)}</td></tr>
      </tfoot>
    </table>
  );
}

// "Pickup Tue 2 Dec 3:30 pm" or "Delivery to 1 Queen St"
export function FulfilmentLine({ order }) {
  return order.fulfilment === 'pickup' ? (
    <span>Pickup: <b>{dateTime(order.pickupTime)}</b></span>
  ) : (
    <span>Delivery to: <b>{order.deliveryAddress}</b></span>
  );
}

// Simple bar chart with CSS (no chart library needed): rows = [{ label, value }]
export function BarChart({ rows, format = (v) => v }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="text-sm text-gray-500">No data for this period.</p>;
  return (
    <div className="flex h-48 items-end gap-1 overflow-x-auto pb-6">
      {rows.map((r) => (
        <div key={r.label} className="group relative flex min-w-[18px] flex-1 flex-col items-center justify-end" title={`${r.label}: ${format(r.value)}`}>
          <div className="w-full rounded-t bg-brand-500" style={{ height: `${(r.value / max) * 100}%`, minHeight: r.value ? 2 : 0 }} />
          <span className="absolute -bottom-5 whitespace-nowrap text-[10px] text-gray-500">{r.label.slice(5) || r.label}</span>
        </div>
      ))}
    </div>
  );
}

// Day-of-handover box for the buyer: the 6-digit code the shop or driver must type to complete the order.
// Only buyer pages get this (the server never sends the code to shop owners, staff or admins).
export function CompletionCode({ code, fulfilment }) {
  if (!code) return null;
  return (
    <div className="border-2 border-dashed border-brand-600 bg-brand-50 p-4 text-center">
      <p className="text-sm font-medium uppercase tracking-wide text-brand-700">Your order code</p>
      <p className="my-1 font-mono text-4xl font-bold tracking-[0.3em] text-gray-900">{code}</p>
      <p className="text-sm text-gray-700">
        Give this code to the {fulfilment === 'delivery' ? 'delivery driver' : 'shop staff'} only when you have your order.
        They cannot complete the order without it. Never share it before that.
      </p>
    </div>
  );
}
