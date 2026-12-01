// Week 8 Day 36 - Address book: add, list, edit, delete, set default
import { useCallback, useEffect, useState } from 'react';
import { addressesApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Button, Input, Modal, confirmAction } from '../../components/ui';

const EMPTY = { label: '', line1: '', suburb: '', city: '', postcode: '', phone: '' };

export default function Addresses() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(null);

  const load = useCallback(() => {
    addressesApi.list().then((d) => setItems(d.items)).catch((err) => toast.error(errorMessage(err)));
  }, [toast]);
  useEffect(() => load(), [load]);

  const run = async (fn) => {
    try {
      const res = await fn();
      toast.success(res.message);
      load();
      return true;
    } catch (err) {
      toast.error(errorMessage(err));
      return false;
    }
  };

  const save = async (e) => {
    e.preventDefault();
    const { id, ...body } = form;
    const done = await run(() => (id ? addressesApi.update(id, body) : addressesApi.create(body)));
    if (done) setForm(null);
  };

  const setF = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="max-w-3xl">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="page-title mb-0">My addresses</h1>
        <Button onClick={() => setForm({ ...EMPTY })}>Add address</Button>
      </div>
      {items.length === 0 && <p className="text-gray-500">No saved addresses yet.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((a) => (
          <div key={a.id} className={`card ${a.isDefault ? 'border-brand-500' : ''}`}>
            <p className="font-medium">
              {a.label || 'Address'} {a.isDefault && <span className="ml-1 rounded bg-brand-100 px-2 text-xs text-brand-700">Default</span>}
            </p>
            <p className="text-sm text-gray-600">{[a.line1, a.suburb, a.city, a.postcode].filter(Boolean).join(', ')}</p>
            {a.phone && <p className="text-sm text-gray-500">{a.phone}</p>}
            <div className="mt-3 flex gap-3 text-sm">
              <Button variant="link" onClick={() => setForm({ ...EMPTY, ...a })}>Edit</Button>
              {!a.isDefault && <Button variant="link" onClick={() => run(() => addressesApi.update(a.id, { isDefault: true }))}>Make default</Button>}
              <Button variant="link" className="text-red-600" onClick={() => confirmAction('Delete this address?') && run(() => addressesApi.remove(a.id))}>Delete</Button>
            </div>
          </div>
        ))}
      </div>

      <Modal open={!!form} title={form?.id ? 'Edit address' : 'Add address'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-3">
            <Input label="Label (e.g. Home, Work)" value={form.label || ''} onChange={setF('label')} />
            <Input label="Street address" required value={form.line1} onChange={setF('line1')} />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Suburb" value={form.suburb || ''} onChange={setF('suburb')} />
              <Input label="City" required value={form.city} onChange={setF('city')} />
              <Input label="Postcode" value={form.postcode || ''} onChange={setF('postcode')} />
              <Input label="Phone" value={form.phone || ''} onChange={setF('phone')} />
            </div>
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
