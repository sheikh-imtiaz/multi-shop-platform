// Week 4 Days 16-17 - Category management (S4)
// Used twice: scope="admin" for global categories, scope="owner" for the shop's own categories.
// Functions: create, list (tree), view, edit, activate / hide, delete, reorder (up / down buttons).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { categoriesApi } from '../../api';
import { assetUrl, errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Badge, Button, Input, Modal, Select, confirmAction } from '../../components/ui';

const EMPTY = { name: '', parentId: '', image: null, isActive: true };

// Flatten the tree for the "Parent" dropdown: "Dairy", "— Milk"
function flatten(nodes, depth = 0, out = []) {
  nodes.forEach((n) => {
    out.push({ ...n, depth });
    flatten(n.children || [], depth + 1, out);
  });
  return out;
}

export default function CategoryManager({ scope }) {
  const api = useMemo(() => categoriesApi(scope), [scope]);
  const toast = useToast();
  const [tree, setTree] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    api
      .list()
      .then((d) => setTree(d.items))
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [api, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const flat = flatten(tree);

  const run = async (fn) => {
    try {
      const res = await fn();
      if (res?.message) toast.success(res.message);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const values = { name: form.name, parentId: form.parentId || '', isActive: form.isActive };
      if (form.image instanceof File) values.image = form.image;
      if (form.id) await api.update(form.id, values);
      else await api.create(values);
      toast.success('Category saved');
      setForm(null);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  // Swap a category with its neighbour on the same level, then save both positions
  const move = (siblings, index, direction) => {
    const other = index + direction;
    if (other < 0 || other >= siblings.length) return;
    const list = [...siblings];
    [list[index], list[other]] = [list[other], list[index]];
    run(() => api.reorder(list.map((c, i) => ({ id: c.id, sortOrder: i + 1 }))));
  };

  const openView = async (id) => {
    try {
      setViewing(await api.view(id));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  // Draw one level of the tree, then its children (indented)
  const renderLevel = (nodes, depth = 0) =>
    nodes.map((c, i) => (
      <div key={c.id}>
        <div className="flex items-center gap-3 border-b py-2" style={{ paddingLeft: depth * 24 }}>
          <div className="flex flex-col text-xs text-gray-400">
            <button onClick={() => move(nodes, i, -1)} disabled={i === 0} className="disabled:opacity-30" aria-label="Move up">▲</button>
            <button onClick={() => move(nodes, i, 1)} disabled={i === nodes.length - 1} className="disabled:opacity-30" aria-label="Move down">▼</button>
          </div>
          {c.image && <img src={assetUrl(c.image)} alt="" className="h-8 w-8 rounded object-cover" />}
          <button className="flex-1 text-left font-medium" onClick={() => openView(c.id)}>{c.name}</button>
          {!c.isActive && <Badge value="inactive" />}
          <div className="flex gap-3 text-sm">
            <Button variant="link" onClick={() => setForm({ ...EMPTY, parentId: c.id })}>+ Sub</Button>
            <Button variant="link" onClick={() => setForm({ id: c.id, name: c.name, parentId: c.parentId || '', image: null, isActive: c.isActive })}>Edit</Button>
            <Button variant="link" onClick={() => run(() => api.setActive(c.id, !c.isActive))}>{c.isActive ? 'Hide' : 'Show'}</Button>
            <Button variant="link" className="text-red-600" onClick={() => confirmAction(`Delete ${c.name}?`) && run(() => api.remove(c.id))}>Delete</Button>
          </div>
        </div>
        {c.children?.length > 0 && renderLevel(c.children, depth + 1)}
      </div>
    ));

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="page-title mb-0">{scope === 'admin' ? 'Global categories' : 'My shop categories'}</h1>
        <Button onClick={() => setForm({ ...EMPTY })}>Add category</Button>
      </div>
      <div className="card">
        {loading && <p className="text-gray-500">Loading...</p>}
        {!loading && tree.length === 0 && <p className="text-gray-500">No categories yet.</p>}
        {renderLevel(tree)}
      </div>

      <Modal open={!!form} title={form?.id ? 'Edit category' : 'Add category'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-3">
            <Input label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Select
              label="Parent category"
              placeholder="None (top level)"
              value={form.parentId}
              onChange={(e) => setForm({ ...form, parentId: e.target.value })}
              // A category cannot be its own parent
              options={flat.filter((c) => c.id !== form.id).map((c) => ({ value: c.id, label: `${'— '.repeat(c.depth)}${c.name}` }))}
            />
            <div>
              <label className="label">Image</label>
              <input type="file" accept="image/*" onChange={(e) => setForm({ ...form, image: e.target.files[0] })} />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Active (visible to buyers)
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
              <Button type="submit" loading={saving}>Save</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!viewing} title={viewing?.category.name} onClose={() => setViewing(null)}>
        {viewing && (
          <div className="space-y-2 text-sm">
            <p><b>Status:</b> {viewing.category.isActive ? 'Active' : 'Hidden'}</p>
            <p><b>Products:</b> {viewing.productCount}</p>
            <p><b>Sub-categories:</b> {viewing.children.map((c) => c.name).join(', ') || 'None'}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
