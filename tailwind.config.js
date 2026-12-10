// Tailwind 3 (docs/architecture/stack.yaml): the classes the frontend's units use, read from the entry page and src.
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {},
  },
  plugins: [],
};
