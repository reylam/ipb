import type { Config } from 'tailwindcss';
import tailwindcssAnimate from 'tailwindcss-animate';

/**
 * Token warna & tipografi mengikuti Nalaris.fig (Page 1, "Corporate Royal Blue").
 * Satu keluarga font: Inter. Biru utama #144DB6, teks navy #102653, kanvas #F5F8FD,
 * kartu putih border #DFE7F1, gradasi navy untuk sidebar, hero, dan kartu gelap.
 * Nama token lama (lime, cream, jakarta, serif) dipertahankan agar kelas yang ada tetap valid,
 * tetapi nilainya sudah dipetakan ke palet Page 1.
 */
const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#144DB6',
          foreground: '#FFFFFF',
        },
        canvas: '#F5F8FD',
        n: {
          navy: '#102653',
          ink: '#102653',
          deep: '#0D203E',
          royal: '#144DB6',
          'royal-hover': '#0F3E99',
          brand: '#144DB6',
          'brand-hover': '#0F3E99',
          // Page 1 tidak memakai lime: CTA di atas latar gelap berupa tombol putih teks biru.
          lime: '#FFFFFF',
          'lime-hover': '#E7F0FF',
          mint: '#D9F1FF',
          cream: '#F5F8FD',
          line: '#DFE7F1',
          divider: '#D7E3F3',
          soft: '#E7F0FF',
          'soft-hover': '#D8E5FF',
          sky: '#E7F0FF',
          'sky-hover': '#D8E5FF',
          auth: '#F5F8FD',
          tile: '#F5F8FD',
          field: '#D7E3F3',
          muted: '#526684',
          slate: '#526684',
          faint: '#909AAC',
          haze: '#94A6C0',
          mist: '#C8DAF5',
          cloud: '#DFEEFF',
          rule: '#385788',
          track: '#E7F0FF',
          success: '#147246',
          'success-bar': '#15803D',
          'success-bg': '#E5F6EF',
          danger: '#B83235',
          'danger-bg': '#FCEAEC',
          risk: '#CD5141',
          warn: '#9A5B13',
          'warn-bar': '#D88028',
          'warn-bg': '#FFF2DB',
          'warn-soft': '#FFD0AA',
          dog: '#526684',
          'dog-bg': '#EEF1F7',
        },
      },
      backgroundImage: {
        'n-sidebar': 'linear-gradient(180deg, #091E4F 0%, #173E80 100%)',
        'n-hero': 'linear-gradient(110deg, #0C2867 0%, #1458BC 100%)',
        'n-dark': 'linear-gradient(110deg, #0C2254 0%, #163C76 100%)',
        'n-banner': 'linear-gradient(90deg, #0B235F 0%, #356DB7 100%)',
        'n-bar': 'linear-gradient(180deg, #79ACF5 0%, #DBEAFF 100%)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        jakarta: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        serif: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      // Page 1 dominan Inter Semi Bold; "bold" dipetakan ke 600 dan "extrabold" ke 700.
      fontWeight: {
        bold: '600',
        extrabold: '700',
      },
      borderRadius: {
        // Skala bentuk tunggal: section (blok besar landing) > card (permukaan utama) > tile (elemen di dalam kartu) > field (input, thumbnail). Tombol & chip selalu rounded-full.
        section: '32px',
        card: '22px',
        hero: '22px',
        tile: '16px',
        field: '12px',
      },
    },
  },
  plugins: [tailwindcssAnimate],
};

export default config;
