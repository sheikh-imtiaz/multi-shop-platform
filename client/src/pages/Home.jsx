// Home page. Layout (top to bottom):
//   1. Categories menu | hero slider | 3 side banners
//   2. Two wide promo banners
//   3. Tabbed products (one tab per "tabs" section)
//   4. Category rows: sale tile on the left + products ("row" sections)
//   5. Big banner
//   6. Four small offer cards
//   7. All shops
//   8. Blog posts
//   9. Brands
// Everything comes from GET /api/home and is managed in Admin > Homepage.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { homeApi, publicShopsApi } from '../api';
import { assetUrl } from '../api/client';
import { useCart } from '../context/CartContext';
import ProductCard, { Price, ProductImage, DiscountTag } from '../components/ProductCard';
import { BlogCard, EmojiArt, SmartLink, ThemedBox } from '../components/content';
import { Pagination } from '../components/ui';

// Title in the middle with a short red line under it
function CenterTitle({ children }) {
  return (
    <h2 className="mb-8 text-center text-3xl font-medium text-gray-900">
      {children}
      <span className="mx-auto mt-2 block h-0.5 w-16 bg-brand-600" />
    </h2>
  );
}

/* ---------- 1. Categories menu, hero slider, side banners ---------- */
function CategoryMenu({ categories }) {
  return (
    <aside className="hidden border-2 border-brand-600 lg:block">
      <p className="bg-brand-600 px-4 py-3 text-lg font-medium text-white">Categories ⌄</p>
      <ul>
        {categories.slice(0, 11).map((c) => (
          <li key={c.name} className="border-b border-gray-100 last:border-0">
            <Link to={`/products?category=${encodeURIComponent(c.name)}`} className="flex items-center justify-between px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 hover:text-brand-600">
              {c.name}
              <span className="text-xs text-gray-400">{c.count}</span>
            </Link>
          </li>
        ))}
        <li>
          <Link to="/products" className="block px-4 py-2.5 text-sm font-medium text-brand-600 hover:bg-gray-50">All products →</Link>
        </li>
      </ul>
    </aside>
  );
}

function HeroSlider({ slides }) {
  const [index, setIndex] = useState(0);
  // Move to the next slide every 6 seconds
  useEffect(() => {
    if (slides.length < 2) return undefined;
    const id = setInterval(() => setIndex((i) => (i + 1) % slides.length), 6000);
    return () => clearInterval(id);
  }, [slides.length]);

  if (!slides.length) return <div className="min-h-[22rem] bg-tile" />;
  const s = slides[index % slides.length];
  return (
    <ThemedBox item={s} className="min-h-[22rem] text-white">
      <div key={s.id} className="grid h-full min-h-[22rem] grid-cols-1 items-center gap-4 p-8 sm:grid-cols-5 sm:p-10">
        <div className="sm:col-span-3">
          {s.subtitle && <p className="text-sm font-medium uppercase tracking-wide">{s.subtitle}</p>}
          <h1 className="mt-2 text-4xl font-bold uppercase leading-tight drop-shadow sm:text-5xl">{s.title}</h1>
          {s.text && <p className="mt-3 max-w-md text-base text-white/90">{s.text}</p>}
          {s.buttonText && (
            <SmartLink to={s.link} className="mt-6 inline-block border-2 border-white px-7 py-2.5 text-sm font-medium uppercase hover:bg-white hover:text-ink-900">
              {s.buttonText}
            </SmartLink>
          )}
        </div>
        {!s.image && <EmojiArt emoji={s.emoji} className="hidden text-center text-7xl sm:col-span-2 sm:block lg:text-8xl" />}
      </div>
      {slides.length > 1 && (
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-2">
          {slides.map((x, i) => (
            <button key={x.id} onClick={() => setIndex(i)} aria-label={`Slide ${i + 1}`} className={`h-2.5 w-2.5 rounded-full ${i === index % slides.length ? 'bg-white' : 'bg-white/50'}`} />
          ))}
        </div>
      )}
    </ThemedBox>
  );
}

function SideBanner({ b }) {
  return (
    <SmartLink to={b.link} className="group block">
      <ThemedBox item={b} className="flex h-full min-h-[6.5rem] items-center justify-between p-5 text-white">
        <div>
          <p className="text-xl font-bold leading-tight">{b.title}</p>
          {b.priceText && <p className="text-lg font-medium">{b.priceText}</p>}
          {b.buttonText && <p className="mt-1 text-xs font-medium uppercase underline">{b.buttonText}</p>}
        </div>
        {!b.image && <EmojiArt emoji={b.emoji} className="text-5xl transition-transform group-hover:scale-110" />}
      </ThemedBox>
    </SmartLink>
  );
}

/* ---------- 2. Wide promos ---------- */
function WidePromo({ b }) {
  return (
    <ThemedBox item={b} className="grid min-h-[12rem] grid-cols-5 items-center p-8 text-white">
      <div className="col-span-3">
        {b.subtitle && <p className="text-xs font-medium uppercase tracking-wide">{b.subtitle}</p>}
        <h3 className="mt-1 text-3xl font-medium leading-tight">{b.title}</h3>
        {b.text && <p className="mt-2 text-sm text-white/90">{b.text}</p>}
        {b.buttonText && (
          <SmartLink to={b.link} className="mt-4 inline-block rounded-full bg-white px-5 py-1.5 text-xs font-medium uppercase text-gray-900 hover:bg-ink-900 hover:text-white">
            {b.buttonText}
          </SmartLink>
        )}
      </div>
      {!b.image && <EmojiArt emoji={b.emoji} className="col-span-2 text-center text-6xl" />}
    </ThemedBox>
  );
}

/* ---------- 3. Tabbed products ---------- */
function TabbedProducts({ tabs, onAdd, busy }) {
  const [active, setActive] = useState(0);
  if (!tabs.length) return null;
  const tab = tabs[Math.min(active, tabs.length - 1)];
  // Show full rows of 4 only (no gap at the end of the grid)
  const shown = tab.products.length >= 4 ? tab.products.slice(0, Math.floor(tab.products.length / 4) * 4) : tab.products;
  return (
    <section className="mt-16">
      <div className="mb-8 flex flex-wrap justify-center gap-8">
        {tabs.map((t, i) => (
          <button key={t.id} onClick={() => setActive(i)} className={`text-2xl ${i === active ? 'font-medium text-brand-600 underline decoration-2 underline-offset-8' : 'text-gray-800 hover:text-brand-600'}`}>
            {t.title}
          </button>
        ))}
      </div>
      {tab.products.length === 0 && <p className="text-center text-gray-500">No products in this category yet.</p>}
      <div className="grid grid-cols-2 border-l border-t border-gray-200 sm:grid-cols-3 lg:grid-cols-4">
        {shown.map((p) => (
          <div key={`${p.shop.slug}-${p.id}`} className="group flex flex-col items-center border-b border-r border-gray-200 p-5 text-center">
            <Link to={`/shop/${p.shop.slug}/product/${p.id}`} className="relative block w-full">
              <ProductImage product={p} className="aspect-square bg-white" />
              <DiscountTag product={p} />
            </Link>
            <Link to={`/shop/${p.shop.slug}/product/${p.id}`} className="mt-4 text-sm font-medium uppercase text-gray-900 hover:text-brand-600">{p.name}</Link>
            <p className="text-xs text-gray-400">{p.shop.name}</p>
            <Price product={p} size="mt-2 text-sm" />
            <button
              onClick={() => onAdd(p)}
              disabled={busy}
              className="mt-4 rounded-full border border-gray-400 px-5 py-1.5 text-xs font-medium uppercase text-gray-800 hover:border-brand-600 hover:bg-brand-600 hover:text-white disabled:opacity-50"
            >
              Add to cart
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------- 4. Category rows ---------- */
function CategoryRow({ row }) {
  return (
    <section className="mt-14">
      <CenterTitle>{row.title}</CenterTitle>
      <div className="grid grid-cols-2 border-l border-t border-gray-200 sm:grid-cols-3 lg:grid-cols-6">
        {/* Sale tile */}
        <Link to={`/products?category=${encodeURIComponent(row.categoryName)}`} className="group col-span-2 border-b border-r border-gray-200 sm:col-span-1">
          <ThemedBox item={row} className="flex h-full min-h-[12rem] flex-col items-center justify-center gap-3 p-4 text-white">
            <EmojiArt emoji={row.emoji} className="text-6xl transition-transform group-hover:scale-110" />
            {row.badgeText && <p className="text-2xl font-medium italic drop-shadow">{row.badgeText}</p>}
          </ThemedBox>
        </Link>
        {row.products.map((p) => (
          <Link key={`${p.shop.slug}-${p.id}`} to={`/shop/${p.shop.slug}/product/${p.id}`} className="group relative flex flex-col items-center border-b border-r border-gray-200 p-4 text-center">
            <ProductImage product={p} className="aspect-square w-full bg-white" />
            <DiscountTag product={p} />
            <p className="mt-3 line-clamp-2 text-sm text-gray-900 group-hover:text-brand-600">{p.name}</p>
            <Price product={p} size="mt-1 text-sm" />
          </Link>
        ))}
      </div>
    </section>
  );
}

/* ---------- 5. Big banner, 6. offers ---------- */
function BigBanner({ b }) {
  return (
    <section className="mt-16 grid items-center gap-8 md:grid-cols-2">
      <ThemedBox item={b} className="flex min-h-[14rem] items-center justify-center">
        {!b.image && <EmojiArt emoji={b.emoji} className="text-7xl lg:text-8xl" />}
      </ThemedBox>
      <div className="text-center md:text-left">
        {b.subtitle && <p className="text-xl tracking-[0.3em] text-gray-700 underline decoration-brand-600 underline-offset-8">{b.subtitle}</p>}
        <p className="mt-4 text-6xl font-bold text-brand-600 lg:text-7xl">{b.title}</p>
        {b.text && <p className="mt-3 text-gray-600">{b.text}</p>}
        {b.buttonText && <SmartLink to={b.link} className="mt-5 inline-block bg-ink-900 px-7 py-3 text-sm font-medium uppercase text-white hover:bg-black">{b.buttonText}</SmartLink>}
      </div>
    </section>
  );
}

const OFFER_BORDER = ['border-orange-400', 'border-emerald-500', 'border-ink-900', 'border-amber-300'];
function OfferCard({ b, i }) {
  return (
    <div className={`flex items-center justify-between gap-3 border-2 bg-white p-5 ${OFFER_BORDER[i % 4]}`}>
      <div>
        <p className="font-medium leading-tight text-gray-900">{b.title}</p>
        {b.priceText && <p className="mt-2 text-sm text-gray-500">{b.priceText}</p>}
        {b.buttonText && <SmartLink to={b.link} className="mt-3 inline-block rounded-full bg-brand-600 px-4 py-1.5 text-xs font-medium uppercase text-white hover:bg-brand-700">{b.buttonText}</SmartLink>}
      </div>
      {b.image ? <img src={assetUrl(b.image)} alt="" className="h-20 w-20 object-cover" /> : <EmojiArt emoji={b.emoji} className="text-5xl" />}
    </div>
  );
}

/* ---------- 7. Shops ---------- */
function ShopCard({ shop }) {
  return (
    <Link to={`/shop/${shop.slug}`} className="group block border border-gray-200 bg-white transition-shadow hover:shadow-lg">
      <div className="flex h-32 items-center justify-center bg-tile">
        {shop.logo ? (
          <img src={assetUrl(shop.logo)} alt="" className="h-20 w-20 object-cover" />
        ) : (
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-ink-900 text-2xl font-bold text-white group-hover:bg-brand-600">{shop.name[0]}</span>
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

function Shops({ q, onClear }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);
  useEffect(() => setPage(1), [q]);
  useEffect(() => {
    setLoading(true);
    publicShopsApi.list({ q, page, limit: 8 }).then(setData).finally(() => setLoading(false));
  }, [q, page]);

  return (
    <section id="shops" className="mt-16 scroll-mt-4">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <h2 className="section-title">{q ? `Shops matching "${q}"` : 'Our Shops'}</h2>
        {q && <button className="text-sm text-brand-600 hover:underline" onClick={onClear}>Clear search</button>}
      </div>
      {loading && <p className="text-gray-500">Loading...</p>}
      {!loading && data.items.length === 0 && <p className="text-gray-500">No shops found.</p>}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {data.items.map((s) => <ShopCard key={s.id} shop={s} />)}
      </div>
      <Pagination pagination={data.pagination} onPage={setPage} />
    </section>
  );
}

/* ---------- Page ---------- */
export function Home() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const { add, busy } = useCart();
  const [home, setHome] = useState(null);

  useEffect(() => {
    homeApi.get().then(setHome).catch(() => setHome({ categories: [], banners: { hero: [], side: [], wide: [], offer: [] }, tabs: [], rows: [], blog: [], brands: [] }));
  }, []);

  // Products on the home page come from different shops: add to that shop's cart
  const addToCart = (p) => add(p.id, 1, p.shop.slug);

  // A shop search from the header shows only the matching shops
  if (q) return <Shops q={q} onClear={() => setParams({})} />;
  if (!home) return <p className="text-gray-500">Loading...</p>;
  const { banners } = home;

  return (
    <div>
      {/* 1 */}
      <section className="grid gap-4 lg:grid-cols-[15rem_1fr_17rem]">
        <CategoryMenu categories={home.categories} />
        <HeroSlider slides={banners.hero} />
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
          {banners.side.map((b) => <SideBanner key={b.id} b={b} />)}
        </div>
      </section>

      {/* 2 */}
      {banners.wide.length > 0 && (
        <section className="mt-10 grid gap-6 md:grid-cols-2">
          {banners.wide.map((b) => <WidePromo key={b.id} b={b} />)}
        </section>
      )}

      {/* 3 */}
      <TabbedProducts tabs={home.tabs} onAdd={addToCart} busy={busy} />

      {/* 4 */}
      {home.rows.map((row) => <CategoryRow key={row.id} row={row} />)}

      {/* 5 */}
      {banners.big && <BigBanner b={banners.big} />}

      {/* 6 */}
      {banners.offer.length > 0 && (
        <section className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {banners.offer.map((b, i) => <OfferCard key={b.id} b={b} i={i} />)}
        </section>
      )}

      {/* 7 */}
      <Shops q="" />

      {/* 8 */}
      {home.blog.length > 0 && (
        <section className="mt-16">
          <CenterTitle>Blog posts</CenterTitle>
          <div className="grid gap-8 md:grid-cols-3">
            {home.blog.map((post) => <BlogCard key={post.id} post={post} />)}
          </div>
          <p className="mt-8 text-center"><Link to="/blog" className="text-sm font-medium uppercase text-brand-600 hover:underline">All blog posts →</Link></p>
        </section>
      )}

      {/* 9 */}
      {home.brands.length > 0 && (
        <section className="mt-16 grid grid-cols-2 border border-gray-200 sm:grid-cols-3 lg:grid-cols-6">
          {home.brands.map((b) => (
            <SmartLink key={b.id} to={b.link} className="flex h-28 items-center justify-center border-gray-200 p-4 grayscale transition hover:grayscale-0 [&:not(:last-child)]:border-r">
              {b.logo ? <img src={assetUrl(b.logo)} alt={b.name} className="max-h-14 max-w-full object-contain" /> : <span className="font-serif text-2xl italic text-gray-400 hover:text-brand-600">{b.name}</span>}
            </SmartLink>
          ))}
        </section>
      )}
    </div>
  );
}

// Re-exported so other pages can use the same product card style
export { ProductCard };
