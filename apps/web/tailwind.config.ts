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
          500: '#2c996d',
          400: '#4db388',
          300: '#7ccba8',
          200: '#b3e0cc',
          100: '#daf0e6',
          50: '#eff8f3'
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
