// Week 11 - Admin: general settings, email templates, static pages, activity log (S14)
import { useCallback, useEffect, useState } from 'react';
import { activityApi, pagesApi, settingsApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Badge, Button, Input, Modal, Pagination, Table, Textarea, confirmAction } from '../../components/ui';
import { dateTime } from '../../components/orders';

const TEMPLATES = [
  { key: 'order_status', title: 'Order status changed', help: 'Sent when the shop accepts, packs, readies, completes, rejects or cancels an order.' },
  { key: 'order_changed', title: 'Order items changed', help: 'Sent when the shop removes or lowers items (for example, out of stock).' },
];
const PLACEHOLDERS = '{{name}} {{orderNumber}} {{shopName}} {{statusLabel}} {{note}} {{changes}} {{total}} {{trackUrl}} {{platformName}}';

export function Settings() {
  const toast = useToast();
  const [values, setValues] = useState(null);
  const [defaults, setDefaults] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    settingsApi
      .all()
      .then((d) => {
        setValues(d.settings);
        setDefaults(d.defaults);
      })
      .catch((err) => toast.error(errorMessage(err)));
  }, [toast]);

  const set = (k) => (e) => setValues({ ...values, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await settingsApi.save(values);
      setValues(res.data.settings);
      toast.success(res.message);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (!values) return <p className="text-gray-500">Loading...</p>;
  return (
    <form onSubmit={save} className="max-w-3xl space-y-5">
      <h1 className="page-title">Settings</h1>
      <div className="card space-y-3">
        <h2 className="font-semibold">General</h2>
        <Input label="Platform name" value={values.platformName} onChange={set('platformName')} />
        <Input label="Logo URL (optional)" value={values.logo} onChange={set('logo')} />
        <Input label="Contact email (shown in the top bar and footer)" type="email" value={values.contactEmail} onChange={set('contactEmail')} />
        <Input label="Customer support phone (shown in the header and footer)" value={values.contactPhone || ''} onChange={set('contactPhone')} />
      </div>

      {TEMPLATES.map((t) => (
        <div key={t.key} className="card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Email: {t.title}</h2>
            <Button
              type="button"
              variant="link"
              onClick={() => setValues({ ...values, [`email.${t.key}.subject`]: defaults[`email.${t.key}.subject`], [`email.${t.key}.body`]: defaults[`email.${t.key}.body`] })}
            >
              Reset to default
            </Button>
          </div>
          <p className="text-xs text-gray-500">{t.help}</p>
          <Input label="Subject" value={values[`email.${t.key}.subject`]} onChange={set(`email.${t.key}.subject`)} />
          <Textarea label="Message" rows={7} value={values[`email.${t.key}.body`]} onChange={set(`email.${t.key}.body`)} />
        </div>
      ))}
      <p className="text-xs text-gray-500">You can use these in templates: {PLACEHOLDERS}</p>
      <Button type="submit" loading={saving}>Save settings</Button>
    </form>
  );
}

const EMPTY_PAGE = { title: '', slug: '', content: '', isPublished: true };

export function Pages() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(null);

  const load = useCallback(() => {
    pagesApi.list().then((d) => setItems(d.items)).catch((err) => toast.error(errorMessage(err)));
  }, [toast]);
  useEffect(() => load(), [load]);

  const save = async (e) => {
    e.preventDefault();
    try {
      const { id, title, slug, content, isPublished } = form;
      const body = { title, slug, content, isPublished };
      const res = id ? await pagesApi.update(id, body) : await pagesApi.create(body);
      toast.success(res.message);
      setForm(null);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const remove = async (p) => {
    if (!confirmAction(`Delete page "${p.title}"?`)) return;
    try {
      await pagesApi.remove(p.id);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="max-w-4xl">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="page-title mb-0">Pages</h1>
        <Button onClick={() => setForm({ ...EMPTY_PAGE })}>Add page</Button>
      </div>
      <Table
        rows={items}
        empty="No pages yet"
        columns={[
          { key: 'title', title: 'Title' },
          { key: 'slug', title: 'URL', render: (p) => <a className="text-brand-700" href={`/page/${p.slug}`} target="_blank" rel="noreferrer">/page/{p.slug}</a> },
          { key: 'isPublished', title: 'Status', render: (p) => <Badge value={p.isPublished ? 'active' : 'inactive'} /> },
          {
            key: 'a',
            title: '',
            render: (p) => (
              <div className="flex gap-3">
                <Button variant="link" onClick={() => setForm({ ...p, content: p.content || '' })}>Edit</Button>
                <Button variant="link" className="text-red-600" onClick={() => remove(p)}>Delete</Button>
              </div>
            ),
          },
        ]}
      />
      <Modal open={!!form} title={form?.id ? 'Edit page' : 'Add page'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-3">
            <Input label="Title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <Input label="URL (leave empty to use the title)" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
            <Textarea label="Content (plain text; blank lines make new paragraphs)" rows={10} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isPublished} onChange={(e) => setForm({ ...form, isPublished: e.target.checked })} /> Published
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function ActivityLog() {
  const toast = useToast();
  const [filters, setFilters] = useState({ q: '', from: '', to: '', page: 1 });
  const [data, setData] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const t = setTimeout(() => {
      activityApi
        .list(filters)
        .then(setData)
        .catch((err) => toast.error(errorMessage(err)))
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [filters, toast]);

  const set = (k) => (e) => setFilters({ ...filters, [k]: e.target.value, page: 1 });
  return (
    <div>
      <h1 className="page-title">Activity log</h1>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Input placeholder="Search action, e.g. approve or /orders" value={filters.q} onChange={set('q')} />
        <Input type="date" value={filters.from} onChange={set('from')} />
        <Input type="date" value={filters.to} onChange={set('to')} />
      </div>
      <Table
        loading={loading}
        rows={data.items}
        columns={[
          { key: 'createdAt', title: 'When', render: (l) => dateTime(l.createdAt) },
          { key: 'user', title: 'Who', render: (l) => (l.user ? `${l.user.name} (${l.role})` : '-') },
          { key: 'action', title: 'Action', render: (l) => <code className="text-xs">{l.action}</code> },
          { key: 'entityId', title: 'Record' },
          { key: 'shopId', title: 'Shop' },
          { key: 'ip', title: 'IP' },
        ]}
      />
      <Pagination pagination={data.pagination} onPage={(page) => setFilters({ ...filters, page })} />
    </div>
  );
}
