/** @type {import('tailwindcss').Config} */
// Theme: dark charcoal header and footer, red accent, light grey product boxes, blue sale tags.
// Every page uses these names (brand-600, ink-900 ...), so changing a colour here re-themes the whole app.
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Main accent (buttons, links, prices on sale, active menu)
        brand: { 50: '#fdecec', 100: '#fbd5d5', 500: '#f0393a', 600: '#e52e2f', 700: '#c51f20' },
        // Dark charcoal for the header, footer and "Buy it now" button
        ink: { 700: '#3a3d44', 800: '#30333a', 900: '#2b2e34' },
        // Light grey behind product images
        tile: '#f5f5f5',
        // Discount tag on product cards
        tag: '#4a9fd0',
      },
      fontFamily: {
        // Rubik is a free Google font (loaded in index.html); the rest are fallbacks
        sans: ['Rubik', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
