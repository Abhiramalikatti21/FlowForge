/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        canvas: '#0b0f17',
        panel: '#111827',
        surface: '#1a2234',
        border: '#263147',
      },
    },
  },
  plugins: [],
};
