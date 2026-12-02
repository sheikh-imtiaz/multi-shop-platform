// Shared pieces for banners, home sections and blog cards.
// Banners can have an uploaded picture; without one they use a colour theme + big emoji,
// which looks good and never disappears (uploads on free hosting can be lost on restart).
import { Link } from 'react-router-dom';
import { assetUrl } from '../api/client';

// Colour themes (same names as the server's THEMES list)
export const THEMES = {
  red: 'from-brand-700 via-brand-600 to-orange-500',
  dark: 'from-ink-900 via-ink-800 to-ink-700',
  green: 'from-emerald-700 via-emerald-500 to-lime-400',
  orange: 'from-orange-600 via-orange-500 to-amber-400',
  blue: 'from-sky-800 via-sky-600 to-cyan-400',
  purple: 'from-violet-800 via-purple-600 to-fuchsia-500',
  yellow: 'from-amber-500 via-yellow-400 to-lime-300',
  teal: 'from-teal-700 via-teal-500 to-emerald-300',
};
export const THEME_NAMES = Object.keys(THEMES);

// Emoji used when a product has no photo (by category name, then by words in the product name)
const CATEGORY_EMOJI = {
  'Fruit & Vegetables': '🥦', 'Dairy & Eggs': '🥛', Bakery: '🍞', 'Meat & Seafood': '🥩', Pantry: '🫙',
  Drinks: '🧃', Snacks: '🍫', Frozen: '🧊', Household: '🧽', 'Personal Care': '🧴',
};
const WORD_EMOJI = [
  ['banana', '🍌'], ['apple', '🍎'], ['kiwi', '🥝'], ['orange', '🍊'], ['avocado', '🥑'], ['broccoli', '🥦'], ['carrot', '🥕'],
  ['potato', '🥔'], ['kumara', '🍠'], ['onion', '🧅'], ['tomato', '🍅'], ['lettuce', '🥬'], ['spinach', '🥬'], ['cucumber', '🥒'],
  ['capsicum', '🫑'], ['mushroom', '🍄'], ['garlic', '🧄'], ['milk', '🥛'], ['egg', '🥚'], ['cheese', '🧀'], ['butter', '🧈'],
  ['yoghurt', '🥣'], ['cream', '🥛'], ['croissant', '🥐'], ['bagel', '🥯'], ['bun', '🍔'], ['wrap', '🌯'], ['bread', '🍞'],
  ['sourdough', '🍞'], ['chicken', '🍗'], ['beef', '🥩'], ['lamb', '🍖'], ['pork', '🌭'], ['sausage', '🌭'], ['bacon', '🥓'],
  ['salmon', '🐟'], ['hoki', '🐟'], ['fish', '🐟'], ['rice', '🍚'], ['spaghetti', '🍝'], ['penne', '🍝'], ['noodle', '🍜'],
  ['tomatoes 400', '🥫'], ['beans', '🥫'], ['tuna', '🥫'], ['oil', '🫒'], ['flour', '🌾'], ['sugar', '🧂'], ['peanut', '🥜'],
  ['honey', '🍯'], ['weet-bix', '🥣'], ['oats', '🥣'], ['sauce', '🥫'], ['lentil', '🫘'], ['juice', '🧃'], ['water', '💧'],
  ['cola', '🥤'], ['lemonade', '🥤'], ['coffee', '☕'], ['tea', '🍵'], ['milo', '🥤'], ['energy', '⚡'], ['chips', '🍟'],
  ['chocolate', '🍫'], ['biscuit', '🍪'], ['cracker', '🍘'], ['nuts', '🥜'], ['muesli', '🥣'], ['popcorn', '🍿'], ['lollies', '🍬'],
  ['peas', '🫛'], ['vegetables', '🥦'], ['hash', '🥔'], ['ice cream', '🍨'], ['pizza', '🍕'], ['berries', '🫐'], ['dumpling', '🥟'],
  ['dish', '🧽'], ['laundry', '🧺'], ['toilet', '🧻'], ['towel', '🧻'], ['rubbish', '🗑️'], ['cleaner', '🧴'], ['foil', '🧻'],
  ['shampoo', '🧴'], ['conditioner', '🧴'], ['body wash', '🧴'], ['toothpaste', '🪥'], ['toothbrush', '🪥'], ['deodorant', '🧴'],
  ['soap', '🧼'], ['sunscreen', '🧴'],
];
export function productEmoji(product) {
  const name = String(product?.name || '').toLowerCase();
  const hit = WORD_EMOJI.find(([word]) => name.includes(word));
  return hit ? hit[1] : CATEGORY_EMOJI[product?.categoryName] || '🛒';
}

// Background: uploaded picture, else the colour theme. Children go on top.
export function ThemedBox({ item, className = '', children }) {
  if (item.image) {
    return (
      <div className={`relative overflow-hidden bg-cover bg-center ${className}`} style={{ backgroundImage: `url(${assetUrl(item.image)})` }}>
        <div className="absolute inset-0 bg-black/30" />
        <div className="relative h-full">{children}</div>
      </div>
    );
  }
  return <div className={`relative overflow-hidden bg-gradient-to-br ${THEMES[item.theme] || THEMES.red} ${className}`}>{children}</div>;
}

// Big emoji artwork on the right side of a banner
export function EmojiArt({ emoji, className = 'text-7xl' }) {
  if (!emoji) return null;
  return (
    <div aria-hidden="true" className={`pointer-events-none select-none leading-none drop-shadow-[0_8px_12px_rgba(0,0,0,0.25)] ${className}`}>
      {[...emoji].filter((c) => c.trim()).join(' ')}
    </div>
  );
}

// Internal links use React Router; full URLs open normally
export function SmartLink({ to, className, children }) {
  if (!to) return <span className={className}>{children}</span>;
  if (/^https?:\/\//.test(to)) return <a href={to} className={className} target="_blank" rel="noreferrer">{children}</a>;
  if (to.startsWith('/#') || to.startsWith('#')) return <a href={to} className={className}>{children}</a>;
  return <Link to={to} className={className}>{children}</Link>;
}

const dateText = (d) => (d ? new Date(d).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export function BlogCard({ post }) {
  return (
    <article className="group text-center">
      <Link to={`/blog/${post.slug}`} className="block">
        <ThemedBox item={post} className="flex aspect-[16/10] items-center justify-center">
          {!post.image && <EmojiArt emoji={post.emoji} className="text-7xl transition-transform group-hover:scale-110" />}
        </ThemedBox>
      </Link>
      <p className="mt-4 text-xs text-gray-400">{dateText(post.publishedAt)}{post.author && ` | ${post.author}`}</p>
      <Link to={`/blog/${post.slug}`} className="mt-2 block text-lg font-medium text-gray-900 hover:text-brand-600">{post.title}</Link>
      {post.excerpt && <p className="mx-auto mt-2 line-clamp-3 max-w-sm text-sm text-gray-500">{post.excerpt}</p>}
      <Link to={`/blog/${post.slug}`} className="mt-4 inline-block text-xs font-medium uppercase tracking-[0.2em] text-gray-900 hover:text-brand-600">Read more →</Link>
    </article>
  );
}

export { dateText };
