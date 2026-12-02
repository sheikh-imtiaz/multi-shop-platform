// Product card in the shop theme: light grey image box, blue "-20%" tag, brand in grey,
// uppercase name, price with the old price struck through. "Add to cart" slides up on hover.
import { Link } from 'react-router-dom';
import { assetUrl } from '../api/client';
import { productEmoji } from './content';

export const formatPrice = (n) => `$${Number(n).toFixed(2)}`;
export const discountPercent = (p) => (p.finalPrice < p.price ? Math.round((1 - p.finalPrice / p.price) * 100) : 0);

// Grey box with the first image, or a simple placeholder when the product has no photo
export function ProductImage({ product, className = 'aspect-[4/5]' }) {
  return (
    <div className={`flex items-center justify-center overflow-hidden bg-tile ${className}`}>
      {product.images?.[0] ? (
        <img src={assetUrl(product.images[0])} alt={product.name} loading="lazy" className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-105" />
      ) : (
        // No photo yet: a big emoji that matches the product (e.g. 🍌 for bananas)
        <span aria-hidden="true" className="select-none text-6xl drop-shadow-sm transition-transform duration-300 group-hover:scale-110 sm:text-7xl">
          {productEmoji(product)}
        </span>
      )}
    </div>
  );
}

export function DiscountTag({ product }) {
  const pct = discountPercent(product);
  if (!pct) return null;
  return <span className="absolute right-3 top-3 rounded-sm bg-tag px-2 py-0.5 text-xs font-medium text-white">-{pct}%</span>;
}

export function Price({ product, size = 'text-base' }) {
  const onSale = product.finalPrice < product.price;
  return (
    <p className={size}>
      <span className="font-medium text-gray-900">{formatPrice(product.finalPrice)}</span>
      {onSale && <s className="ml-2 text-sm text-gray-400">{formatPrice(product.price)}</s>}
    </p>
  );
}

// layout = 'grid' (card) or 'list' (image left, details right)
export default function ProductCard({ product, shopSlug, onAdd, busy, layout = 'grid', showShop = false }) {
  const slug = shopSlug || product.shop?.slug;
  const href = `/shop/${slug}/product/${product.id}`;

  const addButton = onAdd && product.inStock && (
    <button
      onClick={() => onAdd(product)}
      disabled={busy}
      className="w-full bg-brand-600 py-2 text-xs font-medium uppercase text-white hover:bg-brand-700 disabled:opacity-60"
    >
      Add to cart
    </button>
  );

  if (layout === 'list') {
    return (
      <div className="group flex gap-5 border-b border-gray-200 pb-5">
        <Link to={href} className="relative w-40 shrink-0 sm:w-48">
          <ProductImage product={product} />
          <DiscountTag product={product} />
        </Link>
        <div className="flex flex-1 flex-col">
          <p className="text-sm text-gray-400">{showShop ? product.shop?.name : product.brand || ' '}</p>
          <Link to={href} className="mt-1 font-medium uppercase text-gray-900 hover:text-brand-600">{product.name}</Link>
          <Price product={product} size="mt-2 text-lg" />
          {product.description && <p className="mt-2 line-clamp-2 text-sm text-gray-600">{product.description}</p>}
          <div className="mt-auto pt-3">
            {product.inStock ? <div className="w-40">{addButton}</div> : <span className="text-sm text-brand-600">Out of stock</span>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="group">
      <div className="relative">
        <Link to={href}>
          <ProductImage product={product} />
        </Link>
        <DiscountTag product={product} />
        {!product.inStock && <span className="absolute left-3 top-3 bg-ink-900 px-2 py-0.5 text-xs uppercase text-white">Sold out</span>}
        {product.inStock && product.isFeatured && <span className="absolute left-3 top-3 bg-brand-600 px-2 py-0.5 text-xs uppercase text-white">Featured</span>}
        {/* Slides up from the bottom of the image on hover (always visible on touch screens) */}
        {addButton && (
          <div className="absolute inset-x-0 bottom-0 transition-all duration-200 md:translate-y-2 md:opacity-0 md:group-hover:translate-y-0 md:group-hover:opacity-100">
            {addButton}
          </div>
        )}
      </div>
      <p className="mt-3 border-b border-gray-200 pb-2 text-sm text-gray-400">{showShop ? product.shop?.name : product.brand || ' '}</p>
      <Link to={href} className="mt-3 block text-sm font-medium uppercase leading-snug text-gray-900 hover:text-brand-600">
        {product.name}
      </Link>
      <Price product={product} size="mt-2 text-sm" />
    </div>
  );
}
