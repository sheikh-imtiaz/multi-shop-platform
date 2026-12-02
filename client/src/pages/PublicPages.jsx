// Public pages: list of active shops and 404. The shop page itself is in pages/shop/Storefront.jsx
import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { pagesApi, publicShopsApi, storefrontApi } from '../api';
import ProductCard from '../components/ProductCard';
import { Icon } from '../components/icons';
import { assetUrl } from '../api/client';
import { Pagination } from '../components/ui';

// Home page in the shop theme: hero banner, 3 promo tiles, deals carousel, all shops, "sell with us" banner
const PROMOS = [
  { title: 'Fresh from local shops', text: 'Fruit, bakery and dairy from shops near you', to: '#shops', link: 'Browse shops', bg: 'from-ink-900 via-ink-700 to-brand-700' },
  { title: 'Pick up in store', text: 'Choose a time, skip the queue, pay when you collect', to: '#deals', link: 'See deals', bg: 'from-sky-800 via-sky-600 to-indigo-500' },
  { title: 'Track your order', text: 'Order number and email is all you need', to: '/track', link: 'Track now', bg: 'from-ink-900 via-rose-900 to-brand-600' },
];

function Hero() {
  return (
    <section className="relative overflow-hidden bg-gradient-to-r from-ink-900 via-[#3b4a6b] to-brand-700 text-white">
      {/* Big soft circles for depth (CSS only, no images) */}
      <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10" />
      <div className="absolute bottom-[-8rem] right-40 h-72 w-72 rounded-full bg-brand-600/30" />
      <div className="relative px-8 py-14 sm:px-16 sm:py-20">
        <p className="text-sm font-medium uppercase tracking-wide">Local shops, one place</p>
        <h1 className="mt-3 text-4xl font-bold uppercase leading-none sm:text-6xl">Shop local<br />online</h1>
        <p className="mt-4 max-w-md text-lg">Order from your favourite neighbourhood shops. Pick up in store or get it delivered.</p>
        <a href="#shops" className="mt-8 inline-block border-2 border-white px-7 py-2.5 text-sm font-medium uppercase hover:bg-white hover:text-ink-900">Shop now</a>
      </div>
      <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-2">
        <span className="h-2 w-2 rounded-full bg-white/60" /><span className="h-2 w-2 rounded-full bg-brand-600" /><span className="h-2 w-2 rounded-full bg-white/60" />
      </div>
    </section>
  );
}

function PromoTiles() {
  return (
    <section className="mt-4 grid gap-4 md:grid-cols-3">
      {PROMOS.map((p) => (
        <a key={p.title} href={p.to} className={`group relative block overflow-hidden bg-gradient-to-br ${p.bg} p-7 text-white`}>
          <div className="absolute -bottom-10 -right-10 h-32 w-32 rounded-full bg-white/10 transition-transform group-hover:scale-125" />
          <h3 className="text-xl font-medium uppercase">{p.title}</h3>
          <span className="my-3 block h-0.5 w-12 bg-white" />
          <p className="text-xs font-medium uppercase">{p.text}</p>
          <span className="mt-6 inline-block text-xs underline">{p.link}</span>
        </a>
      ))}
    </section>
  );
}

// "Check our latest": tabs + left / right arrows that scroll the row
function Deals() {
  const [tab, setTab] = useState('sale');
  const [items, setItems] = useState([]);
  const rowRef = useRef(null);

  useEffect(() => {
    storefrontApi.deals({ type: tab, limit: 12 }).then((d) => setItems(d.items)).catch(() => setItems([]));
  }, [tab]);

  const scroll = (dir) => rowRef.current?.scrollBy({ left: dir * rowRef.current.clientWidth * 0.8, behavior: 'smooth' });
  const tabClass = (t) => `text-sm ${tab === t ? 'font-medium text-gray-900' : 'text-gray-400 hover:text-gray-700'}`;

  return (
    <section id="deals" className="mt-14 scroll-mt-4">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-medium">Check Our Latest</h2>
        <div className="flex items-center gap-5">
          <button className={tabClass('sale')} onClick={() => setTab('sale')}>On Sale</button>
          <button className={tabClass('new')} onClick={() => setTab('new')}>New Arrivals</button>
          <button onClick={() => scroll(-1)} aria-label="Previous"><Icon name="chevronLeft" className="h-5 w-5" /></button>
          <button onClick={() => scroll(1)} aria-label="Next"><Icon name="chevronRight" className="h-5 w-5" /></button>
        </div>
      </div>
      {items.length === 0 && <p className="text-gray-500">No deals right now.</p>}
      <div ref={rowRef} className="flex snap-x gap-5 overflow-x-auto pb-2 [scrollbar-width:none]">
        {items.map((p) => (
          <div key={p.id} className="w-[46%] shrink-0 snap-start sm:w-[30%] lg:w-[18.5%]">
            <ProductCard product={p} showShop />
          </div>
        ))}
      </div>
    </section>
  );
}

function ShopCard({ shop }) {
  return (
    <Link to={`/shop/${shop.slug}`} className="group block border border-gray-200 bg-white transition-shadow hover:shadow-lg">
      <div className="flex h-36 items-center justify-center bg-tile">
        {shop.logo ? (
          <img src={assetUrl(shop.logo)} alt="" className="h-24 w-24 object-cover" />
        ) : (
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-ink-900 text-3xl font-bold text-white group-hover:bg-brand-600">{shop.name[0]}</span>
        )}
      </div>
      <div className="p-4">
        <p className="font-medium uppercase text-gray-900 group-hover:text-brand-600">{shop.name}</p>
        <p className="mt-1 truncate text-sm text-gray-500">{shop.address}</p>
        <p className="mt-3 flex items-center justify-between border-t border-gray-100 pt-3 text-xs">
          {shop.isOpen ? <span className="text-green-700">Open for orders</span> : <span className="text-brand-600">Closed now</span>}
          <span className="text-gray-500">Pickup{shop.deliveryEnabled ? ' + Delivery' : ''}</span>
        </p>
      </div>
    </Link>
  );
}

export function Home() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);

  useEffect(() => setPage(1), [q]);
  useEffect(() => {
    setLoading(true);
    publicShopsApi
      .list({ q, page, limit: 12 })
      .then(setData)
      .finally(() => setLoading(false));
  }, [q, page]);

  return (
    <div>
      {!q && (
        <>
          <Hero />
          <PromoTiles />
          <Deals />
        </>
      )}

      <section id="shops" className="mt-14 scroll-mt-4">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <h2 className="section-title">{q ? `Shops matching "${q}"` : 'All Shops'}</h2>
          {q && <button className="text-sm text-brand-600 hover:underline" onClick={() => setParams({})}>Clear search</button>}
        </div>
        {loading && <p className="text-gray-500">Loading...</p>}
        {!loading && data.items.length === 0 && <p className="text-gray-500">No shops found.</p>}
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {data.items.map((s) => <ShopCard key={s.id} shop={s} />)}
        </div>
        <Pagination pagination={data.pagination} onPage={setPage} />
      </section>

      {!q && (
        <section className="mt-14 bg-gradient-to-r from-ink-900 to-[#3b4a6b] px-8 py-14 text-center text-white">
          <h2 className="text-3xl font-medium uppercase">Own a local shop?</h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-gray-200">Open your online shop in minutes. Upload products in bulk, get order alerts and let customers pick up in store.</p>
          <Link to="/register" className="mt-6 inline-block bg-brand-600 px-8 py-3 text-sm font-medium uppercase hover:bg-brand-700">Open your shop</Link>
        </section>
      )}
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
