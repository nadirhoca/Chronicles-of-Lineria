/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      screens: {
        ml: { raw: '(orientation: landscape) and (max-height: 540px)' },
        mlw: { raw: '(orientation: landscape) and (max-height: 540px) and (min-width: 820px)' },
      },
      fontFamily: {
        pixel: ['"Press Start 2P"', 'monospace'],
        display: ['Cinzel', 'serif'],
      },
    },
  },
  plugins: [],
};
