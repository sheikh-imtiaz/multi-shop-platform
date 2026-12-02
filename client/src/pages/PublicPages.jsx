// Public pages: 404 and static pages. The home page is pages/Home.jsx
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { pagesApi } from '../api';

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
