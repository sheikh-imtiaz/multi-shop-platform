// Admin > Homepage: manage everything on the home page.
// Tabs: Banners (slider, side, wide, big, offers) · Product sections · Blog · Brands · Subscribers
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { subscribersApi } from '../../api';
import { downloadFile, errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Button, Table, confirmAction } from '../../components/ui';
import ContentManager, { previewColumn } from '../../components/ContentManager';
import { dateText } from '../../components/content';

const PLACEMENTS = [
  { value: 'hero', label: 'Main slider (big, top middle)' },
  { value: 'side', label: 'Side banner (3 next to the slider)' },
  { value: 'wide', label: 'Wide promo (2 under the slider)' },
  { value: 'big', label: 'Big banner (middle of the page)' },
  { value: 'offer', label: 'Offer card (4 small cards)' },
];
const PLACEMENT_LABEL = Object.fromEntries(PLACEMENTS.map((p) => [p.value, p.label.split(' (')[0]]));

const bannerFields = [
  { name: 'placement', label: 'Where it shows', type: 'select', options: PLACEMENTS },
  { name: 'sortOrder', label: 'Order (1 = first)', type: 'number' },
  { name: 'title', label: 'Title', wide: true },
  { name: 'subtitle', label: 'Small text above the title' },
  { name: 'priceText', label: 'Price text, e.g. "From $4.99"' },
  { name: 'text', label: 'Description', type: 'textarea', wide: true, rows: 2 },
  { name: 'buttonText', label: 'Button text' },
  { name: 'link', label: 'Link', placeholder: '/products?category=Bakery' },
  { name: 'theme', label: 'Colour', type: 'theme' },
  { name: 'emoji', label: 'Emoji picture, e.g. 🥬🥕', placeholder: '🥬🥕🍅' },
  { name: 'isActive', label: 'Show on the site', type: 'checkbox' },
  { name: 'startsAt', label: 'Show from (optional)', type: 'date' },
  { name: 'endsAt', label: 'Show until (optional)', type: 'date' },
  { name: 'image', label: 'Picture (optional)', type: 'image' },
];

const sectionFields = [
  { name: 'type', label: 'Type', type: 'select', options: [{ value: 'tabs', label: 'Tab in the product tabs block' }, { value: 'row', label: 'Row with a sale tile' }] },
  { name: 'sortOrder', label: 'Order (1 = first)', type: 'number' },
  { name: 'title', label: 'Title shown on the page' },
  { name: 'categoryName', label: 'Category name (as shops name it)', placeholder: 'Fruit & Vegetables' },
  { name: 'productLimit', label: 'How many products (1-12)', type: 'number' },
  { name: 'badgeText', label: 'Tile text, e.g. "Sale -30%"', showIf: (f) => f.type === 'row' },
  { name: 'theme', label: 'Tile colour', type: 'theme', showIf: (f) => f.type === 'row' },
  { name: 'emoji', label: 'Tile emoji', showIf: (f) => f.type === 'row' },
  { name: 'isActive', label: 'Show on the site', type: 'checkbox' },
];

const blogFields = [
  { name: 'title', label: 'Title', wide: true },
  { name: 'author', label: 'Author' },
  { name: 'publishedAt', label: 'Date', type: 'date' },
  { name: 'excerpt', label: 'Short summary (shown on cards)', type: 'textarea', wide: true, rows: 2 },
  { name: 'content', label: 'Post text (plain text; empty lines make paragraphs)', type: 'textarea', wide: true, rows: 8 },
  { name: 'theme', label: 'Colour', type: 'theme' },
  { name: 'emoji', label: 'Emoji picture' },
  { name: 'isPublished', label: 'Published', type: 'checkbox' },
  { name: 'image', label: 'Picture (optional)', type: 'image' },
];

const brandFields = [
  { name: 'name', label: 'Brand name' },
  { name: 'sortOrder', label: 'Order', type: 'number' },
  { name: 'link', label: 'Link (optional)', placeholder: '/products?q=Anchor', wide: true },
  { name: 'isActive', label: 'Show on the site', type: 'checkbox' },
  { name: 'image', label: 'Logo (optional; without it the name is shown)', type: 'image' },
];

function Subscribers() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const load = useCallback(() => {
    subscribersApi.list().then((d) => setItems(d.items)).catch((err) => toast.error(errorMessage(err)));
  }, [toast]);
  useEffect(() => load(), [load]);
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-medium">Newsletter subscribers ({items.length})</h2>
          <p className="text-sm text-gray-500">People who signed up in the footer. Export to use with a mailing tool.</p>
        </div>
        <Button variant="secondary" onClick={() => downloadFile('/admin/subscribers', { format: 'csv' }, 'subscribers.csv')}>Export CSV</Button>
      </div>
      <Table
        rows={items}
        empty="No subscribers yet"
        columns={[
          { key: 'email', title: 'Email' },
          { key: 'createdAt', title: 'Signed up', render: (s) => dateText(s.createdAt) },
          { key: 'a', title: '', render: (s) => <Button variant="link" className="text-brand-600" onClick={async () => confirmAction(`Remove ${s.email}?`) && (await subscribersApi.remove(s.id), load())}>Remove</Button> },
        ]}
      />
    </div>
  );
}

const TABS = ['Banners', 'Product sections', 'Blog', 'Brands', 'Subscribers'];

export default function Homepage() {
  const [tab, setTab] = useState('Banners');
  const [placement, setPlacement] = useState('');

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title mb-0">Homepage</h1>
        <Link to="/" target="_blank" className="text-sm text-brand-600 hover:underline">View home page ↗</Link>
      </div>
      <div className="mb-6 flex gap-1 overflow-x-auto border-b">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm ${tab === t ? 'border-brand-600 font-medium text-brand-600' : 'border-transparent text-gray-600'}`}>{t}</button>
        ))}
      </div>

      {tab === 'Banners' && (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            {[{ value: '', label: 'All' }, ...PLACEMENTS].map((p) => (
              <button key={p.value} onClick={() => setPlacement(p.value)} className={`border px-3 py-1 text-sm ${placement === p.value ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-gray-300'}`}>
                {p.value ? PLACEMENT_LABEL[p.value] : 'All'}
              </button>
            ))}
          </div>
          <ContentManager
            title="Banners"
            help="Slider, side banners, wide promos, big banner and offer cards. Use dates to run a promotion for a set time."
            base="/admin/banners"
            listParams={placement ? { placement } : {}}
            fields={bannerFields}
            preview
            defaults={{ placement: placement || 'hero', theme: 'red', isActive: true, sortOrder: 1, title: '', subtitle: '', text: '', buttonText: 'Shop now', link: '/products', emoji: '', priceText: '', startsAt: '', endsAt: '' }}
            columns={[
              previewColumn,
              { key: 'placement', title: 'Where', render: (b) => PLACEMENT_LABEL[b.placement] },
              { key: 'title', title: 'Title' },
              { key: 'sortOrder', title: 'Order' },
              { key: 'dates', title: 'Dates', render: (b) => (b.startsAt || b.endsAt ? `${dateText(b.startsAt) || '…'} – ${dateText(b.endsAt) || '…'}` : 'Always') },
            ]}
          />
        </>
      )}

      {tab === 'Product sections' && (
        <ContentManager
          title="Product sections"
          help="Each section fills itself with products from that category across all shops. Featured products come first."
          base="/admin/home-sections"
          fields={sectionFields}
          defaults={{ type: 'row', title: '', categoryName: '', productLimit: 5, badgeText: 'Sale', theme: 'green', emoji: '', isActive: true, sortOrder: 1 }}
          columns={[
            { key: 'type', title: 'Type', render: (s) => (s.type === 'tabs' ? 'Tab' : 'Row') },
            { key: 'title', title: 'Title' },
            { key: 'categoryName', title: 'Category' },
            { key: 'productLimit', title: 'Products' },
            { key: 'sortOrder', title: 'Order' },
          ]}
        />
      )}

      {tab === 'Blog' && (
        <ContentManager
          title="Blog posts"
          help="The newest 3 published posts show on the home page. All posts are on /blog."
          base="/admin/blog"
          fields={blogFields}
          preview
          defaults={{ title: '', author: '', publishedAt: new Date().toISOString().slice(0, 10), excerpt: '', content: '', theme: 'green', emoji: '📝', isPublished: true }}
          columns={[
            previewColumn,
            { key: 'title', title: 'Title', render: (p) => <a href={`/blog/${p.slug}`} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">{p.title}</a> },
            { key: 'author', title: 'Author' },
            { key: 'publishedAt', title: 'Date', render: (p) => dateText(p.publishedAt) },
          ]}
        />
      )}

      {tab === 'Brands' && (
        <ContentManager
          title="Brands"
          help="Shown in a strip near the bottom of the home page."
          base="/admin/brands"
          fields={brandFields}
          defaults={{ name: '', link: '', sortOrder: 1, isActive: true }}
          columns={[
            { key: 'name', title: 'Name' },
            { key: 'link', title: 'Link' },
            { key: 'sortOrder', title: 'Order' },
          ]}
        />
      )}

      {tab === 'Subscribers' && <Subscribers />}
    </div>
  );
}
