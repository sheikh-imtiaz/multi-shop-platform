// One editor for every kind of content (banners, home sections, blog posts, brands, shop promotions).
// Each page passes a config: which fields the form has and which columns the table shows.
//
// field types: text, textarea, number, select, checkbox, date, theme, image
import { useCallback, useEffect, useMemo, useState } from 'react';
import { contentApi } from '../api';
import { assetUrl, errorMessage } from '../api/client';
import { useToast } from './Toast';
import { track } from '../lib/analytics';
import { Badge, Button, Input, Modal, Select, Table, Textarea, confirmAction } from './ui';
import { EmojiArt, THEMES, THEME_NAMES, ThemedBox } from './content';

// Small live preview of a banner / tile while editing
export function BannerPreview({ item }) {
  return (
    <ThemedBox item={item} className="flex min-h-[7rem] items-center justify-between gap-3 p-4 text-white">
      <div className="min-w-0">
        {item.subtitle && <p className="text-[11px] uppercase">{item.subtitle}</p>}
        <p className="truncate text-lg font-bold">{item.title || item.badgeText || 'Title'}</p>
        {item.priceText && <p className="text-sm">{item.priceText}</p>}
        {item.text && <p className="line-clamp-2 text-xs text-white/90">{item.text}</p>}
        {item.buttonText && <p className="mt-1 text-[11px] font-medium uppercase underline">{item.buttonText}</p>}
      </div>
      {!item.image && <EmojiArt emoji={item.emoji} className="shrink-0 text-4xl" />}
    </ThemedBox>
  );
}

function ThemePicker({ value, onChange }) {
  return (
    <div>
      <label className="label">Colour (used when there is no picture)</label>
      <div className="flex flex-wrap gap-2">
        {THEME_NAMES.map((t) => (
          <button key={t} type="button" title={t} onClick={() => onChange(t)} className={`h-8 w-8 rounded-full bg-gradient-to-br ${THEMES[t]} ${value === t ? 'ring-2 ring-gray-900 ring-offset-2' : ''}`} />
        ))}
      </div>
    </div>
  );
}

const toDateInput = (v) => (v ? new Date(v).toISOString().slice(0, 10) : '');

export default function ContentManager({ title, help, base, fields, columns, defaults, listParams, preview, emptyText }) {
  const api = useMemo(() => contentApi(base), [base]);
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const paramsKey = JSON.stringify(listParams || {});

  const load = useCallback(() => {
    setLoading(true);
    api
      .list(JSON.parse(paramsKey))
      .then((d) => setItems(d.items))
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [api, paramsKey, toast]);
  useEffect(() => load(), [load]);

  const open = (item) => {
    // Turn saved values into form values (dates as YYYY-MM-DD, nulls as '')
    const values = { ...defaults };
    fields.forEach((f) => {
      if (!item) return;
      const v = item[f.name];
      values[f.name] = f.type === 'date' ? toDateInput(v) : f.type === 'checkbox' ? Boolean(v) : v ?? '';
    });
    setForm({ id: item?.id, image: item?.image || null, newImage: null, removeImage: false, ...values });
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const values = {};
      fields.filter((f) => f.type !== 'image').forEach((f) => (values[f.name] = form[f.name]));
      if (form.newImage) values.image = form.newImage;
      if (form.removeImage) values.removeImage = 'true';
      if (form.id) await api.update(form.id, values);
      else await api.create(values);
      track(form.id ? 'content_update' : 'content_create', { content_type: base }); // banners, sections, blog ...
      toast.success('Saved');
      setForm(null);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item) => {
    if (!confirmAction(`Delete "${item.title || item.name}"?`)) return;
    try {
      await api.remove(item.id);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const toggle = async (item) => {
    try {
      const flag = 'isPublished' in item ? 'isPublished' : 'isActive';
      await api.update(item.id, { [flag]: !item[flag] });
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const set = (name) => (e) => setForm({ ...form, [name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const renderField = (f) => {
    if (f.showIf && !f.showIf(form)) return null;
    const common = { key: f.name, label: f.label };
    switch (f.type) {
      case 'textarea':
        return <Textarea {...common} rows={f.rows || 3} value={form[f.name]} onChange={set(f.name)} className={f.wide ? 'sm:col-span-2' : ''} />;
      case 'select':
        return <Select {...common} value={form[f.name]} onChange={set(f.name)} options={f.options} />;
      case 'number':
        return <Input {...common} type="number" value={form[f.name]} onChange={set(f.name)} />;
      case 'date':
        return <Input {...common} type="date" value={form[f.name]} onChange={set(f.name)} />;
      case 'checkbox':
        return (
          <label key={f.name} className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" checked={Boolean(form[f.name])} onChange={set(f.name)} /> {f.label}
          </label>
        );
      case 'theme':
        return <div key={f.name} className="sm:col-span-2"><ThemePicker value={form[f.name]} onChange={(t) => setForm({ ...form, [f.name]: t })} /></div>;
      case 'image':
        return (
          <div key={f.name} className="sm:col-span-2">
            <label className="label">{f.label}</label>
            {form.image && !form.removeImage && (
              <div className="mb-2 flex items-center gap-3">
                <img src={assetUrl(form.image)} alt="" className="h-14 w-24 object-cover" />
                <Button type="button" variant="link" className="text-brand-600" onClick={() => setForm({ ...form, removeImage: true })}>Remove picture</Button>
              </div>
            )}
            <input type="file" accept="image/*" onChange={(e) => setForm({ ...form, newImage: e.target.files[0], removeImage: false })} />
            <p className="mt-1 text-xs text-gray-500">Optional. On the free demo server, uploaded pictures are lost when it restarts, so colour + emoji is safer.</p>
          </div>
        );
      default:
        return <Input {...common} value={form[f.name]} onChange={set(f.name)} placeholder={f.placeholder} className={f.wide ? 'sm:col-span-2' : ''} />;
    }
  };

  const tableColumns = [
    ...columns,
    {
      key: 'status',
      title: 'Status',
      render: (i) => <button onClick={() => toggle(i)} title="Click to switch"><Badge value={(i.isPublished ?? i.isActive) ? 'active' : 'inactive'} /></button>,
    },
    {
      key: 'a',
      title: '',
      render: (i) => (
        <div className="flex gap-3">
          <Button variant="link" onClick={() => open(i)}>Edit</Button>
          <Button variant="link" className="text-brand-600" onClick={() => remove(i)}>Delete</Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium">{title}</h2>
          {help && <p className="text-sm text-gray-500">{help}</p>}
        </div>
        <Button onClick={() => open(null)}>Add</Button>
      </div>
      <Table rows={items} loading={loading} columns={tableColumns} empty={emptyText || 'Nothing here yet'} />

      <Modal open={!!form} title={form?.id ? `Edit` : `Add`} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-4">
            {preview && <BannerPreview item={{ ...form, image: form.removeImage ? null : form.image }} />}
            <div className="grid gap-3 sm:grid-cols-2">{fields.map(renderField)}</div>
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

// Column helper: small colour + emoji preview in the table
export const previewColumn = { key: 'look', title: '', render: (i) => <div className="w-28"><BannerPreview item={{ ...i, text: '', subtitle: '', buttonText: '', priceText: '' }} /></div> };
