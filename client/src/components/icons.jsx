// Simple line icons drawn with SVG (no icon library or image files needed).
// <Icon name="bag" className="h-6 w-6" />  - colour comes from the text colour (currentColor)
const PATHS = {
  user: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm-8 9c0-4.4 3.6-7 8-7s8 2.6 8 7',
  bag: 'M5 8h14l-1.2 12.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8L5 8Zm4 0V6a3 3 0 0 1 6 0v2',
  headset: 'M4 14v-2a8 8 0 0 1 16 0v2M4 14a2 2 0 0 0 2 2h1v-5H6a2 2 0 0 0-2 2v1Zm16 0a2 2 0 0 1-2 2h-1v-5h1a2 2 0 0 1 2 2v1Zm-3 2c0 2-2 3.5-5 3.5',
  store: 'M4 9l1.5-5h13L20 9M4 9h16M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9M5 11v9h14v-9M10 20v-5h4v5',
  truck: 'M3 6h11v10H3V6Zm11 4h4l3 3v3h-7v-6ZM7.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm10 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  shield: 'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Zm-3 9l2 2 4-4',
  grid3: 'M4 4h4v4H4V4Zm6 0h4v4h-4V4Zm6 0h4v4h-4V4ZM4 10h4v4H4v-4Zm6 0h4v4h-4v-4Zm6 0h4v4h-4v-4ZM4 16h4v4H4v-4Zm6 0h4v4h-4v-4Zm6 0h4v4h-4v-4Z',
  grid4: 'M3 3h3v3H3V3Zm5 0h3v3H8V3Zm5 0h3v3h-3V3Zm5 0h3v3h-3V3ZM3 8h3v3H3V8Zm5 0h3v3H8V8Zm5 0h3v3h-3V8Zm5 0h3v3h-3V8ZM3 13h3v3H3v-3Zm5 0h3v3H8v-3Zm5 0h3v3h-3v-3Zm5 0h3v3h-3v-3ZM3 18h3v3H3v-3Zm5 0h3v3H8v-3Zm5 0h3v3h-3v-3Zm5 0h3v3h-3v-3Z',
  list: 'M4 5h2v2H4V5Zm4 0h12v2H8V5ZM4 11h2v2H4v-2Zm4 0h12v2H8v-2Zm-4 6h2v2H4v-2Zm4 0h12v2H8v-2Z',
  chevronLeft: 'M15 5l-7 7 7 7',
  chevronRight: 'M9 5l7 7-7 7',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Zm4 4a2 2 0 0 0 4 0',
  image: 'M4 5h16v14H4V5Zm0 11l4.5-4.5 3.5 3.5 2.5-2.5L20 17M15.5 9.5a1 1 0 1 0 0-.01',
};
const FILLED = ['grid3', 'grid4', 'list'];

export function Icon({ name, className = 'h-5 w-5' }) {
  const filled = FILLED.includes(name);
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill={filled ? 'currentColor' : 'none'} stroke={filled ? 'none' : 'currentColor'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}
