// What buyers see, in the shop theme:
//   ShopPage      - breadcrumb, big title with red line, toolbar (grid / list, showing x-y of z, show, sort),
//                   product grid, filter sidebar on the right (categories, price, availability, shop info)
//   ProductDetail - thumbnails on the left, large grey image, details, Add to cart / Buy it now,
//                   tabs (description, pickup & delivery, shop), related and recently viewed products
//   CartPage      - cart with quantity controls and summary
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { homeApi, publicShopsApi, storefrontApi } from '../../api';
import { EmojiArt, SmartLink, ThemedBox } from '../../components/content';
import { assetUrl, errorMessage } from '../../api/client';
import { useCart } from '../../context/CartContext';
import { Pagination, confirmAction } from '../../components/ui';
import ProductCard, { DiscountTag, ProductImage, formatPrice } from '../../components/ProductCard';
import { Icon } from '../../components/icons';
import { toItem, track } from '../../lib/analytics';

const DAY_NAMES = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
const PRICE_RANGES = [
  { label: 'Under $5', min: '', max: '5' },
  { label: '$5 - $10', min: '5', max: '10' },
  { label: '$10 - $20', min: '10', max: '20' },
  { label: '$20 and over', min: '20', max: '' },
];

// Loads the shop and its cart. Used by every page under /shop/:slug
function useShop(slug) {
  const { load } = useCart();
  const [shop, setShop] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setShop(null);
    setError('');
    publicShopsApi
      .bySlug(slug)
      .then((d) => setShop(d.shop))
      .catch((err) => setError(errorMessage(err)));
    load(slug);
  }, [slug, load]);
  return { shop, error };
}

// Home > Shop > ... (last item in red)
function Breadcrumb({ items }) {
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

function Shell({ slug, children }) {
  const { shop, error } = useShop(slug);
  if (error) return <p className="text-brand-600">{error}</p>;
  if (!shop) return <p className="text-gray-500">Loading...</p>;
  return typeof children === 'function' ? children(shop) : children;
}

// Category tree for the sidebar
function CategoryList({ nodes, selected, onSelect, depth = 0 }) {
  return nodes.map((c) => (
    <div key={c.id}>
      <label className="flex cursor-pointer items-center gap-3 py-1.5 text-sm text-gray-700 hover:text-brand-600" style={{ paddingLeft: depth * 16 }}>
        <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={selected === String(c.id)} onChange={() => onSelect(selected === String(c.id) ? '' : String(c.id))} />
        {c.name} <span className="text-gray-400">({c.productCount} Items)</span>
      </label>
      {c.children?.length > 0 && <CategoryList nodes={c.children} selected={selected} onSelect={onSelect} depth={depth + 1} />}
    </div>
  ));
}

function SidebarBlock({ title, children }) {
  return (
    <div className="mt-8 first:mt-0">
      <p className="mb-3 text-sm font-medium uppercase text-gray-900">{title}</p>
      {children}
    </div>
  );
}

/* ===== Shop page: /shop/:slug ===== */
export function ShopPage() {
  const { slug } = useParams();
  const { add, busy, cart } = useCart();
  // Filters live in the URL so the back button and shared links keep them
  const [params, setParams] = useSearchParams();
  const filters = {
    q: params.get('q') || '',
    categoryId: params.get('category') || '',
    sort: params.get('sort') || 'featured',
    inStock: params.get('inStock') || '',
    minPrice: params.get('min') || '',
    maxPrice: params.get('max') || '',
    page: Number(params.get('page')) || 1,
    limit: Number(params.get('show')) || 12,
  };
  const [view, setView] = useState('grid4'); // grid3 | grid4 | list
  const [search, setSearch] = useState(filters.q);
  const [categories, setCategories] = useState([]);
  const [data, setData] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);

  // Change one or more filters; any filter change (except paging) goes back to page 1
  const setFilters = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    if (!('page' in changes)) next.delete('page');
    setParams(next);
  };

  const [promos, setPromos] = useState([]);
  useEffect(() => {
    storefrontApi.categories(slug).then((d) => setCategories(d.items)).catch(() => setCategories([]));
    homeApi.shopBanners(slug).then((d) => setPromos(d.items)).catch(() => setPromos([]));
  }, [slug]);

  // Product search box: wait until the buyer stops typing
  useEffect(() => {
    const t = setTimeout(() => {
      if (search === filters.q) return;
      setFilters({ q: search });
      if (search.trim()) track('search', { search_term: search.trim(), shop: slug });
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const queryKey = params.toString();
  useEffect(() => {
    setLoading(true);
    storefrontApi
      .products(slug, filters)
      .then(setData)
      .catch(() => setData({ items: [], pagination: null }))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, queryKey]);

  const p = data.pagination;
  const showing = p && p.total ? `Showing ${(p.page - 1) * p.limit + 1} to ${Math.min(p.page * p.limit, p.total)} of ${p.total} items` : 'No items';
  const gridCols = view === 'grid3' ? 'sm:grid-cols-3' : 'sm:grid-cols-3 lg:grid-cols-4';
  const viewBtn = (v, icon) => (
    <button onClick={() => setView(v)} aria-label={v} className={view === v ? 'text-gray-900' : 'text-gray-300 hover:text-gray-500'}>
      <Icon name={icon} className="h-5 w-5" />
    </button>
  );

  return (
    <Shell slug={slug}>
      {(shop) => {
        const category = filters.categoryId && findCategory(categories, filters.categoryId);
        return (
          <div>
            <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: shop.name, to: category ? `/shop/${slug}` : null }, ...(category ? [{ label: category.name }] : [])]} />

            <div className="flex flex-col gap-8 lg:flex-row">
              <section className="min-w-0 flex-1">
                <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                  <h1 className="section-title">{category ? category.name : shop.name}</h1>
                  <Link to={`/shop/${slug}/cart`} className="text-sm text-gray-600 hover:text-brand-600">
                    Cart: <b className="text-gray-900">{cart.itemCount}</b> items · <b className="text-brand-600">{formatPrice(cart.subtotal || 0)}</b>
                  </Link>
                </div>
                {!shop.isOpen && <p className="mb-4 bg-brand-50 p-3 text-sm text-brand-700">This shop is not taking orders right now. You can still browse.</p>}

                {/* Owner's promotions (Owner > Promotions) */}
                {promos.length > 0 && !category && (
                  <div className={`mb-6 grid gap-4 ${promos.length > 1 ? 'md:grid-cols-2' : ''}`}>
                    {promos.map((b) => (
                      <ThemedBox key={b.id} item={b} className="flex min-h-[9rem] items-center justify-between gap-4 p-6 text-white">
                        <div>
                          {b.subtitle && <p className="text-xs font-medium uppercase">{b.subtitle}</p>}
                          <p className="text-2xl font-bold">{b.title}</p>
                          {b.priceText && <p className="text-lg">{b.priceText}</p>}
                          {b.text && <p className="mt-1 text-sm text-white/90">{b.text}</p>}
                          {b.buttonText && b.link && <SmartLink to={b.link} className="mt-3 inline-block border-2 border-white px-4 py-1.5 text-xs font-medium uppercase hover:bg-white hover:text-ink-900">{b.buttonText}</SmartLink>}
                        </div>
                        {!b.image && <EmojiArt emoji={b.emoji} className="text-6xl" />}
                      </ThemedBox>
                    ))}
                  </div>
                )}

                {/* Toolbar */}
                <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-3 border border-gray-200 px-5 py-3 text-sm text-gray-600">
                  <div className="flex gap-3">
                    {viewBtn('grid3', 'grid3')}
                    {viewBtn('grid4', 'grid4')}
                    {viewBtn('list', 'list')}
                  </div>
                  <span className="hidden sm:inline">{showing}</span>
                  <div className="ml-auto flex items-center gap-2">
                    <span>Show:</span>
                    <select className="border border-gray-200 px-2 py-1" value={filters.limit} onChange={(e) => setFilters({ show: e.target.value })}>
                      {[12, 24, 48].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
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

                {loading && <p className="text-gray-500">Loading products...</p>}
                {!loading && data.items.length === 0 && <p className="text-gray-500">No products found. Try another filter.</p>}
                {view === 'list' ? (
                  <div className="space-y-5">
                    {data.items.map((prod) => <ProductCard key={prod.id} product={prod} shopSlug={slug} layout="list" onAdd={(x) => add(x.id, 1)} busy={busy} />)}
                  </div>
                ) : (
                  <div className={`grid grid-cols-2 gap-x-6 gap-y-10 ${gridCols}`}>
                    {data.items.map((prod) => <ProductCard key={prod.id} product={prod} shopSlug={slug} onAdd={(x) => add(x.id, 1)} busy={busy} />)}
                  </div>
                )}

                <div className="mt-8 border border-gray-200 px-5 py-4 text-sm text-gray-600">
                  {showing}
                  <Pagination pagination={data.pagination} onPage={(page) => setFilters({ page: String(page) })} />
                </div>
              </section>

              {/* Filter sidebar */}
              <aside className="h-fit border border-gray-200 p-6 lg:w-72 lg:shrink-0">
                <p className="mb-6 border-b border-gray-300 pb-3 text-sm font-medium uppercase">{shop.name}</p>

                <SidebarBlock title="Search">
                  <input className="field" placeholder="Search this shop..." value={search} onChange={(e) => setSearch(e.target.value)} />
                </SidebarBlock>

                <SidebarBlock title="Categories">
                  {categories.length === 0 && <p className="text-sm text-gray-400">No categories</p>}
                  <CategoryList nodes={categories} selected={filters.categoryId} onSelect={(id) => setFilters({ category: id })} />
                </SidebarBlock>

                <SidebarBlock title="Price">
                  {PRICE_RANGES.map((r) => {
                    const active = filters.minPrice === r.min && filters.maxPrice === r.max;
                    return (
                      <label key={r.label} className="flex cursor-pointer items-center gap-3 py-1.5 text-sm text-gray-700">
                        <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={active} onChange={() => setFilters(active ? { min: '', max: '' } : { min: r.min, max: r.max })} />
                        {r.label}
                      </label>
                    );
                  })}
                </SidebarBlock>

                <SidebarBlock title="Availability">
                  <label className="flex cursor-pointer items-center gap-3 text-sm text-gray-700">
                    <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={filters.inStock === 'true'} onChange={(e) => setFilters({ inStock: e.target.checked ? 'true' : '' })} />
                    In stock only
                  </label>
                </SidebarBlock>

                {/* Shop info box (dark, like a promo banner) */}
                <div className="mt-8 bg-ink-900 p-5 text-sm text-gray-300">
                  <p className="text-lg font-medium text-white">{shop.name}</p>
                  {shop.address && <p className="mt-2">{shop.address}</p>}
                  {shop.phone && <p className="mt-1">Phone: <a href={`tel:${shop.phone}`} className="text-white">{shop.phone}</a></p>}
                  <p className="mt-3 text-brand-500">Free store pickup</p>
                  {shop.deliveryEnabled && <p>Delivery {formatPrice(shop.deliveryFee)}{shop.deliveryArea ? ` to ${shop.deliveryArea}` : ''}</p>}
                  {Number(shop.minOrder) > 0 && <p>Minimum order {formatPrice(shop.minOrder)}</p>}
                </div>
              </aside>
            </div>
          </div>
        );
      }}
    </Shell>
  );
}

// Find a category anywhere in the tree (for the title and breadcrumb)
function findCategory(nodes, id) {
  for (const n of nodes) {
    if (String(n.id) === String(id)) return n;
    const child = findCategory(n.children || [], id);
    if (child) return child;
  }
  return null;
}

/* ===== Recently viewed (saved in this browser only) ===== */
const RECENT_KEY = 'recentlyViewed';
function readRecent() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY)) || [];
  } catch {
    return [];
  }
}
function saveRecent(item) {
  try {
    const list = [item, ...readRecent().filter((x) => !(x.id === item.id && x.shop.slug === item.shop.slug))].slice(0, 8);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* storage can be blocked (private mode); the page still works */
  }
}

/* ===== Product detail: /shop/:slug/product/:id ===== */
export function ProductDetail() {
  const { slug, id } = useParams();
  const navigate = useNavigate();
  const { add, busy } = useCart();
  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [recent, setRecent] = useState([]);
  const [error, setError] = useState('');
  const [qty, setQty] = useState(1);
  const [image, setImage] = useState(0);
  const [tab, setTab] = useState('description');

  useEffect(() => {
    setProduct(null);
    setImage(0);
    setQty(1);
    setTab('description');
    storefrontApi
      .product(slug, id)
      .then((d) => {
        setProduct(d.product);
        track('view_item', { currency: 'NZD', value: Number(d.product.finalPrice ?? d.product.price), items: [toItem({ ...d.product, shopName: slug })] });
        setRecent(readRecent().filter((x) => String(x.id) !== String(id)));
        saveRecent({ ...d.product, shop: { slug } });
        // Related: other products from the same category in this shop
        if (d.product.categoryId) {
          storefrontApi
            .products(slug, { categoryId: d.product.categoryId, limit: 5 })
            .then((r) => setRelated(r.items.filter((x) => x.id !== d.product.id).slice(0, 4)))
            .catch(() => setRelated([]));
        } else setRelated([]);
      })
      .catch((err) => setError(errorMessage(err)));
  }, [slug, id]);

  const buyNow = async () => {
    if (await add(product.id, qty)) navigate(`/shop/${slug}/checkout`);
  };

  const tabClass = (t) => `text-lg ${tab === t ? 'font-medium text-gray-900' : 'text-gray-400 hover:text-gray-600'}`;

  return (
    <Shell slug={slug}>
      {(shop) => (
        <div>
          {error && <p className="text-brand-600">{error}</p>}
          {product && (
            <>
              <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: shop.name, to: `/shop/${slug}` }, ...(product.category ? [{ label: product.category.name, to: `/shop/${slug}?category=${product.category.id}` }] : []), { label: product.name }]} />

              <div className="grid gap-8 lg:grid-cols-2">
                {/* Gallery: thumbnails on the left, large image on the right */}
                <div className="flex gap-4">
                  {product.images.length > 1 && (
                    <div className="flex w-20 shrink-0 flex-col gap-3">
                      {product.images.map((img, i) => (
                        <button key={img} onClick={() => setImage(i)} className={`border-2 bg-tile ${i === image ? 'border-brand-600' : 'border-transparent'}`}>
                          <img src={assetUrl(img)} alt="" className="aspect-[4/5] w-full object-contain" />
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="relative flex-1">
                    <ProductImage product={{ ...product, images: product.images.length ? [product.images[image]] : [] }} className="aspect-[4/5] rounded-sm" />
                    <DiscountTag product={product} />
                  </div>
                </div>

                {/* Details */}
                <div>
                  <h1 className="text-2xl font-medium uppercase text-gray-900">{product.name}</h1>
                  <div className="mt-3 space-y-1 text-sm text-gray-600">
                    {product.brand && <p>Brand: <span className="text-brand-600">{product.brand}</span></p>}
                    <p>
                      Availability:{' '}
                      {product.inStock ? (
                        <span className="text-green-600">{product.stock <= 5 ? `Only ${product.stock} left` : 'In Stock'}</span>
                      ) : (
                        <span className="text-brand-600">Out of Stock</span>
                      )}
                    </p>
                    {product.unit && <p>Sold by: {product.unit.name}</p>}
                    <p>Shop: <Link to={`/shop/${slug}`} className="text-brand-600 hover:underline">{shop.name}</Link></p>
                  </div>

                  <p className="mt-5 border-b border-gray-200 pb-5 text-2xl">
                    <span className="font-medium text-gray-900">{formatPrice(product.finalPrice)}</span>
                    {product.finalPrice < product.price && <s className="ml-3 text-lg text-gray-400">{formatPrice(product.price)}</s>}
                  </p>

                  {product.description && <p className="mt-5 line-clamp-6 leading-relaxed text-gray-600">{product.description}</p>}

                  {product.inStock && shop.isOpen ? (
                    <>
                      <div className="mt-6 flex flex-wrap items-center gap-3">
                        <span className="text-sm text-gray-600">Qty:</span>
                        <input
                          type="number"
                          min="1"
                          max={product.stock}
                          value={qty}
                          onChange={(e) => setQty(Math.max(1, Math.min(product.stock, Number(e.target.value) || 1)))}
                          className="h-11 w-16 border border-gray-300 text-center"
                        />
                        <button disabled={busy} onClick={() => add(product.id, qty)} className="h-11 bg-brand-600 px-8 text-sm font-medium uppercase text-white hover:bg-brand-700 disabled:opacity-60">
                          Add to cart
                        </button>
                        <Link to={`/shop/${slug}/cart`} className="flex h-11 items-center border border-gray-300 px-8 text-sm font-medium uppercase text-gray-900 hover:border-gray-900">
                          View cart
                        </Link>
                      </div>
                      <button disabled={busy} onClick={buyNow} className="mt-3 h-11 bg-ink-900 px-8 text-sm font-medium uppercase text-white hover:bg-black disabled:opacity-60">
                        Buy it now
                      </button>
                    </>
                  ) : (
                    <p className="mt-6 text-brand-600">{!shop.isOpen ? 'This shop is not taking orders right now.' : 'This product is out of stock.'}</p>
                  )}

                  {/* Trust box: what this platform offers (own wording, no payment logos) */}
                  <div className="mt-8 grid grid-cols-3 gap-3 border-2 border-dashed border-brand-500 p-4 text-center text-xs text-gray-700">
                    <div><Icon name="store" className="mx-auto mb-1 h-7 w-7 text-brand-600" />Free store pickup</div>
                    <div><Icon name="shield" className="mx-auto mb-1 h-7 w-7 text-brand-600" />Pay when you collect</div>
                    <div><Icon name="truck" className="mx-auto mb-1 h-7 w-7 text-brand-600" />{shop.deliveryEnabled ? 'Local delivery' : 'Pickup only'}</div>
                  </div>
                </div>
              </div>

              {/* Tabs */}
              <div className="mt-14 flex justify-center gap-8 bg-gray-100 py-6">
                <button className={tabClass('description')} onClick={() => setTab('description')}>Description</button>
                <button className={tabClass('delivery')} onClick={() => setTab('delivery')}>Pickup &amp; Delivery</button>
                <button className={tabClass('shop')} onClick={() => setTab('shop')}>Shop Info</button>
              </div>
              <div className="py-8 leading-relaxed text-gray-600">
                {tab === 'description' && <p className="whitespace-pre-line">{product.description || `${product.name}${product.brand ? ` by ${product.brand}` : ''}. Sold by ${shop.name}.`}</p>}
                {tab === 'delivery' && (
                  <ul className="list-inside list-disc space-y-1">
                    <li>Free pickup from {shop.address || 'the shop'}. Choose a pickup time at checkout (every 30 minutes, next 3 days).</li>
                    {shop.deliveryEnabled ? <li>Delivery costs {formatPrice(shop.deliveryFee)}{shop.deliveryArea ? ` and covers: ${shop.deliveryArea}` : ''}.</li> : <li>This shop does not deliver.</li>}
                    {Number(shop.minOrder) > 0 && <li>Minimum order: {formatPrice(shop.minOrder)}.</li>}
                    <li>Pay at pickup or on delivery.</li>
                  </ul>
                )}
                {tab === 'shop' && (
                  <div className="grid gap-6 sm:grid-cols-2">
                    <div>
                      <p className="font-medium text-gray-900">{shop.name}</p>
                      <p>{shop.address}</p>
                      {shop.phone && <p>Phone: {shop.phone}</p>}
                    </div>
                    <table className="text-sm">
                      <tbody>
                        {Object.entries(DAY_NAMES).map(([key, name]) => {
                          const h = shop.openingHours?.[key];
                          return (
                            <tr key={key}>
                              <td className="pr-6">{name}</td>
                              <td>{!h || h.closed ? 'Closed' : `${h.open} - ${h.close}`}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {related.length > 0 && (
                <section className="mt-8">
                  <h2 className="line-title">Related Products</h2>
                  <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
                    {related.map((r) => <ProductCard key={r.id} product={r} shopSlug={slug} onAdd={(x) => add(x.id, 1)} busy={busy} />)}
                  </div>
                </section>
              )}
              {recent.length > 0 && (
                <section className="mt-14">
                  <h2 className="line-title">Recently Viewed Products</h2>
                  <div className="grid grid-cols-2 gap-6 sm:grid-cols-4 lg:grid-cols-5">
                    {recent.slice(0, 5).map((r) => <ProductCard key={`${r.shop.slug}-${r.id}`} product={r} shopSlug={r.shop.slug} />)}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}
    </Shell>
  );
}

/* ===== Cart page: /shop/:slug/cart ===== */
export function CartPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { cart, update, remove, clear, busy } = useCart();

  return (
    <Shell slug={slug}>
      {(shop) => (
        <div>
          <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: shop.name, to: `/shop/${slug}` }, { label: 'Shopping cart' }]} />
          <h1 className="section-title mb-8">Shopping Cart</h1>
          <div className="grid gap-8 lg:grid-cols-3">
            <div className="lg:col-span-2">
              {cart.items.length === 0 && (
                <p className="border border-gray-200 p-6 text-gray-500">
                  Your cart is empty. <Link to={`/shop/${slug}`} className="text-brand-600">Continue shopping</Link>
                </p>
              )}
              {cart.items.length > 0 && (
                <div className="border border-gray-200">
                  <div className="hidden grid-cols-12 border-b border-gray-200 bg-gray-50 px-4 py-3 text-xs font-medium uppercase text-gray-600 sm:grid">
                    <span className="col-span-6">Product</span>
                    <span className="col-span-3 text-center">Quantity</span>
                    <span className="col-span-3 text-right">Total</span>
                  </div>
                  <ul className="divide-y divide-gray-200">
                    {cart.items.map((item) => (
                      <li key={item.id} className="grid grid-cols-12 items-center gap-3 px-4 py-4">
                        <div className="col-span-12 flex items-center gap-4 sm:col-span-6">
                          <div className="w-16 shrink-0">
                            <ProductImage product={{ name: item.name, images: item.image ? [item.image] : [] }} className="aspect-square" />
                          </div>
                          <div className="min-w-0">
                            <Link to={`/shop/${slug}/product/${item.productId}`} className="text-sm font-medium uppercase text-gray-900 hover:text-brand-600">{item.name}</Link>
                            <p className="text-sm text-gray-500">{formatPrice(item.unitPrice)} each</p>
                            {item.warnings.map((w) => <p key={w} className="text-xs text-orange-700">{w}</p>)}
                            <button className="mt-1 text-xs text-gray-400 hover:text-brand-600" onClick={() => remove(item.id)}>Remove</button>
                          </div>
                        </div>
                        <div className="col-span-6 flex items-center justify-start sm:col-span-3 sm:justify-center">
                          <button className="h-9 w-9 border border-gray-300" disabled={busy || item.quantity <= 1} onClick={() => update(item.id, item.quantity - 1)} aria-label="Less">−</button>
                          <span className="flex h-9 w-12 items-center justify-center border-y border-gray-300">{item.quantity}</span>
                          <button className="h-9 w-9 border border-gray-300" disabled={busy || !item.available || item.quantity >= item.stock} onClick={() => update(item.id, item.quantity + 1)} aria-label="More">+</button>
                        </div>
                        <span className="col-span-6 text-right font-medium sm:col-span-3">{formatPrice(item.lineTotal)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex justify-between border-t border-gray-200 px-4 py-3">
                    <Link to={`/shop/${slug}`} className="text-sm uppercase text-gray-900 hover:text-brand-600">← Continue shopping</Link>
                    <button className="text-sm uppercase text-gray-400 hover:text-brand-600" onClick={() => confirmAction('Remove all items?') && clear()}>Clear cart</button>
                  </div>
                </div>
              )}
            </div>

            <div className="h-fit bg-gray-50 p-6">
              <h2 className="mb-4 border-b border-gray-300 pb-3 text-sm font-medium uppercase">Order summary</h2>
              <div className="flex justify-between text-sm">
                <span>Subtotal ({cart.itemCount} items)</span>
                <span className="text-lg font-medium">{formatPrice(cart.subtotal)}</span>
              </div>
              {Number(shop.minOrder) > cart.subtotal && cart.itemCount > 0 && (
                <p className="mt-3 text-xs text-orange-700">Add {formatPrice(Number(shop.minOrder) - cart.subtotal)} more to reach the minimum order.</p>
              )}
              {!shop.isOpen && <p className="mt-3 text-xs text-brand-600">This shop is not taking orders right now.</p>}
              {cart.hasWarnings && <p className="mt-3 text-xs text-orange-700">Please check the notes on your items.</p>}
              <button
                className="mt-5 w-full bg-brand-600 py-3 text-sm font-medium uppercase text-white hover:bg-brand-700 disabled:opacity-50"
                disabled={!cart.canCheckout || !shop.isOpen}
                onClick={() => navigate(`/shop/${slug}/checkout`)}
              >
                Proceed to checkout
              </button>
              <p className="mt-3 text-center text-xs text-gray-500">Delivery fee (if any) is added at checkout.</p>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}
