// Week 3 Days 12 and 14 - Owner creates the shop, then edits details, settings and open / close (S3)
import { useEffect, useState } from 'react';
import { myShopApi, publicShopsApi } from '../../api';
import { assetUrl, errorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { Badge, Button, Input } from '../../components/ui';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DEFAULT_HOURS = Object.fromEntries(DAYS.map((d) => [d, { open: '08:00', close: '20:00', closed: false }]));

// Shop details form (used for create and edit)
function DetailsForm({ shop, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({
    name: shop?.name || '',
    slug: shop?.slug || '',
    address: shop?.address || '',
    phone: shop?.phone || '',
    openingHours: shop?.openingHours || DEFAULT_HOURS,
    logo: null,
    banner: null,
  });
  const [slugStatus, setSlugStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const isNew = !shop;

  // Check the shop URL while the owner types (only when creating)
  useEffect(() => {
    if (!isNew || !form.slug) return setSlugStatus('');
    const t = setTimeout(() => {
      publicShopsApi
        .checkSlug(form.slug)
        .then((d) => setSlugStatus(d.available ? `Available: /shop/${d.slug}` : 'This URL is taken'))
        .catch(() => setSlugStatus(''));
    }, 400);
    return () => clearTimeout(t);
  }, [form.slug, isNew]);

  const setHours = (day, key, value) =>
    setForm({ ...form, openingHours: { ...form.openingHours, [day]: { ...form.openingHours[day], [key]: value } } });

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const values = { ...form };
      if (!values.logo) delete values.logo;
      if (!values.banner) delete values.banner;
      if (!isNew) delete values.slug; // URL cannot change after creation (old links would break)
      const res = isNew ? await myShopApi.create(values) : await myShopApi.update(values);
      toast.success(res.message);
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="card space-y-4">
      <h2 className="font-semibold">{isNew ? 'Create your shop' : 'Shop details'}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Shop name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        {isNew ? (
          <Input label="Shop URL (letters, numbers, dashes)" placeholder="fresh-mart" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} error={slugStatus === 'This URL is taken' ? slugStatus : ''} />
        ) : (
          <Input label="Shop URL" value={`/shop/${shop.slug}`} disabled />
        )}
        <Input label="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
      </div>
      {slugStatus && slugStatus !== 'This URL is taken' && <p className="text-xs text-green-700">{slugStatus}</p>}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">Logo</label>
          {shop?.logo && <img src={assetUrl(shop.logo)} alt="" className="mb-2 h-14 w-14 rounded object-cover" />}
          <input type="file" accept="image/*" onChange={(e) => setForm({ ...form, logo: e.target.files[0] })} />
        </div>
        <div>
          <label className="label">Banner</label>
          {shop?.banner && <img src={assetUrl(shop.banner)} alt="" className="mb-2 h-14 w-40 rounded object-cover" />}
          <input type="file" accept="image/*" onChange={(e) => setForm({ ...form, banner: e.target.files[0] })} />
        </div>
      </div>

      <div>
        <label className="label">Opening hours</label>
        <div className="space-y-2">
          {DAYS.map((d) => {
            const h = form.openingHours[d] || DEFAULT_HOURS[d];
            return (
              <div key={d} className="flex items-center gap-3 text-sm">
                <span className="w-10 uppercase text-gray-600">{d}</span>
                <input type="time" className="field w-32" value={h.open} disabled={h.closed} onChange={(e) => setHours(d, 'open', e.target.value)} />
                <span>to</span>
                <input type="time" className="field w-32" value={h.close} disabled={h.closed} onChange={(e) => setHours(d, 'close', e.target.value)} />
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={h.closed} onChange={(e) => setHours(d, 'closed', e.target.checked)} /> Closed
                </label>
              </div>
            );
          })}
        </div>
      </div>

      <Button type="submit" loading={saving}>{isNew ? 'Create shop' : 'Save details'}</Button>
    </form>
  );
}

// Pickup / delivery settings
function SettingsForm({ shop, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({
    pickupEnabled: shop.pickupEnabled,
    deliveryEnabled: shop.deliveryEnabled,
    deliveryFee: shop.deliveryFee,
    minOrder: shop.minOrder,
    deliveryArea: shop.deliveryArea || '',
  });

  const submit = async (e) => {
    e.preventDefault();
    try {
      const res = await myShopApi.saveSettings(form);
      toast.success(res.message);
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <form onSubmit={submit} className="card space-y-4">
      <h2 className="font-semibold">Order settings</h2>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={form.pickupEnabled} onChange={(e) => setForm({ ...form, pickupEnabled: e.target.checked })} /> Store pickup
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={form.deliveryEnabled} onChange={(e) => setForm({ ...form, deliveryEnabled: e.target.checked })} /> Delivery (optional)
      </label>
      <div className="grid gap-4 sm:grid-cols-3">
        <Input label="Minimum order ($)" type="number" min="0" step="0.01" value={form.minOrder} onChange={(e) => setForm({ ...form, minOrder: e.target.value })} />
        {form.deliveryEnabled && (
          <>
            <Input label="Delivery fee ($)" type="number" min="0" step="0.01" value={form.deliveryFee} onChange={(e) => setForm({ ...form, deliveryFee: e.target.value })} />
            <Input label="Delivery area" placeholder="e.g. Auckland CBD, Ponsonby" value={form.deliveryArea} onChange={(e) => setForm({ ...form, deliveryArea: e.target.value })} />
          </>
        )}
      </div>
      <Button type="submit">Save settings</Button>
    </form>
  );
}

export default function MyShop() {
  const { shop, reload } = useAuth();
  const toast = useToast();

  const toggleOpen = async () => {
    try {
      const res = await myShopApi.setOpen(!shop.isOpen);
      toast.success(res.message);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (!shop) {
    return (
      <div className="max-w-3xl">
        <h1 className="page-title">My shop</h1>
        <DetailsForm onSaved={reload} />
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title mb-0">{shop.name}</h1>
        <div className="flex items-center gap-3">
          <Badge value={shop.status} />
          {shop.status === 'active' && (
            <Button variant={shop.isOpen ? 'secondary' : 'primary'} onClick={toggleOpen}>
              {shop.isOpen ? 'Close shop for now' : 'Open shop'}
            </Button>
          )}
        </div>
      </div>

      {shop.status === 'pending' && <p className="rounded-md bg-yellow-50 p-3 text-sm text-yellow-800">Your shop is waiting for admin approval.</p>}
      {shop.status === 'rejected' && <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">Not approved: {shop.rejectReason}. Update your details and contact support.</p>}
      {shop.status === 'suspended' && <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">Your shop is suspended. Please contact support.</p>}

      {/* key forces the forms to reset after the shop is reloaded */}
      <DetailsForm key={`d-${shop.updatedAt}`} shop={shop} onSaved={reload} />
      <SettingsForm key={`s-${shop.updatedAt}`} shop={shop} onSaved={reload} />
    </div>
  );
}
