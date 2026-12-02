// "Shop" page (products from every shop) and the blog pages
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { homeApi } from '../api';
import { errorMessage } from '../api/client';
import { useCart } from '../context/CartContext';
import ProductCard from '../components/ProductCard';
import { BlogCard, EmojiArt, ThemedBox, dateText } from '../components/content';
import { Pagination } from '../components/ui';
import { Icon } from '../components/icons';

function Crumbs({ items }) {
  return (
    <nav className="mb-8 flex flex-wrap items-center gap-2 text-sm text-gray-400">
      {items.map((item, i) => (
        <span key={item.label} className="flex items-center gap-2">
          {i > 0 && <Icon name="chevronRight" className="h-3 w-3" />}
          {item.to ? <Link to={item.to} className="hover:text-brand-600">{item.label}</Link> : <span className="text-brand-600">{item.label}</span>}
        </span>
      ))}
    </nav>
  );
}

/* ===== /products?category=&q=&onSale=&sort=&page= ===== */
export function AllProducts() {
  const { add, busy } = useCart();
  const [params, setParams] = useSearchParams();
  const filters = {
    category: params.get('category') || '',
    q: params.get('q') || '',
    onSale: params.get('onSale') || '',
    inStock: params.get('inStock') || '',
    sort: params.get('sort') || 'featured',
    page: Number(params.get('page')) || 1,
    limit: 20,
  };
  const [search, setSearch] = useState(filters.q);
  const [data, setData] = useState({ items: [], pagination: null, categories: [] });
  const [loading, setLoading] = useState(true);

  const setFilters = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!('page' in changes)) next.delete('page');
    setParams(next);
  };

  useEffect(() => {
    const t = setTimeout(() => search !== filters.q && setFilters({ q: search }), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const key = params.toString();
  useEffect(() => {
    setLoading(true);
    homeApi
      .products(filters)
      .then(setData)
      .catch(() => setData({ items: [], pagination: null, categories: [] }))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const title = filters.category || (filters.onSale ? 'On Sale' : 'All Products');
  const p = data.pagination;

  return (
    <div>
      <Crumbs items={[{ label: 'Home', to: '/' }, { label: 'Shop', to: filters.category || filters.onSale ? '/products' : null }, ...(filters.category || filters.onSale ? [{ label: title }] : [])]} />
      <div className="flex flex-col gap-8 lg:flex-row">
        <aside className="h-fit border border-gray-200 p-6 lg:w-64 lg:shrink-0">
          <p className="mb-3 text-sm font-medium uppercase">Search</p>
          <input className="field" placeholder="Search all shops..." value={search} onChange={(e) => setSearch(e.target.value)} />
          <p className="mb-3 mt-8 text-sm font-medium uppercase">Categories</p>
          <button onClick={() => setFilters({ category: '' })} className={`block py-1.5 text-sm ${!filters.category ? 'font-medium text-brand-600' : 'text-gray-700 hover:text-brand-600'}`}>All categories</button>
          {data.categories.map((c) => (
            <button key={c.name} onClick={() => setFilters({ category: c.name })} className={`flex w-full justify-between py-1.5 text-left text-sm ${filters.category === c.name ? 'font-medium text-brand-600' : 'text-gray-700 hover:text-brand-600'}`}>
              {c.name} <span className="text-gray-400">{c.count}</span>
            </button>
          ))}
          <p className="mb-3 mt-8 text-sm font-medium uppercase">Show</p>
          <label className="flex items-center gap-3 py-1 text-sm"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={filters.onSale === 'true'} onChange={(e) => setFilters({ onSale: e.target.checked ? 'true' : '' })} /> On sale</label>
          <label className="flex items-center gap-3 py-1 text-sm"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={filters.inStock === 'true'} onChange={(e) => setFilters({ inStock: e.target.checked ? 'true' : '' })} /> In stock only</label>
        </aside>

        <section className="min-w-0 flex-1">
          <h1 className="section-title mb-6">{title}</h1>
          <div className="mb-6 flex flex-wrap items-center gap-4 border border-gray-200 px-5 py-3 text-sm text-gray-600">
            <span>{p && p.total ? `Showing ${(p.page - 1) * p.limit + 1} to ${Math.min(p.page * p.limit, p.total)} of ${p.total} items from all shops` : 'No items'}</span>
            <div className="ml-auto flex items-center gap-2">
              <span>Sort by:</span>
              <select className="border border-gray-200 px-2 py-1" value={filters.sort} onChange={(e) => setFilters({ sort: e.target.value })}>
                <option value="featured">Featured</option>
                <option value="name">Name, A to Z</option>
                <option value="price_asc">Price, low to high</option>
                <option value="price_desc">Price, high to low</option>
                <option value="newest">Date, new to old</option>
              </select>
            </div>
          </div>
          {loading && <p className="text-gray-500">Loading...</p>}
          {!loading && data.items.length === 0 && <p className="text-gray-500">No products found.</p>}
          <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 xl:grid-cols-4">
            {data.items.map((prod) => (
              <ProductCard key={`${prod.shop.slug}-${prod.id}`} product={prod} showShop onAdd={(x) => add(x.id, 1, x.shop.slug)} busy={busy} />
            ))}
          </div>
          <div className="mt-8"><Pagination pagination={data.pagination} onPage={(page) => setFilters({ page: String(page) })} /></div>
        </section>
      </div>
    </div>
  );
}

/* ===== /blog ===== */
export function BlogList() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], pagination: null });
  useEffect(() => {
    homeApi.blogList({ page }).then(setData).catch(() => {});
  }, [page]);
  return (
    <div>
      <Crumbs items={[{ label: 'Home', to: '/' }, { label: 'Blog' }]} />
      <h1 className="section-title mb-10">Blog</h1>
      {data.items.length === 0 && <p className="text-gray-500">No posts yet.</p>}
      <div className="grid gap-10 md:grid-cols-3">
        {data.items.map((post) => <BlogCard key={post.id} post={post} />)}
      </div>
      <Pagination pagination={data.pagination} onPage={setPage} />
    </div>
  );
}

/* ===== /blog/:slug ===== */
export function BlogPost() {
  const { slug } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setData(null);
    homeApi.blogPost(slug).then(setData).catch((err) => setError(errorMessage(err)));
  }, [slug]);

  if (error) return <p className="text-brand-600">{error}</p>;
  if (!data) return <p className="text-gray-500">Loading...</p>;
  const { post, more } = data;
  return (
    <div>
      <Crumbs items={[{ label: 'Home', to: '/' }, { label: 'Blog', to: '/blog' }, { label: post.title }]} />
      <article className="mx-auto max-w-3xl">
        <ThemedBox item={post} className="flex aspect-[21/9] items-center justify-center">
          {!post.image && <EmojiArt emoji={post.emoji} className="text-8xl" />}
        </ThemedBox>
        <p className="mt-6 text-sm text-gray-400">{dateText(post.publishedAt)}{post.author && ` | ${post.author}`}</p>
        <h1 className="mt-2 text-3xl font-medium text-gray-900">{post.title}</h1>
        {/* Plain text: line breaks become paragraphs; nothing is read as HTML */}
        <div className="mt-6 whitespace-pre-line leading-relaxed text-gray-700">{post.content || post.excerpt}</div>
      </article>
      {more.length > 0 && (
        <section className="mt-16">
          <h2 className="line-title">More posts</h2>
          <div className="grid gap-10 md:grid-cols-3">{more.map((p) => <BlogCard key={p.id} post={p} />)}</div>
        </section>
      )}
    </div>
  );
}
