// Week 5 - Shop products (S6): create, list with filters, view, edit, hide / show, delete,
// quick stock edit, low stock warning, up to 5 images per product
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { categoriesApi, productsApi, unitsApi, bulkApi, featureProduct } from '../../api';
import { assetUrl, downloadFile, errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { track } from '../../lib/analytics';
import { Badge, Button, Input, Modal, Pagination, Select, Table, Textarea, confirmAction } from '../../components/ui';

const shopCategories = categoriesApi('owner');
const EMPTY = { name: '', barcode: '', brand: '', price: '', salePrice: '', stock: '0', lowStockLevel: '5', unitId: '', categoryId: '', description: '', isActive: true, keepImages: [], images: [] };

const flatten = (nodes, depth = 0, out = []) => {
  nodes.forEach((n) => {
    out.push({ value: n.id, label: `${'— '.repeat(depth)}${n.name}` });
    flatten(n.children || [], depth + 1, out);
  });
  return out;
};

// Small inline stock editor: type a number and press Enter, or use - / +
function StockCell({ product, onSaved }) {
  const toast = useToast();
  const [value, setValue] = useState(product.stock);
  useEffect(() => setValue(product.stock), [product.stock]);

  const save = async (body) => {
    try {
      await productsApi.setStock(product.id, body);
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
      setValue(product.stock);
    }
  };

  return (
    <div className="flex items-center gap-1">
      <button className="h-7 w-7 rounded border" onClick={() => save({ adjust: -1 })} disabled={product.stock <= 0} aria-label="Less">−</button>
      <input
        className="field w-16 px-1 py-1 text-center"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save({ stock: Number(value) })}
        onBlur={() => Number(value) !== product.stock && save({ stock: Number(value) })}
      />
      <button className="h-7 w-7 rounded border" onClick={() => save({ adjust: 1 })} aria-label="More">+</button>
      {product.lowStock && <span className="ml-1 rounded bg-orange-100 px-1.5 text-xs text-orange-700">Low</span>}
    </div>
  );
}

export default function Products() {
  const toast = useToast();
  const [filters, setFilters] = useState({ q: '', categoryId: '', status: '', lowStock: '', sort: 'name', page: 1 });
  const [data, setData] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);
  const [lookups, setLookups] = useState({ categories: [], units: [] });
  const [lowCount, setLowCount] = useState(0);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([shopCategories.list(), unitsApi.list()])
      .then(([c, u]) => setLookups({ categories: flatten(c.items), units: u.items.map((x) => ({ value: x.id, label: `${x.name} (${x.code})` })) }))
      .catch((err) => toast.error(errorMessage(err)));
  }, [toast]);

  const load = useCallback(() => {
    setLoading(true);
    const t = setTimeout(() => {
      productsApi
        .list({ ...filters, limit: 20 })
        .then(setData)
        .catch((err) => toast.error(errorMessage(err)))
        .finally(() => setLoading(false));
      productsApi.lowStockCount().then((d) => setLowCount(d.count)).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [filters, toast]);

  useEffect(() => load(), [load]);

  const setFilter = (k) => (e) => setFilters({ ...filters, [k]: e.target.value, page: 1 });

  const openEdit = (p) =>
    setForm({
      ...EMPTY,
      id: p.id,
      name: p.name,
      barcode: p.barcode || '',
      brand: p.brand || '',
      price: p.price,
      salePrice: p.salePrice ?? '',
      stock: String(p.stock),
      lowStockLevel: String(p.lowStockLevel),
      unitId: p.unitId || '',
      categoryId: p.categoryId || '',
      description: p.description || '',
      isActive: p.isActive,
      keepImages: p.images || [],
      images: [],
    });

  const save = async (e) => {
    e.preventDefault();
    const total = form.keepImages.length + form.images.length;
    if (total > 5) return toast.error('Up to 5 images per product');
    setSaving(true);
    try {
      const { id, ...values } = form;
      if (id) await productsApi.update(id, values);
      else await productsApi.create(values);
      track(id ? 'product_update' : 'product_create', { price: Number(values.price || 0) });
      toast.success('Product saved');
      setForm(null);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const run = async (fn) => {
    try {
      const res = await fn();
      toast.success(res.message);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const setF = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  // ★ = featured: shown first on the shop page and in the home page sections (up to 12)
  const toggleFeatured = (p) => run(() => featureProduct(p.id, !p.isFeatured));

  const columns = [
    {
      key: 'star',
      title: '',
      render: (p) => (
        <button onClick={() => toggleFeatured(p)} title={p.isFeatured ? 'Featured (click to remove)' : 'Feature this product'} className={`text-xl ${p.isFeatured ? 'text-amber-400' : 'text-gray-300 hover:text-amber-300'}`}>
          ★
        </button>
      ),
    },
    { key: 'img', title: '', render: (p) => (p.images?.[0] ? <img src={assetUrl(p.images[0])} alt="" className="h-10 w-10 rounded object-cover" /> : <div className="h-10 w-10 rounded bg-gray-100" />) },
    {
      key: 'name',
      title: 'Product',
      render: (p) => (
        <div>
          <button className="font-medium text-brand-700" onClick={() => openEdit(p)}>{p.name}</button>
          <p className="text-xs text-gray-500">{[p.brand, p.barcode, p.category?.name].filter(Boolean).join(' · ')}</p>
        </div>
      ),
    },
    {
      key: 'price',
      title: 'Price',
      render: (p) =>
        p.finalPrice < Number(p.price) ? (
          <span>
            <span className="font-medium text-red-600">${p.finalPrice.toFixed(2)}</span> <s className="text-xs text-gray-400">${Number(p.price).toFixed(2)}</s>
          </span>
        ) : (
          `$${Number(p.price).toFixed(2)}`
        ),
    },
    { key: 'stock', title: 'Stock', render: (p) => <StockCell product={p} onSaved={load} /> },
    { key: 'status', title: 'Status', render: (p) => <Badge value={p.isActive ? 'active' : 'inactive'} /> },
    {
      key: 'a',
      title: '',
      render: (p) => (
        <div className="flex gap-3">
          <Button variant="link" onClick={() => openEdit(p)}>Edit</Button>
          <Button variant="link" onClick={() => run(() => productsApi.setActive(p.id, !p.isActive))}>{p.isActive ? 'Hide' : 'Show'}</Button>
          <Button variant="link" className="text-red-600" onClick={() => confirmAction(`Delete ${p.name}?`) && run(() => productsApi.remove(p.id))}>Delete</Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title mb-0">Products</h1>
        <div className="flex flex-wrap gap-2">
          <Link to="/owner/catalogue"><Button variant="secondary">Add from catalogue</Button></Link>
          <Link to="/owner/bulk"><Button variant="secondary">Bulk upload</Button></Link>
          <Button variant="secondary" onClick={() => downloadFile(bulkApi('owner').exportUrl, null, 'products.csv').catch((err) => toast.error(errorMessage(err)))}>Export CSV</Button>
          <Button onClick={() => setForm({ ...EMPTY })}>Add product</Button>
        </div>
      </div>

      {lowCount > 0 && (
        <button onClick={() => setFilters({ ...filters, lowStock: 'true', page: 1 })} className="mb-4 w-full rounded-md bg-orange-50 p-3 text-left text-sm text-orange-800">
          {lowCount} product(s) are low on stock. Click to see them.
        </button>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-5">
        <Input className="sm:col-span-2" placeholder="Search name, barcode, brand" value={filters.q} onChange={setFilter('q')} />
        <Select placeholder="All categories" value={filters.categoryId} onChange={setFilter('categoryId')} options={[{ value: 'none', label: 'No category' }, ...lookups.categories]} />
        <Select placeholder="All status" value={filters.status} onChange={setFilter('status')} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Hidden' }]} />
        <Select value={filters.sort} onChange={setFilter('sort')} options={[{ value: 'name', label: 'Sort: Name' }, { value: 'newest', label: 'Newest' }, { value: 'stock', label: 'Lowest stock' }, { value: 'featured', label: 'Featured first' }, { value: 'price_asc', label: 'Price low-high' }, { value: 'price_desc', label: 'Price high-low' }]} />
      </div>
      {filters.lowStock && (
        <p className="mb-2 text-sm">
          Showing low stock only. <Button variant="link" onClick={() => setFilters({ ...filters, lowStock: '', page: 1 })}>Show all</Button>
        </p>
      )}

      <Table columns={columns} rows={data.items} loading={loading} empty="No products yet. Add one, pick from the catalogue, or upload a file." />
      <Pagination pagination={data.pagination} onPage={(page) => setFilters({ ...filters, page })} />

      <Modal open={!!form} title={form?.id ? 'Edit product' : 'Add product'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-3">
            <Input label="Name" required value={form.name} onChange={setF('name')} />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Price ($)" type="number" min="0" step="0.01" required value={form.price} onChange={setF('price')} />
              <Input label="Sale price ($, optional)" type="number" min="0" step="0.01" value={form.salePrice} onChange={setF('salePrice')} />
              <Input label="Stock" type="number" min="0" step="1" value={form.stock} onChange={setF('stock')} />
              <Input label="Low stock warning at" type="number" min="0" step="1" value={form.lowStockLevel} onChange={setF('lowStockLevel')} />
              <Select label="Category" placeholder="None" value={form.categoryId} onChange={setF('categoryId')} options={lookups.categories} />
              <Select label="Unit" placeholder="None" value={form.unitId} onChange={setF('unitId')} options={lookups.units} />
              <Input label="Barcode" value={form.barcode} onChange={setF('barcode')} />
              <Input label="Brand" value={form.brand} onChange={setF('brand')} />
            </div>
            <Textarea label="Description" value={form.description} onChange={setF('description')} />

            <div>
              <label className="label">Images (up to 5)</label>
              <div className="mb-2 flex flex-wrap gap-2">
                {form.keepImages.map((img) => (
                  <div key={img} className="relative">
                    <img src={assetUrl(img)} alt="" className="h-16 w-16 rounded object-cover" />
                    <button type="button" className="absolute -right-1 -top-1 h-5 w-5 rounded-full bg-red-600 text-xs text-white" onClick={() => setForm({ ...form, keepImages: form.keepImages.filter((x) => x !== img) })} aria-label="Remove image">×</button>
                  </div>
                ))}
                {form.images.map((f, i) => (
                  <div key={i} className="relative">
                    <img src={URL.createObjectURL(f)} alt="" className="h-16 w-16 rounded object-cover opacity-80" />
                    <button type="button" className="absolute -right-1 -top-1 h-5 w-5 rounded-full bg-red-600 text-xs text-white" onClick={() => setForm({ ...form, images: form.images.filter((_, j) => j !== i) })} aria-label="Remove image">×</button>
                  </div>
                ))}
              </div>
              <input type="file" accept="image/*" multiple onChange={(e) => setForm({ ...form, images: [...form.images, ...Array.from(e.target.files)] })} />
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Visible to buyers
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
              <Button type="submit" loading={saving}>Save</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
