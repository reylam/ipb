import type { Config } from 'tailwindcss';
import tailwindcssAnimate from 'tailwindcss-animate';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#043FA5',
          foreground: '#FFFFFF',
        },
        secondary: {
          DEFAULT: '#73A6E9',
          foreground: '#0B132B',
        },
        accent: {
          DEFAULT: '#9EC1EB',
          foreground: '#0B132B',
        },
        canvas: '#F4F7FC',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [tailwindcssAnimate],
};

export default config;
