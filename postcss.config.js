// PostCSS for Tailwind 3 and Autoprefixer (docs/architecture/stack.yaml). Vite reads this file when it
// starts, stylesheet or not, so the two plugins load on the first stylesheet instead.
import postcss from 'postcss';

let loaded;

function onFirstStylesheet() {
  return {
    postcssPlugin: 'tbo-tailwind-on-first-stylesheet',
    async Once(root, { result }) {
      loaded ??= Promise.all([import('tailwindcss'), import('autoprefixer')]).then(([tailwind, autoprefixer]) => [
        tailwind.default,
        autoprefixer.default,
      ]);
      const inner = await postcss(await loaded).process(root, { ...result.opts });
      result.messages.push(...inner.messages);
    },
  };
}
onFirstStylesheet.postcss = true;

export default {
  plugins: [onFirstStylesheet()],
};
