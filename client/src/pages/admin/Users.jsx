// Week 3 Day 11 - Admin user management (S2): list, view, create, edit, activate / deactivate, delete
import { useCallback, useEffect, useState } from 'react';
import { usersApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Badge, Button, Input, Modal, Pagination, Select, Table, confirmAction } from '../../components/ui';

const ROLE_OPTIONS = ['admin', 'owner', 'staff', 'buyer'].map((r) => ({ value: r, label: r }));
const EMPTY = { name: '', email: '', phone: '', password: '', role: 'owner' };

export default function Users() {
  const toast = useToast();
  const [filters, setFilters] = useState({ q: '', role: '', status: '', page: 1 });
  const [data, setData] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null); // null = modal closed; { ...values, id? } = open
  const [viewing, setViewing] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    usersApi
      .list(filters)
      .then(setData)
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [filters, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const setFilter = (k) => (e) => setFilters({ ...filters, [k]: e.target.value, page: 1 });

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (form.id) {
        const { name, email, phone, role } = form;
        await usersApi.update(form.id, { name, email, phone, role });
      } else {
        await usersApi.create(form);
      }
      toast.success('User saved');
      setForm(null);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  // Run an action, show the result and reload the list
  const run = async (fn) => {
    try {
      const res = await fn();
      toast.success(res.message);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const openView = async (id) => {
    try {
      setViewing(await usersApi.view(id));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const columns = [
    { key: 'name', title: 'Name' },
    { key: 'email', title: 'Email' },
    { key: 'role', title: 'Role' },
    { key: 'status', title: 'Status', render: (u) => <Badge value={u.status} /> },
    {
      key: 'actions',
      title: '',
      render: (u) => (
        <div className="flex gap-3 text-sm">
          <Button variant="link" onClick={() => openView(u.id)}>View</Button>
          <Button variant="link" onClick={() => setForm({ ...EMPTY, ...u, phone: u.phone || '' })}>Edit</Button>
          <Button variant="link" onClick={() => run(() => usersApi.setStatus(u.id, u.status === 'active' ? 'inactive' : 'active'))}>
            {u.status === 'active' ? 'Deactivate' : 'Activate'}
          </Button>
          <Button variant="link" className="text-red-600" onClick={() => confirmAction(`Delete ${u.name}?`) && run(() => usersApi.remove(u.id))}>
            Delete
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="page-title mb-0">Users</h1>
        <Button onClick={() => setForm({ ...EMPTY })}>Add user</Button>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Input placeholder="Search name or email" value={filters.q} onChange={setFilter('q')} />
        <Select value={filters.role} onChange={setFilter('role')} placeholder="All roles" options={ROLE_OPTIONS} />
        <Select
          value={filters.status}
          onChange={setFilter('status')}
          placeholder="All status"
          options={[{ value: 'active', label: 'active' }, { value: 'inactive', label: 'inactive' }]}
        />
      </div>

      <Table columns={columns} rows={data.items} loading={loading} />
      <Pagination pagination={data.pagination} onPage={(page) => setFilters({ ...filters, page })} />

      {/* Create / edit */}
      <Modal open={!!form} title={form?.id ? 'Edit user' : 'Add user'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-3">
            <Input label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Select
              label="Role"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              // New users can only be admin or owner (staff are added by owners, buyers sign up)
              options={form.id ? ROLE_OPTIONS : ROLE_OPTIONS.slice(0, 2)}
            />
            {!form.id && (
              <Input label="Password" type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
              <Button type="submit" loading={saving}>Save</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* View */}
      <Modal open={!!viewing} title="User details" onClose={() => setViewing(null)}>
        {viewing && (
          <dl className="grid grid-cols-3 gap-2 text-sm">
            <dt className="text-gray-500">Name</dt><dd className="col-span-2">{viewing.user.name}</dd>
            <dt className="text-gray-500">Email</dt><dd className="col-span-2">{viewing.user.email}</dd>
            <dt className="text-gray-500">Phone</dt><dd className="col-span-2">{viewing.user.phone || '-'}</dd>
            <dt className="text-gray-500">Role</dt><dd className="col-span-2">{viewing.user.role}</dd>
            <dt className="text-gray-500">Verified</dt><dd className="col-span-2">{viewing.user.emailVerified ? 'Yes' : 'No'}</dd>
            <dt className="text-gray-500">Shop</dt><dd className="col-span-2">{viewing.shop ? `${viewing.shop.name} (${viewing.shop.status})` : '-'}</dd>
            <dt className="text-gray-500">Orders</dt><dd className="col-span-2">{viewing.orderCount}</dd>
          </dl>
        )}
      </Modal>
    </div>
  );
}
