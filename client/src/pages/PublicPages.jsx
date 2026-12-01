// Public pages: list of active shops and 404. The shop page itself is in pages/shop/Storefront.jsx
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { pagesApi, publicShopsApi } from '../api';
import { assetUrl } from '../api/client';
import { Input, Pagination } from '../components/ui';

export function Home() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    // Small delay so we do not call the API on every key press
    const t = setTimeout(() => {
      publicShopsApi
        .list({ q, page, limit: 12 })
        .then(setData)
        .finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(t);
  }, [q, page]);

  return (
    <div>
      <h1 className="page-title">Find a local shop</h1>
      <Input className="mb-5 max-w-md" placeholder="Search shops..." value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      {loading && <p className="text-gray-500">Loading...</p>}
      {!loading && data.items.length === 0 && <p className="text-gray-500">No shops found.</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.items.map((s) => (
          <Link key={s.id} to={`/shop/${s.slug}`} className="card flex items-center gap-4 hover:border-brand-500">
            {s.logo ? (
              <img src={assetUrl(s.logo)} alt="" className="h-14 w-14 rounded object-cover" />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded bg-brand-100 text-xl font-bold text-brand-700">{s.name[0]}</div>
            )}
            <div>
              <p className="font-medium">{s.name}</p>
              <p className="text-xs text-gray-500">{s.address}</p>
              <p className="mt-1 text-xs">
                {s.isOpen ? <span className="text-green-700">Open</span> : <span className="text-red-600">Closed</span>}
                {' · '}Pickup{s.deliveryEnabled ? ' + Delivery' : ''}
              </p>
            </div>
          </Link>
        ))}
      </div>
      <Pagination pagination={data.pagination} onPage={setPage} />
    </div>
  );
}

export function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-4xl font-bold text-gray-300">404</h1>
      <p className="mt-2 text-gray-600">This page does not exist.</p>
      <Link to="/" className="mt-4 inline-block text-brand-700">Go home</Link>
    </div>
  );
}

// Week 11 - Static page (About, Terms, Privacy). Content is shown as plain text, never as HTML.
export function StaticPage() {
  const { slug } = useParams();
  const [page, setPage] = useState(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    setPage(null);
    setMissing(false);
    pagesApi.publicView(slug).then((d) => setPage(d.page)).catch(() => setMissing(true));
  }, [slug]);

  if (missing) return <NotFound />;
  if (!page) return <p className="text-gray-500">Loading...</p>;
  return (
    <article className="card mx-auto max-w-3xl">
      <h1 className="page-title">{page.title}</h1>
      <div className="whitespace-pre-line text-gray-700">{page.content}</div>
    </article>
  );
}
