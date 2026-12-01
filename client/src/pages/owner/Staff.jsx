// Week 3 Day 15 - Staff management (S3): add, edit, activate / deactivate, remove
import { useCallback, useEffect, useState } from 'react';
import { staffApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Badge, Button, Input, Modal, Table, confirmAction } from '../../components/ui';

const EMPTY = { name: '', email: '', phone: '', password: '' };

export default function Staff() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);

  const load = useCallback(() => {
    staffApi
      .list()
      .then((d) => setItems(d.items))
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (fn) => {
    try {
      const res = await fn();
      toast.success(res.message);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const save = async (e) => {
    e.preventDefault();
    await run(() => (form.id ? staffApi.update(form.id, { name: form.name, phone: form.phone }) : staffApi.create(form)));
    setForm(null);
  };

  return (
    <div className="max-w-4xl">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="page-title mb-0">Staff</h1>
        <Button onClick={() => setForm({ ...EMPTY })}>Add staff</Button>
      </div>
      <Table
        loading={loading}
        rows={items}
        empty="No staff yet. Staff can log in and help manage your shop."
        columns={[
          { key: 'name', title: 'Name' },
          { key: 'email', title: 'Email' },
          { key: 'phone', title: 'Phone' },
          { key: 'status', title: 'Status', render: (u) => <Badge value={u.status} /> },
          {
            key: 'a',
            title: '',
            render: (u) => (
              <div className="flex gap-3">
                <Button variant="link" onClick={() => setForm({ id: u.id, name: u.name, phone: u.phone || '' })}>Edit</Button>
                <Button variant="link" onClick={() => run(() => staffApi.update(u.id, { status: u.status === 'active' ? 'inactive' : 'active' }))}>
                  {u.status === 'active' ? 'Deactivate' : 'Activate'}
                </Button>
                <Button variant="link" className="text-red-600" onClick={() => confirmAction(`Remove ${u.name}?`) && run(() => staffApi.remove(u.id))}>
                  Remove
                </Button>
              </div>
            ),
          },
        ]}
      />

      <Modal open={!!form} title={form?.id ? 'Edit staff' : 'Add staff'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-3">
            <Input label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            {!form.id && <Input label="Email (login)" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            {!form.id && (
              <Input label="Temporary password" type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
