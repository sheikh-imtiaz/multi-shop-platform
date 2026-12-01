// Week 4 Days 18-19 - Shared product catalogue (S5)
// Admin: create, list, view, edit, delete. Owner / staff: list and view only (readOnly).
// In week 5, owners will add these products to their shop from this page.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { catalogueApi, categoriesApi, unitsApi, productsApi } from '../../api';
import { assetUrl, errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Button, Input, Modal, Pagination, Select, Table, Textarea, confirmAction } from '../../components/ui';

const EMPTY = { name: '', barcode: '', brand: '', unitId: '', categoryId: '', description: '', image: null };
const globalCategories = categoriesApi('admin');

// Flatten category tree into dropdown options
const toOptions = (nodes, depth = 0, out = []) => {
  nodes.forEach((n) => {
    out.push({ value: n.id, label: `${'— '.repeat(depth)}${n.name}` });
    toOptions(n.children || [], depth + 1, out);
  });
  return out;
};

// Week 5 Day 22: owners select catalogue products, set price and stock, and copy them into their shop
function AddToShopModal({ selected, onClose, onDone }) {
  const toast = useToast();
  const [rows, setRows] = useState(() => selected.map((p) => ({ catalogueProductId: p.id, name: p.name, price: '', stock: '0' })));
  const [categoryId, setCategoryId] = useState('');
  const [categories, setCategories] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    categoriesApi('owner').list().then((d) => setCategories(toOptions(d.items))).catch(() => {});
  }, []);

  const setRow = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await productsApi.addFromCatalogue({
        categoryId: categoryId || null,
        items: rows.map((r) => ({ catalogueProductId: r.catalogueProductId, price: Number(r.price), stock: Number(r.stock) })),
      });
      toast.success(res.message);
      if (res.data.skipped.length) toast.error(`Skipped: ${res.data.skipped.map((s) => `${s.name || s.id} (${s.reason})`).join(', ')}`);
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open title={`Add ${rows.length} product(s) to my shop`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Select label="Put them in my category (optional)" placeholder="No category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} options={categories} />
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {rows.map((r, i) => (
            <div key={r.catalogueProductId} className="grid grid-cols-5 items-center gap-2 text-sm">
              <span className="col-span-3 truncate">{r.name}</span>
              <input className="field" type="number" min="0" step="0.01" required placeholder="Price" value={r.price} onChange={(e) => setRow(i, 'price', e.target.value)} />
              <input className="field" type="number" min="0" step="1" placeholder="Stock" value={r.stock} onChange={(e) => setRow(i, 'stock', e.target.value)} />
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>Add to shop</Button>
        </div>
      </form>
    </Modal>
  );
}

export default function Catalogue({ readOnly = false, canAdd = false }) {
  const toast = useToast();
  const [picked, setPicked] = useState(new Map()); // id -> product (owner selection)
  const [inShop, setInShop] = useState(new Set()); // catalogue ids already in my shop
  const [adding, setAdding] = useState(false);

  const loadInShop = useCallback(() => {
    if (canAdd) productsApi.catalogueIds().then((d) => setInShop(new Set(d.items))).catch(() => {});
  }, [canAdd]);
  useEffect(() => loadInShop(), [loadInShop]);

  const togglePick = (p) => {
    const next = new Map(picked);
    if (next.has(p.id)) next.delete(p.id);
    else next.set(p.id, p);
    setPicked(next);
  };
  const [filters, setFilters] = useState({ q: '', categoryId: '', brand: '', page: 1 });
  const [data, setData] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);
  const [lookups, setLookups] = useState({ categories: [], units: [], brands: [] });
  const [form, setForm] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [saving, setSaving] = useState(false);

  // Dropdown data. Owners cannot call the admin category API, so for them we only load brands and units.
  useEffect(() => {
    const calls = [unitsApi.list(), catalogueApi.brands(), readOnly ? Promise.resolve({ items: [] }) : globalCategories.list()];
    Promise.all(calls)
      .then(([u, b, c]) => setLookups({ units: u.items, brands: b.items, categories: toOptions(c.items) }))
      .catch((err) => toast.error(errorMessage(err)));
  }, [readOnly, toast]);

  const load = useCallback(() => {
    setLoading(true);
    const t = setTimeout(() => {
      catalogueApi
        .list({ ...filters, limit: 20 })
        .then(setData)
        .catch((err) => toast.error(errorMessage(err)))
        .finally(() => setLoading(false));
    }, 300); // wait for typing to stop
    return () => clearTimeout(t);
  }, [filters, toast]);

  useEffect(() => load(), [load]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { id, image, ...values } = form;
      if (image instanceof File) values.image = image;
      if (id) await catalogueApi.update(id, values);
      else await catalogueApi.create(values);
      toast.success('Product saved');
      setForm(null);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (p) => {
    if (!confirmAction(`Delete ${p.name}? Shops that already use it keep their copy.`)) return;
    try {
      await catalogueApi.remove(p.id);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const editForm = (p) =>
    setForm({
      id: p.id,
      name: p.name,
      barcode: p.barcode || '',
      brand: p.brand || '',
      unitId: p.unitId || '',
      categoryId: p.categoryId || '',
      description: p.description || '',
      image: null,
    });

  const setF = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const columns = [
    { key: 'image', title: '', render: (p) => (p.image ? <img src={assetUrl(p.image)} alt="" className="h-10 w-10 rounded object-cover" /> : <div className="h-10 w-10 rounded bg-gray-100" />) },
    { key: 'name', title: 'Name', render: (p) => <button className="font-medium text-brand-700" onClick={() => setViewing(p)}>{p.name}</button> },
    { key: 'brand', title: 'Brand' },
    { key: 'barcode', title: 'Barcode' },
    { key: 'category', title: 'Category', render: (p) => p.category?.name || '-' },
    { key: 'unit', title: 'Unit', render: (p) => p.unit?.code || '-' },
  ];
  if (canAdd) {
    // First column: tick box, or "In shop" if already added
    columns.unshift({
      key: 'pick',
      title: '',
      render: (p) =>
        inShop.has(p.id) ? (
          <span className="text-xs text-green-700">In shop</span>
        ) : (
          <input type="checkbox" checked={picked.has(p.id)} onChange={() => togglePick(p)} aria-label={`Select ${p.name}`} />
        ),
    });
  }
  if (!readOnly) {
    columns.push({
      key: 'a',
      title: '',
      render: (p) => (
        <div className="flex gap-3">
          <Button variant="link" onClick={() => editForm(p)}>Edit</Button>
          <Button variant="link" className="text-red-600" onClick={() => remove(p)}>Delete</Button>
        </div>
      ),
    });
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="page-title mb-0">Shared catalogue</h1>
        <div className="flex gap-2">
          {!readOnly && <Link to="/admin/bulk"><Button variant="secondary">Bulk upload</Button></Link>}
          {!readOnly && <Button onClick={() => setForm({ ...EMPTY })}>Add product</Button>}
          {canAdd && (
            <Button disabled={!picked.size} onClick={() => setAdding(true)}>
              Add selected to my shop ({picked.size})
            </Button>
          )}
        </div>
      </div>
      {adding && (
        <AddToShopModal
          selected={[...picked.values()]}
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            setPicked(new Map());
            loadInShop();
          }}
        />
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Input placeholder="Search name, barcode, brand" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value, page: 1 })} />
        {!readOnly && (
          <Select placeholder="All categories" value={filters.categoryId} options={lookups.categories} onChange={(e) => setFilters({ ...filters, categoryId: e.target.value, page: 1 })} />
        )}
        <Select placeholder="All brands" value={filters.brand} options={lookups.brands.map((b) => ({ value: b, label: b }))} onChange={(e) => setFilters({ ...filters, brand: e.target.value, page: 1 })} />
      </div>

      <Table columns={columns} rows={data.items} loading={loading} empty="No products in the catalogue yet" />
      <Pagination pagination={data.pagination} onPage={(page) => setFilters({ ...filters, page })} />

      <Modal open={!!form} title={form?.id ? 'Edit product' : 'Add product'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-3">
            <Input label="Name" required value={form.name} onChange={setF('name')} />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Barcode" value={form.barcode} onChange={setF('barcode')} />
              <Input label="Brand" value={form.brand} onChange={setF('brand')} />
              <Select label="Unit" placeholder="Choose" value={form.unitId} onChange={setF('unitId')} options={lookups.units.map((u) => ({ value: u.id, label: `${u.name} (${u.code})` }))} />
              <Select label="Category" placeholder="Choose" value={form.categoryId} onChange={setF('categoryId')} options={lookups.categories} />
            </div>
            <Textarea label="Description" value={form.description} onChange={setF('description')} />
            <div>
              <label className="label">Image</label>
              <input type="file" accept="image/*" onChange={(e) => setForm({ ...form, image: e.target.files[0] })} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
              <Button type="submit" loading={saving}>Save</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!viewing} title={viewing?.name} onClose={() => setViewing(null)}>
        {viewing && (
          <div className="space-y-2 text-sm">
            {viewing.image && <img src={assetUrl(viewing.image)} alt="" className="h-40 w-full rounded object-contain" />}
            <p><b>Brand:</b> {viewing.brand || '-'}</p>
            <p><b>Barcode:</b> {viewing.barcode || '-'}</p>
            <p><b>Category:</b> {viewing.category?.name || '-'}</p>
            <p><b>Unit:</b> {viewing.unit?.name || '-'}</p>
            <p>{viewing.description}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
