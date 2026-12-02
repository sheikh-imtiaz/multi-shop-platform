// Owner > Promotions: banners at the top of the owner's own shop page, plus a reminder about featured products
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import ContentManager, { previewColumn } from '../../components/ContentManager';
import { dateText } from '../../components/content';

const fields = [
  { name: 'title', label: 'Title', wide: true },
  { name: 'subtitle', label: 'Small text above the title' },
  { name: 'priceText', label: 'Price text, e.g. "From $4.99"' },
  { name: 'text', label: 'Description', type: 'textarea', wide: true, rows: 2 },
  { name: 'buttonText', label: 'Button text' },
  { name: 'link', label: 'Link (optional)' },
  { name: 'theme', label: 'Colour', type: 'theme' },
  { name: 'emoji', label: 'Emoji picture, e.g. 🍎🍌' },
  { name: 'sortOrder', label: 'Order', type: 'number' },
  { name: 'isActive', label: 'Show on my shop page', type: 'checkbox' },
  { name: 'startsAt', label: 'Show from (optional)', type: 'date' },
  { name: 'endsAt', label: 'Show until (optional)', type: 'date' },
  { name: 'image', label: 'Picture (optional)', type: 'image' },
];

export default function Promotions() {
  const { shop } = useAuth();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title mb-0">Promotions</h1>
        {shop?.status === 'active' && <Link to={`/shop/${shop.slug}`} target="_blank" className="text-sm text-brand-600 hover:underline">View my shop page ↗</Link>}
      </div>
      <div className="border-l-4 border-brand-600 bg-gray-50 p-4 text-sm text-gray-700">
        <p><b>Shop banners</b> show at the top of your shop page (up to 3). Set dates to run a sale for a weekend or a week.</p>
        <p className="mt-1">
          <b>Featured products:</b> click the ★ next to a product in <Link to="/owner/products" className="text-brand-600 hover:underline">Products</Link> (up to 12). They show first on your shop page and in the home page sections.
        </p>
      </div>
      <ContentManager
        title="Shop banners"
        base="/owner/banners"
        fields={fields}
        preview
        emptyText="No promotions yet. Click Add to create your first banner."
        defaults={{ title: '', subtitle: '', text: '', buttonText: 'Shop now', link: '', theme: 'red', emoji: '', priceText: '', sortOrder: 1, isActive: true, startsAt: '', endsAt: '' }}
        columns={[
          previewColumn,
          { key: 'title', title: 'Title' },
          { key: 'dates', title: 'Dates', render: (b) => (b.startsAt || b.endsAt ? `${dateText(b.startsAt) || '…'} – ${dateText(b.endsAt) || '…'}` : 'Always') },
        ]}
      />
    </div>
  );
}
