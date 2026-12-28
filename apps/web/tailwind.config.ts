import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{js,ts,jsx,tsx,mdx}', './components/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        pitch: {
          950: '#071914',
          900: '#0d2b22',
          800: '#123d30',
          700: '#175540',
          600: '#1d7354',
          500: '#2c996d'
        },
        coral: '#ff7f5c',
        sand: '#f5f2ea'
      },
      boxShadow: {
        soft: '0 18px 45px rgba(13, 43, 34, 0.08)'
      }
    }
  },
  plugins: []
};

export default config;
