// Week 4 Day 18 - Units list (S14): create, edit, delete
import { useCallback, useEffect, useState } from 'react';
import { unitsApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Button, Input, Table, confirmAction } from '../../components/ui';

export default function Units() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ id: null, name: '', code: '' });

  const load = useCallback(() => {
    unitsApi
      .list()
      .then((d) => setItems(d.items))
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (e) => {
    e.preventDefault();
    try {
      const body = { name: form.name, code: form.code };
      const res = form.id ? await unitsApi.update(form.id, body) : await unitsApi.create(body);
      toast.success(res.message);
      setForm({ id: null, name: '', code: '' });
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const remove = async (u) => {
    if (!confirmAction(`Delete unit ${u.name}?`)) return;
    try {
      await unitsApi.remove(u.id);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="max-w-2xl">
      <h1 className="page-title">Units</h1>
      {/* Same small form for add and edit */}
      <form onSubmit={save} className="card mb-4 flex flex-wrap items-end gap-3">
        <Input label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input label="Code" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        <Button type="submit">{form.id ? 'Update' : 'Add unit'}</Button>
        {form.id && <Button type="button" variant="secondary" onClick={() => setForm({ id: null, name: '', code: '' })}>Cancel</Button>}
      </form>
      <Table
        loading={loading}
        rows={items}
        columns={[
          { key: 'name', title: 'Name' },
          { key: 'code', title: 'Code' },
          {
            key: 'a',
            title: '',
            render: (u) => (
              <div className="flex gap-3">
                <Button variant="link" onClick={() => setForm(u)}>Edit</Button>
                <Button variant="link" className="text-red-600" onClick={() => remove(u)}>Delete</Button>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
