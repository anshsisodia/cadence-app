/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Space Grotesk"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
      },
      colors: {
        brand: {
          50: '#EEFBF7',
          100: '#D4F5EA',
          200: '#ADEAD7',
          300: '#76D8BD',
          400: '#3BBFA0',
          500: '#14A385',
          600: '#0D836C',
          700: '#0D6858',
          800: '#0F5347',
          900: '#0E443B',
        },
        slateink: {
          50: '#F8FAFC',
          100: '#F1F5F9',
          200: '#E2E8F0',
          300: '#CBD5E1',
          400: '#94A3B8',
          500: '#64748B',
          600: '#475569',
          700: '#334155',
          800: '#1E293B',
          900: '#0F172A',
          950: '#070C17',
        },
      },
    },
  },
  plugins: [],
};
