/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Tema escuro: fundo quase preto, cards cinza-escuro, destaque verde-limão
        app: '#0b0b0d',
        card: '#17181c',
        line: '#26282e',
        muted: '#8a8f99',
        accent: '#c6ff3d',
        'accent-ink': '#0b0b0d',
        danger: '#ff5a5f',
        warn: '#ffb347',
        ok: '#5ee08a',
      },
      fontFamily: {
        sans: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
