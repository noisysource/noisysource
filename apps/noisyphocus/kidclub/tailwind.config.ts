import type { Config } from 'tailwindcss';

// The KidClub look (approved 2026-12-02): calm blue, tinted surfaces instead of
// white, round corners, Fredoka for headings and Nunito for text. It's the
// platform's look, used by every company until one designs its own.
//
// The app was written with Tailwind's stock colours (blue, pink, indigo, gray
// in ~2,700 places). Rather than touch every class, the stock names are
// re-pointed here: "blue", "pink" and "indigo" are all the KidClub blue, and
// "gray" is a blue-grey. Red, green, amber and yellow keep their meaning
// (error, done, waiting).
const blue = {
  50: '#EEF4FA', 100: '#D5E3F2', 200: '#B9CFE6', 300: '#8FB0D3', 400: '#5F8BB8',
  500: '#3F6F9F', 600: '#2F5D8A', 700: '#234A70', 800: '#1E3A5C', 900: '#162C46', 950: '#0E1D2F',
};
const gray = {
  50: '#E8EEF5', 100: '#DCE6F1', 200: '#C9D6E4', 300: '#B3C3D5', 400: '#8496AA',
  500: '#617184', 600: '#4A5868', 700: '#36434F', 800: '#232E3A', 900: '#17202A', 950: '#0F161D',
};
// A quiet lavender, so things marked purple still read as "a different kind".
const purple = {
  50: '#F3EFFB', 100: '#E6DEF6', 200: '#D3C6EE', 300: '#B7A4E0', 400: '#9682CB',
  500: '#7866B0', 600: '#5F4F93', 700: '#4B3E76', 800: '#3A305B', 900: '#2A2343', 950: '#1B162C',
};

const config: Config = {
  content: [
    './index.html',
    './src/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        blue, indigo: blue, pink: blue, gray, purple,
        // Named pieces of the design, for new code.
        kc: {
          ground: '#E8EEF5', card: '#F7FAFD', tint: '#D5E3F2', line: '#C9D6E4', divider: '#DCE6F1',
          ink: '#17202A', text: '#4A5868', blue: '#2F5D8A', deep: '#1E3A5C', active: '#33608F',
          sand: '#FBE8C6', peach: '#F9DAD3', mint: '#D9EEDD', lilac: '#E6DEF6', dot: '#E9B872',
        },
      },
      // "White" surfaces are a very light blue; white text stays white.
      backgroundColor: { white: '#F7FAFD' },
      fontFamily: {
        sans: ['Nunito', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['Fredoka', 'Nunito', 'system-ui', 'sans-serif'],
      },
      borderRadius: { DEFAULT: '0.375rem', md: '0.625rem', lg: '0.875rem', xl: '1.125rem', '2xl': '1.375rem', '3xl': '1.75rem' },
    },
  },
  plugins: [],
};

export default config;
