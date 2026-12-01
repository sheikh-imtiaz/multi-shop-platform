// Week 7 - What buyers see: shop page with categories, search, filters, sort (S8),
// product detail page, and the cart page (S9)
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { publicShopsApi, storefrontApi } from '../../api';
import { assetUrl, errorMessage } from '../../api/client';
import { useCart } from '../../context/CartContext';
import { Button, Input, Pagination, Select, confirmAction } from '../../components/ui';

const formatPrice = (n) => `$${Number(n).toFixed(2)}`;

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

// Shop name bar with the cart button (the "mini cart")
function ShopHeader({ shop }) {
  const { cart } = useCart();
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-4">
      <Link to={`/shop/${shop.slug}`} className="flex items-center gap-3">
        {shop.logo ? (
          <img src={assetUrl(shop.logo)} alt="" className="h-12 w-12 rounded object-cover" />
        ) : (
          <div className="flex h-12 w-12 items-center justify-center rounded bg-brand-100 text-xl font-bold text-brand-700">{shop.name[0]}</div>
        )}
        <div>
          <h1 className="text-lg font-semibold">{shop.name}</h1>
          <p className="text-xs text-gray-500">
            {shop.isOpen ? <span className="text-green-700">Open for orders</span> : <span className="text-red-600">Not taking orders now</span>}
            {' · '}Pickup{shop.deliveryEnabled ? ` + Delivery ($${Number(shop.deliveryFee).toFixed(2)})` : ''}
            {Number(shop.minOrder) > 0 && ` · Min order ${formatPrice(shop.minOrder)}`}
          </p>
        </div>
      </Link>
      <Link to={`/shop/${shop.slug}/cart`} className="flex items-center gap-2 rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
        Cart <span className="rounded-full bg-white px-2 text-brand-700">{cart.itemCount}</span>
        {cart.itemCount > 0 && <span>{formatPrice(cart.subtotal)}</span>}
      </Link>
    </div>
  );
}

function Shell({ slug, children }) {
  const { shop, error } = useShop(slug);
  if (error) return <p className="text-red-600">{error}</p>;
  if (!shop) return <p className="text-gray-500">Loading...</p>;
  return (
    <div>
      <ShopHeader shop={shop} />
      {typeof children === 'function' ? children(shop) : children}
    </div>
  );
}

// Category tree in the side bar
function CategoryList({ nodes, selected, onSelect, depth = 0 }) {
  return nodes.map((c) => (
    <div key={c.id}>
      <button
        onClick={() => onSelect(String(c.id))}
        className={`block w-full rounded px-2 py-1 text-left text-sm ${selected === String(c.id) ? 'bg-brand-50 font-medium text-brand-700' : 'hover:bg-gray-100'}`}
        style={{ paddingLeft: 8 + depth * 14 }}
      >
        {c.name} <span className="text-xs text-gray-400">({c.productCount})</span>
      </button>
      {c.children?.length > 0 && <CategoryList nodes={c.children} selected={selected} onSelect={onSelect} depth={depth + 1} />}
    </div>
  ));
}

function ProductCard({ shopSlug, product }) {
  const { add, busy } = useCart();
  const onSale = product.finalPrice < product.price;
  return (
    <div className="flex flex-col rounded-lg border bg-white p-3">
      <Link to={`/shop/${shopSlug}/product/${product.id}`}>
        {product.images[0] ? (
          <img src={assetUrl(product.images[0])} alt={product.name} className="mb-2 h-36 w-full rounded object-contain" loading="lazy" />
        ) : (
          <div className="mb-2 flex h-36 items-center justify-center rounded bg-gray-100 text-xs text-gray-400">No image</div>
        )}
        <p className="line-clamp-2 text-sm font-medium">{product.name}</p>
      </Link>
      <p className="text-xs text-gray-500">{[product.brand, product.unit?.code].filter(Boolean).join(' · ')}</p>
      <div className="mt-auto flex items-center justify-between pt-2">
        <div>
          <span className={`font-semibold ${onSale ? 'text-red-600' : ''}`}>{formatPrice(product.finalPrice)}</span>
          {onSale && <s className="ml-1 text-xs text-gray-400">{formatPrice(product.price)}</s>}
        </div>
        {product.inStock ? (
          <Button className="px-3 py-1" disabled={busy} onClick={() => add(product.id, 1)}>Add</Button>
        ) : (
          <span className="text-xs text-red-600">Out of stock</span>
        )}
      </div>
    </div>
  );
}

/* ===== Shop page: /shop/:slug ===== */
export function ShopPage() {
  const { slug } = useParams();
  // Filters live in the URL so the back button and shared links keep them
  const [params, setParams] = useSearchParams();
  const filters = {
    q: params.get('q') || '',
    categoryId: params.get('category') || '',
    sort: params.get('sort') || 'name',
    inStock: params.get('inStock') || '',
    minPrice: params.get('min') || '',
    maxPrice: params.get('max') || '',
    page: Number(params.get('page')) || 1,
  };
  const [search, setSearch] = useState(filters.q);
  const [categories, setCategories] = useState([]);
  const [data, setData] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);

  const setFilter = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page'); // new filter -> back to page 1
    setParams(next);
  };

  useEffect(() => {
    storefrontApi.categories(slug).then((d) => setCategories(d.items)).catch(() => setCategories([]));
  }, [slug]);

  // Search box: wait until the buyer stops typing
  useEffect(() => {
    const t = setTimeout(() => search !== filters.q && setFilter('q', search), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const queryKey = params.toString();
  useEffect(() => {
    setLoading(true);
    storefrontApi
      .products(slug, { ...filters, limit: 24 })
      .then(setData)
      .catch(() => setData({ items: [], pagination: null }))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, queryKey]);

  return (
    <Shell slug={slug}>
      <div className="flex flex-col gap-5 md:flex-row">
        <aside className="md:w-56 md:shrink-0">
          <div className="rounded-lg border bg-white p-3">
            <p className="mb-2 text-sm font-semibold">Categories</p>
            <button onClick={() => setFilter('category', '')} className={`block w-full rounded px-2 py-1 text-left text-sm ${!filters.categoryId ? 'bg-brand-50 font-medium text-brand-700' : 'hover:bg-gray-100'}`}>
              All products
            </button>
            <CategoryList nodes={categories} selected={filters.categoryId} onSelect={(id) => setFilter('category', id)} />
          </div>
        </aside>

        <section className="min-w-0 flex-1">
          <div className="mb-4 grid gap-3 sm:grid-cols-4">
            <Input className="sm:col-span-2" placeholder="Search products..." value={search} onChange={(e) => setSearch(e.target.value)} />
            <Select
              value={filters.sort}
              onChange={(e) => setFilter('sort', e.target.value)}
              options={[
                { value: 'name', label: 'Sort: Name' },
                { value: 'price_asc', label: 'Price: low to high' },
                { value: 'price_desc', label: 'Price: high to low' },
                { value: 'newest', label: 'Newest' },
              ]}
            />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={filters.inStock === 'true'} onChange={(e) => setFilter('inStock', e.target.checked ? 'true' : '')} /> In stock only
            </label>
          </div>
          <div className="mb-4 flex items-center gap-2 text-sm">
            <span className="text-gray-600">Price $</span>
            <input className="field w-20" type="number" min="0" placeholder="Min" defaultValue={filters.minPrice} onBlur={(e) => setFilter('min', e.target.value)} />
            <span>to</span>
            <input className="field w-20" type="number" min="0" placeholder="Max" defaultValue={filters.maxPrice} onBlur={(e) => setFilter('max', e.target.value)} />
          </div>

          {loading && <p className="text-gray-500">Loading products...</p>}
          {!loading && data.items.length === 0 && <p className="text-gray-500">No products found.</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {data.items.map((p) => (
              <ProductCard key={p.id} shopSlug={slug} product={p} />
            ))}
          </div>
          <Pagination pagination={data.pagination} onPage={(page) => setFilter('page', String(page))} />
        </section>
      </div>
    </Shell>
  );
}

/* ===== Product detail: /shop/:slug/product/:id ===== */
export function ProductDetail() {
  const { slug, id } = useParams();
  const { add, busy } = useCart();
  const [product, setProduct] = useState(null);
  const [error, setError] = useState('');
  const [qty, setQty] = useState(1);
  const [image, setImage] = useState(0);

  useEffect(() => {
    storefrontApi
      .product(slug, id)
      .then((d) => setProduct(d.product))
      .catch((err) => setError(errorMessage(err)));
  }, [slug, id]);

  return (
    <Shell slug={slug}>
      {error && <p className="text-red-600">{error}</p>}
      {product && (
        <div className="grid gap-6 rounded-lg border bg-white p-5 md:grid-cols-2">
          <div>
            {product.images.length ? (
              <img src={assetUrl(product.images[image])} alt={product.name} className="h-80 w-full rounded object-contain" />
            ) : (
              <div className="flex h-80 items-center justify-center rounded bg-gray-100 text-gray-400">No image</div>
            )}
            {product.images.length > 1 && (
              <div className="mt-2 flex gap-2">
                {product.images.map((img, i) => (
                  <button key={img} onClick={() => setImage(i)} className={`rounded border-2 ${i === image ? 'border-brand-500' : 'border-transparent'}`}>
                    <img src={assetUrl(img)} alt="" className="h-14 w-14 rounded object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <Link to={`/shop/${slug}`} className="text-sm text-brand-700">← Back to shop</Link>
            <h2 className="mt-2 text-2xl font-semibold">{product.name}</h2>
            <p className="text-sm text-gray-500">{[product.brand, product.category?.name, product.unit?.name].filter(Boolean).join(' · ')}</p>
            <p className="mt-4 text-2xl font-bold">
              <span className={product.finalPrice < product.price ? 'text-red-600' : ''}>{formatPrice(product.finalPrice)}</span>
              {product.finalPrice < product.price && <s className="ml-2 text-base font-normal text-gray-400">{formatPrice(product.price)}</s>}
            </p>
            <p className={`mt-1 text-sm ${product.inStock ? 'text-green-700' : 'text-red-600'}`}>
              {product.inStock ? (product.stock <= 5 ? `Only ${product.stock} left` : 'In stock') : 'Out of stock'}
            </p>
            {product.inStock && (
              <div className="mt-4 flex items-center gap-3">
                <input className="field w-20" type="number" min="1" max={product.stock} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(product.stock, Number(e.target.value) || 1)))} />
                <Button disabled={busy} onClick={() => add(product.id, qty)}>Add to cart</Button>
              </div>
            )}
            {product.description && <p className="mt-6 whitespace-pre-line text-sm text-gray-700">{product.description}</p>}
          </div>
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
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="rounded-lg border bg-white p-4 lg:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Your cart</h2>
              {cart.items.length > 0 && <Button variant="link" className="text-red-600" onClick={() => confirmAction('Remove all items?') && clear()}>Clear cart</Button>}
            </div>
            {cart.items.length === 0 && (
              <p className="text-gray-500">
                Your cart is empty. <Link to={`/shop/${slug}`} className="text-brand-700">Continue shopping</Link>
              </p>
            )}
            <ul className="divide-y">
              {cart.items.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
                  {item.image ? <img src={assetUrl(item.image)} alt="" className="h-14 w-14 rounded object-cover" /> : <div className="h-14 w-14 rounded bg-gray-100" />}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{item.name}</p>
                    <p className="text-sm text-gray-500">{formatPrice(item.unitPrice)} each</p>
                    {item.warnings.map((w) => (
                      <p key={w} className="text-xs text-orange-700">{w}</p>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <button className="h-8 w-8 rounded border" disabled={busy || item.quantity <= 1} onClick={() => update(item.id, item.quantity - 1)} aria-label="Less">−</button>
                    <span className="w-8 text-center">{item.quantity}</span>
                    <button className="h-8 w-8 rounded border" disabled={busy || !item.available || item.quantity >= item.stock} onClick={() => update(item.id, item.quantity + 1)} aria-label="More">+</button>
                  </div>
                  <span className="w-20 text-right font-medium">{formatPrice(item.lineTotal)}</span>
                  <button className="text-sm text-red-600" onClick={() => remove(item.id)}>Remove</button>
                </li>
              ))}
            </ul>
          </div>

          <div className="h-fit rounded-lg border bg-white p-4">
            <h2 className="mb-3 font-semibold">Summary</h2>
            <div className="flex justify-between text-sm">
              <span>Subtotal ({cart.itemCount} items)</span>
              <span className="font-semibold">{formatPrice(cart.subtotal)}</span>
            </div>
            {Number(shop.minOrder) > cart.subtotal && cart.itemCount > 0 && (
              <p className="mt-2 text-xs text-orange-700">Add {formatPrice(Number(shop.minOrder) - cart.subtotal)} more to reach the minimum order.</p>
            )}
            {!shop.isOpen && <p className="mt-2 text-xs text-red-600">This shop is not taking orders right now.</p>}
            {cart.hasWarnings && <p className="mt-2 text-xs text-orange-700">Please check the notes on your items.</p>}
            <Button className="mt-4 w-full" disabled={!cart.canCheckout || !shop.isOpen} onClick={() => navigate(`/shop/${slug}/checkout`)}>
              Go to checkout
            </Button>
            <Link to={`/shop/${slug}`} className="mt-3 block text-center text-sm text-brand-700">Continue shopping</Link>
          </div>
        </div>
      )}
    </Shell>
  );
}
