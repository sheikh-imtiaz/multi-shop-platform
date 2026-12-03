// Week 8 - Checkout (S10): pickup or delivery, pickup time, address, notes, summary, place order,
// and the order success page
import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { addressesApi, checkoutApi, storefrontApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../components/Toast';
import { Button, Input, Select, Textarea } from '../../components/ui';
import { CompletionCode } from '../../components/orders';
import { toItem, track } from '../../lib/analytics';

const formatPrice = (n) => `$${Number(n).toFixed(2)}`;
const EMPTY_ADDRESS = { line1: '', suburb: '', city: '', postcode: '' };

export function Checkout() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const { cart, load, reset } = useCart();
  const isBuyer = user?.role === 'buyer';
  // Analytics: started checkout (once per page visit)
  useEffect(() => {
    track('begin_checkout', { currency: 'NZD', value: Number(cart.subtotal || 0), shop: slug });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [options, setOptions] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [form, setForm] = useState({
    fulfilment: 'pickup',
    pickupTime: '',
    addressId: '',
    address: EMPTY_ADDRESS,
    notes: '',
    guestName: '',
    guestEmail: '',
    guestPhone: '',
  });
  const [quote, setQuote] = useState(null);
  const [placing, setPlacing] = useState(false);

  // Load shop options, the cart and saved addresses
  useEffect(() => {
    load(slug);
    storefrontApi
      .checkoutOptions(slug)
      .then((o) => {
        setOptions(o);
        // Pick sensible defaults: pickup if offered, the first slot
        setForm((f) => ({ ...f, fulfilment: o.pickupEnabled ? 'pickup' : 'delivery', pickupTime: o.pickupSlots[0]?.value || '' }));
      })
      .catch((err) => toast.error(errorMessage(err)));
  }, [slug, load, toast]);

  useEffect(() => {
    if (!isBuyer) return;
    addressesApi
      .list()
      .then((d) => {
        setAddresses(d.items);
        const def = d.items.find((a) => a.isDefault);
        if (def) setForm((f) => ({ ...f, addressId: String(def.id) }));
      })
      .catch(() => {});
  }, [isBuyer]);

  // What we send to the server (same for quote and place)
  const payload = () => {
    const body = { fulfilment: form.fulfilment, notes: form.notes };
    if (form.fulfilment === 'pickup') body.pickupTime = form.pickupTime;
    else if (form.addressId) body.addressId = Number(form.addressId);
    else body.address = form.address;
    if (!isBuyer) Object.assign(body, { guestName: form.guestName, guestEmail: form.guestEmail, guestPhone: form.guestPhone });
    return body;
  };

  // Ask the server for totals and problems every time the form changes (after a short pause)
  const formKey = JSON.stringify(form);
  useEffect(() => {
    if (!options) return;
    const t = setTimeout(() => {
      checkoutApi.quote(slug, payload()).then(setQuote).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formKey, options, slug, cart.itemCount]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const setAddr = (k) => (e) => setForm({ ...form, address: { ...form.address, [k]: e.target.value } });

  const place = async () => {
    setPlacing(true);
    try {
      // Save a new address to the address book for next time
      if (isBuyer && form.fulfilment === 'delivery' && !form.addressId) {
        await addressesApi.create(form.address).catch(() => {});
      }
      const res = await checkoutApi.place(slug, payload());
      const o = res.data.order;
      track('purchase', {
        transaction_id: o.orderNumber,
        currency: 'NZD',
        value: Number(o.total),
        shipping: Number(o.deliveryFee || 0),
        affiliation: o.shop?.name,
        fulfilment: o.fulfilment,
        items: (o.items || []).map((i) => toItem(i, i.quantity)),
      });
      reset();
      navigate('/order-success', { replace: true, state: { order: res.data.order } });
    } catch (err) {
      toast.error(errorMessage(err));
      load(slug); // stock may have changed
    } finally {
      setPlacing(false);
    }
  };

  if (!options) return <p className="text-gray-500">Loading...</p>;

  const totals = quote?.totals || { subtotal: cart.subtotal, deliveryFee: 0, total: cart.subtotal };
  const problems = quote?.problems || [];
  // The server lists anything still missing (pickup time, name ...). The button stays off until the list is empty.
  const blocking = problems.length > 0;

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="space-y-5 lg:col-span-2">
        <Link to={`/shop/${slug}/cart`} className="text-sm text-brand-700">← Back to cart</Link>

        {/* Step 1: how to get the order */}
        <div className="card space-y-4">
          <h2 className="font-semibold">1. Pickup or delivery</h2>
          <div className="flex flex-wrap gap-3">
            {options.pickupEnabled && (
              <label className={`flex cursor-pointer items-center gap-2 rounded-md border px-4 py-3 text-sm ${form.fulfilment === 'pickup' ? 'border-brand-500 bg-brand-50' : ''}`}>
                <input type="radio" name="f" checked={form.fulfilment === 'pickup'} onChange={() => setForm({ ...form, fulfilment: 'pickup' })} /> Pickup from store (free)
              </label>
            )}
            {options.deliveryEnabled && (
              <label className={`flex cursor-pointer items-center gap-2 rounded-md border px-4 py-3 text-sm ${form.fulfilment === 'delivery' ? 'border-brand-500 bg-brand-50' : ''}`}>
                <input type="radio" name="f" checked={form.fulfilment === 'delivery'} onChange={() => setForm({ ...form, fulfilment: 'delivery' })} /> Delivery ({formatPrice(options.deliveryFee)})
              </label>
            )}
          </div>

          {form.fulfilment === 'pickup' &&
            (options.pickupSlots.length ? (
              <Select label="Pickup time" value={form.pickupTime} onChange={set('pickupTime')} options={options.pickupSlots.map((s) => ({ value: s.value, label: s.label }))} />
            ) : (
              <p className="text-sm text-red-600">No pickup times available in the next 3 days.</p>
            ))}

          {form.fulfilment === 'delivery' && (
            <div className="space-y-3">
              {options.deliveryArea && <p className="text-xs text-gray-500">This shop delivers to: {options.deliveryArea}</p>}
              {isBuyer && addresses.length > 0 && (
                <Select
                  label="Deliver to"
                  value={form.addressId}
                  onChange={set('addressId')}
                  options={[...addresses.map((a) => ({ value: String(a.id), label: `${a.label ? `${a.label}: ` : ''}${a.line1}, ${a.suburb || ''} ${a.city}` })), { value: '', label: '+ New address' }]}
                />
              )}
              {!form.addressId && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input className="sm:col-span-2" label="Street address" value={form.address.line1} onChange={setAddr('line1')} />
                  <Input label="Suburb" value={form.address.suburb} onChange={setAddr('suburb')} />
                  <Input label="City" value={form.address.city} onChange={setAddr('city')} />
                  <Input label="Postcode" value={form.address.postcode} onChange={setAddr('postcode')} />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Guest contact details */}
        {!isBuyer && (
          <div className="card space-y-3">
            <h2 className="font-semibold">2. Your details</h2>
            <p className="text-sm text-gray-500">
              Have an account? <Link className="text-brand-700" to="/login" state={{ from: `/shop/${slug}/checkout` }}>Log in</Link> to save your details.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label="Name" value={form.guestName} onChange={set('guestName')} />
              <Input label="Email" type="email" value={form.guestEmail} onChange={set('guestEmail')} />
              <Input label="Phone" value={form.guestPhone} onChange={set('guestPhone')} />
            </div>
          </div>
        )}

        <div className="card">
          <Textarea label="Notes for the shop (optional)" value={form.notes} onChange={set('notes')} placeholder="e.g. Please call when ready" />
        </div>
      </div>

      {/* Step 3: summary and place order */}
      <div className="card h-fit space-y-3">
        <h2 className="font-semibold">Order summary</h2>
        <ul className="space-y-1 text-sm">
          {(quote?.lines || cart.items).map((l) => (
            <li key={l.productId || l.id} className="flex justify-between gap-2">
              <span>{l.quantity} × {l.name}</span>
              <span>{formatPrice(l.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <div className="space-y-1 border-t pt-3 text-sm">
          <div className="flex justify-between"><span>Subtotal</span><span>{formatPrice(totals.subtotal)}</span></div>
          {form.fulfilment === 'delivery' && <div className="flex justify-between"><span>Delivery</span><span>{formatPrice(totals.deliveryFee)}</span></div>}
          <div className="flex justify-between text-base font-semibold"><span>Total</span><span>{formatPrice(totals.total)}</span></div>
        </div>
        <p className="text-xs text-gray-500">Payment: {form.fulfilment === 'pickup' ? 'pay at pickup' : 'pay on delivery'}. Online payment is coming soon.</p>
        {problems.length > 0 && (
          <ul className="space-y-1 rounded-md bg-orange-50 p-3 text-xs text-orange-800">
            {problems.map((p) => <li key={p}>• {p}</li>)}
          </ul>
        )}
        <Button className="w-full" loading={placing} disabled={blocking || !quote} onClick={place}>
          Place order
        </Button>
      </div>
    </div>
  );
}

// Day 39 - Order success page. The order comes from the checkout page (router state).
export function OrderSuccess() {
  const { state } = useLocation();
  const order = state?.order;
  if (!order) return <Navigate to="/" replace />;

  return (
    <div className="mx-auto max-w-xl">
      <div className="card space-y-3 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-2xl text-green-700">✓</div>
        <h1 className="text-xl font-semibold">Thank you! Your order is placed.</h1>
        <p className="text-gray-600">
          Order number <b>{order.orderNumber}</b>. We sent a confirmation to {order.email}.
        </p>
      </div>
      <div className="mt-4"><CompletionCode code={order.completionCode} fulfilment={order.fulfilment} /></div>
      <div className="card mt-4 space-y-2 text-sm">
        <p><b>{order.shop.name}</b> {order.shop.phone && `· ${order.shop.phone}`}</p>
        {order.fulfilment === 'pickup' ? (
          <p>Pickup: <b>{new Date(order.pickupTime).toLocaleString('en-NZ', { weekday: 'long', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</b>{order.shop.address && ` at ${order.shop.address}`}</p>
        ) : (
          <p>Delivery to: <b>{order.deliveryAddress}</b></p>
        )}
        <ul className="border-t pt-2">
          {order.items.map((i) => (
            <li key={i.productId} className="flex justify-between"><span>{i.quantity} × {i.name}</span><span>{formatPrice(i.lineTotal)}</span></li>
          ))}
        </ul>
        <div className="flex justify-between border-t pt-2 font-semibold"><span>Total ({order.paymentMethod.replace(/_/g, ' ')})</span><span>{formatPrice(order.total)}</span></div>
      </div>
      <div className="mt-4 text-center">
        <Link to={`/track?order=${order.orderNumber}&email=${encodeURIComponent(order.email)}`} className="mr-4 text-brand-700">Track this order</Link>
        <Link to={`/shop/${order.shop.slug}`} className="text-brand-700">Back to {order.shop.name}</Link>
      </div>
    </div>
  );
}
